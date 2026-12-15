/**
 * Stockage Firestore des parties du projet (un espace par compte) :
 *   etablissements/{uid}/parties/{partie}                 → { rev, hash, n, deleted, updatedAt, device }
 *   etablissements/{uid}/parties/{partie}/morceaux/{rev}_{i} → { d: texte JSON (≤ 900 Ko) }
 * Les morceaux portent la révision dans leur nom : une lecture ne mélange jamais deux versions.
 * Seul le propriétaire du compte peut lire et écrire son espace (firestore.rules).
 */
import type { Firestore } from 'firebase/firestore';
import type { CloudBackend, PartHead, WriteResult } from './engine';
import { chunkText } from './parts';

type FS = typeof import('firebase/firestore');

export class FirestoreBackend implements CloudBackend {
  constructor(private fs: FS, private db: Firestore, private uid: string) {}

  private parts() { return this.fs.collection(this.db, 'etablissements', this.uid, 'parties'); }
  private head(id: string) { return this.fs.doc(this.db, 'etablissements', this.uid, 'parties', id); }
  private chunk(id: string, rev: number, i: number) { return this.fs.doc(this.db, 'etablissements', this.uid, 'parties', id, 'morceaux', `${rev}_${i}`); }

  private static toHead(id: string, d: Record<string, unknown> | undefined): PartHead | null {
    if (!d) return null;
    const ts = d.updatedAt as { toDate?: () => Date } | string | undefined;
    return {
      id, rev: Number(d.rev) || 0, hash: String(d.hash || ''), n: Number(d.n) || 0, deleted: !!d.deleted,
      device: d.device ? String(d.device) : undefined,
      updatedAt: typeof ts === 'string' ? ts : ts?.toDate?.().toISOString(),
    };
  }

  async listHeads() {
    const snap = await this.fs.getDocs(this.parts());
    return snap.docs.map(d => FirestoreBackend.toHead(d.id, d.data())!).filter(Boolean);
  }

  async read(head: PartHead) {
    if (head.deleted) return null;
    const docs = await Promise.all(Array.from({ length: head.n || 0 }, (_, i) => this.fs.getDoc(this.chunk(head.id, head.rev, i))));
    if (docs.some(d => !d.exists())) return null;
    return docs.map(d => String(d.data()!.d)).join('');
  }

  async write(id: string, baseRev: number, json: string | null, hash: string, device: string): Promise<WriteResult> {
    const chunks = json == null ? [] : chunkText(json);
    return this.fs.runTransaction(this.db, async tx => {
      const cur = await tx.get(this.head(id));
      const curHead = cur.exists() ? FirestoreBackend.toHead(id, cur.data()) : null;
      if ((curHead?.rev || 0) !== baseRev) return { ok: false, head: curHead } as WriteResult;
      const rev = baseRev + 1;
      chunks.forEach((d, i) => tx.set(this.chunk(id, rev, i), { d }));
      for (let i = 0; i < (curHead?.n || 0); i++) tx.delete(this.chunk(id, curHead!.rev, i));
      tx.set(this.head(id), { rev, hash, n: chunks.length, deleted: json == null, device, updatedAt: this.fs.serverTimestamp() });
      return { ok: true, rev } as WriteResult;
    });
  }

  watch(onHeads: (heads: PartHead[]) => void, onError: (e: unknown) => void) {
    return this.fs.onSnapshot(this.parts(), snap => {
      const changed = snap.docChanges().filter(c => c.type !== 'removed').map(c => FirestoreBackend.toHead(c.doc.id, c.doc.data())!);
      if (changed.length) onHeads(changed);
    }, onError);
  }
}
