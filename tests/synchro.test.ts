/** Synchronisation en ligne : découpage, envoi/réception, hors ligne, conflits (serveur simulé en mémoire). */
import { describe, expect, it } from 'vitest';
import type { DB } from '../src/types';
import { emptyDataset, switchDataset, pickDataset } from '../src/domain/store';
import { applyParts, chunkText, hashText, isBlankDb, sessionKeyOf, sessionPartId, splitDb } from '../src/cloud/parts';
import { CloudBackend, PartHead, SyncBase, SyncEngine, SyncStatus, WriteResult } from '../src/cloud/engine';
import { config, room, student, teacher } from './fixtures';

function makeDb(): DB {
  const ds = emptyDataset({ label: 'Examens blancs', year: '2026', examType: 'MIXTE', status: 'preparation' });
  return { config: config(), rooms: [], teachers: [], datasets: { 'Examens blancs': ds }, uiState: { activeDataset: 'Examens blancs', locked: {}, isAdmin: true }, ...ds, schemaVersion: 5 } as DB;
}

class MemoryServer {
  heads = new Map<string, PartHead>();
  data = new Map<string, string>();
  listeners = new Set<(h: PartHead[]) => void>();
  backend(): CloudBackend {
    return {
      listHeads: async () => [...this.heads.values()].map(h => ({ ...h })),
      read: async h => (this.heads.get(h.id)?.rev === h.rev ? this.data.get(h.id) ?? null : null),
      write: async (id, baseRev, json, hash, device): Promise<WriteResult> => {
        const cur = this.heads.get(id) || null;
        if ((cur?.rev || 0) !== baseRev) return { ok: false, head: cur && { ...cur } };
        const head: PartHead = { id, rev: baseRev + 1, hash, deleted: json == null, device };
        this.heads.set(id, head);
        if (json == null) this.data.delete(id); else this.data.set(id, json);
        this.listeners.forEach(l => l([{ ...head }]));
        return { ok: true, rev: head.rev };
      },
      watch: cb => { this.listeners.add(cb); return () => this.listeners.delete(cb); },
    };
  }
}

function device(server: MemoryServer, initial: DB, name: string, owner = 'u1') {
  const s = { db: initial, base: null as SyncBase | null, online: true, status: null as SyncStatus | null };
  const engine = new SyncEngine(server.backend(), {
    getDb: () => s.db, setDb: f => { s.db = f(s.db); },
    loadBase: () => s.base, saveBase: b => { s.base = JSON.parse(JSON.stringify(b)); },
    isOnline: () => s.online, onStatus: st => { s.status = st; },
  }, owner, name);
  return { s, engine, edit(f: (db: DB) => DB) { s.db = f(s.db); } };
}

const flush = () => new Promise(r => setTimeout(r, 5));

describe('Découpage du projet en parties', () => {
  it('aller-retour sans perte, session active comprise', () => {
    let db = makeDb();
    db = { ...db, rooms: [room('S1', 30)], teachers: [teacher('DUPONT', 'MATHS')], students: [student('3A')] };
    db.datasets['Bac blanc'] = emptyDataset({ label: 'Bac blanc', year: '2026', examType: 'BAC', status: 'preparation' });
    const parts = splitDb(db);
    expect(Object.keys(parts).sort()).toEqual(['enseignants', 'journal', 'meta', 'salles', sessionPartId('Bac blanc'), sessionPartId('Examens blancs')].sort());
    const other = applyParts(makeDb(), parts);
    expect(other.rooms).toEqual(db.rooms);
    expect(other.teachers).toEqual(db.teachers);
    expect(other.students).toHaveLength(1);
    expect(Object.keys(other.datasets).sort()).toEqual(['Bac blanc', 'Examens blancs']);
    expect(splitDb(other)).toEqual(parts);
  });

  it('clé de session avec caractères spéciaux', () => {
    const id = sessionPartId('Bac/blanc 2.0 é');
    expect(id).not.toMatch(/[/.]/);
    expect(sessionKeyOf(id)).toBe('Bac/blanc 2.0 é');
  });

  it('la session ouverte reste propre à chaque appareil', () => {
    let db = makeDb();
    db.datasets['Bac blanc'] = emptyDataset({ label: 'Bac blanc', year: '2026', examType: 'BAC', status: 'preparation' });
    db = switchDataset(db, 'Bac blanc');
    const other = applyParts(makeDb(), splitDb(db));
    expect(other.uiState.activeDataset).toBe('Examens blancs');
  });

  it('morceaux de 300 000 caractères sans couper un caractère', () => {
    const s = 'a'.repeat(299_999) + '😀' + 'b'.repeat(10);
    const c = chunkText(s);
    expect(c.join('')).toBe(s);
    expect(c[0].length).toBe(299_999);
    expect(chunkText('')).toEqual(['']);
  });

  it('empreinte stable et sensible au contenu', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });

  it('projet vierge détecté', () => {
    expect(isBlankDb(makeDb())).toBe(true);
    expect(isBlankDb({ ...makeDb(), rooms: [room('S1', 20)] })).toBe(false);
  });
});

