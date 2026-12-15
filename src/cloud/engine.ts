/**
 * Moteur de synchronisation « travailler hors ligne puis synchroniser ».
 *
 * Principe : pour chaque partie, on mémorise la dernière version commune avec le serveur
 * (numéro de révision + empreinte). Une partie dont l'empreinte locale diffère est « à envoyer » ;
 * une partie dont la révision serveur diffère est « à recevoir ». Si les deux ont changé
 * (modifications des deux côtés), c'est un conflit : la personne choisit la version à garder.
 * Les envois passent par une transaction qui vérifie la révision (aucune écriture à l'aveugle).
 * La file d'attente hors ligne est implicite : tant qu'une partie diffère de la version commune,
 * elle est renvoyée dès que la connexion revient (et la base est persistée sur l'appareil).
 */
import type { DB } from '../types';
import { AUTO_MERGE, applyParts, hashText, isBlankDb, partLabel, splitDb } from './parts';

export interface PartHead { id: string; rev: number; hash: string; n?: number; deleted?: boolean; updatedAt?: string; device?: string }

/** ok : nouvelle révision ; refus : état actuel du serveur (null si la partie n'existe pas). */
export type WriteResult = { ok: true; rev: number; head?: undefined } | { ok: false; rev?: undefined; head: PartHead | null };

/** Accès au serveur (Firestore côté web ; même format en REST côté Windows). */
export interface CloudBackend {
  listHeads(): Promise<PartHead[]>;
  /** Contenu JSON d'une partie à la révision indiquée (null si supprimée ou remplacée entre-temps). */
  read(head: PartHead): Promise<string | null>;
  /** Écrit une partie si la révision serveur vaut encore `baseRev` (0 = n'existe pas encore). json null = suppression. */
  write(id: string, baseRev: number, json: string | null, hash: string, device: string): Promise<WriteResult>;
  watch(onHeads: (heads: PartHead[]) => void, onError: (e: unknown) => void): () => void;
}

/** rev/hash : version du serveur ; local : empreinte de la même version telle qu'enregistrée sur cet appareil. */
export interface BaseEntry { rev: number; hash: string; local?: string }
export interface SyncBase { owner: string; parts: Record<string, BaseEntry> }

export interface Conflict { id: string; label: string; remote: PartHead | null; remoteDevice?: string }

export type SyncPhase = 'inactive' | 'hors-ligne' | 'synchronisation' | 'a-jour' | 'conflit' | 'erreur';
export interface SyncStatus { phase: SyncPhase; pending: number; conflicts: Conflict[]; lastSync?: string; error?: string }

export interface EngineHost {
  getDb(): DB;
  /** Remplace la base locale (données reçues du serveur). */
  setDb(updater: (db: DB) => DB): void;
  loadBase(): SyncBase | null;
  saveBase(b: SyncBase): void;
  isOnline(): boolean;
  onStatus(s: SyncStatus): void;
}

const DELETED_HASH = 'supprime';

export class SyncEngine {
  private base: SyncBase;
  private heads = new Map<string, PartHead>();
  private conflicts = new Map<string, Conflict>();
  private queue: Promise<void> = Promise.resolve();
  private stopWatch: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private status: SyncStatus = { phase: 'inactive', pending: 0, conflicts: [] };
  private stopped = false;
  /** Relire la liste des parties du serveur au prochain passage (sinon : écoute temps réel). */
  private refresh = true;

  constructor(private backend: CloudBackend, private host: EngineHost, private owner: string, private device: string) {
    const b = host.loadBase();
    // Changement de compte : on repart d'une base vide (rien n'est envoyé sans comparaison).
    this.base = b && b.owner === owner ? b : { owner, parts: {} };
  }

  /** Démarre l'écoute temps réel et la première synchronisation. */
  start() {
    this.stopped = false;
    this.stopWatch = this.backend.watch(heads => {
      heads.forEach(h => this.heads.set(h.id, h));
      this.schedule(0);
    }, e => this.setError(e));
    this.schedule(0);
  }

  stop() {
    this.stopped = true;
    this.stopWatch?.();
    this.stopWatch = null;
    if (this.timer) clearTimeout(this.timer);
    this.emit({ phase: 'inactive' });
  }

  /** À appeler après chaque modification locale (regroupée par un court délai). */
  localChanged(delayMs = 1500) { this.schedule(delayMs); }

  /** Connexion revenue, ou « Synchroniser maintenant » : relit aussi l'état du serveur. */
  now() { this.refresh = true; return this.run(); }

  getStatus() { return this.status; }

  /** Conflit : garder la version de cet appareil (elle remplace celle du serveur). */
  keepLocal(id: string) {
    return this.enqueue(async () => {
      const c = this.conflicts.get(id);
      if (!c) return;
      const head = c.remote;
      this.base.parts[id] = { rev: head?.rev || 0, hash: head?.hash || '' };
      this.conflicts.delete(id);
      this.persist();
    }).then(() => this.run());
  }

  /** Conflit : prendre la version du serveur (les modifications locales de cette partie sont abandonnées). */
  takeRemote(id: string) {
    return this.enqueue(async () => {
      const c = this.conflicts.get(id);
      if (!c) return;
      const head = c.remote;
      if (!head || head.deleted) {
        this.host.setDb(db => applyParts(db, { [id]: null }));
        this.base.parts[id] = { rev: head?.rev || 0, hash: DELETED_HASH };
      } else {
        const json = await this.backend.read(head);
        if (json == null) return; // a encore changé : nouvelle comparaison au prochain passage
        this.host.setDb(db => applyParts(db, { [id]: json }));
        const after = splitDb(this.host.getDb())[id];
        this.base.parts[id] = { rev: head.rev, hash: head.hash, local: after !== undefined ? hashText(after) : DELETED_HASH };
      }
      this.conflicts.delete(id);
      this.persist();
    }).then(() => this.run());
  }

