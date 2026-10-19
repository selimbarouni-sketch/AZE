import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Download, CheckCircle2 } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, DataTable, inputCls } from './ui';
import { Entity, FIELDS, Mapping, TEMPLATES, applyImportPlan, autoMap, buildImportPlan, detectHeaderRow, parseCsv, ImportRow } from '../../domain/imports';
import { can, withAudit } from '../../domain/store';
import { exportXlsx } from '../../lib/reports';

const ENTITY_LABELS: Record<Entity, string> = { eleves: 'Candidats (session active)', enseignants: 'Enseignants', salles: 'Salles' };
const STATUS: Record<ImportRow['status'], { label: string; tone: 'good' | 'info' | 'neutral' | 'bad' | 'warn' }> = {
  nouveau: { label: 'Nouveau', tone: 'good' },
  mise_a_jour: { label: 'Modifié', tone: 'info' },
  identique: { label: 'Identique', tone: 'neutral' },
  doublon: { label: 'Doublon', tone: 'warn' },
  erreur: { label: 'Erreur', tone: 'bad' },
};

async function readFile(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const buf = await file.arrayBuffer();
    // UTF-8 d'abord ; repli Windows-1252 (exports Excel français) si caractères invalides
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
    return parseCsv(text);
  }
  if (name.endsWith('.pdf')) throw new Error("L'import PDF n'est pas disponible : exportez la liste depuis Pronote / l'ENT au format CSV ou Excel.");
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }) as unknown[][];
}