describe('Synchronisation entre appareils', () => {
  it('premier envoi puis nouvel appareil vierge : reçoit tout sans conflit', async () => {
    const server = new MemoryServer();
    const pc = device(server, { ...makeDb(), rooms: [room('S1', 30)], students: [student('3A')] }, 'windows');
    await pc.engine.now();
    expect(pc.s.status?.phase).toBe('a-jour');
    expect(server.heads.size).toBe(5);

    const phone = device(server, makeDb(), 'web');
    await phone.engine.now();
    expect(phone.s.status?.phase).toBe('a-jour');
    expect(phone.s.db.rooms).toHaveLength(1);
    expect(phone.s.db.students).toHaveLength(1);
  });

  it('modification sur un appareil → reçue en temps réel sur l\'autre', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    a.engine.start(); b.engine.start();
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, teachers: [teacher('MARTIN', 'SVT')] }));
    await a.engine.now();
    await flush(); await b.engine.now();
    expect(b.s.db.teachers.map(t => t.nom)).toEqual(['MARTIN']);
    a.engine.stop(); b.engine.stop();
  });

  it('hors ligne : les modifications attendent puis partent au retour de la connexion', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    await a.engine.now();
    a.s.online = false;
    a.edit(db => ({ ...db, rooms: [room('S9', 12)] }));
    await a.engine.now();
    expect(a.s.status?.phase).toBe('hors-ligne');
    expect(a.s.status?.pending).toBe(1);
    expect(JSON.parse(server.data.get('salles')!)).toEqual([]);
    a.s.online = true;
    await a.engine.now();
    expect(a.s.status?.phase).toBe('a-jour');
    expect(a.s.status?.pending).toBe(0);
    expect(JSON.parse(server.data.get('salles')!)).toHaveLength(1);
  });

  it('modifications de parties différentes des deux côtés : fusion sans conflit', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, rooms: [room('S1', 30)] }));
    b.edit(db => ({ ...db, teachers: [teacher('ALI', 'EPS')] }));
    await a.engine.now(); await b.engine.now(); await a.engine.now();
    for (const d of [a, b]) {
      expect(d.s.status?.phase).toBe('a-jour');
      expect(d.s.db.rooms).toHaveLength(1);
      expect(d.s.db.teachers).toHaveLength(1);
    }
  });

  it('même partie modifiée des deux côtés : conflit, puis choix « garder ma version »', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, rooms: [room('A', 10)] }));
    b.edit(db => ({ ...db, rooms: [room('B', 20)] }));
    await a.engine.now(); await b.engine.now();
    expect(b.s.status?.phase).toBe('conflit');
    expect(b.s.status?.conflicts.map(c => c.label)).toEqual(['Salles']);
    expect(b.s.status?.conflicts[0].remoteDevice).toBe('a');
    expect(b.s.db.rooms[0].nom).toBe('B'); // rien n'est écrasé sans accord
    await b.engine.keepLocal('salles');
    expect(b.s.status?.phase).toBe('a-jour');
    await a.engine.now();
    expect(a.s.db.rooms[0].nom).toBe('B');
  });

  it('conflit : choix « prendre la version du serveur »', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, students: [student('3A'), student('3A')] }));
    b.edit(db => ({ ...db, students: [student('3B')] }));
    await a.engine.now(); await b.engine.now();
    expect(b.s.status?.conflicts[0].label).toBe('Session « Examens blancs »');
    await b.engine.takeRemote(sessionPartId('Examens blancs'));
    expect(b.s.status?.phase).toBe('a-jour');
    expect(b.s.db.students).toHaveLength(2);
    expect(pickDataset(b.s.db).students).toHaveLength(2);
    expect(b.s.db.datasets['Examens blancs'].students).toHaveLength(2);
  });

  it('nouvelle session et suppression de session propagées', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, datasets: { ...db.datasets, 'Bac blanc': emptyDataset({ label: 'Bac blanc', year: '2026', examType: 'BAC', status: 'preparation' }) } }));
    await a.engine.now(); await b.engine.now();
    expect(Object.keys(b.s.db.datasets).sort()).toEqual(['Bac blanc', 'Examens blancs']);
    a.edit(db => { const d = { ...db.datasets }; delete d['Bac blanc']; return { ...db, datasets: d }; });
    await a.engine.now(); await b.engine.now();
    expect(server.heads.get(sessionPartId('Bac blanc'))?.deleted).toBe(true);
    expect(Object.keys(b.s.db.datasets)).toEqual(['Examens blancs']);
    expect(b.s.status?.phase).toBe('a-jour');
  });

  it('appareil déjà rempli qui se connecte à un compte rempli : conflits à trancher, rien n\'est écrasé', async () => {
    const server = new MemoryServer();
    const a = device(server, { ...makeDb(), rooms: [room('A', 10)] }, 'a');
    await a.engine.now();
    const b = device(server, { ...makeDb(), rooms: [room('B', 10)] }, 'b');
    await b.engine.now();
    expect(b.s.status?.conflicts.map(c => c.id)).toContain('salles');
    expect(b.s.db.rooms[0].nom).toBe('B');
    expect(JSON.parse(server.data.get('salles')!)[0].nom).toBe('A');
  });

  it('changement de compte : la base de synchronisation repart de zéro', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a', 'u1');
    await a.engine.now();
    const base = a.s.base;
    const other = new SyncEngine(new MemoryServer().backend(), {
      getDb: () => a.s.db, setDb: () => undefined, loadBase: () => base, saveBase: () => undefined, isOnline: () => true, onStatus: () => undefined,
    }, 'u2', 'a');
    await other.now();
    expect(other.getStatus().phase).toBe('a-jour');
  });
});

