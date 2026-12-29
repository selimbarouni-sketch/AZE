import React, { useEffect, useMemo, useState } from 'react';
import { History as HistoryIcon, Save, GitCompare, RotateCcw, Trash2, Download } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, DataTable, inputCls } from './ui';
import { Snapshot, diffDatasets, Change } from '../../domain/versions';
import { can, pickDataset, withAudit } from '../../domain/store';
import { deleteSnapshot, listSnapshots, makeSnapshot, saveSnapshot } from '../../lib/snapshots';
import { exportXlsx } from '../../lib/reports';
import { AuditEntry } from '../../types';

export function History({ db, updateDb }: PageProps) {
  const role = db.uiState.currentRole;
  const dataset = db.uiState.activeDataset;
  const [snaps, setSnaps] = useState<Snapshot[]>([]);
  const [label, setLabel] = useState('');
  const [a, setA] = useState<string>('');
  const [b, setB] = useState<string>('actuel');
  const refresh = () => listSnapshots(dataset).then(setSnaps);
  useEffect(() => { refresh(); }, [dataset]);

  const resolve = (id: string) => (id === 'actuel' ? pickDataset(db) : snaps.find(s => s.id === id)?.data);
  const changes: Change[] | null = useMemo(() => {
    const A = resolve(a), B = resolve(b);
    return A && B ? diffDatasets(A, B) : null;
  }, [a, b, snaps, db]);

  const create = async () => {
    await saveSnapshot(makeSnapshot(dataset, db.uiState.currentUser || '?', label.trim() || 'Version manuelle', pickDataset(db)));
    updateDb(prev => withAudit(prev, 'Version enregistrée', label.trim() || 'Version manuelle'));
    setLabel('');
    refresh();
  };

  const restore = async (s: Snapshot) => {
    if (!confirm(`Restaurer la version « ${s.label} » du ${new Date(s.at).toLocaleString('fr-FR')} ? L'état actuel est d'abord enregistré comme version.`)) return;
    await saveSnapshot(makeSnapshot(dataset, db.uiState.currentUser || '?', 'Avant restauration', pickDataset(db)));
    updateDb(prev => withAudit({ ...prev, ...s.data, session: { ...(s.data.session || prev.session!), status: prev.session?.status || 'preparation', publishedFingerprints: prev.session?.publishedFingerprints, publishedAt: prev.session?.publishedAt } }, 'Restauration de version', s.label));
    refresh();
  };

  const audit = (db.audit || []).filter(e => e.dataset === dataset || !e.dataset);

  return (
    <Page title="Versions & journal" subtitle="Enregistrez des versions, comparez-les, restaurez-les. Chaque opération importante est tracée." icon={HistoryIcon}>
      <p className="text-xs text-slate-500">Une version automatique est créée après une minute sans modification, avec conservation des 30 dernières sauvegardes automatiques. L’archivage crée également une copie finale protégée.</p>
      <Card title="Versions de la session">
        {can(role, 'modifier') && (
          <div className="flex flex-wrap gap-2 mb-4">
            <input className={inputCls + ' max-w-sm'} placeholder="Libellé (ex. : avant changement d'horaire)" value={label} onChange={e => setLabel(e.target.value)} />
            <Button onClick={create}><Save size={16} />Enregistrer une version</Button>
          </div>
        )}
        <DataTable rows={snaps} empty="Aucune version enregistrée (une version est créée automatiquement à chaque validation et publication)."
          columns={[
            { key: 'at', label: 'Date', render: s => new Date(s.at).toLocaleString('fr-FR'), sort: s => s.at },
            { key: 'label', label: 'Libellé', render: s => <span className="font-semibold">{s.label} {s.validated && <Badge tone="good">validée</Badge>}</span> },
            { key: 'by', label: 'Auteur', render: s => s.by },
            { key: 'n', label: 'Contenu', render: s => `${s.data.students.length} élèves · ${s.data.exams.length} épreuves · ${Object.values(s.data.planning || {}).filter(Boolean).length} surveillances` },
            { key: 'act', label: '', render: s => (
              <div className="flex gap-1">
                <Button variant="ghost" onClick={() => { setA(s.id); setB('actuel'); }} title="Comparer à l'état actuel"><GitCompare size={14} /></Button>
                {can(role, 'modifier') && <Button variant="ghost" onClick={() => restore(s)} title="Restaurer"><RotateCcw size={14} /></Button>}
                {can(role, 'parametres') && !s.validated && <Button variant="ghost" onClick={async () => { if (confirm('Supprimer cette version ?')) { await deleteSnapshot(s.id); refresh(); } }} title="Supprimer"><Trash2 size={14} /></Button>}
              </div>
            ) },
          ]} />
      </Card>

      <Card title="Comparer deux versions">
        <div className="flex flex-wrap gap-2 mb-4 items-center">
          <select aria-label="Version de référence" className={inputCls + ' w-auto'} value={a} onChange={e => setA(e.target.value)}>
            <option value="">Choisir…</option>
            {snaps.map(s => <option key={s.id} value={s.id}>{new Date(s.at).toLocaleString('fr-FR')} – {s.label}</option>)}
          </select>
          <span>→</span>
          <select aria-label="Version comparée" className={inputCls + ' w-auto'} value={b} onChange={e => setB(e.target.value)}>
            <option value="actuel">État actuel</option>
            {snaps.map(s => <option key={s.id} value={s.id}>{new Date(s.at).toLocaleString('fr-FR')} – {s.label}</option>)}
          </select>
        </div>
        {changes && (changes.length === 0
          ? <p className="text-sm text-slate-500">Aucune différence.</p>
          : (
            <ul className="text-sm divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {changes.map((c, i) => <li key={i} className="py-1.5 flex gap-2"><Badge tone={c.major ? 'warn' : 'neutral'}>{c.kind}</Badge>{c.label}</li>)}
            </ul>
          ))}
      </Card>

      <Card title="Journal des opérations" actions={<Button variant="secondary" onClick={() => exportXlsx(`Journal_${dataset}.xlsx`, [{ name: 'Journal', rows: [['Date', 'Utilisateur', 'Rôle', 'Session', 'Action', 'Détail'], ...audit.map(e => [e.at, e.by, e.role, e.dataset, e.action, e.details || ''])] }])}><Download size={16} />Excel</Button>}>
        <DataTable<AuditEntry> rows={audit} search={e => `${e.by} ${e.action} ${e.details || ''}`} empty="Aucune opération enregistrée."
          columns={[
            { key: 'at', label: 'Date', render: e => new Date(e.at).toLocaleString('fr-FR'), sort: e => e.at },
            { key: 'by', label: 'Utilisateur', render: e => `${e.by} (${e.role})` },
            { key: 'action', label: 'Action', render: e => <span className="font-semibold">{e.action}</span> },
            { key: 'details', label: 'Détail', render: e => <span className="text-slate-600">{e.details}</span> },
          ]} />
      </Card>
    </Page>
  );
}
