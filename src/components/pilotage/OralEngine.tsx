import React, { useMemo, useState } from 'react';
import { Mic, Wand2, CheckCircle2, Download, Printer, ArrowRightLeft } from 'lucide-react';
import { PageProps, Page, Card, Stat, Badge, Button, Field, inputCls, frDate } from './ui';
import { contextFromDb } from '../../domain/context';
import { examinerBusy } from '../../domain/surveillance';
import { DEFAULT_ORAL_RULES, OralRules, OralScheduleResult, moveOralCandidate, oralCandidates, oralPlanningFromJuries, scheduleOrals } from '../../domain/orals';
import { fmtHHMM, timeToMinSafe } from '../../domain/enrollment';
import { can, isFrozen, isReadOnly, withAudit } from '../../domain/store';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { Jury, OralConfig } from '../../types';

export function OralEngine({ db, updateDb, go }: PageProps) {
  const role = db.uiState.currentRole;
  const cfg: OralConfig | undefined = db.oralConfig;
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const input = useMemo(() => ({ exams: db.exams, teachers: db.teachers, busy: examinerBusy(ctx) }), [ctx, db.exams, db.teachers]);
  const [rules, setRules] = useState<OralRules>(DEFAULT_ORAL_RULES);
  const [regen, setRegen] = useState(true);
  const [result, setResult] = useState<OralScheduleResult | null>(null);
  const [move, setMove] = useState({ student: '', jury: '', slot: '' });
  const [moveMsg, setMoveMsg] = useState('');
  const readOnly = isReadOnly(db.session) || !can(role, 'generer');

  if (!cfg || !(cfg.juries || []).length || !(cfg.dates || []).length) {
    return (
      <Page title="Planification automatique des oraux" icon={Mic}>
        <Card><p className="text-sm">Définissez d'abord le type d'oral, les dates, les horaires et les jurys (commissions, salles, examinateurs) dans <Button variant="secondary" onClick={() => go?.('sec-oral-config')}>Épreuve orale &gt; Configuration</Button></p></Card>
      </Page>
    );
  }

  const candidates = oralCandidates(db.students, cfg);
  const juries = result?.juries || cfg.juries;
  const byId = new Map(db.students.map(s => [s.id, s]));
  const placed = new Set(juries.flatMap(j => j.slots.map(s => s.studentId).filter(Boolean)));

  const run = () => { setMoveMsg(''); setResult(scheduleOrals(candidates, cfg, input, rules, regen)); };

  const save = (next: Jury[], label: string) => {
    if (isFrozen(db.session) && !confirm('Session publiée : ce changement rendra des convocations obsolètes. Continuer ?')) return false;
    updateDb(prev => withAudit({
      ...prev,
      oralConfig: { ...(prev.oralConfig as OralConfig), juries: next },
      oralPlanning: oralPlanningFromJuries(next, prev.oralConfig as OralConfig),
    }, label, `${next.reduce((a, j) => a + j.slots.filter(s => s.studentId).length, 0)} candidat(s) planifié(s)`));
    return true;
  };

  const doMove = () => {
    setMoveMsg('');
    const res = moveOralCandidate(juries, move.student, move.jury, Number(move.slot), db.students, cfg, input, rules);
    if (!res.ok) { setMoveMsg(res.reason || 'Déplacement impossible.'); return; }
    if (result) setResult({ ...result, juries: res.juries! });
    else if (save(res.juries!, 'Changement de créneau d\'oral')) setMoveMsg('Créneau modifié. Pensez à rééditer la convocation du candidat.');
  };

  const listRows = (j: Jury) => j.slots.map(s => {
    const st = s.studentId ? byId.get(s.studentId) : undefined;
    return [frDate(s.date), fmtHHMM(timeToMinSafe(s.start) - (cfg.durationPrep || 0)), s.start, s.end, st ? `${st.nom} ${st.prenom}` : '— libre —', st?.classe || ''];
  });

  return (
    <Page title="Planification automatique des oraux" subtitle={`${cfg.type} – ${cfg.dates.length} date(s) – préparation ${cfg.durationPrep} min, passage ${cfg.durationPassage} min, pause ${cfg.breakTime || 0} min`} icon={Mic}
      actions={<>
        <Button variant="secondary" onClick={() => exportXlsx('Listes_passage_oraux.xlsx', juries.map(j => ({ name: j.name, rows: [['Date', 'Préparation', 'Passage', 'Fin', 'Candidat', 'Classe'], ...listRows(j)] })))}><Download size={16} />Excel</Button>
        <Button variant="secondary" onClick={() => pdfTable(db, 'Listes de passage', ['Date', 'Préparation', 'Passage', 'Fin', 'Candidat', 'Classe', 'Émargement'], [], {
          filename: 'Listes_passage_oraux.pdf',
          groups: juries.map(j => ({ title: `${j.name} – salle ${j.room} – ${j.teachers.join(', ') || 'examinateur à désigner'}`, body: listRows(j).map(r => [...r, '']) })),
        })}><Printer size={16} />Listes de passage (PDF)</Button>
      </>}>
      <Card title="Règles de calcul des horaires">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Pause méridienne – début"><input type="time" className={inputCls} value={rules.lunchStart || ''} onChange={e => setRules({ ...rules, lunchStart: e.target.value || undefined })} /></Field>
          <Field label="Pause méridienne – fin"><input type="time" className={inputCls} value={rules.lunchEnd || ''} onChange={e => setRules({ ...rules, lunchEnd: e.target.value || undefined })} /></Field>
          <Field label="Pause du jury tous les N passages" hint="0 = aucune"><input type="number" min={0} className={inputCls} value={rules.pauseEvery} onChange={e => setRules({ ...rules, pauseEvery: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          <Field label="Durée de cette pause (min)"><input type="number" min={0} className={inputCls} value={rules.pauseDuration} onChange={e => setRules({ ...rules, pauseDuration: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          <Field label="Ordre de passage"><select className={inputCls} value={rules.order} onChange={e => setRules({ ...rules, order: e.target.value as OralRules['order'] })}><option value="classe">Par classe puis alphabétique</option><option value="alphabetique">Alphabétique</option><option value="liste">Ordre de la liste des élèves</option></select></Field>
          <Field label="Remplissage"><select className={inputCls} value={rules.fill} onChange={e => setRules({ ...rules, fill: e.target.value as OralRules['fill'] })}><option value="parallele">Tous les jurys en parallèle</option><option value="sequentiel">Jury par jury</option></select></Field>
          <Field label="Créneaux"><label className="flex items-center gap-2 text-sm mt-2"><input type="checkbox" checked={regen} onChange={e => setRegen(e.target.checked)} />Recalculer les créneaux selon ces règles</label></Field>
          <Field label="Contraintes">
            <label className="flex items-center gap-2 text-sm mt-2"><input type="checkbox" checked={rules.avoidOwnTeacher} onChange={e => setRules({ ...rules, avoidOwnTeacher: e.target.checked })} />Pas d'examinateur de la classe du candidat</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rules.keepExisting} onChange={e => setRules({ ...rules, keepExisting: e.target.checked })} />Conserver les candidats déjà placés</label>
          </Field>
        </div>
        <div className="flex gap-2 mt-4">
          <Button disabled={readOnly} onClick={run}><Wand2 size={16} />Calculer le planning</Button>
          {result && <><Button variant="secondary" onClick={() => setResult(null)}>Annuler</Button><Button onClick={() => { if (save(result.juries, 'Planification automatique des oraux')) setResult(null); }}><CheckCircle2 size={16} />Appliquer</Button></>}
        </div>
        <p className="text-xs text-slate-500 mt-2">Le classement des examinateurs par classe utilise le champ « Classes enseignées » des enseignants (import ou fiche).</p>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Candidats concernés" value={candidates.length} />
        <Stat label="Placés" value={placed.size} tone={placed.size >= candidates.length ? 'good' : 'warn'} />
        <Stat label="Créneaux libres" value={juries.reduce((a, j) => a + j.slots.filter(s => !s.studentId).length, 0)} />
        <Stat label="Jurys" value={juries.length} />
      </div>

      {result && result.unplaced.length > 0 && (
        <Card title="Candidats non placés">
          <ul className="text-sm divide-y divide-slate-100">{result.unplaced.map(u => <li key={u.student.id} className="py-1"><strong>{u.student.nom} {u.student.prenom}</strong> ({u.student.classe}) – {u.reason}</li>)}</ul>
        </Card>
      )}

      <Card title={<span className="flex items-center gap-2"><ArrowRightLeft size={18} />Changement de créneau (absence, contrainte…)</span>}>
        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <Field label="Candidat"><select className={inputCls} value={move.student} onChange={e => setMove({ ...move, student: e.target.value })}><option value="">Choisir…</option>{candidates.map(s => <option key={s.id} value={s.id}>{s.nom} {s.prenom} ({s.classe}){placed.has(s.id) ? '' : ' – non placé'}</option>)}</select></Field>
          <Field label="Jury"><select className={inputCls} value={move.jury} onChange={e => setMove({ ...move, jury: e.target.value, slot: '' })}><option value="">Choisir…</option>{juries.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}</select></Field>
          <Field label="Créneau"><select className={inputCls} value={move.slot} onChange={e => setMove({ ...move, slot: e.target.value })}><option value="">Choisir…</option>{(juries.find(j => j.id === move.jury)?.slots || []).map((s, i) => { const o = s.studentId ? byId.get(s.studentId) : undefined; return <option key={i} value={i}>{frDate(s.date)} {s.start} {o ? `(échange avec ${o.nom})` : '(libre)'}</option>; })}</select></Field>
          <Button disabled={readOnly || !move.student || !move.jury || move.slot === ''} onClick={doMove}>Déplacer</Button>
        </div>
        {moveMsg && <p role="status" className="mt-3 text-sm font-semibold">{moveMsg}</p>}
        <p className="text-xs text-slate-500 mt-2">Le déplacement est refusé s'il crée un conflit (écrit simultané, examinateur indisponible ou de la classe). Un échange vérifie les deux candidats.</p>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        {juries.map(j => (
          <Card key={j.id} title={<span>{j.name} <Badge>{j.room || 'salle ?'}</Badge></span>}>
            <p className="text-xs text-slate-500 mb-2">Examinateur(s) : {j.teachers.join(', ') || <span className="text-rose-600 font-semibold">à désigner</span>}</p>
            <div className="max-h-80 overflow-y-auto text-sm divide-y divide-slate-100">
              {j.slots.map((s, i) => { const st = s.studentId ? byId.get(s.studentId) : undefined; return (
                <div key={i} className="py-1 flex gap-3"><span className="font-mono tabular-nums w-40 shrink-0">{s.date.slice(5)} {s.start}-{s.end}</span>{st ? <span>{st.nom} {st.prenom} <span className="text-slate-400">{st.classe}</span></span> : <span className="text-slate-300">libre</span>}</div>
              ); })}
            </div>
          </Card>
        ))}
      </div>
    </Page>
  );
}