describe('Journal', () => {
  it('connexions sur deux appareils : journaux fusionnés sans conflit', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    const b = device(server, makeDb(), 'b');
    await a.engine.now(); await b.engine.now();
    a.edit(db => ({ ...db, audit: [{ at: '2026-12-15T08:00:00Z', by: 'A', role: 'admin', dataset: 'x', action: 'Connexion' }] }));
    b.edit(db => ({ ...db, audit: [{ at: '2026-12-15T09:00:00Z', by: 'B', role: 'admin', dataset: 'x', action: 'Connexion' }] }));
    await a.engine.now(); await b.engine.now(); await a.engine.now();
    expect(b.s.status?.phase).toBe('a-jour');
    expect(a.s.db.audit!.map(e => e.by)).toEqual(['B', 'A']);
    expect(b.s.db.audit!.map(e => e.by)).toEqual(['B', 'A']);
  });
});

describe('Écriture JSON différente selon l\'appareil (application Windows)', () => {
  it('une version reçue dans une autre écriture n\'est ni renvoyée ni prise pour un conflit', async () => {
    const server = new MemoryServer();
    const a = device(server, makeDb(), 'a');
    await a.engine.now();
    // L'application Windows écrit les salles avec une autre mise en forme JSON
    const json = '[ { "nom": "S1", "id": "S1", "capacite": 30, "isTT": false, "isAmen": false } ]';
    const r = await server.backend().write('salles', server.heads.get('salles')!.rev, json, hashText(json), 'application Windows');
    expect(r.ok).toBe(true);
    await a.engine.now();
    expect(a.s.db.rooms[0].nom).toBe('S1');
    expect(a.s.status?.phase).toBe('a-jour');
    expect(a.s.status?.pending).toBe(0);
    const rev = server.heads.get('salles')!.rev;
    await a.engine.now();
    expect(server.heads.get('salles')!.rev).toBe(rev); // pas de renvoi inutile
    // Nouvelle écriture Windows pendant une modification locale d'une autre partie : pas de conflit
    a.edit(db => ({ ...db, teachers: [teacher('ZED', 'EPS')] }));
    const json2 = '[ { "nom": "S2", "id": "S2", "capacite": 30, "isTT": false, "isAmen": false } ]';
    await server.backend().write('salles', rev, json2, hashText(json2), 'application Windows');
    await a.engine.now();
    expect(a.s.status?.phase).toBe('a-jour');
    expect(a.s.db.rooms[0].nom).toBe('S2');
  });
});