export function ImportWizard({ db, updateDb }: PageProps) {
  const [entity, setEntity] = useState<Entity>('eleves');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<unknown[][]>([]);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [update, setUpdate] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [filter, setFilter] = useState<ImportRow['status'] | ''>('');

  const existing = entity === 'eleves' ? db.students : entity === 'enseignants' ? db.teachers : db.rooms;
  const headers = rows[headerRow] || [];
  const plan = useMemo(() => rows.length ? buildImportPlan(entity, rows.slice(headerRow + 1), mapping, existing as any, db.exams, headerRow + 2) : null, [rows, headerRow, mapping, entity, existing, db.exams]);

  const onFile = async (f?: File) => {
    setError(''); setDone('');
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setError('Fichier trop volumineux (10 Mo maximum).'); return; }
    try {
      const r = await readFile(f);
      if (!r.length) throw new Error('Le fichier est vide.');
      const h = detectHeaderRow(entity, r);
      setRows(r); setHeaderRow(h); setMapping(autoMap(entity, r[h])); setFileName(f.name);
    } catch (e: any) {
      setError(e?.message || 'Lecture impossible.');
      setRows([]);
    }
  };

  const changeEntity = (e: Entity) => { setEntity(e); setRows([]); setFileName(''); setDone(''); };

  const apply = () => {
    if (!plan) return;
    const res = applyImportPlan(entity, existing as any[], plan, update);
    if (!confirm(`Appliquer l'import ?\n\n${res.added} ajout(s), ${res.updated} mise(s) à jour, ${res.skipped} ligne(s) ignorée(s).\nAucune donnée existante n'est supprimée.`)) return;
    updateDb(prev => {
      const key = entity === 'eleves' ? 'students' : entity === 'enseignants' ? 'teachers' : 'rooms';
      const fresh = applyImportPlan(entity, (prev as any)[key], plan, update);
      return withAudit({ ...prev, [key]: fresh.items } as any, `Import ${ENTITY_LABELS[entity]}`, `${fileName} : ${fresh.added} ajout(s), ${fresh.updated} mise(s) à jour, ${fresh.skipped} ignorée(s), ${plan.counts.erreur} erreur(s)`);
    });
    setDone(`${res.added} ajout(s), ${res.updated} mise(s) à jour, ${res.skipped} ligne(s) ignorée(s).`);
    setRows([]);
  };

  const downloadReport = () => plan && exportXlsx(`Rapport_import_${entity}.xlsx`, [{
    name: 'Rapport',
    rows: [['Ligne', 'Statut', 'Erreurs / modifications', ...FIELDS[entity].map(f => f.label)],
      ...plan.rows.map(r => [r.line, STATUS[r.status].label, [...r.errors, ...r.changes].join(' | '), ...FIELDS[entity].map(f => { const v = r.record[f.field]; return Array.isArray(v) ? v.join(';') : v ?? ''; })])],
  }]);

  const locked = entity === 'eleves' && db.session?.status === 'archive';

  return (
    <Page title="Assistant d'import" subtitle="CSV ou Excel : aperçu, correspondance des colonnes, détection des doublons et rapport d'erreurs avant toute modification." icon={Upload}>
      <Card title="1. Type de données et modèle">
        <div className="flex flex-wrap gap-2 items-center">
          {(Object.keys(ENTITY_LABELS) as Entity[]).map(e => (
            <Button key={e} variant={e === entity ? 'primary' : 'secondary'} onClick={() => changeEntity(e)}>{ENTITY_LABELS[e]}</Button>
          ))}
          <span className="flex-1" />
          <Button variant="secondary" onClick={() => exportXlsx(`Modele_import_${entity}.xlsx`, [{ name: 'Modèle', rows: TEMPLATES[entity] }])}><Download size={16} />Modèle Excel</Button>
        </div>
        <ul className="mt-4 text-xs text-slate-500 grid md:grid-cols-2 gap-x-6 gap-y-1">
          {FIELDS[entity].map(f => <li key={f.field}><strong className="text-slate-700">{f.label}</strong>{f.required && ' (obligatoire)'}{f.help && ` – ${f.help}`}</li>)}
        </ul>
      </Card>

      <Card title="2. Fichier">
        {!can(db.uiState.currentRole, 'modifier') || locked
          ? <p className="text-sm text-rose-700">{locked ? 'Session archivée : import impossible.' : 'Votre rôle ne permet pas d\'importer.'}</p>
          : <input type="file" accept=".csv,.txt,.xlsx,.xls,.ods,.pdf" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} className="text-sm" aria-label="Choisir un fichier" />}
        {error && <p role="alert" className="mt-3 text-sm text-rose-700 font-semibold">{error}</p>}
        {done && <p className="mt-3 text-sm text-emerald-700 font-semibold flex items-center gap-2"><CheckCircle2 size={16} />Import terminé : {done}</p>}
      </Card>

      {rows.length > 0 && plan && (
        <>
          <Card title={`3. Correspondance des colonnes – ${fileName}`}>
            <div className="grid md:grid-cols-3 gap-4 mb-4">
              <Field label="Ligne d'en-tête">
                <select className={inputCls} value={headerRow} onChange={e => { const h = Number(e.target.value); setHeaderRow(h); setMapping(autoMap(entity, rows[h])); }}>
                  {rows.slice(0, 10).map((r, i) => <option key={i} value={i}>Ligne {i + 1} : {r.filter(Boolean).slice(0, 4).join(' | ')}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {FIELDS[entity].map(f => (
                <Field key={f.field} label={`${f.label}${f.required ? ' *' : ''}`}>
                  <select className={inputCls} value={mapping[f.field] ?? ''} onChange={e => setMapping({ ...mapping, [f.field]: e.target.value === '' ? null : Number(e.target.value) })}>
                    <option value="">— Ignorer —</option>
                    {headers.map((h, i) => <option key={i} value={i}>{String(h || `Colonne ${i + 1}`)}</option>)}
                  </select>
                </Field>
              ))}
            </div>
            {plan.missingRequired.length > 0 && <p role="alert" className="mt-3 text-sm text-rose-700 font-semibold">Colonnes obligatoires non associées : {plan.missingRequired.join(', ')}.</p>}
          </Card>

          <Card title="4. Aperçu et validation" actions={<Button variant="secondary" onClick={downloadReport}><Download size={16} />Rapport (Excel)</Button>}>
            <div className="flex flex-wrap gap-2 mb-3">
              <Button variant={filter === '' ? 'primary' : 'secondary'} onClick={() => setFilter('')}>Toutes ({plan.rows.length})</Button>
              {(Object.keys(STATUS) as ImportRow['status'][]).map(s => (
                <Button key={s} variant={filter === s ? 'primary' : 'secondary'} onClick={() => setFilter(s)}>{STATUS[s].label} ({plan.counts[s]})</Button>
              ))}
            </div>
            <DataTable rows={plan.rows.filter(r => !filter || r.status === filter)} pageSize={25}
              columns={[
                { key: 'line', label: 'Ligne', render: r => r.line, sort: r => r.line },
                { key: 'status', label: 'Statut', render: r => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>, sort: r => r.status },
                { key: 'who', label: 'Enregistrement', render: r => <span className="font-semibold">{[r.record.nom, r.record.prenom, r.record.classe ?? (r.record.capacite !== undefined ? `${r.record.capacite} places` : r.record.matiere)].filter(Boolean).join(' ')}</span> },
                { key: 'msg', label: 'Détail', render: r => <span className={r.errors.length ? 'text-rose-700' : 'text-slate-600'}>{[...r.errors, ...r.changes].join(' · ')}</span> },
              ]} />
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={update} onChange={e => setUpdate(e.target.checked)} />
                Mettre à jour les enregistrements existants modifiés ({plan.counts.mise_a_jour}) – seuls les champs renseignés dans le fichier sont modifiés
              </label>
              <span className="flex-1" />
              <Button disabled={plan.missingRequired.length > 0 || plan.counts.nouveau + (update ? plan.counts.mise_a_jour : 0) === 0} onClick={apply}>
                <CheckCircle2 size={16} />Importer {plan.counts.nouveau} nouveau(x){update ? ` et ${plan.counts.mise_a_jour} mise(s) à jour` : ''}
              </Button>
            </div>
            <p className="text-xs text-slate-500 mt-2">Les lignes en erreur ou en doublon ne sont jamais importées. Aucune donnée existante n'est supprimée.</p>
          </Card>
        </>
      )}
    </Page>
  );
}
