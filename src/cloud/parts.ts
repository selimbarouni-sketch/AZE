/**
 * Découpage du projet en « parties » synchronisées séparément (format partagé avec
 * l'application Windows) :
 *   - meta         : paramètres de l'établissement, version du schéma, liste des sessions ;
 *   - salles       : salles ;
 *   - enseignants  : enseignants ;
 *   - journal      : journal des modifications ;
 *   - session~<clé encodée> : une partie par session d'examen (élèves, épreuves, répartition, surveillances…).
 * L'état d'affichage (session ouverte, mode simplifié, verrous globaux) reste propre à chaque appareil.
 */
import type { DB, ExamDataset } from '../types';
import { DATASET_FIELDS, defaultMeta, emptyDataset, pickDataset } from '../domain/store';

export const PART_META = 'meta';
export const PART_ROOMS = 'salles';
export const PART_TEACHERS = 'enseignants';
export const PART_AUDIT = 'journal';
const SESSION_PREFIX = 'session~';

export interface MetaPart { config: DB['config']; schemaVersion?: number; datasetKeys: string[] }

export const sessionPartId = (key: string) => SESSION_PREFIX + encodeURIComponent(key).replace(/\./g, '%2E');
export const sessionKeyOf = (partId: string) => partId.startsWith(SESSION_PREFIX) ? decodeURIComponent(partId.slice(SESSION_PREFIX.length)) : null;

export function partLabel(partId: string): string {
  const k = sessionKeyOf(partId);
  if (k !== null) return `Session « ${k} »`;
  return ({ meta: 'Paramètres de l\'établissement', salles: 'Salles', enseignants: 'Enseignants', journal: 'Journal' } as Record<string, string>)[partId] || partId;
}

/** Toutes les parties du projet, en texte JSON (ce qui est envoyé au serveur). */
export function splitDb(db: DB): Record<string, string> {
  const active = db.uiState?.activeDataset;
  const datasets: Record<string, ExamDataset> = { ...(db.datasets || {}) };
  if (active) datasets[active] = pickDataset(db);
  const keys = Object.keys(datasets).sort();
  const meta: MetaPart = { config: db.config, schemaVersion: db.schemaVersion, datasetKeys: keys };
  const out: Record<string, string> = {
    [PART_META]: JSON.stringify(meta),
    [PART_ROOMS]: JSON.stringify(db.rooms || []),
    [PART_TEACHERS]: JSON.stringify(db.teachers || []),
    [PART_AUDIT]: JSON.stringify(db.audit || []),
  };
  keys.forEach(k => { out[sessionPartId(k)] = JSON.stringify(datasets[k]); });
  return out;
}

/**
 * Applique des parties reçues du serveur au projet local. Les parties absentes de `parts`
 * sont conservées telles quelles ; une session retirée de la liste (meta) est supprimée.
 */
export function applyParts(db: DB, parts: Record<string, string | null>): DB {
  const active = db.uiState.activeDataset;
  const datasets: Record<string, ExamDataset> = { ...(db.datasets || {}) };
  if (active) datasets[active] = pickDataset(db);
  let next: DB = { ...db };
  if (parts[PART_ROOMS] != null) next.rooms = JSON.parse(parts[PART_ROOMS]!);
  if (parts[PART_TEACHERS] != null) next.teachers = JSON.parse(parts[PART_TEACHERS]!);
  if (parts[PART_AUDIT] != null) next.audit = JSON.parse(parts[PART_AUDIT]!);
  for (const [id, json] of Object.entries(parts)) {
    const key = sessionKeyOf(id);
    if (key === null) continue;
    if (json == null) delete datasets[key];
    else datasets[key] = JSON.parse(json);
  }
  if (parts[PART_META] != null) {
    const meta: MetaPart = JSON.parse(parts[PART_META]!);
    next.config = meta.config;
    if (meta.schemaVersion) next.schemaVersion = Math.max(meta.schemaVersion, next.schemaVersion || 0);
    const keep = new Set(meta.datasetKeys);
    Object.keys(datasets).forEach(k => { if (!keep.has(k)) delete datasets[k]; });
  }
  const keys = Object.keys(datasets).sort();
  const newActive = active && datasets[active] ? active : keys[0];
  next.datasets = datasets;
  if (newActive) {
    const cleared: Record<string, unknown> = {};
    DATASET_FIELDS.forEach(f => { cleared[f] = undefined; });
    const target = datasets[newActive];
    // Comme au changement de session : champs absents complétés par une session vide
    next = { ...next, ...cleared, ...emptyDataset(target.session || defaultMeta(newActive, next.config?.year || '')), ...target, datasets, uiState: { ...next.uiState, activeDataset: newActive } } as DB;
  }
  return next;
}

/** Empreinte rapide (53 bits) d'un texte, pour savoir si une partie a changé. */
export function hashText(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0') + '-' + s.length.toString(16);
}

/** Taille d'un morceau : 300 000 caractères ≤ 900 Ko en UTF-8 (limite Firestore : 1 Mio par document). */
export const CHUNK_CHARS = 300_000;

/** Découpe un texte en morceaux sans jamais couper une paire de substitution UTF-16. */
export function chunkText(s: string, size = CHUNK_CHARS): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    let end = Math.min(i + size, s.length);
    const last = s.charCodeAt(end - 1);
    if (end < s.length && last >= 0xd800 && last <= 0xdbff) end--;
    out.push(s.slice(i, end));
    i = end;
  }
  return out.length ? out : [''];
}

/** Projet sans données saisies (nouvel appareil) : on peut prendre la version du serveur sans demander. */
export function isBlankDb(db: DB): boolean {
  const datasets = { ...(db.datasets || {}), cur: pickDataset(db) };
  const hasData = Object.values(datasets).some(d => (d.students || []).length || (d.exams || []).length);
  return !hasData && !(db.rooms || []).length && !(db.teachers || []).length;
}

/**
 * Parties fusionnées automatiquement au lieu de signaler un conflit.
 * Journal : ajout seul, donc union des deux listes (plus récent en tête, 3 000 entrées au plus).
 */
export const AUTO_MERGE: Record<string, (local: string, remote: string) => string> = {
  [PART_AUDIT]: (local, remote) => {
    const seen = new Set<string>();
    const all = [...JSON.parse(remote), ...JSON.parse(local)] as { at: string }[];
    const out = all.filter(e => { const k = JSON.stringify(e); if (seen.has(k)) return false; seen.add(k); return true; });
    out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return JSON.stringify(out.slice(0, 3000));
  },
};
