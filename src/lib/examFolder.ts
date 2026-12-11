/**
 * Dossier « examen » sur le poste (ex. C:\examen) : chaque fichier généré est rangé
 * automatiquement dans son sous-dossier, et les données sont sauvegardées en continu
 * dans « Sauvegardes ».
 *
 * Utilise l'API d'accès aux fichiers du navigateur (Chrome, Edge). Le navigateur ne laisse
 * pas une page web écrire où elle veut : l'utilisateur choisit le dossier une fois, le
 * navigateur le mémorise. Sans dossier choisi (ou avec Firefox / Safari), les fichiers
 * sont téléchargés comme avant.
 */
import { jsPDF } from 'jspdf';
import { stampSignature } from './signature';

/** Sous-dossiers créés automatiquement dans le dossier « examen ». */
export const SUBFOLDERS = {
  convocProfs: 'ConvocationsProfs',
  convocEleves: 'ConvocationsEleves',
  documents: 'Documents',
  plannings: 'Plannings',
  resultats: 'Resultats',
  imports: 'Imports',
  sauvegardes: 'Sauvegardes',
} as const;
export type Subfolder = typeof SUBFOLDERS[keyof typeof SUBFOLDERS];

const ROOT_NAME = 'examen';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Sous-dossier d'un fichier d'après son nom. */
export function folderFor(filename: string): Subfolder {
  const n = plain(filename);
  if (n.endsWith('.json') || n.includes('sauvegarde')) return SUBFOLDERS.sauvegardes;
  if (n.includes('convoc')) {
    if (/prof|surveill|jury|enseign|examinat/.test(n)) return SUBFOLDERS.convocProfs;
    return SUBFOLDERS.convocEleves;
  }
  if (/import|modele_/.test(n)) return SUBFOLDERS.imports;
  if (/releve|resultat|note|pochettes_divisionnelles|simul/.test(n)) return SUBFOLDERS.resultats;
  if (/planning|surveillance|synthese_heures|recap_journalier|recapitulatif_des_heures|heures/.test(n)) return SUBFOLDERS.plannings;
  return SUBFOLDERS.documents;
}

// --- Mémorisation du dossier choisi (IndexedDB : les autorisations de dossier y sont conservables)

const DB_NAME = 'exam-folder';
const STORE = 'handles';
const KEY = 'root';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}
async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    if (value === undefined) tx.objectStore(STORE).delete(key); else tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- État

export type FolderStatus = 'unsupported' | 'none' | 'needs-permission' | 'ready';
export interface FolderState { status: FolderStatus; name?: string; lastBackup?: string; lastFile?: string; error?: string }

let root: FileSystemDirectoryHandle | null = null;
let state: FolderState = { status: 'none' };
const listeners = new Set<(s: FolderState) => void>();
const setState = (patch: Partial<FolderState>) => { state = { ...state, ...patch }; listeners.forEach(l => l(state)); };

export const getFolderState = () => state;
export function onFolderState(l: (s: FolderState) => void): () => void { listeners.add(l); l(state); return () => { listeners.delete(l); }; }

export const isSupported = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

type PermHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
};
const perm = async (h: PermHandle, ask: boolean): Promise<PermissionState> => {
  const fn = ask ? h.requestPermission : h.queryPermission;
  return fn ? fn.call(h, { mode: 'readwrite' }) : 'granted';
};

async function createSubfolders(dir: FileSystemDirectoryHandle) {
  for (const name of Object.values(SUBFOLDERS)) await dir.getDirectoryHandle(name, { create: true });
}

/** Au démarrage : retrouve le dossier mémorisé (l'autorisation peut devoir être redonnée d'un clic). */
export async function initExamFolder(): Promise<FolderState> {
  if (!isSupported()) { setState({ status: 'unsupported' }); return state; }
  try {
    const h = await idbGet<FileSystemDirectoryHandle>(KEY);
    if (!h) { setState({ status: 'none' }); return state; }
    root = h;
    const p = await perm(h as PermHandle, false);
    setState({ status: p === 'granted' ? 'ready' : 'needs-permission', name: h.name, error: undefined });
    if (p === 'granted') await createSubfolders(h).catch(() => undefined);
  } catch (e) {
    setState({ status: 'none', error: (e as Error).message });
  }
  return state;
}

/**
 * Choix du dossier (clic de l'utilisateur obligatoire). Si le dossier choisi ne s'appelle pas
 * « examen », un dossier « examen » est créé dedans. Les sous-dossiers sont créés aussitôt.
 */
