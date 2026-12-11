import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, Download, CheckCircle2, FileUp } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, DataTable, inputCls } from './ui';
import { Entity, Mapping, applyImportPlan, autoMap, buildImportPlan, detectHeaderRow, fieldsFor, parseCsv, ImportPlan, ImportRow, templateFor, frDateShort } from '../../domain/imports';
import { Niveau, NIVEAU_LABELS, levelOf } from '../../domain/enrollment';
import { DEFAULT_STAGE } from '../../domain/oralDuties';
import { can, withAudit } from '../../domain/store';
import { exportXlsx } from '../../lib/reports';
import { DB } from '../../types';

/** Onglets d'import : un par niveau (jamais mélangés), les professeurs, la liste de l'oral de stage. */
type Target = '3e' | '1re' | 'Tle' | 'autres' | 'enseignants' | 'stage';
const TARGETS: { id: Target; label: string; hint: string }[] = [
  { id: '3e', label: 'Élèves de 3e (DNB)', hint: 'Nom, Prénom, Né(e) le, Classe, PAP (oui/non).' },
  { id: '1re', label: 'Élèves de Première (EAF)', hint: 'Nom, Prénom, Né(e) le, Classe, PAP (oui/non).' },
  { id: 'Tle', label: 'Élèves de Terminale (bac)', hint: 'Nom, Prénom, Né(e) le, Classe, PAP (oui/non), Spécialité 1, Spécialité 2.' },
  { id: 'autres', label: 'Autres classes (examens blancs)', hint: 'Nom, Prénom, Né(e) le, Classe, PAP (oui/non). Classes hors 3e, Première et Terminale (ex. Seconde, 4e) qui passent des examens blancs.' },
  { id: 'enseignants', label: 'Professeurs', hint: 'Civilité, Nom, Prénom, Discipline, Indisponibilités de surveillance (« lundi matin ; 19/05/2026 14:00-17:00 »).' },
  { id: 'stage', label: 'Oral de stage (3e)', hint: 'Nom, Prénom, Classe (3e uniquement), Intitulé du stage.' },
];
const entityOf = (t: Target): Entity => (t === 'enseignants' ? 'enseignants' : t === 'stage' ? 'stage' : 'eleves');
const niveauOf = (t: Target): Niveau | undefined => (t === '3e' || t === '1re' || t === 'Tle' ? t : undefined);

/** Cible choisie depuis un autre écran (ex. « Importer la liste » de l'oral de stage). */
export const IMPORT_TARGET_KEY = 'import-target';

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
  if (name.endsWith('.pdf')) throw new Error("L'import PDF n'est pas disponible ici : exportez la liste depuis Pronote / l'ENT au format CSV ou Excel. (Les emplois du temps PDF des professeurs s'importent dans Oraux > Oral de stage.)");
  // Dates Excel lues au format français (JJ/MM/AAAA) et non au format américain par défaut
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: false, dateNF: 'dd/mm/yyyy' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, dateNF: 'dd/mm/yyyy' }) as unknown[][];
}

/** Enregistrements comparés : pour les élèves, uniquement ceux du niveau importé (jamais d'homonyme d'un autre niveau). */
const existingFor = (db: DB, t: Target) =>
  t === 'enseignants' ? db.teachers : t === 'stage' ? (db.orals?.stage?.candidates || [])
    : t === 'autres' ? db.students.filter(s => levelOf(s.classe) === null)
    : db.students.filter(s => levelOf(s.classe) === t);

/** « Autres classes » : les classes de 3e, Première et Terminale restent dans leur propre import. */
function rejectExamLevels(plan: ImportPlan): ImportPlan {
  const rows = plan.rows.map(r => {
    const l = r.record.classe ? levelOf(String(r.record.classe)) : null;
    if (!l || r.status === 'erreur') return r;
    return { ...r, status: 'erreur' as const, changes: [], errors: [...r.errors, `La classe « ${r.record.classe} » est une classe de ${NIVEAU_LABELS[l]} : importez-la dans l'onglet de ce niveau`] };
  });
  const counts = { nouveau: 0, identique: 0, mise_a_jour: 0, erreur: 0, doublon: 0 };
  rows.forEach(r => counts[r.status]++);
  return { ...plan, rows, counts };
}

