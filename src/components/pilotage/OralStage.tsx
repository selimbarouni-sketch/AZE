import React, { useMemo, useState } from 'react';
import { Wand2, CheckCircle2, Download, Printer, Upload, FileText, Plus, Trash2, X } from 'lucide-react';
import { PageProps, Card, Stat, Badge, Button, Field, inputCls, frDate, hours } from './ui';
import { DatesEditor, PausesEditor, RoomsEditor, JurorsPool, TeacherSelect } from './oralUi';
import { IMPORT_TARGET_KEY } from './ImportWizard';
import { StageConvocButtons } from './StageConvocButtons';
import { contextFromDb, teacherName } from '../../domain/context';
import { examinerBusy, weekdayName } from '../../domain/surveillance';
import { DEFAULT_STAGE, stageTimes } from '../../domain/oralDuties';
import { StageResult, jurorConflict, scheduleStage } from '../../domain/oralsExam';
import { ParsedEdt, parseEdtPages } from '../../domain/pronote';
import { fmtHHMM, levelOf, timeToMinSafe } from '../../domain/enrollment';
import { can, isReadOnly, withAudit } from '../../domain/store';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { StageCandidate, StageOral, StagePassage, Teacher, WeeklySlot } from '../../types';

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export function OralStage({ db, updateDb, go }: PageProps) {
  const cfg: StageOral = db.orals?.stage || DEFAULT_STAGE;
  const readOnly = isReadOnly(db.session) || !can(db.uiState.currentRole, 'modifier');
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const env = useMemo(() => ({ teachers: db.teachers, busy: examinerBusy(ctx, 'stage'), exams: db.exams }), [ctx, db.teachers, db.exams]);
  const [result, setResult] = useState<StageResult | null>(null);
  const [keep, setKeep] = useState(false);
  const [edt, setEdt] = useState<(ParsedEdt & { file: string; assign: string })[]>([]);
  const [edtMsg, setEdtMsg] = useState('');
  const [manualTeacher, setManualTeacher] = useState('');
  const [manualSlot, setManualSlot] = useState({ weekday: '1', start: '08:00', end: '09:00' });

  const save = (patch: Partial<StageOral>, audit?: string) => updateDb(prev => {
    const next = { ...prev, orals: { ...(prev.orals || {}), stage: { ...(prev.orals?.stage || DEFAULT_STAGE), ...patch } } };
    return audit ? withAudit(next, audit) : next;
  });
  const passages = result?.passages || cfg.passages;
  const cand = new Map(cfg.candidates.map(c => [c.id, c]));
  const times = stageTimes(cfg);
  const capacity = times.length * cfg.rooms.length * cfg.dates.length;

  /* ---------------------------------------------------------- emplois du temps Pronote */
  const names = db.teachers.map(t => ({ nom: t.nom, prenom: t.prenom, full: teacherName(t) }));
  const onPdf = async (fileList: FileList | null) => {
    // Copie immédiate : la liste du champ fichier est vidée juste après l'appel
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setEdtMsg('Lecture des PDF…');
    const out: (ParsedEdt & { file: string; assign: string })[] = [];
    try {
      const { readPdfPages } = await import('../../lib/pdfText');
      for (const f of files) {
        const pages = await readPdfPages(f);
        parseEdtPages(pages, names).forEach(r => out.push({ ...r, file: f.name, assign: r.teacher || '' }));
      }
      setEdt(out);
      setEdtMsg(`${out.length} emploi(s) du temps lu(s) : vérifiez l'enseignant et les créneaux avant d'enregistrer.`);
    } catch (e: any) {
      setEdtMsg(`Lecture impossible : ${e?.message || e}. Vérifiez qu'il s'agit d'un PDF exporté de Pronote (et non d'un document scanné).`);
    }
  };
  const saveEdt = () => {
    const ok = edt.filter(r => r.assign && r.slots.length);
    if (!ok.length) return alert('Associez chaque emploi du temps à un enseignant.');
    updateDb(prev => withAudit({
      ...prev,
      teachers: prev.teachers.map(t => {
        const r = ok.filter(x => x.assign === teacherName(t));
        return r.length ? { ...t, edt: r.flatMap(x => x.slots) } : t;
      }),
    }, 'Import des emplois du temps (PDF Pronote)', ok.map(r => `${r.assign} : ${r.slots.length} créneau(x)`).join(' ; ')));
    setEdt([]);
    setEdtMsg(`${ok.length} emploi(s) du temps enregistré(s).`);
  };
  const setTeacherEdt = (t: Teacher, slots: WeeklySlot[]) => updateDb(prev => ({ ...prev, teachers: prev.teachers.map(x => (x.id === t.id ? { ...x, edt: slots } : x)) }));
  const selectedTeacher = db.teachers.find(t => String(t.id) === manualTeacher);

  /* ------------------------------------------------------------------- planification */
  const run = () => setResult(scheduleStage(cfg, env, keep));
  const apply = () => {
    if (!result) return;
    save({ passages: result.passages }, 'Planification de l\'oral de stage');
    setResult(null);
  };
  const editPassage = (i: number, patch: Partial<StagePassage>) => {
    const list = passages.map((p, k) => (k === i ? { ...p, ...patch } : p));
    if (result) setResult({ ...result, passages: list }); else save({ passages: list });
  };

  const conflictOf = (p: StagePassage, name: string, idx: number): string | null => {
    if (!name) return null;
    const t = db.teachers.find(x => teacherName(x) === name);
    if (!t) return 'Enseignant inconnu';
    const w = { date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end) };
    const c = jurorConflict(t, w, env, true);
    if (c) return c;
    const other = passages.find((q, k) => k !== idx && q.date === p.date && q.room !== p.room && q.jury.some(n => norm(n) === norm(name))
      && Math.max(timeToMinSafe(q.start), w.start) < Math.min(timeToMinSafe(q.end), w.end));
    if (other) return `Déjà juré salle ${other.room} à ${other.start}`;
    if (p.jury.filter(n => norm(n) === norm(name)).length > 1) return 'Deux fois dans le même jury';
    return null;
  };

  const load = new Map<string, { n: number; min: number }>();
  passages.forEach(p => p.jury.filter(Boolean).forEach(n => {
    const cur = load.get(n) || { n: 0, min: 0 };
    load.set(n, { n: cur.n + 1, min: cur.min + timeToMinSafe(p.end) - timeToMinSafe(p.start) });
  }));
  const rowsExport = () => passages.map(p => {
    const c = cand.get(p.candidateId);
    return [frDate(p.date), p.start, p.end, p.room, c ? `${c.nom} ${c.prenom}` : '?', c?.classe || '', c?.intitule || '', p.jury[0] || '', p.jury[1] || ''];
  });

  // L'oral de stage concerne les élèves de 3e : on peut reprendre ceux de la session
  const norm2 = (c: { nom: string; prenom: string }) => `${norm(c.nom)}|${norm(c.prenom)}`;
  const known = new Set(cfg.candidates.map(norm2));
  const missing3e = db.students.filter(s => levelOf(s.classe) === '3e' && !known.has(norm2(s)));
  const add3e = () => save({ candidates: [...cfg.candidates, ...missing3e.map(s => ({ id: s.id, nom: s.nom, prenom: s.prenom, classe: s.classe, intitule: '', dateNaissance: s.dateNaissance }))] }, 'Oral de stage : reprise des élèves de 3e');
  const not3e = cfg.candidates.filter(c => c.classe && levelOf(c.classe) !== '3e');
  const noTitle = cfg.candidates.filter(c => !c.intitule.trim());
  const editCandidate = (id: string, patch: Partial<StageCandidate>) => save({ candidates: cfg.candidates.map(c => (c.id === id ? { ...c, ...patch } : c)) });

  return (
    <div className="space-y-6">
      <Card title="1. Élèves de 3e et intitulés de stage" actions={<>
        <Button variant="secondary" disabled={readOnly || !missing3e.length} title="Ajoute les élèves de 3e de la session qui ne sont pas encore dans la liste (intitulé à compléter)" onClick={add3e}><Plus size={16} />Reprendre les 3e de la session ({missing3e.length})</Button>
        <Button variant="secondary" disabled={readOnly} onClick={() => { try { sessionStorage.setItem(IMPORT_TARGET_KEY, 'stage'); } catch { /* */ } go?.('import'); }}><Upload size={16} />Importer la liste (Excel/CSV)</Button>
        <Button variant="secondary" disabled={readOnly} onClick={() => save({ candidates: [...cfg.candidates, { id: `st-${Date.now().toString(36)}`, nom: '', prenom: '', classe: '', intitule: '' }] })}><Plus size={16} />Ajouter un élève</Button>
      </>}>
        <p className="text-sm text-slate-600 mb-3">{cfg.candidates.length} élève(s). L'oral de stage concerne les élèves de 3e. Colonnes du fichier : Nom, Prénom, Classe, Intitulé du stage.</p>
        {(not3e.length > 0 || noTitle.length > 0) && <p className="text-sm text-amber-800 mb-3">{not3e.length > 0 && `${not3e.length} élève(s) hors 3e (${not3e.slice(0, 3).map(c => `${c.nom} ${c.classe}`).join(', ')}). `}{noTitle.length > 0 && `${noTitle.length} intitulé(s) de stage à compléter.`}</p>}
        {cfg.candidates.length > 0 && (
          <div className="max-h-72 overflow-y-auto border border-slate-100 rounded-xl">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left sticky top-0"><tr><th className="p-2">Nom</th><th className="p-2">Prénom</th><th className="p-2">Classe</th><th className="p-2">Intitulé du stage</th><th className="p-2"></th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {[...cfg.candidates].sort((a, b) => a.classe.localeCompare(b.classe, 'fr', { numeric: true }) || a.nom.localeCompare(b.nom)).map(c => (
                  <tr key={c.id}>
                    <td className="p-1"><input aria-label="Nom" disabled={readOnly} className={inputCls} value={c.nom} onChange={e => editCandidate(c.id, { nom: e.target.value.toUpperCase() })} /></td>
                    <td className="p-1"><input aria-label="Prénom" disabled={readOnly} className={inputCls} value={c.prenom} onChange={e => editCandidate(c.id, { prenom: e.target.value })} /></td>
                    <td className="p-1"><input aria-label="Classe" disabled={readOnly} className={inputCls + ' w-24'} value={c.classe} onChange={e => editCandidate(c.id, { classe: e.target.value })} /></td>
                    <td className="p-1"><input aria-label="Intitulé du stage" disabled={readOnly} className={inputCls} value={c.intitule} onChange={e => editCandidate(c.id, { intitule: e.target.value })} /></td>
                    <td className="p-1"><Button variant="ghost" disabled={readOnly} onClick={() => { if (confirm(`Retirer ${c.nom} ${c.prenom} de l'oral de stage ?`)) save({ candidates: cfg.candidates.filter(x => x.id !== c.id), passages: cfg.passages.filter(p => p.candidateId !== c.id) }); }}><Trash2 size={14} /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="2. Dates, horaires et salles">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <Field label="Dates de l'oral"><DatesEditor dates={cfg.dates} disabled={readOnly} onChange={dates => save({ dates })} /></Field>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Field label="Début"><input type="time" className={inputCls} disabled={readOnly} value={cfg.startTime} onChange={e => save({ startTime: e.target.value })} /></Field>
              <Field label="Fin"><input type="time" className={inputCls} disabled={readOnly} value={cfg.endTime} onChange={e => save({ endTime: e.target.value })} /></Field>
              <Field label="Passage (min)"><input type="number" min={5} className={inputCls} disabled={readOnly} value={cfg.duration} onChange={e => save({ duration: Math.max(5, Number(e.target.value) || 5) })} /></Field>
              <Field label="Battement (min)"><input type="number" min={0} className={inputCls} disabled={readOnly} value={cfg.gap} onChange={e => save({ gap: Math.max(0, Number(e.target.value) || 0) })} /></Field>
            </div>
            <Field label="Pauses"><PausesEditor pauses={cfg.pauses} disabled={readOnly} onChange={pauses => save({ pauses })} /></Field>
          </div>
          <div className="space-y-4">
            <Field label="Salles (un jury de 2 enseignants par salle)"><RoomsEditor rooms={cfg.rooms} all={db.rooms} disabled={readOnly} onChange={rooms => save({ rooms })} /></Field>
            <Field label="Enseignants pouvant être jurés"><JurorsPool selected={cfg.jurors || []} teachers={db.teachers} disabled={readOnly} onChange={jurors => save({ jurors })} /></Field>
            <p className="text-sm text-slate-600">{times.length} passage(s) par salle et par jour ({times[0]?.start || '–'} → {times[times.length - 1]?.end || '–'}), soit <strong>{capacity}</strong> place(s) pour {cfg.candidates.length} élève(s).</p>
          </div>
        </div>
      </Card>

      <Card title={<span className="flex items-center gap-2"><FileText size={18} />3. Emplois du temps des professeurs (PDF Pronote)</span>}>
        <p className="text-sm text-slate-600 mb-3">Importez un ou plusieurs PDF d'emploi du temps exportés de Pronote (une page par professeur). Les cours sont repérés dans la grille (jour en colonne, heures en ligne) ; l'enseignant est reconnu par son nom. Les créneaux de cours rendent le professeur indisponible pour les jurys de l'oral de stage. Vérifiez toujours le résultat avant d'enregistrer.</p>
        {!readOnly && <input type="file" accept=".pdf,application/pdf" multiple aria-label="PDF d'emploi du temps" className="text-sm" onChange={e => { onPdf(e.target.files); e.target.value = ''; }} />}
        {edtMsg && <p role="status" className="mt-2 text-sm font-semibold">{edtMsg}</p>}
        {edt.length > 0 && (
          <div className="mt-4 space-y-3">
            {edt.map((r, k) => (
              <div key={k} className="p-3 rounded-xl border border-slate-200">
                <div className="flex flex-wrap gap-3 items-center">
                  <span className="text-xs text-slate-500">{r.file} – page {r.page}</span>
                  <Badge tone={r.method === 'grille' ? 'good' : r.method === 'liste' ? 'info' : 'bad'}>{r.method === 'aucune' ? 'rien reconnu' : `lecture ${r.method}`}</Badge>
                  <div className="min-w-[16rem]"><TeacherSelect label="Enseignant" value={r.assign} teachers={db.teachers} onChange={v => setEdt(edt.map((x, j) => (j === k ? { ...x, assign: v } : x)))} /></div>
                  <Button variant="ghost" onClick={() => setEdt(edt.filter((_, j) => j !== k))}>Ignorer</Button>
                </div>
                {r.warnings.map((w, j) => <p key={j} className="text-xs text-amber-700 mt-1">{w}</p>)}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {r.slots.map((s, j) => (
                    <span key={j} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-xs" title={s.label}>
                      {weekdayName(s.weekday)} {s.start}-{s.end}
                      <button aria-label="Retirer ce créneau" onClick={() => setEdt(edt.map((x, i) => (i === k ? { ...x, slots: x.slots.filter((_, m) => m !== j) } : x)))}><X size={12} /></button>
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <Button onClick={saveEdt}><CheckCircle2 size={16} />Enregistrer les emplois du temps</Button>
          </div>
        )}
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-3 items-end">
            <Field label="Voir / corriger l'emploi du temps de"><select className={inputCls} value={manualTeacher} onChange={e => setManualTeacher(e.target.value)}><option value="">Choisir…</option>{[...db.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b))).map(t => <option key={String(t.id)} value={String(t.id)}>{teacherName(t)} {(t.edt || []).length ? `(${(t.edt || []).length})` : ''}</option>)}</select></Field>
            {selectedTeacher && !readOnly && <>
              <Field label="Jour"><select className={inputCls} value={manualSlot.weekday} onChange={e => setManualSlot({ ...manualSlot, weekday: e.target.value })}>{[1, 2, 3, 4, 5, 6].map(d => <option key={d} value={d}>{weekdayName(d)}</option>)}</select></Field>
              <Field label="De"><input type="time" className={inputCls} value={manualSlot.start} onChange={e => setManualSlot({ ...manualSlot, start: e.target.value })} /></Field>
              <Field label="À"><input type="time" className={inputCls} value={manualSlot.end} onChange={e => setManualSlot({ ...manualSlot, end: e.target.value })} /></Field>
              <Button variant="secondary" onClick={() => { if (manualSlot.end > manualSlot.start) setTeacherEdt(selectedTeacher, [...(selectedTeacher.edt || []), { weekday: Number(manualSlot.weekday), start: manualSlot.start, end: manualSlot.end }]); }}><Plus size={14} />Ajouter un cours</Button>
            </>}
          </div>
          {selectedTeacher && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {(selectedTeacher.edt || []).length === 0 && <span className="text-sm text-slate-500">Aucun cours enregistré.</span>}
              {(selectedTeacher.edt || []).map((s, j) => (
                <span key={j} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-xs" title={s.label}>
                  {weekdayName(s.weekday)} {s.start}-{s.end}
                  {!readOnly && <button aria-label="Retirer ce cours" onClick={() => setTeacherEdt(selectedTeacher, (selectedTeacher.edt || []).filter((_, m) => m !== j))}><X size={12} /></button>}
                </span>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500 mt-2">{db.teachers.filter(t => (t.edt || []).length).length} / {db.teachers.length} enseignant(s) ont un emploi du temps enregistré.</p>
        </div>
      </Card>

      <StageConvocButtons db={db} />

      <Card title="4. Planification automatique" actions={<>
        <Button variant="secondary" disabled={!passages.length} onClick={() => exportXlsx('Oral_de_stage.xlsx', [{ name: 'Oral de stage', rows: [['Date', 'Début', 'Fin', 'Salle', 'Élève', 'Classe', 'Intitulé du stage', 'Juré 1', 'Juré 2'], ...rowsExport()] }])}><Download size={16} />Excel</Button>
        <Button variant="secondary" disabled={!passages.length} onClick={() => pdfTable(db, 'Oral de stage – planning', ['Date', 'Début', 'Fin', 'Salle', 'Élève', 'Classe', 'Intitulé du stage', 'Juré 1', 'Juré 2'], [], {
          filename: 'Oral_de_stage.pdf', landscape: true,
          groups: [...new Set(passages.map(p => `${p.date}|${p.room}`))].sort().map(k => ({ title: `${frDate(k.split('|')[0])} – salle ${k.split('|')[1]}`, body: rowsExport().filter((_, i) => `${passages[i].date}|${passages[i].room}` === k) })),
        })}><Printer size={16} />Planning (PDF)</Button>
      </>}>
        <p className="text-sm text-slate-600 mb-3">Les élèves sont placés dans l'ordre (classe puis nom), les salles en parallèle. Pour chaque série de passages consécutifs d'une salle, l'application choisit 2 jurés libres pendant toute la série (emploi du temps, indisponibilités, surveillances et autres jurys), en commençant par les moins chargés, puis rééquilibre la charge.</p>
        <div className="flex flex-wrap gap-3 items-center">
          <Button disabled={readOnly || !cfg.candidates.length} onClick={run}><Wand2 size={16} />Calculer le planning</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />Conserver les passages déjà planifiés</label>
          {result && <><Button variant="secondary" onClick={() => setResult(null)}>Annuler</Button><Button onClick={apply}><CheckCircle2 size={16} />Appliquer</Button></>}
        </div>
        {result && (result.unplaced.length > 0 || result.incomplete.length > 0) && (
          <ul className="mt-3 text-sm text-rose-800 list-disc ml-5">
            {result.unplaced.map(u => { const c = cand.get(u.id); return <li key={u.id}>{c ? `${c.nom} ${c.prenom}` : u.id} : {u.reason}</li>; })}
            {result.incomplete.map((m, k) => <li key={k}>{m}</li>)}
          </ul>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <Stat label="Élèves" value={cfg.candidates.length} />
          <Stat label="Planifiés" value={new Set(passages.map(p => p.candidateId)).size} tone={new Set(passages.map(p => p.candidateId)).size >= cfg.candidates.length && cfg.candidates.length ? 'good' : 'warn'} />
          <Stat label="Jurés mobilisés" value={load.size} />
          <Stat label="Charge min / max" value={load.size ? `${hours(Math.min(...[...load.values()].map(v => v.min)))} / ${hours(Math.max(...[...load.values()].map(v => v.min)))}` : '–'} />
        </div>
      </Card>

      {passages.length > 0 && (
        <Card title={result ? 'Planning proposé (non appliqué)' : 'Planning de l\'oral de stage'}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left"><tr><th className="p-2">Date</th><th className="p-2">Heure</th><th className="p-2">Salle</th><th className="p-2">Élève</th><th className="p-2">Intitulé du stage</th><th className="p-2">Juré 1</th><th className="p-2">Juré 2</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {passages.map((p, i) => {
                  const c = cand.get(p.candidateId);
                  return (
                    <tr key={`${p.candidateId}-${i}`}>
                      <td className="p-1"><select aria-label="Date" disabled={readOnly} className={inputCls + " min-w-[9.5rem]"} value={p.date} onChange={e => editPassage(i, { date: e.target.value })}>{[...new Set([...cfg.dates, p.date])].sort().map(d => <option key={d} value={d}>{frDate(d)}</option>)}</select></td>
                      <td className="p-1"><input aria-label="Heure" type="time" disabled={readOnly} className={inputCls + " min-w-[7.5rem]"} value={p.start} onChange={e => editPassage(i, { start: e.target.value, end: fmtHHMM(timeToMinSafe(e.target.value) + cfg.duration) })} /></td>
                      <td className="p-1"><select aria-label="Salle" disabled={readOnly} className={inputCls + " min-w-[5.5rem]"} value={p.room} onChange={e => editPassage(i, { room: e.target.value })}>{[...new Set([...cfg.rooms, p.room])].map(r => <option key={r} value={r}>{r}</option>)}</select></td>
                      <td className="p-2 font-semibold">{c ? `${c.nom} ${c.prenom}` : <span className="text-rose-700">élève retiré</span>} <span className="text-xs text-slate-500">{c?.classe}</span></td>
                      <td className="p-2 text-slate-600">{c?.intitule}</td>
                      {[0, 1].map(j => (
                        <td key={j} className="p-1 min-w-[13rem]"><TeacherSelect label={`Juré ${j + 1}`} disabled={readOnly} value={p.jury[j] || ''} teachers={db.teachers} warn={conflictOf(p, p.jury[j] || '', i)} onChange={v => { const jury = [p.jury[0] || '', p.jury[1] || '']; jury[j] = v; editPassage(i, { jury }); }} /></td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {load.size > 0 && (
            <div className="mt-4">
              <h4 className="font-semibold text-sm mb-2">Charge des jurés</h4>
              <div className="flex flex-wrap gap-2">{[...load.entries()].sort((a, b) => b[1].min - a[1].min).map(([n, v]) => <Badge key={n}>{n} : {v.n} passage(s), {hours(v.min)}</Badge>)}</div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
