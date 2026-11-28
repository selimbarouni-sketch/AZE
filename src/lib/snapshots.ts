/**
 * Stockage des versions (instantanés) dans IndexedDB : plus volumineux que localStorage
 * et séparé de l'état courant. Repli en mémoire si IndexedDB est indisponible.
 */
import type { Snapshot } from '../domain/versions';

const DB_NAME = 'OrgaExam_Versions';
const STORE = 'snapshots';
const memory: Snapshot[] = [];

function open(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('dataset', 'dataset');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSnapshot(s: Snapshot): Promise<void> {
  const db = await open();
  if (!db) { memory.push(s); return; }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(s);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listSnapshots(dataset: string): Promise<Snapshot[]> {
  const db = await open();
  if (!db) return memory.filter(m => m.dataset === dataset);
  return new Promise(resolve => {
    const req = db.transaction(STORE).objectStore(STORE).index('dataset').getAll(dataset);
    req.onsuccess = () => resolve((req.result as Snapshot[]).sort((a, b) => b.at.localeCompare(a.at)));
    req.onerror = () => resolve([]);
  });
}

export async function deleteSnapshot(id: string): Promise<void> {
  const db = await open();
  if (!db) { const i = memory.findIndex(m => m.id === id); if (i >= 0) memory.splice(i, 1); return; }
  await new Promise<void>(resolve => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export function makeSnapshot(dataset: string, by: string, label: string, data: Snapshot['data'], validated = false): Snapshot {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(), by, label, dataset, validated,
    data: JSON.parse(JSON.stringify(data)),
  };
}

/** Supprime toutes les versions enregistrées d'une session (suppression de la session). */
export async function deleteSnapshotsOf(dataset: string): Promise<number> {
  const list = await listSnapshots(dataset);
  for (const s of list) await deleteSnapshot(s.id);
  for (let i = memory.length - 1; i >= 0; i--) if (memory[i].dataset === dataset) memory.splice(i, 1);
  return list.length;
}