  private schedule(ms: number) {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.run(); }, ms);
  }

  private enqueue(job: () => Promise<void>) {
    const p = this.queue.then(job, job);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private run() {
    return this.enqueue(() => this.cycle()).catch(e => this.setError(e));
  }

  private async cycle() {
    if (this.stopped) return;
    if (!this.host.isOnline()) { this.emit({ phase: 'hors-ligne', pending: this.pendingCount() }); return; }
    this.emit({ phase: 'synchronisation' });
    if (this.refresh || !this.stopWatch) {
      this.refresh = false;
      const heads = await this.backend.listHeads();
      this.heads.clear();
      heads.forEach(h => this.heads.set(h.id, h));
    }
    let local = splitDb(this.host.getDb());

    // 1. Réception : parties modifiées sur le serveur.
    const incoming: Record<string, string | null> = {};
    const merged = new Set<string>();
    const blank = Object.keys(this.base.parts).length === 0 && isBlankDb(this.host.getDb());
    for (const head of this.heads.values()) {
      const b = this.base.parts[head.id];
      if (b && b.rev === head.rev) continue;
      const localHash = local[head.id] !== undefined ? hashText(local[head.id]) : DELETED_HASH;
      const remoteHash = head.deleted ? DELETED_HASH : head.hash;
      if (localHash === remoteHash) { this.base.parts[head.id] = { rev: head.rev, hash: remoteHash }; this.conflicts.delete(head.id); continue; }
      const localChanged = b ? localHash !== (b.local ?? b.hash) : (local[head.id] !== undefined && !blank);
      if (localChanged && AUTO_MERGE[head.id] && !head.deleted && local[head.id] !== undefined) {
        const json = await this.backend.read(head);
        if (json == null) continue;
        // Fusion : la version fusionnée sera envoyée à l'étape 2 (base = révision du serveur)
        incoming[head.id] = AUTO_MERGE[head.id](local[head.id], json);
        merged.add(head.id);
        this.base.parts[head.id] = { rev: head.rev, hash: head.hash };
        this.conflicts.delete(head.id);
        continue;
      }
      if (localChanged) { this.conflicts.set(head.id, { id: head.id, label: partLabel(head.id), remote: head, remoteDevice: head.device }); continue; }
      if (head.deleted) { incoming[head.id] = null; this.base.parts[head.id] = { rev: head.rev, hash: DELETED_HASH }; continue; }
      const json = await this.backend.read(head);
      if (json == null) continue;
      incoming[head.id] = json;
      this.base.parts[head.id] = { rev: head.rev, hash: head.hash };
      this.conflicts.delete(head.id);
    }
    if (Object.keys(incoming).length) {
      this.host.setDb(db => applyParts(db, incoming));
      local = splitDb(this.host.getDb());
      // Forme locale de la version reçue (écriture JSON éventuellement différente de l'autre appareil)
      for (const id of Object.keys(incoming)) if (!merged.has(id)) this.base.parts[id].local = local[id] !== undefined ? hashText(local[id]) : DELETED_HASH;
    }
    this.persist();

    // 2. Envoi : parties modifiées localement (ou nouvelles, ou supprimées).
    const ids = new Set([...Object.keys(local), ...Object.keys(this.base.parts).filter(id => this.base.parts[id].hash !== DELETED_HASH)]);
    for (const id of ids) {
      if (this.conflicts.has(id)) continue;
      const json = local[id] ?? null;
      const hash = json == null ? DELETED_HASH : hashText(json);
      const b = this.base.parts[id];
      if (b && (b.local ?? b.hash) === hash) continue;
      if (!b && json == null) continue;
      const res = await this.backend.write(id, b?.rev || 0, json, hash, this.device);
      if (res.ok) {
        this.base.parts[id] = { rev: res.rev!, hash, local: hash };
        this.heads.set(id, { id, rev: res.rev!, hash, deleted: json == null, device: this.device });
      } else {
        // Le serveur a changé pendant ce temps : comparaison au prochain passage.
        if (res.head) this.heads.set(id, res.head);
        else this.heads.delete(id);
        if (res.head && res.head.hash === hash) this.base.parts[id] = { rev: res.head.rev, hash };
        else if (b && !res.head) delete this.base.parts[id];
        else this.conflicts.set(id, { id, label: partLabel(id), remote: res.head, remoteDevice: res.head?.device });
      }
      this.persist();
    }
    const phase: SyncPhase = this.conflicts.size ? 'conflit' : 'a-jour';
    this.emit({ phase, pending: this.pendingCount(), lastSync: new Date().toISOString(), error: undefined });
  }

  private pendingCount() {
    const local = splitDb(this.host.getDb());
    let n = 0;
    for (const [id, json] of Object.entries(local)) { const b = this.base.parts[id]; if (!b || (b.local ?? b.hash) !== hashText(json)) n++; }
    return n;
  }

  private persist() { this.host.saveBase(this.base); }

  private setError(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    const offline = !this.host.isOnline() || /unavailable|network|offline|failed to get document because the client is offline/i.test(msg);
    this.emit(offline ? { phase: 'hors-ligne', pending: this.pendingCount() } : { phase: 'erreur', error: msg });
    if (!this.stopped) this.schedule(offline ? 15000 : 30000);
  }

  private emit(p: Partial<SyncStatus>) {
    this.status = { ...this.status, ...p, conflicts: [...this.conflicts.values()] };
    this.host.onStatus(this.status);
  }
}
