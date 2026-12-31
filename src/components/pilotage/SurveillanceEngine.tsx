import React, { useMemo, useState } from 'react';
import { Wand2, Scale, Lock, Unlock, Download, Printer, CheckCircle2, AlertTriangle } from 'lucide-react';
import { PageProps, Page, Card, Stat, Badge, Button, Field, DataTable, inputCls, hours, frDate } from './ui';
import { contextFromDb, teacherName } from '../../domain/context';
import { SurveillanceResult, buildNeeds, buildReport, generateSurveillance, keyWindow, teacherDuties, weekdayName, replacementCandidates } from '../../domain/surveillance';
import { candidateWindows, fmtMin, isAmenage, roomIndex, seatFor } from '../../domain/enrollment';
import { parseKey } from '../../domain/planningKeys';
import { can, isFrozen, isReadOnly, withAudit } from '../../domain/store';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { Teacher } from '../../types';
import { UnavailabilityInput } from './UnavailabilityInput';
import { hoursRecap } from '../../domain/hoursRecap';

export function SurveillanceEngine({ db, updateDb }: PageProps) {
  const role = db.uiState.currentRole;
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const needs = useMemo(() => buildNeeds(ctx, ctx), [ctx]);
  const current = useMemo(() => buildReport(ctx, db.planning, needs), [ctx, db.planning, needs]);
  const [proposal, setProposal] = useState<(SurveillanceResult & { ignoreLocks?: boolean }) | null>(null);
  const [unavFilter, setUnavFilter] = useState('');
  const [replacementKey, setReplacementKey] = useState('');
  const [replacementTeacher, setReplacementTeacher] = useState('');
  const [unav, setUnav] = useState({ teacher: '', date: '', start: '08:00', end: '12:00', motif: '', weekday: '' });
  const report = proposal?.report || current;
  const replacementNeeds = needs.filter(n => !!db.planning[n.key]);
  const replacementOptions = useMemo(() => replacementKey ? replacementCandidates(ctx, replacementKey) : [], [ctx, db.planning, replacementKey]);
  const applyReplacement = () => {
    if (!replacementKey || !replacementTeacher) return;
    const previous = db.planning[replacementKey];
    updateDb(prev => withAudit({ ...prev, planning: { ...prev.planning, [replacementKey]: replacementTeacher } },
      'Remplacement volant proposé et appliqué', `${previous} remplacé par ${replacementTeacher} – ${replacementKey}`));
    setReplacementKey('');
    setReplacementTeacher('');
  };
  const readOnly = isReadOnly(db.session) || !can(role, 'generer');

  const run = (mode: 'completer' | 'reequilibrer', ignoreLocks = false) => setProposal({ ...generateSurveillance(ctx, { mode, ignoreLocks }), ignoreLocks });

  // Recalcule uniquement les postes des salles accueillant des élèves avec aménagements.
  // Les autres affectations et tous les postes verrouillés sont conservés.
  const runAmenagements = () => {
    const seats = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
    const roomByName = new Map(ctx.rooms.map(r => [r.nom, r]));
    const targetRoomsByExam = new Map<number, Set<string>>();
    needs.forEach(n => {
      if (!n.room) return;
      const examIndexes = n.examIdxs || [n.examIdx];
      const roomIsAmenagee = !!(roomByName.get(n.room)?.isAmen || roomByName.get(n.room)?.isTT);
      const hasAmenage = examIndexes.some(ei => {
        const exam = ctx.exams[ei];
        return !!exam && ctx.students.some(s => isAmenage(s) && seatFor(s.id, exam, seats) === n.room && candidateWindows(s, exam).length > 0);
      });
      if (!roomIsAmenagee && !hasAmenage) return;
      examIndexes.forEach(ei => {
        if (!targetRoomsByExam.has(ei)) targetRoomsByExam.set(ei, new Set());
        targetRoomsByExam.get(ei)!.add(n.room!);
      });
    });
    if (targetRoomsByExam.size === 0) { alert('Aucune salle avec élève bénéficiant d’un aménagement (PAP, PPS, tiers-temps, aide humaine ou matérielle) n’a été détectée.'); return; }
    const isTargetKey = (key: string) => {
      const parsed = parseKey(key);
      return !!parsed && !parsed.volant && !!parsed.room && !!targetRoomsByExam.get(parsed.examIdx)?.has(parsed.room);
    };
    const currentPlanning = db.planning || {};
    const keptPlanning = Object.fromEntries(Object.entries(currentPlanning).filter(([key, name]) => !!name && (!isTargetKey(key) || !!db.planningLocks?.[key])));
    const frozenKeys = Object.fromEntries(Object.entries(currentPlanning).filter(([key, name]) => !!name && (!isTargetKey(key) || !!db.planningLocks?.[key])).map(([key]) => [key, true]));
    const scopedContext = { ...ctx, planning: keptPlanning, planningLocks: frozenKeys };
    const result = generateSurveillance(scopedContext, { mode: 'reequilibrer' });
    const changes = [...new Set([...Object.keys(currentPlanning), ...Object.keys(result.planning)])]
      .map(key => ({ key, before: currentPlanning[key] || undefined, after: result.planning[key] || undefined }))
      .filter(change => change.before !== change.after);
    setProposal({ ...result, changes });
  };
  // Surveillances verrouillées : « Rééquilibrer » ne les déplace pas. Quand elles sont nombreuses, l'équilibre est bloqué.
  const lockedCount = Object.entries(db.planning).filter(([k, v]) => v && db.planningLocks?.[k]).length;
  const assignedCount = Object.values(db.planning).filter(Boolean).length;
  const rebalanceAll = () => {
    if (!confirm(`Rééquilibrer toutes les surveillances, y compris les ${lockedCount} verrouillée(s) ?\n\nLes verrous seront retirés si vous appliquez la proposition. Rien n'est modifié avant « Appliquer ».`)) return;
    run('reequilibrer', true);
  };

  const apply = () => {
    if (!proposal) return;
    if (isFrozen(db.session) && !confirm('Session publiée : appliquer ces changements rendra des convocations obsolètes (elles seront listées dans Contrôle & publication). Continuer ?')) return;
    updateDb(prev => withAudit({ ...prev, planning: proposal.planning, ...(proposal.ignoreLocks ? { planningLocks: {} } : {}) },
      proposal.ignoreLocks ? 'Rééquilibrage de toutes les surveillances (verrous retirés)' : 'Application du moteur de surveillance',
      `${proposal.changes.length} modification(s), couverture ${Math.round(proposal.report.coverage * 100)} %`));
    setProposal(null);
  };

  const lockAll = (lock: boolean) => updateDb(prev => withAudit({
    ...prev,
    planningLocks: lock ? Object.fromEntries(Object.entries(prev.planning).filter(([, v]) => v).map(([k]) => [k, true])) : {},
  }, lock ? 'Verrouillage de toutes les surveillances' : 'Déverrouillage de toutes les surveillances'));

  const updateTeacher = (id: Teacher['id'], patch: Partial<Teacher>) =>
    updateDb(prev => ({ ...prev, teachers: prev.teachers.map(t => (t.id === id ? { ...t, ...patch } : t)) }));

  const addUnav = () => {
    const t = db.teachers.find(x => String(x.id) === unav.teacher);
    if (!t || (!unav.date && unav.weekday === '') || unav.end <= unav.start) return alert('Choisissez un enseignant, une date (ou un jour de la semaine) et une plage horaire valide.');
    if (unav.date) {
      updateTeacher(t.id, { unavailabilitySlots: [...(t.unavailabilitySlots || []), { date: unav.date, start: unav.start, end: unav.end, motif: unav.motif }] });
      updateDb(prev => withAudit(prev, 'Indisponibilité ajoutée', `${teacherName(t)} le ${unav.date} ${unav.start}-${unav.end}`));
    } else {
      updateTeacher(t.id, { weeklyUnavailability: [...(t.weeklyUnavailability || []), { weekday: Number(unav.weekday), start: unav.start, end: unav.end, label: unav.motif || undefined }] });
      updateDb(prev => withAudit(prev, 'Indisponibilité récurrente ajoutée', `${teacherName(t)} chaque ${weekdayName(Number(unav.weekday))} ${unav.start}-${unav.end}`));
    }
  };

  // Récapitulatif des heures : équilibre sur les heures en salle (volants non comptés), cible de chacun
  // (moyenne, ou part au prorata des heures d'enseignement), écart à la cible et raison des enseignants sans surveillance
  const recap = useMemo(() => hoursRecap(ctx, report), [ctx, report]);
  const signed = (d: number) => `${d >= 0 ? '+' : '−'}${hours(Math.abs(d))}`;
  // Police standard du PDF : pas de signe « − » (U+2212), on écrit un tiret
  const signedPdf = (d: number) => `${d >= 0 ? '+' : '-'}${hours(Math.abs(d))}`;
  const exportRecap = () => pdfTable(db, 'Récapitulatif des heures de surveillance',
    ['Enseignant', 'Discipline', 'Surveillances', 'Heures en salle', ...(recap.prorata ? ["H. d'enseignement", 'Cible'] : []),
      recap.prorata ? 'Écart à la cible' : 'Écart à la moyenne', 'Volants (hors équilibre)', 'Remarque'],
    recap.rows.map(x => [x.report.name, x.discipline, x.report.count, hours(x.report.minutes),
      ...(recap.prorata ? [x.teachingHours ? `${x.teachingHours} h` : '–', x.active ? hours(x.target) : '–'] : []),
      x.active ? signedPdf(x.gap) : '–', x.report.volants ? `${x.report.volants} (${hours(x.report.volantMinutes)})` : '–', x.remark]),
    {
      filename: `Recapitulatif_heures_${db.uiState.activeDataset}.pdf`, landscape: true,
      subtitle: [recap.period, `Heures en salle (volants non comptés${recap.prorata ? ", au prorata des heures d'enseignement" : ''}) – moyenne ${hours(recap.mean)} – écart-type ${recap.prorata ? 'à la cible ' : ''}${hours(recap.stdev)} – min ${hours(recap.minMinutes)} / max ${hours(recap.maxMinutes)}`].filter(Boolean).join('\n'),
    });

  const needsByKey = new Map(needs.map(n => [n.key, n]));
  const rowsFor = (planning: Record<string, string>) => Object.entries(planning).filter(([, v]) => v).map(([k, v]) => {
    const w = keyWindow(k, ctx, needsByKey);
    return { k, v, w };
  }).filter(r => r.w).sort((a, b) => a.w!.date.localeCompare(b.w!.date) || a.w!.start - b.w!.start || String(a.w!.room).localeCompare(String(b.w!.room)));

  const exportExcel = () => exportXlsx(`Surveillances_${db.uiState.activeDataset}.xlsx`, [
    { name: 'Affectations', rows: [['Date', 'Début', 'Fin', 'Épreuve', 'Salle', 'Type', 'Poste', 'Enseignant', 'Verrouillé'], ...rowsFor(db.planning).map(({ k, v, w }) => [w!.date, fmtMin(w!.start), fmtMin(w!.end), w!.examName, w!.room || 'Volant', w!.type === 'tt' ? 'Tiers-temps' : 'Standard', w!.post + 1, v, db.planningLocks?.[k] ? 'oui' : ''])] },
    { name: 'Service enseignants', rows: [['Enseignant', 'Surveillances', 'Heures', 'Volants', 'Heures volant'], ...current.perTeacher.map(t => [t.name, t.count, Math.round(t.minutes / 6) / 10, t.volants, Math.round(t.volantMinutes / 6) / 10])] },
    { name: 'Postes vacants', rows: [['Date', 'Début', 'Fin', 'Épreuve', 'Salle', 'Poste'], ...needs.filter(n => !db.planning[n.key]).map(n => [n.date, fmtMin(n.start), fmtMin(n.end), n.examName, n.room || 'Volant', n.post + 1])] },
  ]);

  const exportService = () => pdfTable(db, 'Tableau de service des surveillances', ['Enseignant', 'Date', 'Horaire', 'Épreuve', 'Salle'],
    [], {
      filename: `Tableau_service_${db.uiState.activeDataset}.pdf`,
      groups: db.teachers.map(t => ({ t, d: teacherDuties(ctx, teacherName(t)) })).filter(x => x.d.length).sort((a, b) => teacherName(a.t).localeCompare(teacherName(b.t)))
        .map(({ t, d }) => ({ title: `${t.civ} ${teacherName(t)} – ${d.filter(x => !x.volant).length} surveillance(s), ${hours(d.filter(x => !x.volant).reduce((s, x) => s + x.end - x.start, 0))}`, body: d.map(x => [teacherName(t), frDate(x.date), `${fmtMin(x.start)} – ${fmtMin(x.end)}`, x.examName, x.room || 'Volant']) })),
    });

  const exportSignature = () => {
    const byDate = new Map<string, ReturnType<typeof rowsFor>>();
    rowsFor(db.planning).forEach(r => { if (!byDate.has(r.w!.date)) byDate.set(r.w!.date, []); byDate.get(r.w!.date)!.push(r); });
    pdfTable(db, 'Émargement des surveillants', ['Horaire', 'Épreuve', 'Salle', 'Surveillant', 'Signature arrivée', 'Signature départ'], [], {
      filename: `Emargement_surveillants_${db.uiState.activeDataset}.pdf`, landscape: true,
      groups: [...byDate.entries()].map(([date, list]) => ({ title: frDate(date), body: list.map(({ v, w }) => [`${fmtMin(w!.start)} – ${fmtMin(w!.end)}`, w!.examName, w!.room || 'Volant', v, '', '']) })),
    });
  };

  return (
    <Page title="Moteur de surveillance" subtitle="Affectation automatique des enseignants : disponibilités, conflits, pauses, maximum, équité. Les affectations verrouillées sont toujours conservées." icon={Wand2}
      actions={<>
        <Button variant="secondary" onClick={exportExcel}><Download size={16} />Excel</Button>
        <Button variant="secondary" onClick={exportService}><Printer size={16} />Tableau de service</Button>
        <Button variant="secondary" onClick={exportSignature}><Printer size={16} />Émargement surveillants</Button>
      </>}>
      <Card title="Paramètres">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <Field label="Surveillants par salle (défaut)" hint="Modifiable salle par salle dans Préparer > Salles">
            <input type="number" min={1} className={inputCls} value={db.config.nbSurv} disabled={readOnly} onChange={e => updateDb(p => ({ ...p, config: { ...p.config, nbSurv: Math.max(1, Number(e.target.value) || 1) } }))} />
          </Field>
          <Field label="Volants par créneau">
            <input type="number" min={0} className={inputCls} value={db.config.nbVolants ?? 2} disabled={readOnly} onChange={e => updateDb(p => ({ ...p, config: { ...p.config, nbVolants: Math.max(0, Number(e.target.value) || 0) } }))} />
          </Field>
          <Field label="Pause minimale entre deux surveillances (min)">
            <input type="number" min={0} className={inputCls} value={db.config.minBreakBetweenSurv ?? 0} disabled={readOnly} onChange={e => updateDb(p => ({ ...p, config: { ...p.config, minBreakBetweenSurv: Math.max(0, Number(e.target.value) || 0) } }))} />
          </Field>
          <Field label="Équilibre" hint="Les volants ne sont pas comptés. Avec l'option, la cible de chacun suit ses heures de cours (fiche enseignant).">
            <label className="flex items-center gap-2 text-sm mt-1">
              <input type="checkbox" aria-label="Équilibrer au prorata des heures d'enseignement" disabled={readOnly} checked={!!db.config.balanceByTeachingHours}
                onChange={e => updateDb(p => ({ ...p, config: { ...p.config, balanceByTeachingHours: e.target.checked } }))} />
              Au prorata des heures d'enseignement
            </label>
          </Field>
          <Field label="Règles toujours appliquées">
            <p className="text-xs text-slate-600 mt-1">Jamais une épreuve de sa propre discipline (en spécialité : discipline des élèves de la salle), jamais pendant une indisponibilité, jamais deux endroits à la fois (surveillances et jurys d'oral).</p>
          </Field>
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <Button disabled={readOnly} onClick={() => run('completer')}><Wand2 size={16} />Générer les surveillances</Button>
          <Button disabled={readOnly} variant="secondary" onClick={() => run('reequilibrer')}><Scale size={16} />Rééquilibrer les surveillances</Button>
          <Button disabled={readOnly} variant="secondary" onClick={runAmenagements}><Wand2 size={16} />Actualiser les salles aménagées (PAP / TT)</Button>
          {lockedCount > 0 && <Button disabled={readOnly} variant="secondary" onClick={rebalanceAll}><Scale size={16} />Rééquilibrer tout (y compris verrouillées)</Button>}
          <span className="flex-1" />
          <Button disabled={readOnly} variant="ghost" onClick={() => lockAll(true)}><Lock size={14} />Tout verrouiller</Button>
          <Button disabled={readOnly} variant="ghost" onClick={() => lockAll(false)}><Unlock size={14} />Tout déverrouiller</Button>
        </div>
        {lockedCount > 0 && lockedCount * 2 >= assignedCount && (
          <div role="alert" className="mt-4 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm flex items-start gap-2">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{lockedCount} surveillance(s) sur {assignedCount} sont verrouillées : « Rééquilibrer » ne peut pas les déplacer, l'équilibre des heures reste donc bloqué. Utilisez « Rééquilibrer tout (y compris verrouillées) » ou « Tout déverrouiller ».</span>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-2">« Générer » complète les postes vacants sans toucher aux affectations existantes. « Rééquilibrer » recalcule toutes les affectations non verrouillées. Rien n'est appliqué avant votre validation.</p>
        <p className="text-xs text-slate-500 mt-1">« Actualiser les salles aménagées » recalcule les surveillances des salles accueillant des élèves PAP, PPS, tiers-temps ou bénéficiant d'aides humaines/matérielles. Les autres surveillances et toutes les affectations verrouillées sont conservées. Vérifiez la proposition avant de l'appliquer.</p>
        <p className="text-xs text-slate-500 mt-1">Algorithme : affectation gloutonne des postes du plus contraint au moins contraint (enseignant le moins chargé), puis recuit simulé et amélioration locale par déplacements et échanges de postes entre enseignants tant que l'écart d'heures en salle diminue (volants non comptés), chaque mouvement étant revérifié contre toutes les règles.</p>
      </Card>

      <Card title="Remplacement d’un enseignant absent" >
        <p className="text-sm text-slate-600 mb-3">Sélectionnez le poste de surveillance laissé vacant. L’application classe les enseignants mobilisables par nombre d’heures de surveillance déjà effectuées dans cette session, du moins chargé au plus chargé. Les indisponibilités, conflits horaires, pauses, plafonds, jurys, accompagnements et règles de discipline sont vérifiés.</p>
        <div className="grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] gap-3 items-end">
          <Field label="Surveillance à remplacer">
            <select className={inputCls} value={replacementKey} disabled={readOnly} onChange={e => { setReplacementKey(e.target.value); setReplacementTeacher(''); }}>
              <option value="">Choisir le poste et l’enseignant absent…</option>
              {replacementNeeds.map(n => <option key={n.key} value={n.key}>{frDate(n.date)} · {fmtMin(n.start)}–{fmtMin(n.end)} · {n.examName} · {n.room || 'Volant'} · poste {n.post + 1} — {db.planning[n.key]}</option>)}
            </select>
          </Field>
          <Field label="Remplaçant proposé">
            <select className={inputCls} value={replacementTeacher} disabled={readOnly || !replacementKey || replacementOptions.length === 0} onChange={e => setReplacementTeacher(e.target.value)}>
              <option value="">Choisir un enseignant…</option>
              {replacementOptions.map(t => <option key={t.name} value={t.name}>{t.name} — {hours(t.minutes)} déjà effectuées</option>)}
            </select>
          </Field>
          <Button disabled={readOnly || !replacementKey || !replacementTeacher} onClick={applyReplacement}>Appliquer le remplacement</Button>
        </div>
        {replacementKey && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
            <strong className="text-sm text-emerald-900">Enseignants disponibles, classés par charge de surveillance</strong>
            {replacementOptions.length ? (
              <ol className="mt-2 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {replacementOptions.slice(0, 6).map((t, i) => <li key={t.name} className="rounded-lg bg-white border border-emerald-100 px-3 py-2 text-sm flex items-center gap-2">
                  <span className="font-bold text-emerald-700">{i + 1}.</span><span className="font-semibold flex-1">{t.name}</span><span className="text-xs text-slate-500">{hours(t.minutes)}</span>
                </li>)}
              </ol>
            ) : <p className="mt-2 text-sm text-rose-700">Aucun enseignant ne respecte toutes les contraintes pour ce créneau. Le poste reste inchangé.</p>}
            <p className="text-xs text-slate-500 mt-2">La proposition ne modifie rien tant que vous n’avez pas cliqué sur « Appliquer le remplacement ». L’affectation est journalisée.</p>
          </div>
        )}
      </Card>

      {proposal && (
        <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50 flex flex-wrap items-center gap-3">
          <strong className="flex-1">Proposition : {proposal.changes.length} modification(s). Vérifiez ci-dessous puis appliquez.</strong>
          <Button variant="secondary" onClick={() => setProposal(null)}>Annuler</Button>
          <Button onClick={apply} disabled={!proposal.changes.length}><CheckCircle2 size={16} />Appliquer</Button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <Stat label={proposal ? 'Couverture proposée' : 'Couverture'} value={`${Math.round(report.coverage * 100)} %`} tone={report.coverage === 1 ? 'good' : 'warn'} hint={`${report.covered}/${report.needs} postes (volants compris)`} />
        <Stat label="Postes impossibles" value={report.uncovered.length} tone={report.uncovered.length ? 'bad' : 'good'} />
        <Stat label="Enseignants non affectés" value={report.unassignedTeachers.length} />
        <Stat label="Heures en salle min / max" value={`${hours(report.minMinutes)} / ${hours(report.maxMinutes)}`} hint="hors volants, hors exclus" />
        <Stat label="Total heures" value={hours(report.perTeacher.reduce((a, t) => a + t.minutes + t.volantMinutes, 0))} />
        <Stat label="Verrouillées" value={Object.keys(db.planningLocks || {}).length} />
      </div>

      {report.uncovered.length > 0 && (
        <Card title={<span className="flex items-center gap-2"><AlertTriangle size={18} className="text-rose-600" />Créneaux impossibles à couvrir</span>}>
          <DataTable rows={report.uncovered} pageSize={20}
            columns={[
              { key: 'd', label: 'Date', render: u => `${frDate(u.need.date)} ${fmtMin(u.need.start)}-${fmtMin(u.need.end)}`, sort: u => `${u.need.date}${u.need.start}` },
              { key: 'e', label: 'Épreuve', render: u => u.need.examName },
              { key: 'r', label: 'Poste', render: u => `${u.need.room || 'Volant'} ${u.need.type === 'tt' ? '(TT)' : ''} n°${u.need.post + 1}` },
              { key: 'why', label: 'Pourquoi aucun enseignant ?', render: u => <span className="text-xs text-slate-600">{Object.entries(u.reasons).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} (${n})`).join(' · ') || 'Aucun enseignant défini'}</span> },
            ]} />
          <p className="text-xs text-slate-500 mt-2">Solutions : ajouter des enseignants disponibles, réduire le nombre de surveillants requis, autoriser la discipline, ou déplacer l'épreuve.</p>
        </Card>
      )}

      <Card title="Récapitulatif des heures par professeur" actions={<Button variant="secondary" onClick={exportRecap}><Printer size={16} />Récapitulatif (PDF)</Button>}>
        {recap.period && <p className="text-sm text-slate-500 mb-2">{recap.period}</p>}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Stat label="Moyenne en salle" value={hours(recap.mean)} hint={`${recap.active} enseignant(s) mobilisables, volants non comptés`} />
          <Stat label={recap.prorata ? 'Écart-type à la cible' : 'Écart-type'} value={hours(recap.stdev)} tone={recap.stdev <= 60 ? 'good' : recap.stdev <= 120 ? 'warn' : 'bad'}
            hint={recap.prorata ? "cible au prorata des heures d'enseignement" : 'plus il est faible, plus la charge est équilibrée'} />
          <Stat label="Minimum" value={hours(recap.minMinutes)} hint="heures en salle" />
          <Stat label="Maximum" value={hours(recap.maxMinutes)} hint="heures en salle" />
        </div>
        <DataTable rows={recap.rows} search={x => x.report.name} pageSize={40}
          columns={[
            { key: 'n', label: 'Enseignant', render: x => <span className="font-semibold">{x.report.name}</span>, sort: x => x.report.name },
            { key: 'd', label: 'Discipline', render: x => x.discipline || '–' },
            { key: 't', label: 'Heures en salle', render: x => <strong>{hours(x.report.minutes)}</strong>, sort: x => x.report.minutes },
            { key: 'h', label: 'H. enseignement', render: x => (x.teachingHours ? `${x.teachingHours} h` : '–'), sort: x => x.teachingHours ?? 0 },
            { key: 'c', label: 'Cible', render: x => (x.active ? hours(x.target) : '–'), sort: x => x.target },
            { key: 'e', label: 'Écart', render: x => (x.active ? <span className={Math.abs(x.gap) > 90 ? 'text-amber-700 font-semibold' : 'text-slate-600'}>{signed(x.gap)}</span> : '–'), sort: x => x.gap },
            { key: 'b', label: 'Répartition', render: x => { const max = Math.max(1, ...recap.rows.map(y => y.report.minutes)); return <div className="h-2 w-40 bg-slate-100 rounded"><div className="h-2 bg-indigo-500 rounded" style={{ width: `${Math.round(x.report.minutes / max * 100)}%` }} /></div>; } },
            { key: 'v', label: 'Volants (hors équilibre)', render: x => (x.report.volants ? `${x.report.volants} (${hours(x.report.volantMinutes)})` : '–'), sort: x => x.report.volantMinutes },
            { key: 'r', label: 'Remarque', render: x => <span className="text-xs text-slate-600">{x.remark}</span> },
          ]} />
      </Card>

      <Card title="Charge par enseignant">
        <DataTable rows={report.perTeacher} search={t => t.name} pageSize={30}
          columns={[
            { key: 'n', label: 'Enseignant', render: t => <span className="font-semibold">{t.name}</span>, sort: t => t.name },
            { key: 'c', label: 'Surveillances', render: t => t.count, sort: t => t.count },
            { key: 'h', label: 'Heures', render: t => hours(t.minutes), sort: t => t.minutes },
            { key: 'v', label: 'Volants', render: t => t.volants ? `${t.volants} (${hours(t.volantMinutes)})` : '–', sort: t => t.volants },
            { key: 'm', label: 'Maximum', render: t => { const te = db.teachers.find(x => teacherName(x) === t.name); return te ? <input aria-label={`Maximum ${t.name}`} type="number" min={0} className={inputCls + ' w-20'} disabled={readOnly} value={te.maxSurveillances ?? ''} onChange={e => updateTeacher(te.id, { maxSurveillances: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} /> : '–'; } },
            { key: 'x', label: 'Exclu de l\'auto', render: t => { const te = db.teachers.find(x => teacherName(x) === t.name); return te ? <input aria-label={`Exclure ${t.name}`} type="checkbox" disabled={readOnly} checked={!!te.excludeFromAutoPlanning} onChange={e => updateTeacher(te.id, { excludeFromAutoPlanning: e.target.checked })} /> : <Badge tone="bad">inconnu</Badge>; } },
          ]} />
      </Card>

      <Card title="Indisponibilités de surveillance">
        <p className="text-sm text-slate-600 mb-3">Même format que l'import des professeurs, plages séparées par « ; » : <code className="text-xs bg-slate-100 px-1 rounded">lundi matin ; mardi 14:00-17:00 ; 19/05/2026 14:00-17:00 ; 20/05/2026</code> (jour seul = journée entière ; matin = 07:00-12:30, après-midi = 12:30-19:00). Enregistrement à la sortie du champ ou avec Entrée.</p>
        <input aria-label="Filtrer les enseignants" className={inputCls + ' max-w-xs mb-3'} placeholder="Rechercher un enseignant…" value={unavFilter} onChange={e => setUnavFilter(e.target.value)} />
        <div className="overflow-x-auto max-h-[28rem] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500 bg-slate-50 sticky top-0">
              <tr><th className="px-2 py-2">Enseignant</th><th className="px-2 py-2">Discipline</th><th className="px-2 py-2 w-[55%]">Indisponibilités</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...db.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b)))
                .filter(t => !unavFilter.trim() || `${teacherName(t)} ${t.matiere}`.toLowerCase().includes(unavFilter.trim().toLowerCase()))
                .map(t => (
                  <tr key={t.id}>
                    <td className="px-2 py-2 font-semibold whitespace-nowrap">{teacherName(t)}</td>
                    <td className="px-2 py-2 text-slate-600">{t.matiere}</td>
                    <td className="px-2 py-2"><UnavailabilityInput teacher={t} disabled={readOnly} onSave={patch => { updateTeacher(t.id, patch); updateDb(prev => withAudit(prev, 'Indisponibilités modifiées', teacherName(t))); }} /></td>
                  </tr>
                ))}
              {db.teachers.length === 0 && <tr><td colSpan={3} className="px-2 py-3 text-slate-500">Aucun enseignant : importez d'abord les professeurs.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Ajout rapide d'une indisponibilité (avec motif)">
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <Field label="Enseignant"><select className={inputCls} value={unav.teacher} onChange={e => setUnav({ ...unav, teacher: e.target.value })}><option value="">Choisir…</option>{[...db.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b))).map(t => <option key={t.id} value={String(t.id)}>{teacherName(t)}</option>)}</select></Field>
          <Field label="Date (ou jour récurrent)">
            <input type="date" className={inputCls} value={unav.date} onChange={e => setUnav({ ...unav, date: e.target.value, weekday: e.target.value ? '' : unav.weekday })} />
            <select aria-label="Jour récurrent" className={inputCls + ' mt-1'} value={unav.weekday} onChange={e => setUnav({ ...unav, weekday: e.target.value, date: e.target.value ? '' : unav.date })}>
              <option value="">— ou chaque…</option>{[1, 2, 3, 4, 5, 6].map(d => <option key={d} value={d}>{weekdayName(d)}</option>)}
            </select>
          </Field>
          <Field label="De"><input type="time" className={inputCls} value={unav.start} onChange={e => setUnav({ ...unav, start: e.target.value })} /></Field>
          <Field label="À"><input type="time" className={inputCls} value={unav.end} onChange={e => setUnav({ ...unav, end: e.target.value })} /></Field>
          <Field label="Motif"><input className={inputCls} value={unav.motif} onChange={e => setUnav({ ...unav, motif: e.target.value })} /></Field>
          <Button disabled={readOnly} onClick={addUnav}>Ajouter</Button>
        </div>
        <ul className="mt-4 text-sm divide-y divide-slate-100">
          {db.teachers.flatMap(t => (t.unavailabilitySlots || []).map((u, i) => (
            <li key={`${t.id}-${i}`} className="py-1.5 flex items-center gap-3">
              <span className="font-semibold">{teacherName(t)}</span><span>{frDate(u.date)} {u.start}-{u.end}</span><span className="text-slate-500">{u.motif}</span>
              <span className="flex-1" />
              {!readOnly && <Button variant="ghost" onClick={() => updateTeacher(t.id, { unavailabilitySlots: (t.unavailabilitySlots || []).filter((_, j) => j !== i) })}>Retirer</Button>}
            </li>
          )))}
          {db.teachers.flatMap(t => (t.weeklyUnavailability || []).map((u, i) => (
            <li key={`${t.id}-w${i}`} className="py-1.5 flex items-center gap-3">
              <span className="font-semibold">{teacherName(t)}</span><span>chaque {weekdayName(u.weekday)} {u.start === '00:00' && u.end >= '23:59' ? '(journée)' : `${u.start}-${u.end}`}</span><span className="text-slate-500">{u.label}</span>
              <span className="flex-1" />
              {!readOnly && <Button variant="ghost" onClick={() => updateTeacher(t.id, { weeklyUnavailability: (t.weeklyUnavailability || []).filter((_, j) => j !== i) })}>Retirer</Button>}
            </li>
          )))}
        </ul>
      </Card>

      {proposal && proposal.changes.length > 0 && (
        <Card title="Détail des modifications proposées">
          <DataTable rows={proposal.changes.map(c => ({ ...c, w: keyWindow(c.key, ctx, needsByKey) }))} pageSize={30}
            columns={[
              { key: 'w', label: 'Créneau', render: c => c.w ? `${frDate(c.w.date)} ${fmtMin(c.w.start)} – ${c.w.examName} – ${c.w.room || 'Volant'}${c.w.type === 'tt' ? ' (TT)' : ''} n°${c.w.post + 1}` : c.key, sort: c => c.w ? `${c.w.date}${c.w.start}` : c.key },
              { key: 'b', label: 'Avant', render: c => c.before || '–' },
              { key: 'a', label: 'Après', render: c => <strong>{c.after || '– (libéré)'}</strong> },
            ]} />
        </Card>
      )}
    </Page>
  );
}
