import React, { useEffect, useState } from 'react';
import { FolderOpen, FolderCheck, FolderX, RefreshCw } from 'lucide-react';
import { FolderState, chooseExamFolder, forgetExamFolder, onFolderState, reconnectExamFolder } from '../../lib/examFolder';

function useFolderState(): FolderState {
  const [s, setS] = useState<FolderState>({ status: 'none' });
  useEffect(() => onFolderState(setS), []);
  return s;
}

const DISMISS_KEY = 'exam-folder-banner-dismissed';

export function ExamFolderBanner() {
  const s = useFolderState();
  const [dismissed, setDismissed] = useState(() => { try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } });
  if (s.status === 'needs-permission') {
    return (
      <div role="alert" className="mb-4 p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-sm flex flex-wrap items-center gap-3 no-print">
        <FolderX size={18} />
        <span className="flex-1">Le dossier <strong>{s.name || 'sélectionné'}</strong> est mémorisé, mais le navigateur demande de confirmer l'accès.</span>
        <button onClick={() => void reconnectExamFolder()} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"><RefreshCw size={14} />Autoriser l'accès</button>
      </div>
    );
  }
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  if (s.status === 'none' && !dismissed && !touch) {
    return (
      <div className="mb-4 p-3 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-900 text-sm flex flex-wrap items-center gap-3 no-print">
        <FolderOpen size={18} />
        <span className="flex-1">Choisissez votre dossier de destination dans « Établissement & documents » : les PDF et sauvegardes seront enregistrés dans les sous-dossiers déjà présents. Aucun dossier ne sera créé.</span>
        <button onClick={() => void chooseExamFolder()} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold hover:bg-indigo-700">Choisir le dossier</button>
        <button onClick={() => { setDismissed(true); try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* */ } }} className="text-indigo-700 hover:underline">Plus tard</button>
      </div>
    );
  }
  return null;
}

export function ExamFolderPanel() {
  const s = useFolderState();
  return (
    <section aria-label="Dossier de destination" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {s.status === 'ready' ? <FolderCheck size={20} className="text-emerald-600" /> : <FolderOpen size={20} className="text-slate-500" />}
        <div className="flex-1 min-w-[14rem]">
          <p className="font-bold text-slate-800">Dossier de destination : {s.status === 'ready' ? <span className="text-emerald-700">{s.name} (connecté)</span>
            : s.status === 'needs-permission' ? <span className="text-amber-700">{s.name} (accès à autoriser)</span>
            : s.status === 'unsupported' ? <span className="text-slate-500">non disponible dans ce navigateur</span>
            : <span className="text-slate-500">non choisi</span>}</p>
          {s.status === 'ready' && <p className="text-xs text-slate-500">PDF et sauvegardes rangés dans les dossiers déjà présents. La sauvegarde automatique utilise « sauvegardes ». {s.lastBackup ? `Dernière sauvegarde : ${s.lastBackup}.` : ''}{s.lastFile ? ` Dernier fichier : ${s.lastFile}` : ''}</p>}
          {s.status === 'unsupported' && <p className="text-xs text-slate-500">Chrome ou Edge permet l'enregistrement direct. Avec un navigateur non compatible, les fichiers sont téléchargés.</p>}
        </div>
        {s.status === 'needs-permission' && <button onClick={() => void reconnectExamFolder()} className="px-3 py-2 rounded-xl bg-amber-600 text-white font-bold">Autoriser l'accès</button>}
        {s.status !== 'unsupported' && <button onClick={() => void chooseExamFolder()} className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700">{s.status === 'none' ? 'Choisir un dossier' : 'Changer de dossier'}</button>}
        {(s.status === 'ready' || s.status === 'needs-permission') && <button onClick={() => { if (confirm('Déconnecter ce dossier ? Les fichiers déjà enregistrés seront conservés.')) void forgetExamFolder(); }} className="px-3 py-2 rounded-xl text-slate-500 hover:bg-slate-100">Déconnecter</button>}
      </div>
      {s.error && <p role="alert" className="mt-2 text-xs text-rose-700">{s.error}</p>}
      {s.error && <p className="mt-2 text-xs text-rose-700">{s.error}</p>}
      <p className="mt-2 text-xs text-slate-500">Les sous-dossiers existants (Convocationeleves, convocationsprofs, documents, imports, plannings, resultats et sauvegardes) sont utilisés tels quels : aucun dossier n'est créé, renommé ou déplacé. Les fichiers de même nom sont remplacés par leur nouvelle version. Si un fichier porte déjà le même nom, il est remplacé par sa nouvelle version.</p>
    </section>
  );
}
