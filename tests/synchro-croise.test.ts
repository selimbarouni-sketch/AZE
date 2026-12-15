/**
 * Essai croisé application Windows ↔ site, sur l'émulateur Firebase (phase B) :
 * le poste Windows a envoyé un projet (phase A, desktop/tests/…/SynchroEmulateurTests.cs) ;
 * le site le reçoit, ajoute une salle et un enseignant, et les envoie (relus par le poste en phase C).
 * Ignoré sans CROISE_DOSSIER.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import * as fs from 'firebase/firestore';
import { FirestoreBackend } from '../src/cloud/firestoreBackend';
import { SyncBase, SyncEngine, SyncStatus } from '../src/cloud/engine';
import { emptyDataset } from '../src/domain/store';
import type { DB } from '../src/types';
import { config, room, teacher } from './fixtures';

const dossier = process.env.CROISE_DOSSIER;

describe.skipIf(!dossier || !process.env.FIRESTORE_EMULATOR_HOST)('Essai croisé avec l\'application Windows', () => {
  it('le site reçoit le projet du poste Windows puis envoie ses modifications', async () => {
    const attendu = JSON.parse(readFileSync(`${dossier}/attendu.json`, 'utf8'));
    const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-examenvh' }, 'croise');
    const auth = getAuth(app);
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
    const store = fs.getFirestore(app);
    const [h, p] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    fs.connectFirestoreEmulator(store, h, Number(p));
    const { user } = await signInWithEmailAndPassword(auth, 'croise@essai.test', 'Essai12345678');

    const ds = emptyDataset({ label: 'Examens blancs', year: '', examType: 'MIXTE', status: 'preparation' });
    const s = { db: { config: config(), rooms: [], teachers: [], datasets: { 'Examens blancs': ds }, uiState: { activeDataset: 'Examens blancs', locked: {}, isAdmin: true }, ...ds, schemaVersion: 5 } as DB, base: null as SyncBase | null, status: null as SyncStatus | null };
    const engine = new SyncEngine(new FirestoreBackend(fs, store, user.uid), {
      getDb: () => s.db, setDb: f => { s.db = f(s.db); }, loadBase: () => s.base, saveBase: b => { s.base = b; },
      isOnline: () => true, onStatus: st => { s.status = st; },
    }, user.uid, 'site');
    await engine.now();
    expect(s.status?.phase).toBe('a-jour');
    expect(s.db.rooms).toHaveLength(attendu.salles);
    expect(s.db.teachers).toHaveLength(attendu.enseignants);
    expect(Object.keys(s.db.datasets).sort()).toEqual([...attendu.sessions].sort());
    const eleves = Object.values(s.db.datasets).reduce((n, d) => n + (d.students || []).length, 0);
    expect(eleves).toBe(attendu.eleves);

    s.db = { ...s.db, rooms: [...s.db.rooms, room('WEB1', 22, { nom: 'Salle ajoutée sur le site' })], teachers: [...s.db.teachers, teacher('DUSITE', 'SVT')] };
    await engine.now();
    expect(s.status?.phase).toBe('a-jour');
    expect(s.status?.pending).toBe(0);
  }, 30000);
});
