import React, { useMemo, useState } from 'react';
import { Wand2, CheckCircle2, Download, Printer, Plus, Trash2 } from 'lucide-react';
import { PageProps, Card, Stat, Badge, Button, Field, inputCls, frDate } from './ui';
import { DatesEditor, PausesEditor, TeacherSelect } from './oralUi';
import { contextFromDb, teacherName } from '../../domain/context';
import { examinerBusy } from '../../domain/surveillance';
import { DEFAULT_EAF, eafPassageTimes, eafTimes } from '../../domain/oralDuties';
import { EafResult, eafCandidates, jurorConflict, scheduleEaf, suggestEafJuries } from '../../domain/oralsExam';
import { isFrenchTeacher } from '../../domain/disciplines';
import { frDateShort } from '../../domain/imports';
import { timeToMinSafe } from '../../domain/enrollment';
import { can, isReadOnly, withAudit } from '../../domain/store';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { EafJury, EafOral, EafPassage } from '../../types';

const HEAD = ['Nom', 'Prénom', 'Né(e) le', 'Date', 'Accueil', 'Heure de début de préparation', 'Heure de passage', 'Salle'];

export function OralEaf({ db, updateDb }: PageProps) {
  const cfg: EafOral = db.orals?.eaf || DEFAULT_EAF;
  const readOnly = isReadOnly(db.session) || !can(db.uiState.currentRole, 'modifier');
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const env = useMemo(() => ({ teachers: db.teachers, busy: examinerBusy(ctx, 'eaf'), exams: db.exams }), [ctx, db.teachers, db.exams]);
  const [result, setResult] = useState<EafResult | null>(null);
  const [keep, setKeep] = useState(false);
  const [nbJuries, setNbJuries] = useState(3);
  const [msg, setMsg] = useState<string[]>([]);

  const save = (patch: Partial<EafOral>, audit?: string) => updateDb(prev => {
    const next = { ...prev, orals: { ...(prev.orals || {}), eaf: { ...(prev.orals?.eaf || DEFAULT_EAF), ...patch } } };
    return audit ? withAudit(next, audit) : next;
  });
  const candidates = eafCandidates(db.students);
  const byId = new Map(db.students.map(s => [s.id, s]));
  const passages = result?.passages || cfg.passages;
  const times = eafPassageTimes(cfg);
  const capacity = cfg.juries.reduce((a, j) => a + j.dates.length * times.length, 0);
  const french = db.teachers.filter(isFrenchTeacher);

  const setJury = (id: string, patch: Partial<EafJury>) => save({ juries: cfg.juries.map(j => (j.id === id ? { ...j, ...patch } : j)) });
  const suggest = () => {
    const r = suggestEafJuries(cfg, env, nbJuries, db.rooms.filter(x => !x.isSpecial).map(x => x.nom).filter(n => !cfg.juries.some(j => j.room === n)));
    if (cfg.juries.length && !confirm('Remplacer les jurys actuels par une proposition automatique ?')) return;
    save({ juries: r.juries, passages: [] }, 'Proposition de jurys d\'EAF');
    setMsg(r.warnings);
  };
  const run = () => { const r = scheduleEaf(cfg, db.students, env, keep); setResult(r); setMsg(r.warnings); };
  const apply = () => { if (!result) return; save({ passages: result.passages }, 'Planification de l\'oral de français (EAF)'); setResult(null); };
  const setPassages = (list: EafPassage[]) => (result ? setResult({ ...result, passages: list }) : save({ passages: list }));

  /** Lignes du planning d'un jury pour une date, avec les lignes « Pause » et les créneaux libres. */
  const rowsFor = (j: EafJury, date: string, withFree: boolean) => {
    const own = passages.filter(p => p.juryId === j.id && p.date === date);
    const slotTimes = [...new Set([...(withFree ? times : []), ...own.map(p => p.passage)])].sort();
    const rows: ({ kind: 'pause'; label: string; start: string; end: string } | { kind: 'slot'; passage: string; p?: EafPassage })[] = [];
    let prevEnd = -1;
    slotTimes.forEach(t => {
      (cfg.pauses || []).forEach(pz => {
        const ps = timeToMinSafe(pz.start);
        if (ps >= prevEnd && ps < timeToMinSafe(t) && prevEnd >= 0) rows.push({ kind: 'pause', label: pz.label || 'Pause', start: pz.start, end: pz.end });
      });
      rows.push({ kind: 'slot', passage: t, p: own.find(p => p.passage === t) });
      prevEnd = timeToMinSafe(t) + (cfg.passage || 0);
    });
    return rows;
  };
  const exportRows = (j: EafJury, date: string) => rowsFor(j, date, false).map(r => {
    if (r.kind === 'pause') return ['Pause', r.label !== 'Pause' ? r.label : '', '', frDateShort(date), '', r.start, r.end, ''];
    const s = r.p ? byId.get(r.p.studentId) : undefined;
    const t = eafTimes(cfg, r.passage);
    return [s?.nom || '', s?.prenom || '', frDateShort(s?.dateNaissance), frDateShort(date), t.accueil, t.prep, t.passage, j.room];
  });
  const groups = () => cfg.juries.flatMap(j => [...j.dates].sort().filter(d => passages.some(p => p.juryId === j.id && p.date === d)).map(d => ({ j, d })));

  const placed = new Set(passages.map(p => p.studentId));
  const assignTo = (j: EafJury, date: string, passage: string, studentId: string) => {
    let list = passages.filter(p => !(p.juryId === j.id && p.date === date && p.passage === passage));
    const current = passages.find(p => p.juryId === j.id && p.date === date && p.passage === passage);
    if (studentId) {
      const prev = list.find(p => p.studentId === studentId);
      list = list.filter(p => p.studentId !== studentId);
      // Échange : l'élève remplacé prend l'ancien créneau de l'élève déplacé
      if (prev && current) list.push({ ...prev, studentId: current.studentId });
      list.push({ studentId, juryId: j.id, date, passage });
    }
    setPassages(list);
  };

  const examinerWarn = (j: EafJury) => {
    if (!j.examiner) return null;
    const t = db.teachers.find(x => teacherName(x) === j.examiner);
    if (!t) return 'Enseignant inconnu';
    if (!isFrenchTeacher(t)) return 'Pas professeur de français';
    for (const d of j.dates) {
      const own = passages.filter(p => p.juryId === j.id && p.date === d);
      for (const p of own) {
        const s = timeToMinSafe(p.passage);
        const c = jurorConflict(t, { date: d, start: s, end: s + cfg.passage }, env);
        if (c) return `${frDate(d)} ${p.passage} : ${c}`;
      }
    }
    return null;
  };

  return (
    <div className="space-y-6">
      <Card title="1. Horaires de passage">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <Field label="Dates de l'oral"><DatesEditor dates={cfg.dates} disabled={readOnly} onChange={dates => save({ dates, juries: cfg.juries.map(j => ({ ...j, dates: j.dates.filter(d => dates.includes(d)).length ? j.dates.filter(d => dates.includes(d)) : [...dates] })) })} /></Field>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="Accueil du 1er candidat"><input type="time" className={inputCls} disabled={readOnly} value={cfg.firstAccueil} onChange={e => save({ firstAccueil: e.target.value })} /></Field>
              <Field label="Fin de journée"><input type="time" className={inputCls} disabled={readOnly} value={cfg.endTime} onChange={e => save({ endTime: e.target.value })} /></Field>
              <Field label="Un candidat toutes les (min)"><input type="number" min={5} className={inputCls} disabled={readOnly} value={cfg.interval} onChange={e => save({ interval: Math.max(5, Number(e.target.value) || 5) })} /></Field>
              <Field label="Accueil → préparation (min)"><input type="number" min={0} className={inputCls} disabled={readOnly} value={cfg.accueilBefore} onChange={e => save({ accueilBefore: Math.max(0, Number(e.target.value) || 0) })} /></Field>
              <Field label="Préparation (min)"><input type="number" min={0} className={inputCls} disabled={readOnly} value={cfg.prep} onChange={e => save({ prep: Math.max(0, Number(e.target.value) || 0) })} /></Field>
              <Field label="Passage (min)"><input type="number" min={5} className={inputCls} disabled={readOnly} value={cfg.passage} onChange={e => save({ passage: Math.max(5, Number(e.target.value) || 5) })} /></Field>
            </div>
            <Field label="Pauses (lignes « Pause » du planning imprimé)"><PausesEditor pauses={cfg.pauses} showRestart disabled={readOnly} onChange={pauses => save({ pauses })} /><p className="text-xs text-slate-500 mt-1">« Reprise avec accueil » (pause méridienne) : le premier candidat de l'après-midi est accueilli à la fin de la pause et ne prépare pas pendant la pause.</p></Field>
          </div>
          <div>
            <h4 className="text-sm font-semibold mb-2">Journée type d'un examinateur ({times.length} candidats)</h4>
            <div className="max-h-80 overflow-y-auto border border-slate-100 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-500 sticky top-0"><tr><th className="p-1.5">Accueil</th><th className="p-1.5">Préparation</th><th className="p-1.5">Passage</th></tr></thead>
                <tbody>
                  {times.map((t, k) => {
                    const x = eafTimes(cfg, t);
                    const pz = (cfg.pauses || []).find(p => k > 0 && timeToMinSafe(p.start) >= timeToMinSafe(times[k - 1]) + cfg.passage - 1 && timeToMinSafe(p.start) < timeToMinSafe(t));
                    return (
                      <React.Fragment key={t}>
                        {pz && <tr className="bg-slate-100 italic"><td className="p-1.5" colSpan={3}>{pz.label || 'Pause'} : {pz.start} – {pz.end}</td></tr>}
                        <tr className="border-t border-slate-100"><td className="p-1.5">{x.accueil}</td><td className="p-1.5">{x.prep} – {x.passage}</td><td className="p-1.5">{x.passage} – {x.fin}</td></tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Card>

      <Card title="2. Jurys : une salle et un examinateur (professeur de français) par série d'élèves" actions={<>
        <span className="flex items-center gap-2 text-sm">Proposer<input type="number" min={1} max={20} aria-label="Nombre de jurys" className={inputCls + ' w-16'} value={nbJuries} onChange={e => setNbJuries(Math.max(1, Number(e.target.value) || 1))} />jury(s)</span>
        <Button variant="secondary" disabled={readOnly || !cfg.dates.length} onClick={suggest}><Wand2 size={16} />Proposer</Button>
        <Button variant="secondary" disabled={readOnly} onClick={() => save({ juries: [...cfg.juries, { id: `eaf-${Date.now().toString(36)}`, room: '', examiner: '', dates: [...cfg.dates] }] })}><Plus size={16} />Ajouter un jury</Button>
      </>}>
        <p className="text-sm text-slate-600 mb-3">{french.length} professeur(s) de français dans la liste. Seuls les professeurs de français peuvent être examinateurs.</p>
        {cfg.juries.length === 0 ? <p className="text-sm text-slate-500">Aucun jury.</p> : (
          <div className="space-y-2">
            {cfg.juries.map((j, k) => (
              <div key={j.id} className="flex flex-wrap gap-3 items-start p-3 rounded-xl border border-slate-200">
                <span className="font-bold text-sm mt-2">Jury {k + 1}</span>
                <Field label="Salle">
                  <select className={inputCls} disabled={readOnly} value={j.room} onChange={e => setJury(j.id, { room: e.target.value })}>
                    <option value="">—</option>{[...new Set([...db.rooms.map(r => r.nom), j.room].filter(Boolean))].map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </Field>
                <div className="min-w-[16rem]"><Field label="Examinateur"><TeacherSelect label="Examinateur" disabled={readOnly} value={j.examiner} teachers={db.teachers} filter={isFrenchTeacher} warn={examinerWarn(j)} onChange={v => setJury(j.id, { examiner: v })} /></Field></div>
                <Field label="Dates">
                  <div className="flex flex-wrap gap-2 mt-1">
                    {[...cfg.dates].sort().map(d => <label key={d} className="flex items-center gap-1 text-sm"><input type="checkbox" disabled={readOnly} checked={j.dates.includes(d)} onChange={e => setJury(j.id, { dates: e.target.checked ? [...j.dates, d].sort() : j.dates.filter(x => x !== d) })} />{frDate(d)}</label>)}
                  </div>
                </Field>
                <span className="flex-1" />
                <Button variant="ghost" disabled={readOnly} onClick={() => { if (confirm('Supprimer ce jury et ses passages ?')) save({ juries: cfg.juries.filter(x => x.id !== j.id), passages: cfg.passages.filter(p => p.juryId !== j.id) }); }}><Trash2 size={16} /></Button>
              </div>
            ))}
          </div>
        )}
        {msg.length > 0 && <ul className="mt-3 text-sm text-amber-800 list-disc ml-5">{msg.map((m, k) => <li key={k}>{m}</li>)}</ul>}
      </Card>

      <Card title="3. Répartition des candidats" actions={<>
        <Button variant="secondary" disabled={!passages.length} onClick={() => exportXlsx('Planning_oral_EAF.xlsx', groups().map(({ j, d }) => ({ name: `${j.room || 'Salle'} ${d.slice(5)}`, rows: [[`Examinateur : ${j.examiner} – salle ${j.room} – ${frDate(d)}`], HEAD, ...exportRows(j, d)] })))}><Download size={16} />Excel</Button>
        <Button variant="secondary" disabled={!passages.length} onClick={() => pdfTable(db, 'Planning EAF – oral', HEAD, [], {
          filename: 'Planning_EAF_oral.pdf',
          groups: groups().map(({ j, d }) => ({ title: `${frDate(d)} – salle ${j.room} – examinateur : ${j.examiner}`, body: exportRows(j, d) })),
          highlight: row => row[0] === 'Pause',
        })}><Printer size={16} />Imprimer le planning</Button>
      </>}>
        <p className="text-sm text-slate-600 mb-3">Les élèves de Première sont répartis en séries (classe puis ordre alphabétique) : chaque jury reçoit une part équilibrée. Un élève n'est pas interrogé par son propre professeur (si les classes des professeurs sont renseignées), ni pendant un écrit.</p>
        <div className="flex flex-wrap gap-3 items-center">
          <Button disabled={readOnly || !cfg.juries.length} onClick={run}><Wand2 size={16} />Répartir les candidats</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />Conserver les passages existants</label>
          {result && <><Button variant="secondary" onClick={() => setResult(null)}>Annuler</Button><Button onClick={apply}><CheckCircle2 size={16} />Appliquer</Button></>}
        </div>
        {result && result.unplaced.length > 0 && <ul className="mt-3 text-sm text-rose-800 list-disc ml-5">{result.unplaced.map(u => { const s = byId.get(u.id); return <li key={u.id}>{s ? `${s.nom} ${s.prenom} (${s.classe})` : u.id} : {u.reason}</li>; })}</ul>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <Stat label="Candidats (Première)" value={candidates.length} />
          <Stat label="Placés" value={placed.size} tone={placed.size >= candidates.length && candidates.length ? 'good' : 'warn'} />
          <Stat label="Places disponibles" value={capacity} tone={capacity >= candidates.length ? 'good' : 'bad'} />
          <Stat label="Jurys" value={cfg.juries.length} />
        </div>
      </Card>

      {cfg.juries.map(j => [...j.dates].sort().map(d => {
        const rows = rowsFor(j, d, true);
        if (!rows.length) return null;
        return (
          <Card key={`${j.id}-${d}`} title={<span>{frDate(d)} – salle {j.room || '?'} – <span className="font-normal">examinateur : {j.examiner || 'à désigner'}</span> {result && <Badge tone="info">proposition</Badge>}</span>}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left"><tr>{['Élève', 'Né(e) le', 'Accueil', 'Début préparation', 'Passage', 'Salle'].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r, k) => r.kind === 'pause'
                    ? <tr key={k} className="bg-slate-100 italic"><td className="p-2" colSpan={6}>{r.label} : {r.start} – {r.end}</td></tr>
                    : (() => {
                      const t = eafTimes(cfg, r.passage);
                      const s = r.p ? byId.get(r.p.studentId) : undefined;
                      return (
                        <tr key={k}>
                          <td className="p-1 min-w-[16rem]">
                            <select aria-label={`Élève ${r.passage}`} disabled={readOnly} className={inputCls} value={r.p?.studentId || ''} onChange={e => assignTo(j, d, r.passage, e.target.value)}>
                              <option value="">— libre —</option>
                              {[...candidates].sort((a, b) => a.nom.localeCompare(b.nom)).map(c => <option key={c.id} value={c.id}>{c.nom} {c.prenom} ({c.classe}){placed.has(c.id) && c.id !== r.p?.studentId ? ' – déjà placé' : ''}</option>)}
                            </select>
                          </td>
                          <td className="p-2">{frDateShort(s?.dateNaissance)}</td>
                          <td className="p-2 tabular-nums">{t.accueil}</td>
                          <td className="p-2 tabular-nums">{t.prep}</td>
                          <td className="p-2 tabular-nums font-semibold">{t.passage}</td>
                          <td className="p-2">{j.room}</td>
                        </tr>
                      );
                    })())}
                </tbody>
              </table>
            </div>
          </Card>
        );
      }))}
    </div>
  );
}
