/**
 * Dossier « examen » sur le poste (ex. C:\examen) : chaque fichier généré est rangé
 * dans les sous-dossiers déjà présents, et les données sont sauvegardées dans « sauvegardes ».
 * Aucun dossier n'est créé, renommé ou déplacé par l'application.
 *
 * Utilise l'API d'accès aux fichiers du navigateur (Chrome, Edge). Le navigateur ne laisse
 * pas une page web écrire où elle veut : l'utilisateur choisit le dossier une fois, le
 * navigateur le mémorise. Sans dossier choisi (ou avec Firefox / Safari), les fichiers
 * sont téléchargés comme avant.
 */
import { jsPDF } from 'jspdf';
import { stampSignature } from './signature';

/** Noms des sous-dossiers historiques déjà présents dans le dossier choisi. */
export const SUBFOLDERS = {
  convocProfs: 'convocationsprofs',
  convocEleves: 'Convocationeleves',
  documents: 'documents',
  plannings: 'plannings',
  resultats: 'resultats',
  imports: 'imports',
  sauvegardes: 'sauvegardes',
} as const;
export type Subfolder = typeof SUBFOLDERS[keyof typeof SUBFOLDERS];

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


/** Au démarrage : retrouve le dossier mémorisé (l'autorisation peut devoir être redonnée d'un clic). */
export async function initExamFolder(): Promise<FolderState> {
  if (!isSupported()) { setState({ status: 'unsupported' }); return state; }
  try {
    const h = await idbGet<FileSystemDirectoryHandle>(KEY);
    if (!h) { setState({ status: 'none' }); return state; }
    root = h;
    const p = await perm(h as PermHandle, false);
    setState({ status: p === 'granted' ? 'ready' : 'needs-permission', name: h.name, error: undefined });
  } catch (e) {
    setState({ status: 'none', error: (e as Error).message });
  }
  return state;
}

/**
 * Choix du dossier de destination (clic utilisateur obligatoire). Le dossier sélectionné
 * est utilisé comme racine ; seuls les sous-dossiers déjà existants seront utilisés.
 */
export async function chooseExamFolder(): Promise<FolderState> {
  if (!isSupported()) { setState({ status: 'unsupported' }); return state; }
  try {
    const picked: FileSystemDirectoryHandle = await (window as any).showDirectoryPicker({ id: 'examen', mode: 'readwrite' });
    root = picked;
    await idbSet(KEY, picked);
    setState({ status: 'ready', name: picked.name, error: undefined });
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
    if (p === 'granted') setState({ status: 'ready', error: undefined });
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
    const directory = await root.getDirectoryHandle(sub);
    const file = await directory.getFileHandle(safeName(filename), { create: true });
    const w = await (file as any).createWritable();
    await w.write(data);
    await w.close();
    return true;
  } catch (e) {
    // Autorisation retirée, dossier supprimé ou déplacé : retour au téléchargement
    const p = await perm(root as PermHandle, false).catch(() => 'denied' as PermissionState);
    setState({ status: p === 'granted' ? 'ready' : 'needs-permission', error: `Écriture impossible pour ${filename} : ${(e as Error).message}` });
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
 * Enregistre dans le sous-dossier historique correspondant, sous la racine choisie ; sinon téléchargement classique.
 */
export async function saveFile(blob: Blob, filename: string, sub: Subfolder = folderFor(filename)): Promise<string | null> {
  if (await writeTo(sub, filename, blob)) {
    const path = `${sub}/${safeName(filename)}`;
    setState({ lastFile: path, error: undefined });
    return path;
  }
  download(blob, filename);
  return null;
}

// --- Sauvegarde automatique des données

const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Écrit exclusivement dans le dossier « sauvegardes » déjà existant. Sans dossier connecté ou dossier présent, ne crée rien.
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
 * `doc.save(nom)` passe par `saveFile` : chaque PDF est enregistré dans le dossier choisi.
 */
export function installPdfRouting() {
  if (installed) return;
  installed = true;
  // jsPDF applique ses « plugins » (jsPDF.API) par-dessus ses méthodes internes à chaque création de document
  (jsPDF as any).API.save = function (this: any, filename?: string, options?: { returnPromise?: boolean }) {
    const name = filename || 'generated.pdf';
    const pdfName = name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`;
    try { stampSignature(this, pdfName); } catch { /* signature illisible : document enregistré sans */ }
    const blob = this.output('blob') as Blob;

    // Ouvre immédiatement l'aperçu dans un nouvel onglet pendant le clic utilisateur.
    // Sur mobile, le lecteur PDF natif du navigateur permet de zoomer et de partager le document.
    let previewOpened = false;
    try {
      const previewUrl = URL.createObjectURL(blob);
      const preview = window.open(previewUrl, '_blank', 'noopener,noreferrer');
      previewOpened = !!preview;
      window.setTimeout(() => URL.revokeObjectURL(previewUrl), 10 * 60 * 1000);
    } catch { /* certains navigateurs bloquent les fenêtres secondaires */ }

    // Conserve en parallèle l'enregistrement dans le dossier choisi ou le téléchargement classique.
    const done = saveFile(blob, pdfName);
    if (options?.returnPromise) return done.then(path => ({ path, previewOpened }));
    return this;
  };
}