export async function chooseExamFolder(): Promise<FolderState> {
  if (!isSupported()) { setState({ status: 'unsupported' }); return state; }
  try {
    const picked: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({ id: 'examen', mode: 'readwrite' });
    const dir = picked.name.toLowerCase() === ROOT_NAME ? picked : await picked.getDirectoryHandle(ROOT_NAME, { create: true });
    await createSubfolders(dir);
    root = dir;
    await idbSet(KEY, dir);
    setState({ status: 'ready', name: picked.name.toLowerCase() === ROOT_NAME ? dir.name : [picked.name, dir.name].filter(Boolean).join("\\"), error: undefined });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') setState({ error: (e as Error).message });
  }
  return state;
}

/** Redonne l'autorisation d'écrire dans le dossier mémorisé (clic de l'utilisateur obligatoire). */
export async function reconnectExamFolder(): Promise<FolderState> {
  if (!root) return chooseExamFolder();
  try {
    const p = await perm(root as PermHandle, true);
    if (p === 'granted') { await createSubfolders(root); setState({ status: 'ready', error: undefined }); }
    else setState({ status: 'needs-permission' });
  } catch (e) {
    setState({ error: (e as Error).message });
  }
  return state;
}

export async function forgetExamFolder(): Promise<void> {
  root = null;
  await idbSet(KEY, undefined).catch(() => undefined);
  setState({ status: isSupported() ? 'none' : 'unsupported', name: undefined, lastBackup: undefined, lastFile: undefined });
}

/** Caractères interdits dans un nom de fichier Windows. */
const safeName = (n: string) => n.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_').trim() || 'fichier';

async function writeTo(sub: Subfolder, filename: string, data: Blob): Promise<boolean> {
  if (!root || state.status !== 'ready') return false;
  try {
    const dir = await root.getDirectoryHandle(sub, { create: true });
    const file = await dir.getFileHandle(safeName(filename), { create: true });
    const w = await (file as any).createWritable();
    await w.write(data);
    await w.close();
    return true;
  } catch (e) {
    // Autorisation retirée, dossier supprimé ou déplacé : retour au téléchargement
    const p = await perm(root as PermHandle, false).catch(() => 'denied' as PermissionState);
    setState({ status: p === 'granted' ? 'ready' : 'needs-permission', error: `Écriture impossible dans ${sub}\\${filename} : ${(e as Error).message}` });
    return false;
  }
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Enregistre un fichier : dans son sous-dossier du dossier « examen » s'il est connecté,
 * sinon téléchargement classique. Rend le chemin écrit (ou null si téléchargé).
 */
export async function saveFile(blob: Blob, filename: string, sub: Subfolder = folderFor(filename)): Promise<string | null> {
  if (await writeTo(sub, filename, blob)) {
    const path = `${sub}\\${safeName(filename)}`;
    setState({ lastFile: path, error: undefined });
    return path;
  }
  download(blob, filename);
  return null;
}

// --- Sauvegarde automatique des données

const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Écrit les données dans « Sauvegardes » : « sauvegarde-auto.json » (toujours la dernière
 * version) et une copie du jour « AAAA-MM-JJ - Sauvegarde automatique.json » (un fichier par
 * jour, pour pouvoir revenir en arrière). Sans dossier connecté, ne fait rien.
 */
export async function autoBackup(data: unknown): Promise<boolean> {
  if (state.status !== 'ready') return false;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const ok = await writeTo(SUBFOLDERS.sauvegardes, 'sauvegarde-auto.json', blob)
    && await writeTo(SUBFOLDERS.sauvegardes, `${stamp()} - Sauvegarde automatique.json`, blob);
  if (ok) setState({ lastBackup: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) });
  return ok;
}

// --- Branchement des générateurs existants (PDF jsPDF) sans modifier chaque écran

let installed = false;
/**
 * `doc.save(nom)` de jsPDF passe désormais par `saveFile` : chaque PDF généré par l'application
 * est rangé dans son sous-dossier (ou téléchargé si aucun dossier n'est connecté).
 */
export function installPdfRouting() {
  if (installed) return;
  installed = true;
  // jsPDF applique ses « plugins » (jsPDF.API) par-dessus ses méthodes internes à chaque création de document
  (jsPDF as any).API.save = function (this: any, filename?: string, options?: { returnPromise?: boolean }) {
    const name = filename || 'generated.pdf';
    try { stampSignature(this, name); } catch { /* signature illisible : document enregistré sans */ }
    const done = saveFile(this.output('blob'), name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`);
    if (options?.returnPromise) return done;
    return this;
  };
}
