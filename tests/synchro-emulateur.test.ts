/**
 * Synchronisation contre l'émulateur Firebase (Firestore + Auth) avec les vraies règles de sécurité.
 * Lancement : firebase emulators:exec --only firestore,auth --project demo-examenvh "npx vitest run tests/synchro-emulateur.test.ts"
 * Ignoré si l'émulateur n'est pas démarré.
 */
import { describe, expect, it } from 'vitest';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import * as fs from 'firebase/firestore';
import { FirestoreBackend } from '../src/cloud/firestoreBackend';
import { SyncBase, SyncEngine, SyncStatus } from '../src/cloud/engine';
import { emptyDataset } from '../src/domain/store';
import type { DB } from '../src/types';
import { config, room, student } from './fixtures';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;

async function account(name: string) {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-examenvh' }, name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
  const db = fs.getFirestore(app);
  const [h, p] = host!.split(':');
  fs.connectFirestoreEmulator(db, h, Number(p));
  const cred = await createUserWithEmailAndPassword(auth, `${name}-${Date.now()}@essai.test`, 'Essai12345678');
  return { db, uid: cred.user.uid };
}

function makeDb(extra: Partial<DB> = {}): DB {
  const ds = emptyDataset({ label: 'Examens blancs', year: '2026', examType: 'MIXTE', status: 'preparation' });
  return { config: config(), rooms: [], teachers: [], datasets: { 'Examens blancs': ds }, uiState: { activeDataset: 'Examens blancs', locked: {}, isAdmin: true }, ...ds, schemaVersion: 5, ...extra } as DB;
}

function device(backend: FirestoreBackend, uid: string, initial: DB, name: string) {
  const s = { db: initial, base: null as SyncBase | null, status: null as SyncStatus | null };
  const engine = new SyncEngine(backend, {
    getDb: () => s.db, setDb: f => { s.db = f(s.db); },
    loadBase: () => s.base, saveBase: b => { s.base = b; },
    isOnline: () => true, onStatus: st => { s.status = st; },
  }, uid, name);
  return { s, engine };
}

const wait = async (cond: () => boolean, ms = 8000) => {
  const t = Date.now();
  while (!cond()) { if (Date.now() - t > ms) throw new Error('délai dépassé'); await new Promise(r => setTimeout(r, 50)); }
};

describe.skipIf(!host || !authHost)('Synchronisation Firestore (émulateur)', () => {
  it('Windows → serveur → téléphone en temps réel, gros volume découpé en morceaux', async () => {
    const pcAcc = await account('pc');
    const backendPc = new FirestoreBackend(fs, pcAcc.db, pcAcc.uid);
    // ~1 000 élèves avec des notes : la session dépasse 300 000 caractères → plusieurs morceaux
    const students = Array.from({ length: 1000 }, (_, i) => student('3A', { grades: Object.fromEntries(Array.from({ length: 30 }, (_, j) => [`m${j}`, i % 20])) as any }));
    const pc = device(backendPc, pcAcc.uid, makeDb({ rooms: [room('S1', 30)], students }), 'windows');
    await pc.engine.now();
    expect(pc.s.status?.phase).toBe('a-jour');
    const heads = await backendPc.listHeads();
    expect(heads.find(h => h.id.startsWith('session~'))!.n).toBeGreaterThan(1);

    // Téléphone : même compte, appareil vierge, écoute temps réel
    const phone = device(new FirestoreBackend(fs, pcAcc.db, pcAcc.uid), pcAcc.uid, makeDb(), 'web');
    phone.engine.start();
    await phone.engine.now();
    expect(phone.s.db.students).toHaveLength(1000);
    expect(phone.s.db.rooms[0].nom).toBe('S1');

    pc.s.db = { ...pc.s.db, rooms: [...pc.s.db.rooms, room('S2', 24)] };
    await pc.engine.now();
    await wait(() => phone.s.db.rooms.length === 2);
    phone.engine.stop();
  }, 30000);

  it('écriture refusée si la version du serveur a changé (pas d\'écrasement)', async () => {
    const acc = await account('concur');
    const b = new FirestoreBackend(fs, acc.db, acc.uid);
    expect(await b.write('salles', 0, '[]', 'h1', 'a')).toEqual({ ok: true, rev: 1 });
    const stale = await b.write('salles', 0, '[1]', 'h2', 'b');
    expect(stale.ok).toBe(false);
    expect(!stale.ok && stale.head?.rev).toBe(1);
    expect(await b.write('salles', 1, null, 'supprime', 'a')).toEqual({ ok: true, rev: 2 });
    const [head] = await b.listHeads();
    expect(head.deleted).toBe(true);
    expect(await b.read(head)).toBeNull();
  });

  it('règles : un autre compte ne peut ni lire ni écrire l\'espace de l\'établissement', async () => {
    const owner = await account('owner');
    await new FirestoreBackend(fs, owner.db, owner.uid).write('salles', 0, '[]', 'h', 'a');
    const intruder = await account('intrus');
    const spy = new FirestoreBackend(fs, intruder.db, owner.uid);
    await expect(spy.listHeads()).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(spy.write('salles', 1, '[9]', 'x', 'z')).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
