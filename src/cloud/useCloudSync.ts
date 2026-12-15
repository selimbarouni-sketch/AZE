/** Branche le moteur de synchronisation sur l'état de l'application (mode en ligne uniquement). */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { DB } from '../types';
import type { AuthProvider, AppUser } from '../auth/types';
import { SyncEngine, type SyncBase, type SyncStatus } from './engine';

const BASE_KEY = 'OrgaExamCollege_Sync_v1';

export interface CloudSync {
  enabled: boolean;
  status: SyncStatus;
  now(): void;
  keepLocal(id: string): Promise<void>;
  takeRemote(id: string): Promise<void>;
}

export function useCloudSync(auth: AuthProvider, user: AppUser, db: DB, setDb: Dispatch<SetStateAction<DB>>): CloudSync {
  const [status, setStatus] = useState<SyncStatus>({ phase: 'inactive', pending: 0, conflicts: [] });
  const dbRef = useRef(db);
  dbRef.current = db;
  const engineRef = useRef<SyncEngine | null>(null);
  const enabled = auth.mode === 'firebase';

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let engine: SyncEngine | null = null;
    void (async () => {
      const { FirestoreBackend } = await import('./firestoreBackend');
      if (cancelled) return;
      const { fs, db: firestore } = (auth as unknown as { firestore(): { fs: typeof import('firebase/firestore'); db: import('firebase/firestore').Firestore } }).firestore();
      engine = new SyncEngine(new FirestoreBackend(fs, firestore, user.uid), {
        getDb: () => dbRef.current,
        setDb: f => {
          const before = dbRef.current;
          const next = f(before);
          dbRef.current = next;
          setDb(prev => (prev === before ? next : f(prev)));
        },
        loadBase: () => { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null') as SyncBase | null; } catch { return null; } },
        saveBase: b => { try { localStorage.setItem(BASE_KEY, JSON.stringify(b)); } catch { /* quota : la synchro reprendra par comparaison */ } },
        isOnline: () => navigator.onLine,
        onStatus: s => { if (!cancelled) setStatus(s); },
      }, user.uid, /Windows NT/.test(navigator.userAgent) ? 'site (ordinateur)' : /Android|iPhone|iPad/.test(navigator.userAgent) ? 'téléphone' : 'site');
      engineRef.current = engine;
      engine.start();
    })();
    const online = () => engine?.now();
    const visible = () => { if (document.visibilityState === 'visible') engine?.now(); };
    window.addEventListener('online', online);
    window.addEventListener('offline', online);
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelled = true;
      window.removeEventListener('online', online);
      window.removeEventListener('offline', online);
      document.removeEventListener('visibilitychange', visible);
      engine?.stop();
      engineRef.current = null;
    };
  }, [enabled, auth, user.uid]);

  // Chaque modification locale est envoyée après un court délai (regroupement des saisies).
  useEffect(() => { engineRef.current?.localChanged(); }, [db]);

  return {
    enabled, status,
    now: () => { void engineRef.current?.now(); },
    keepLocal: id => engineRef.current?.keepLocal(id) ?? Promise.resolve(),
    takeRemote: id => engineRef.current?.takeRemote(id) ?? Promise.resolve(),
  };
}
