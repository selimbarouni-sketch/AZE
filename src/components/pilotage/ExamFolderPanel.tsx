import React, { useEffect, useState } from 'react';
import { FolderOpen, FolderCheck, FolderX, RefreshCw } from 'lucide-react';
import { FolderState, SUBFOLDERS, chooseExamFolder, forgetExamFolder, onFolderState, reconnectExamFolder } from '../../lib/examFolder';

function useFolderState(): FolderState {
  const [s, setS] = useState<FolderState>({ status: 'none' });
  useEffect(() => onFolderState(setS), []);
  return s;
}

const DISMISS_KEY = 'exam-folder-banner-dismissed';

/** Bandeau en haut des pages : autorisation à redonner, ou dossier pas encore choisi. */
export function ExamFolderBanner() {
  const s = useFolderState();
  const [dismissed, setDismissed] = useState(() => { try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } });
  if (s.status === 'needs-permission') {
    return (
      <div role="alert" className="mb-4 p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm flex flex-wrap items-center gap-3 no-print">
        <FolderX size={18} />
        <span className="flex-1">Le dossier <strong>{s.name || 'examen'}</strong> est mémorisé, mais le navigateur demande de confirmer l'accès : sans cela les fichiers sont téléchargés et la sauvegarde automatique est suspendue.</span>
        <button onClick={() => void reconnectExamFolder()} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"><RefreshCw size={14} />Autoriser l'accès</button>
      </div>
    );
  }
  // Téléphone ou tablette : pas de dossier C:\examen (les fichiers sont téléchargés)
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  if (s.status === 'none' && !dismissed && !touch) {
    return (
      <div className="mb-4 p-3 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-900 text-sm flex flex-wrap items-center gap-3 no-print">
        <FolderOpen size={18} />
        <span className="flex-1">Choisissez le dossier <strong>C:\examen</strong> : chaque fichier y sera rangé automatiquement (convocations, documents, plannings…) et les données y seront sauvegardées en continu.</span>
        <button onClick={() => void chooseExamFolder()} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700">Choisir le dossier</button>
        <button onClick={() => { setDismissed(true); try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* */ } }} className="text-indigo-700 hover:underline">Plus tard</button>
      </div>
    );
  }
  return null;
}

/** Réglage du dossier examen (pied de page). */
export function ExamFolderPanel() {
  const s = useFolderState();
  return (
    <section aria-label="Dossier examen" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm max-w-2xl">
      <div className="flex flex-wrap items-center gap-3">
        {s.status === 'ready' ? <FolderCheck size={20} className="text-emerald-600" /> : <FolderOpen size={20} className="text-slate-500" />}
        <div className="flex-1 min-w-[14rem]">
          <p className="font-bold text-slate-800">
            Dossier examen : {s.status === 'ready' ? <span className="text-emerald-700">{s.name} (connecté)</span>
              : s.status === 'needs-permission' ? <span className="text-amber-700">{s.name} (accès à autoriser)</span>
              : s.status === 'unsupported' ? <span className="text-slate-500">non disponible dans ce navigateur</span>
              : <span className="text-slate-500">non choisi</span>}
          </p>
          {s.status === 'ready' && <p className="text-xs text-slate-500">Sauvegarde automatique {s.lastBackup ? `faite à ${s.lastBackup}` : 'active (15 s après chaque modification)'}{s.lastFile ? ` · dernier fichier : ${s.lastFile}` : ''}</p>}
          {s.status === 'unsupported' && <p className="text-xs text-slate-500">Utilisez Google Chrome ou Microsoft Edge pour enregistrer directement dans C:\examen. Ici, les fichiers sont téléchargés.</p>}
        </div>
        {s.status === 'needs-permission' && <button onClick={() => void reconnectExamFolder()} className="px-3 py-2 rounded-xl bg-amber-600 text-white font-bold hover:bg-amber-700">Autoriser l'accès</button>}
        {s.status !== 'unsupported' && <button onClick={() => void chooseExamFolder()} className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50">{s.status === 'none' ? 'Choisir C:\\examen' : 'Changer de dossier'}</button>}
        {(s.status === 'ready' || s.status === 'needs-permission') && <button onClick={() => { if (confirm('Ne plus enregistrer dans ce dossier ? Les fichiers déjà enregistrés sont conservés.')) void forgetExamFolder(); }} className="px-3 py-2 rounded-xl text-slate-500 hover:bg-slate-100">Déconnecter</button>}
      </div>
      {s.error && <p role="alert" className="mt-2 text-xs text-rose-700">{s.error}</p>}
      {s.status !== 'unsupported' && (
        <p className="mt-2 text-xs text-slate-500">
          Sous-dossiers créés automatiquement : {Object.values(SUBFOLDERS).join(', ')}.
          {s.status === 'none' && ' Dans la fenêtre, sélectionnez C:\\examen (bouton « Nouveau dossier » pour le créer) ; si vous choisissez un autre dossier, un dossier « examen » est créé dedans.'}
        </p>
      )}
    </section>
  );
}