export function ImportWizard({ db, updateDb }: PageProps) {
  const [target, setTarget] = useState<Target>(() => {
    try {
      const t = sessionStorage.getItem(IMPORT_TARGET_KEY) as Target | null;
      sessionStorage.removeItem(IMPORT_TARGET_KEY);
      if (t && TARGETS.some(x => x.id === t)) return t;
    } catch { /* stockage indisponible */ }
    return '3e';
  });
  const entity = entityOf(target);
  const niveau = niveauOf(target);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<unknown[][]>([]);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [update, setUpdate] = useState(true);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [filter, setFilter] = useState<ImportRow['status'] | ''>('');

  const existing = existingFor(db, target);
  const fields = fieldsFor(entity, niveau).filter(f => target !== 'autres' || !f.tleOnly);
  const headers = rows[headerRow] || [];
  const plan = useMemo(() => {
    if (!rows.length) return null;
    const p = buildImportPlan(entity, rows.slice(headerRow + 1), mapping, existing as any, db.exams, headerRow + 2, niveau);
    return target === 'autres' ? rejectExamLevels(p) : p;
  }, [rows, headerRow, mapping, entity, existing, db.exams, niveau, target]);

  const onFile = async (f?: File) => {
    setError(''); setDone('');
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setError('Fichier trop volumineux (10 Mo maximum).'); return; }
    try {
      const r = await readFile(f);
      if (!r.length) throw new Error('Le fichier est vide.');
      const h = detectHeaderRow(entity, r, niveau);
      setRows(r); setHeaderRow(h); setMapping(autoMap(entity, r[h], niveau)); setFileName(f.name);
    } catch (e: any) {
      setError(e?.message || 'Lecture impossible.');
      setRows([]);
    }
  };

  const changeTarget = (t: Target) => { setTarget(t); setRows([]); setFileName(''); setDone(''); setFilter(''); };

  const apply = () => {
    if (!plan) return;
    const res = applyImportPlan(entity, existing as any[], plan, update);
    const label = TARGETS.find(t => t.id === target)!.label;
    if (!confirm(`Appliquer l'import « ${label} » ?\n\n${res.added} ajout(s), ${res.updated} mise(s) à jour, ${res.skipped} ligne(s) ignorée(s).\nAucune donnée existante n'est supprimée.`)) return;
    updateDb(prev => {
      const details = `${fileName} : ${res.added} ajout(s), ${res.updated} mise(s) à jour, ${res.skipped} ignorée(s), ${plan.counts.erreur} erreur(s)`;
      if (target === 'stage') {
        const stage = prev.orals?.stage || DEFAULT_STAGE;
        const fresh = applyImportPlan('stage', stage.candidates, plan, update);
        return withAudit({ ...prev, orals: { ...(prev.orals || {}), stage: { ...stage, candidates: fresh.items } } }, 'Import liste de l\'oral de stage', details);
      }
      const key = target === 'enseignants' ? 'teachers' : 'students';
      const fresh = applyImportPlan(entity, (prev as any)[key], plan, update);
      return withAudit({ ...prev, [key]: fresh.items } as any, `Import ${label}`, details);
    });
    setDone(`${res.added} ajout(s), ${res.updated} mise(s) à jour, ${res.skipped} ligne(s) ignorée(s).`);
    setRows([]);
  };

  const downloadReport = () => plan && exportXlsx(`Rapport_import_${target}.xlsx`, [{
    name: 'Rapport',
    rows: [['Ligne', 'Statut', 'Erreurs / modifications', ...fields.map(f => f.label)],
      ...plan.rows.map(r => [r.line, STATUS[r.status].label, [...r.errors, ...r.changes].join(' | '), ...fields.map(f => { const v = r.record[f.field]; return Array.isArray(v) ? v.length : typeof v === 'boolean' ? (v ? 'oui' : 'non') : v ?? ''; })])],
  }]);

  const locked = entity !== 'enseignants' && db.session?.status === 'archive';
  const counts = { '3e': 0, '1re': 0, Tle: 0 } as Record<Niveau, number>;
  db.students.forEach(s => { const l = levelOf(s.classe); if (l) counts[l]++; });
  const countOf = (t: Target) => (t === 'enseignants' ? db.teachers.length : t === 'stage' ? (db.orals?.stage?.candidates.length || 0)
    : t === 'autres' ? db.students.filter(s => levelOf(s.classe) === null).length : counts[t]);

  const describe = (r: ImportRow) => {
    const rec = r.record;
    if (entity === 'enseignants') return [rec.civ, rec.nom, rec.prenom, rec.matiere && `– ${rec.matiere}`].filter(Boolean).join(' ');
    if (entity === 'stage') return [rec.nom, rec.prenom, rec.classe && `(${rec.classe})`, rec.intitule && `– ${rec.intitule}`].filter(Boolean).join(' ');
    return [rec.nom, rec.prenom, rec.classe && `(${rec.classe})`, rec.dateNaissance && `né(e) le ${frDateShort(rec.dateNaissance)}`, rec.pap && 'PAP', rec.specialty1 && `spé ${rec.specialty1}${rec.specialty2 ? ` / ${rec.specialty2}` : ''}`].filter(Boolean).join(' ');
  };

  return (
    <Page title="Import des élèves et des professeurs" subtitle="Un import par niveau (3e, Première, Terminale, et autres classes pour les examens blancs) : les niveaux ne sont jamais mélangés. CSV ou Excel, avec aperçu, correspondance des colonnes et contrôle des doublons avant toute modification. Les salles se créent à la main (menu Salles)." icon={Upload}>
      <Card title="1. Que voulez-vous importer ?">
        <div className="flex flex-wrap gap-2 items-center">
          {TARGETS.map(t => (
            <Button key={t.id} variant={t.id === target ? 'primary' : 'secondary'} onClick={() => changeTarget(t.id)}>{t.label} <Badge tone={t.id === target ? 'info' : 'neutral'}>{countOf(t.id)}</Badge></Button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-slate-700 flex-1 min-w-[16rem]"><strong>Colonnes attendues :</strong> {TARGETS.find(t => t.id === target)!.hint}{niveau && ` Seules les classes de ${NIVEAU_LABELS[niveau]} sont acceptées dans cet import.`}</p>
          <Button variant="secondary" onClick={() => exportXlsx(`Modele_import_${target}.xlsx`, [{ name: 'Modèle', rows: templateFor(entity, niveau) }])}><Download size={16} />Modèle Excel</Button>
        </div>
        <ul className="mt-3 text-xs text-slate-500 grid md:grid-cols-2 gap-x-6 gap-y-1">
          {fields.map(f => <li key={f.field}><strong className="text-slate-700">{f.label}</strong>{f.required && ' (obligatoire)'}{f.help && ` – ${f.help}`}</li>)}
        </ul>
      </Card>

      <Card title="2. Fichier">
        {!can(db.uiState.currentRole, 'modifier') || locked
          ? <p className="text-sm text-rose-700">{locked ? 'Session archivée : import impossible.' : 'Votre rôle ne permet pas d\'importer.'}</p>
          : (
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-400">
                <FileUp size={16} />Importer un fichier
                <input type="file" accept=".csv,.txt,.xlsx,.xls,.ods" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} className="sr-only" aria-label="Importer un fichier" />
              </label>
              <span className="text-sm text-slate-600">{fileName ? <>Fichier : <strong>{fileName}</strong></> : 'Aucun fichier choisi (CSV ou Excel, 10 Mo maximum)'}</span>
            </div>
          )}
        {error && <p role="alert" className="mt-3 text-sm text-rose-700 font-semibold">{error}</p>}
        {done && <p className="mt-3 text-sm text-emerald-700 font-semibold flex items-center gap-2"><CheckCircle2 size={16} />Import terminé : {done}</p>}
      </Card>

      {rows.length > 0 && plan && (
        <>
          <Card title={`3. Correspondance des colonnes – ${fileName}`}>
            <div className="grid md:grid-cols-3 gap-4 mb-4">
              <Field label="Ligne d'en-tête">
                <select className={inputCls} value={headerRow} onChange={e => { const h = Number(e.target.value); setHeaderRow(h); setMapping(autoMap(entity, rows[h], niveau)); }}>
                  {rows.slice(0, 10).map((r, i) => <option key={i} value={i}>Ligne {i + 1} : {r.filter(Boolean).slice(0, 4).join(' | ')}</option>)}
                </select>
              </Field>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {fields.map(f => (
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
                { key: 'who', label: 'Enregistrement', render: r => <span className="font-semibold">{describe(r)}</span> },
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
