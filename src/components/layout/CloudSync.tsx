/** Synchronisation en ligne : indicateur, détails, conflits et activation sur l'appareil. */
import React, { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { CloudSync } from '../../cloud/useCloudSync';
import { clearCloudConfig, cloudConfig, envConfig, parseFirebaseConfig, PROJET_EN_LIGNE, saveCloudConfig, storedConfig } from '../../cloud/config';

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

function look(s: CloudSync['status']) {
  switch (s.phase) {
    case 'a-jour': return { icon: CheckCircle2, text: s.pending ? 'En ligne' : 'Synchronisé', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' };
    case 'synchronisation': return { icon: RefreshCw, text: 'Synchronisation…', cls: 'border-sky-200 bg-sky-50 text-sky-800' };
    case 'hors-ligne': return { icon: CloudOff, text: s.pending ? `Hors ligne · ${s.pending} modif. en attente` : 'Hors ligne', cls: 'border-slate-300 bg-white text-slate-700' };
    case 'conflit': return { icon: AlertTriangle, text: `${s.conflicts.length} conflit(s) à régler`, cls: 'border-amber-300 bg-amber-50 text-amber-900' };
    case 'erreur': return { icon: AlertTriangle, text: 'Erreur de synchronisation', cls: 'border-rose-300 bg-rose-50 text-rose-800' };
    default: return { icon: Cloud, text: 'Connexion au serveur…', cls: 'border-slate-200 bg-white text-slate-600' };
  }
}

/** Pastille d'état (en-tête) ; un clic ouvre le détail. S'ouvre seule en cas de conflit. */
export function CloudSyncChip({ sync, compact }: { sync: CloudSync; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const n = sync.status.conflicts.length;
  useEffect(() => { if (n) setOpen(true); }, [n]);
  if (!sync.enabled) return null;
  const l = look(sync.status);
  const Icon = l.icon;
  return (
    <>
      <button onClick={() => setOpen(true)} title="Synchronisation en ligne" aria-label={`Synchronisation en ligne : ${l.text}`}
        className={`no-print inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${l.cls}`}>
        <Icon size={14} className={sync.status.phase === 'synchronisation' ? 'animate-spin' : ''} />
        {compact ? null : l.text}
      </button>
      {open && <CloudSyncDialog sync={sync} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CloudSyncDialog({ sync, onClose }: { sync: CloudSync; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const s = sync.status;
  const act = async (id: string, f: (id: string) => Promise<void>) => { setBusy(id); try { await f(id); } finally { setBusy(null); } };
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4 no-print" role="dialog" aria-modal="true" aria-label="Synchronisation en ligne">
      <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold flex items-center gap-2"><Cloud size={20} className="text-indigo-600" />Synchronisation en ligne</h2>
          <button onClick={onClose} aria-label="Fermer" className="p-1 rounded hover:bg-slate-100"><X size={18} /></button>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-slate-500">État</dt><dd className="font-semibold">{look(s).text}</dd>
          <dt className="text-slate-500">Dernière synchronisation</dt><dd>{fmt(s.lastSync)}</dd>
          <dt className="text-slate-500">Modifications en attente</dt><dd>{s.pending}</dd>
          <dt className="text-slate-500">Projet en ligne</dt><dd className="truncate">{cloudConfig()?.projectId}</dd>
        </dl>
        {s.error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{s.error}</p>}
        <p className="text-xs text-slate-500">Les données sont enregistrées sur cet appareil et envoyées au serveur dès que la connexion le permet.
          L'application Windows, le site et le téléphone connectés au même compte voient les mêmes données.</p>
        {s.conflicts.length > 0 && (
          <div className="space-y-3">
            <h3 className="font-bold text-amber-900 flex items-center gap-2"><AlertTriangle size={16} />Modifié des deux côtés</h3>
            <p className="text-sm text-slate-600">Ces données ont été modifiées sur cet appareil <strong>et</strong> sur un autre appareil depuis la dernière synchronisation. Choisissez la version à garder ; l'autre sera remplacée.</p>
            {s.conflicts.map(c => (
              <div key={c.id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                <div className="font-semibold text-sm">{c.label}</div>
                <div className="text-xs text-slate-600">Version du serveur : {c.remote ? `${c.remote.deleted ? 'supprimée' : 'modifiée'}${c.remoteDevice ? ` depuis « ${c.remoteDevice} »` : ''}${c.remote.updatedAt ? `, le ${fmt(c.remote.updatedAt)}` : ''}` : 'absente'}</div>
                <div className="flex flex-wrap gap-2">
                  <button disabled={!!busy} onClick={() => act(c.id, sync.keepLocal)} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-bold disabled:opacity-50">Garder la version de cet appareil</button>
                  <button disabled={!!busy} onClick={() => act(c.id, sync.takeRemote)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold disabled:opacity-50">Prendre la version du serveur</button>
                </div>
              </div>
            ))}
            <p className="text-xs text-slate-500">Conseil : avant de choisir, « Sauvegarder Projet » garde une copie complète de cet appareil.</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button onClick={sync.now} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold"><RefreshCw size={16} />Synchroniser maintenant</button>
          {storedConfig() && !envConfig() && (
            <button onClick={() => { if (confirm('Revenir au mode local sur cet appareil ? Les données restent sur cet appareil et sur le serveur.')) { clearCloudConfig(); location.reload(); } }}
              className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-bold">Désactiver sur cet appareil</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Activation sur cet appareil : coller la configuration web du projet Firebase. */
export function CloudSetupForm({ onCancel }: { onCancel?: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = () => {
    try { saveCloudConfig(parseFirebaseConfig(text)); location.reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Collez la configuration « firebaseConfig » de votre projet Firebase (console Firebase &gt; Paramètres du projet &gt; Vos applications). Ces valeurs sont publiques ; vos données restent protégées par votre mot de passe.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={7} aria-label="Configuration Firebase"
        placeholder={'const firebaseConfig = {\n  apiKey: "…",\n  authDomain: "….firebaseapp.com",\n  projectId: "…",\n  …\n};'}
        className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs" />
      {err && <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button onClick={save} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold">Activer la synchronisation</button>
        {onCancel && <button onClick={onCancel} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-bold">Annuler</button>}
      </div>
      <p className="text-xs text-slate-500">Après activation, connectez-vous avec le compte créé dans la console Firebase (Authentication). Si cet appareil contient déjà des données, elles seront envoyées au serveur ; en cas de différence avec le serveur, l'application vous demandera quelle version garder.</p>
    </div>
  );
}

/** Panneau (mode local) : explique et propose l'activation. */
export function CloudSetupPanel() {
  const [open, setOpen] = useState(false);
  if (cloudConfig() || PROJET_EN_LIGNE) return null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <h3 className="font-bold flex items-center gap-2"><Cloud size={18} className="text-indigo-600" />Synchronisation en ligne</h3>
      <p className="text-sm text-slate-600">Travaillez avec les mêmes données sur l'application Windows, ce site et votre téléphone. Désactivée : les données restent sur ce poste.</p>
      {open ? <CloudSetupForm onCancel={() => setOpen(false)} /> : <button onClick={() => setOpen(true)} className="px-4 py-2 rounded-xl border border-indigo-300 text-indigo-700 text-sm font-bold">Activer…</button>}
    </div>
  );
}
