/**
 * Contrôles de cohérence et « Contrôle avant publication ».
 * Chaque groupe est bloquant ou d'avertissement ; la publication n'est possible
 * que si chaque groupe bloquant est vide ou a fait l'objet d'une dérogation motivée.
 */
import { SessionMeta } from '../types';
import { PlanningContext, teacherName } from './context';
import { candidateWindows, fmtMin, isAmenage, levelOf, Niveau, NIVEAU_LABELS, overlaps, peakOccupancy, roomIndex, seatFor, timeToMinSafe } from './enrollment';
import { DEFAULT_PAP_THRESHOLD, Occ, roomsForLevel, sessionOccupancy } from './distribution';
import { availabilityRule, buildNeeds, disciplineConflict, externalBusy, keyWindow, needDisciplines, weekdayOf } from './surveillance';
import { ORAL_LABELS, OralDuty, creneauLabel, dnbJuryKey, eafPassageTimes, oralDuties, sameName, studentOralPassages } from './oralDuties';
import { isFrenchTeacher, studentSpecialtyFor, teachesLanguage } from './disciplines';
import { dnbCandidates, eafCandidates, langueOf } from './oralsExam';
import { oralCandidates } from './orals';
import { computeFingerprints, obsoleteConvocations } from './versions';

export type Severity = 'bloquant' | 'avertissement';

export interface CheckGroup {
  id: string;
  label: string;
  severity: Severity;
  issues: string[];
  derogation?: { justification: string; by: string; at: string };
}

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function runChecks(ctx: PlanningContext, session?: SessionMeta): CheckGroup[] {
  const groups: CheckGroup[] = [];
  const push = (id: string, label: string, severity: Severity, issues: string[]) => {
    const d = session?.derogations?.find(x => x.checkId === id);
    groups.push({ id, label, severity, issues, derogation: d && issues.length ? d : undefined });
  };
  const rooms = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
  const roomByName = new Map(ctx.rooms.map(r => [r.nom, r]));

  // 1. Horaires des épreuves
  push('horaires', 'Toutes les épreuves ont une date, un horaire et une durée', 'bloquant',
    ctx.exams.filter(e => !e.date || !e.time || !(Number(e.durStd) > 0) || (Number(e.durTT) || 0) < (Number(e.durStd) || 0))
      .map(e => `${e.name || '(sans nom)'} : ${!e.date ? 'date manquante' : !e.time ? 'heure manquante' : !(Number(e.durStd) > 0) ? 'durée manquante' : 'durée tiers-temps inférieure à la durée standard'}`));

  // 2. Affectation des candidats
  const unassigned: string[] = [];
  ctx.students.forEach(s => {
    ctx.exams.forEach(exam => {
      if (!candidateWindows(s, exam).length) return;
      const seat = seatFor(s.id, exam, rooms);
      if (!seat) unassigned.push(`${s.nom} ${s.prenom} (${s.classe}) : aucune salle pour ${exam.name}`);
      else if (!roomByName.has(seat)) unassigned.push(`${s.nom} ${s.prenom} : salle « ${seat} » inexistante (${exam.name})`);
    });
  });
  push('affectation', 'Tous les candidats inscrits sont affectés à une salle', 'bloquant', unassigned);

  // 3. Capacité et niveaux des salles, au créneau près, toutes sessions confondues
  const occ = sessionOccupancy(ctx.students, ctx.exams, ctx.distribution, ctx.name, ctx.distributionParEpreuve);
  const others = new Map<string, Occ[]>();
  ctx.others.forEach(v => sessionOccupancy(v.students, v.exams, v.distribution, v.session?.label || v.name, v.distributionParEpreuve).forEach((list, room) => {
    if (!others.has(room)) others.set(room, []);
    others.get(room)!.push(...list);
  }));
  const capacity: string[] = [];
  const mixing: string[] = [];
  const seenMix = new Set<string>();
  occ.forEach((mine, room) => {
    const r = roomByName.get(room);
    const all = [...mine, ...(others.get(room) || [])];
    const days = [...new Set(mine.map(o => o.date))];
    days.forEach(date => {
      const day = all.filter(o => o.date === date);
      const { peak, at } = peakOccupancy(day);
      if (r && peak > r.capacite) {
        const fromOthers = day.some(o => o.session !== ctx.name && o.start <= at && at < o.end);
        capacity.push(`${room} le ${date} à ${fmtMin(at)} : ${peak} candidats pour ${r.capacite} places${fromOthers ? ' (avec une autre session)' : ''}`);
      }
      mine.filter(o => o.date === date).forEach(o => {
        const clash = day.find(x => x.level !== o.level && x.start < o.end && o.start < x.end);
        const key = `${room}|${date}|${o.level}|${clash?.level}|${clash?.session}`;
        if (clash && !seenMix.has(key)) {
          seenMix.add(key);
          mixing.push(`${room} le ${date} à ${fmtMin(Math.max(o.start, clash.start))} : ${o.level ? NIVEAU_LABELS[o.level] : 'classe non reconnue'} et ${clash.level ? NIVEAU_LABELS[clash.level] : 'classe non reconnue'}${clash.session !== ctx.name ? ` (session ${clash.session})` : ''} en même temps`);
        }
      });
    });
  });
  push('capacite', 'Les salles respectent leur capacité (toutes sessions confondues)', 'bloquant', capacity);
  push('niveaux', 'Jamais deux niveaux dans une même salle au même moment', 'bloquant', mixing);

  // 3 bis. Salles choisies pour chaque niveau
  const wrongRoom: string[] = [];
  ctx.students.forEach(s => {
    const room = rooms.get(s.id);
    const r = room ? roomByName.get(room) : undefined;
    const l = levelOf(s.classe);
    if (r && l && !roomsForLevel(ctx.rooms, l).includes(r)) wrongRoom.push(`${s.nom} ${s.prenom} (${s.classe}) en salle ${r.nom}, non choisie pour le niveau ${NIVEAU_LABELS[l]}`);
  });
  push('salles-niveau', 'Chaque élève est dans une salle choisie pour son niveau', 'bloquant', wrongRoom);

  // 4. Élèves à aménagements : salle séparée à partir du seuil
  const seuil = ctx.config.papSeuilSalle ?? DEFAULT_PAP_THRESHOLD;
  const pap: string[] = [];
  const candidats = ctx.students.filter(s => ctx.exams.some(e => candidateWindows(s, e).length));
  const byLevel = new Map<string, typeof candidats>();
  candidats.forEach(s => { const l = levelOf(s.classe) || '?'; if (!byLevel.has(l)) byLevel.set(l, []); byLevel.get(l)!.push(s); });
  byLevel.forEach((list, l) => {
    const amen = list.filter(isAmenage);
    if (amen.length < seuil) return;
    amen.forEach(s => {
      const room = rooms.get(s.id);
      if (!room) return;
      const mates = (ctx.distribution[room] || []).filter(x => !isAmenage(x));
      if (mates.length) pap.push(`${s.nom} ${s.prenom} (${s.classe}) compose en ${room} avec ${mates.length} élève(s) sans aménagement alors que le niveau ${l === '?' ? '' : NIVEAU_LABELS[l as Niveau]} compte ${amen.length} élèves à aménagements (seuil ${seuil})`);
    });
  });
  ctx.students.forEach(s => {
    const room = rooms.get(s.id);
    const r = room ? roomByName.get(room) : undefined;
    if (r && !isAmenage(s) && (r.isTT || r.isAmen)) pap.push(`${s.nom} ${s.prenom} (sans aménagement) en salle aménagée ${r.nom}`);
  });
  push('amenagements', `Élèves à aménagements en salle séparée à partir de ${seuil} par niveau`, 'avertissement', pap);

  // 5. Candidats : pas deux épreuves simultanées (écrits et oraux)
  const studentOverlaps: string[] = [];
  const oralSpan = new Map<string, { date: string; start: number; end: number; label: string }>();
  (ctx.oralConfig?.juries || []).forEach(j => j.slots.forEach(sl => {
    if (sl.studentId) oralSpan.set(sl.studentId, { date: sl.date, start: timeToMinSafe(sl.start) - (ctx.oralConfig!.durationPrep || 0), end: timeToMinSafe(sl.end), label: `oral (${j.name})` });
  }));
  ctx.students.forEach(s => {
    const ws = ctx.exams.flatMap(exam => candidateWindows(s, exam).map(w => ({ ...w, label: exam.name })));
    const o = oralSpan.get(s.id);
    if (o) ws.push({ ...o, slotIdx: 0, type: 'std' });
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      if (ws[i].label !== ws[j].label && overlaps(ws[i], ws[j])) {
        studentOverlaps.push(`${s.nom} ${s.prenom} : ${ws[i].label} et ${ws[j].label} le ${ws[i].date} se chevauchent`);
      }
    }
  });
  push('candidats-simultanes', 'Aucun candidat n\'a deux épreuves simultanées', 'bloquant', studentOverlaps);

  // 6. Couverture des surveillances
  const needs = buildNeeds(ctx, ctx);
  const minSurv = ctx.config.minSurvParSalle ?? 2;
  const fewSurv = new Map<string, number>();
  needs.filter(n => !n.volant).forEach(n => {
    const k = `${n.examIdx}|${n.room}|${n.type}|${n.slotIdx}`;
    fewSurv.set(k, (fewSurv.get(k) || 0) + 1);
  });
  const under: string[] = [];
  fewSurv.forEach((count, k) => {
    if (count >= minSurv) return;
    const [examIdx, room] = k.split('|');
    under.push(`${ctx.exams[Number(examIdx)]?.name} – salle ${room} : ${count} surveillant(s) prévu(s), ${minSurv} exigés`);
  });
  push('surveillants-min', `Au moins ${minSurv} surveillants par salle`, 'bloquant', [...new Set(under)]);

  const maxSurv = ctx.config.maxSurvParSalle ?? 2;
  const over: string[] = [];
  fewSurv.forEach((count, k) => {
    if (count <= maxSurv) return;
    const [examIdx, room] = k.split('|');
    over.push(`${ctx.exams[Number(examIdx)]?.name} – salle ${room} : ${count} postes de surveillance configurés (seuil d'alerte : ${maxSurv})`);
  });
  push('surveillants-max', `Vérifier les salles avec plus de ${maxSurv} surveillants`, 'avertissement', [...new Set(over)]);

  const needsByKey = new Map(needs.map(n => [n.key, n]));
  push('couverture', 'Toutes les salles ont leurs surveillants', 'bloquant',
    needs.filter(n => !n.volant && !ctx.planning[n.key]).map(n => `${n.examName} – salle ${n.room}${n.type === 'tt' ? ' (TT)' : ''} le ${n.date} ${fmtMin(n.start)}-${fmtMin(n.end)} : poste ${n.post + 1} vacant`));
  push('volants', 'Les postes de volants sont pourvus', 'avertissement',
    needs.filter(n => n.volant && !ctx.planning[n.key]).map(n => `${n.examName} le ${n.date} ${fmtMin(n.start)} : volant ${n.post + 1} vacant`));

  // 7. Enseignants : double affectation, disponibilités, règles
  const ext = externalBusy(ctx);
  const byTeacher = new Map<string, { key: string; date: string; start: number; end: number; label: string; examIdx: number }[]>();
  Object.entries(ctx.planning).forEach(([key, name]) => {
    if (!name) return;
    const w = keyWindow(key, ctx, needsByKey);
    if (!w) return;
    const k = norm(name);
    if (!byTeacher.has(k)) byTeacher.set(k, []);
    byTeacher.get(k)!.push({ key, date: w.date, start: w.start, end: w.end, examIdx: w.examIdx, label: `${w.examName} (${w.room || 'volant'})` });
  });
  const teacherOverlaps: string[] = [];
  const availability: string[] = [];
  const rules: string[] = [];
  const ownDiscipline: string[] = [];
  const teachersByName = new Map(ctx.teachers.map(t => [norm(teacherName(t)), t]));
  const minBreak = ctx.config.minBreakBetweenSurv ?? 0;
  byTeacher.forEach((list, k) => {
    const t = teachersByName.get(k);
    const display = t ? teacherName(t) : k;
    if (!t) rules.push(`« ${display} » n'existe pas dans la liste des enseignants`);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (overlaps(list[i], list[j])) teacherOverlaps.push(`${display} : ${list[i].label} et ${list[j].label} le ${list[i].date}`);
        else if (minBreak > 0 && list[i].date === list[j].date && Math.max(list[i].start - list[j].end, list[j].start - list[i].end) < minBreak) {
          rules.push(`${display} : pause inférieure à ${minBreak} min entre ${list[i].label} et ${list[j].label}`);
        }
      }
      (ext.get(k) || []).filter(b => overlaps(b, list[i])).forEach(b => teacherOverlaps.push(`${display} : ${list[i].label} pendant ${b.label}`));
      if (t) {
        const a = availabilityRule(t, list[i]);
        if (a) availability.push(`${display} : ${list[i].label} le ${list[i].date} – ${a}`);
        const need = needsByKey.get(list[i].key);
        const sr = need ? disciplineConflict(t, needDisciplines(ctx, need, rooms)) : null;
        if (sr) ownDiscipline.push(`${display} : ${list[i].label} le ${list[i].date} – ${sr}`);
      }
    }
    if (t?.maxSurveillances !== undefined && list.length > t.maxSurveillances) rules.push(`${display} : ${list.length} surveillances pour un maximum de ${t.maxSurveillances}`);
  });
  push('enseignants-simultanes', 'Aucun enseignant n\'est affecté à deux endroits en même temps', 'bloquant', teacherOverlaps);
  push('disponibilites', 'Les disponibilités des enseignants sont respectées', 'bloquant', availability);
  push('discipline', 'Aucun professeur ne surveille une épreuve de sa propre discipline', 'bloquant', ownDiscipline);
  push('regles', 'Règles d\'établissement (pauses, maximum de surveillances)', 'avertissement', rules);

  // 7 bis. Les choix affectés aux jours 1/2 sont la référence (pas les spécialités simplement suivies).
  const speSlots = [...new Set(ctx.exams.map(e => e.specialtySlot).filter(Boolean))] as (1 | 2)[];
  if (speSlots.length) {
    const terminales = ctx.students.filter(s => levelOf(s.classe) === 'Tle');
    const hasImportedDayChoices = terminales.some(s => s.specialtyChoice1 || s.specialtyChoice2);
    const missingChoices = terminales.flatMap(s => {
      const missing = speSlots.filter(n => {
        if (hasImportedDayChoices) return !(n === 1 ? s.specialtyChoice1 : s.specialtyChoice2);
        const exam = ctx.exams.find(e => e.specialtySlot === n);
        return !exam || !studentSpecialtyFor(s, exam);
      });
      return missing.length ? [`${s.nom} ${s.prenom} (${s.classe}) : choix de spécialité ${missing.join(' et ')} manquant(s)`] : [];
    });
    push('specialites', 'Chaque élève de Terminale a ses choix de spécialité renseignés', 'bloquant', missingChoices);
  }

  // 8 bis. Oraux par examen
  oralChecks(ctx).forEach(g => push(g.id, g.label, g.severity, g.issues));

  // 8. Oraux
  if (ctx.oralConfig && (ctx.oralConfig.juries || []).length) {
    const placed = new Set<string>();
    ctx.oralConfig.juries.forEach(j => j.slots.forEach(s => s.studentId && placed.add(s.studentId)));
    push('oraux', 'Tous les candidats à l\'oral ont un créneau', 'avertissement',
      oralCandidates(ctx.students, ctx.oralConfig).filter(s => !placed.has(s.id)).map(s => `${s.nom} ${s.prenom} (${s.classe}) sans créneau d'oral`));
  }

  // 9. Documents
  const docs: string[] = [];
  const gen = session?.documentsGeneratedAt || {};
  if (!gen['convocations-eleves']) docs.push('Convocations des candidats non générées');
  if (!gen['convocations-surveillants']) docs.push('Convocations des surveillants non générées');
  if (session?.generatedFingerprints) {
    const obs = obsoleteConvocations(session.generatedFingerprints, computeFingerprints(ctx));
    if (obs.students.length) docs.push(`${obs.students.length} convocation(s) candidat à (re)générer : contenu modifié ou jamais généré`);
    if (obs.teachers.length) docs.push(`${obs.teachers.length} convocation(s) surveillant à (re)générer : contenu modifié ou jamais généré`);
  }
  push('documents', 'Les documents nécessaires ont été générés et sont à jour', 'bloquant', docs);

  return groups;
}

/** Contrôles des oraux de stage, d'EAF et de DNB. */
function oralChecks(ctx: PlanningContext): { id: string; label: string; severity: Severity; issues: string[] }[] {
  const out: { id: string; label: string; severity: Severity; issues: string[] }[] = [];
  const o = ctx.orals;
  if (!o) return out;
  const byName = new Map(ctx.teachers.map(t => [norm(teacherName(t)), t]));
  const sname = (id: string) => { const s = ctx.students.find(x => x.id === id); return s ? `${s.nom} ${s.prenom} (${s.classe})` : `élève retiré (${id})`; };
  const hm = (m: number) => fmtMin(m);

  // Examinateurs : existence, disponibilité, emploi du temps (stage), double réservation entre oraux
  const duties = oralDuties(o);
  const unknown = new Set<string>();
  const avail: string[] = [];
  duties.forEach(d => {
    const t = byName.get(norm(d.name));
    if (!t) { unknown.add(`« ${d.name} » (${ORAL_LABELS[d.kind]}) n'existe pas dans la liste des enseignants`); return; }
    const a = availabilityRule(t, d);
    if (a) avail.push(`${d.name} : ${ORAL_LABELS[d.kind]} le ${d.date} ${hm(d.start)} – ${a}`);
    if (d.kind === 'stage') {
      const wd = weekdayOf(d.date);
      const c = (t.edt || []).find(e => e.weekday === wd && Math.max(timeToMinSafe(e.start), d.start) < Math.min(timeToMinSafe(e.end), d.end));
      if (c) avail.push(`${d.name} : oral de stage le ${d.date} ${hm(d.start)} pendant un cours (${c.start}-${c.end}${c.label ? ` ${c.label}` : ''})`);
    }
  });
  const double: string[] = [];
  const seen = new Set<string>();
  const byTeacher = new Map<string, OralDuty[]>();
  duties.forEach(d => { const k = norm(d.name); if (!byTeacher.has(k)) byTeacher.set(k, []); byTeacher.get(k)!.push(d); });
  byTeacher.forEach(list => {
    list.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].date === list[i].date && list[j].start < list[i].end; j++) {
      const a = list[i], b = list[j];
      if (a.kind === b.kind && a.room === b.room && a.start === b.start) continue; // même jury
      const key = `${norm(a.name)}|${a.date}|${a.start}|${b.start}`;
      if (seen.has(key)) continue;
      seen.add(key);
      double.push(`${a.name} : ${a.label} et ${b.label} le ${a.date} à ${hm(Math.max(a.start, b.start))}`);
    }
  });
  // Surveillances de la session et jurys de l'ancien module pendant un oral
  const ext = externalBusy({ ...ctx, orals: undefined });
  const needs = buildNeeds(ctx, ctx);
  const needsByKey = new Map(needs.map(n => [n.key, n]));
  Object.entries(ctx.planning).forEach(([key, name]) => {
    const w = name ? keyWindow(key, ctx, needsByKey) : null;
    if (!w) return;
    const k = norm(name);
    if (!ext.has(k)) ext.set(k, []);
    ext.get(k)!.push({ date: w.date, start: w.start, end: w.end, label: `surveillance ${w.examName} (${w.room || 'volant'})` });
  });
  duties.forEach(d => (ext.get(norm(d.name)) || []).filter(b => overlaps(b, d)).forEach(b => double.push(`${d.name} : ${d.label} le ${d.date} à ${hm(d.start)} pendant ${b.label}`)));
  out.push({ id: 'oraux-examinateurs', label: 'Examinateurs d\'oral : connus, disponibles, jamais à deux endroits', severity: 'bloquant', issues: [...unknown, ...avail, ...[...new Set(double)]] });

  // Salles d'oral occupées par un écrit au même moment
  const written = sessionOccupancy(ctx.students, ctx.exams, ctx.distribution, ctx.name, ctx.distributionParEpreuve);
  const roomClash = new Set<string>();
  duties.forEach(d => (written.get(d.room) || []).filter(w => overlaps(w, d)).slice(0, 1).forEach(() => roomClash.add(`Salle ${d.room} : ${d.label} le ${d.date} à ${hm(d.start)} alors qu'un écrit s'y déroule`)));
  if (roomClash.size) out.push({ id: 'oraux-salles', label: 'Les salles d\'oral ne sont pas occupées par un écrit', severity: 'bloquant', issues: [...roomClash] });

  // Candidats : oral pendant un écrit
  const clash: string[] = [];
  ctx.students.forEach(s => studentOralPassages(o, s.id).forEach(p => {
    const from = p.accueil ?? p.start;
    ctx.exams.forEach(e => candidateWindows(s, e).filter(w => overlaps(w, { date: p.date, start: from, end: p.end })).forEach(() =>
      clash.push(`${sname(s.id)} : ${ORAL_LABELS[p.kind]} le ${p.date} à ${hm(p.start)} pendant l'écrit « ${e.name} »`)));
  }));

  // Oral de stage
  if (o.stage && (o.stage.candidates.length || o.stage.passages.length)) {
    const st = o.stage;
    const placed = new Set(st.passages.map(p => p.candidateId));
    const issues = st.candidates.filter(c => !placed.has(c.id)).map(c => `${c.nom} ${c.prenom}${c.classe ? ` (${c.classe})` : ''} sans passage`);
    st.passages.forEach(p => {
      const c = st.candidates.find(x => x.id === p.candidateId);
      const who = c ? `${c.nom} ${c.prenom}` : 'candidat retiré';
      const jury = p.jury.filter(Boolean);
      if (!c) issues.push(`Passage du ${p.date} à ${p.start} (salle ${p.room}) : candidat retiré de la liste`);
      if (jury.length < 2) issues.push(`${who} : ${jury.length} juré(s) sur 2 (${p.date} ${p.start}, salle ${p.room})`);
      if (jury.length === 2 && sameName(jury[0], jury[1])) issues.push(`${who} : le même enseignant est deux fois juré`);
      if (!p.room) issues.push(`${who} : salle non renseignée`);
      if (timeToMinSafe(p.end) <= timeToMinSafe(p.start)) issues.push(`${who} : horaire incohérent (${p.start}-${p.end})`);
    });
    st.passages.forEach((a, i) => st.passages.slice(i + 1).forEach(b => {
      if (a.room === b.room && overlaps({ date: a.date, start: timeToMinSafe(a.start), end: timeToMinSafe(a.end) }, { date: b.date, start: timeToMinSafe(b.start), end: timeToMinSafe(b.end) })) issues.push(`Salle ${a.room} le ${a.date} : deux passages se chevauchent (${a.start} et ${b.start})`);
    }));
    out.push({ id: 'oral-stage', label: 'Oral de stage : chaque élève a un passage et un jury de 2 enseignants', severity: 'bloquant', issues });
    const warn = [
      ...st.candidates.filter(c => c.classe && levelOf(c.classe) !== '3e').map(c => `${c.nom} ${c.prenom} (${c.classe}) n'est pas en 3e`),
      ...st.candidates.filter(c => !c.intitule.trim()).map(c => `${c.nom} ${c.prenom} : intitulé du stage manquant`),
    ];
    if (warn.length) out.push({ id: 'oral-stage-avert', label: 'Oral de stage : élèves de 3e et intitulés renseignés', severity: 'avertissement', issues: warn });
  }

  // Oral de français (EAF)
  if (o.eaf && (o.eaf.juries.length || o.eaf.passages.length)) {
    const eaf = o.eaf;
    const issues: string[] = [];
    const warn: string[] = [];
    const placed = new Set(eaf.passages.map(p => p.studentId));
    eafCandidates(ctx.students).filter(s => !placed.has(s.id)).forEach(s => issues.push(`${sname(s.id)} sans passage`));
    const times = new Set(eafPassageTimes(eaf));
    eaf.juries.forEach(j => {
      const t = byName.get(norm(j.examiner));
      if (!j.examiner) issues.push(`Jury salle ${j.room || '?'} : examinateur à désigner`);
      else if (t && !isFrenchTeacher(t)) issues.push(`${j.examiner} (${t.matiere}) examine l'EAF alors qu'il/elle n'est pas professeur de français`);
      if (!j.room) issues.push(`Jury de ${j.examiner || '?'} : salle non renseignée`);
    });
    const used = new Set<string>();
    eaf.passages.forEach(p => {
      const j = eaf.juries.find(x => x.id === p.juryId);
      if (!j) { issues.push(`${sname(p.studentId)} : jury supprimé`); return; }
      const k = `${p.juryId}|${p.date}|${p.passage}`;
      if (used.has(k)) issues.push(`${j.examiner} le ${p.date} à ${p.passage} : deux candidats au même horaire`);
      used.add(k);
      if (!times.has(p.passage)) warn.push(`${sname(p.studentId)} : passage à ${p.passage}, hors de la grille horaire (pause ou horaires modifiés)`);
      const s = ctx.students.find(x => x.id === p.studentId);
      const t = byName.get(norm(j.examiner));
      if (s && t?.classes?.some(c => norm(c) === norm(s.classe))) warn.push(`${sname(s.id)} est interrogé(e) par son professeur (${j.examiner})`);
    });
    out.push({ id: 'oral-eaf', label: 'Oral de français : candidats placés, examinateurs de français uniquement, horaires cohérents', severity: 'bloquant', issues });
    if (warn.length) out.push({ id: 'oral-eaf-avert', label: 'Oral de français : points à vérifier', severity: 'avertissement', issues: warn });
  }

  // Oral du DNB
  if (o.dnb && (o.dnb.passages.length || o.dnb.dates.length)) {
    const dnb = o.dnb;
    const issues: string[] = [];
    const warn: string[] = [];
    const placed = new Set(dnb.passages.map(p => p.studentId));
    dnbCandidates(ctx.students).filter(s => !placed.has(s.id)).forEach(s => issues.push(`${sname(s.id)} sans passage`));
    const groups = new Map<string, string[]>();
    dnb.passages.forEach(p => {
      if (!dnb.creneaux[p.creneau]) { issues.push(`${sname(p.studentId)} : créneau supprimé`); return; }
      const k = dnbJuryKey(p.date, p.creneau, p.room);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p.studentId);
    });
    groups.forEach((ids, k) => {
      const [date, ci, room] = k.split('|');
      const where = `${date} ${creneauLabel(dnb.creneaux[Number(ci)])} salle ${room}`;
      const jury = (dnb.juries[k] || []).filter(Boolean);
      if (jury.length < 2) issues.push(`${where} : ${jury.length} juré(s) sur 2`);
      if (jury.length === 2 && sameName(jury[0], jury[1])) issues.push(`${where} : le même enseignant est deux fois juré`);
      if (ids.length > Math.max(dnb.groupSize || 4, 1) + 1) warn.push(`${where} : ${ids.length} élèves (groupe prévu : ${dnb.groupSize})`);
      const langs = [...new Set(ids.map(id => ctx.students.find(s => s.id === id)).filter(Boolean).map(s => langueOf(s!)))].filter(l => l !== 'français');
      langs.forEach(l => {
        if (!jury.some(n => { const t = byName.get(norm(n)); return t && teachesLanguage(t, l); })) warn.push(`${where} : présentation en ${l} sans professeur d'${l} dans le jury`);
      });
    });
    out.push({ id: 'oral-dnb', label: 'Oral du DNB : élèves placés et jurys complets (2 enseignants)', severity: 'bloquant', issues });
    if (warn.length) out.push({ id: 'oral-dnb-avert', label: 'Oral du DNB : taille des groupes et langue de présentation', severity: 'avertissement', issues: warn });
  }
  if (clash.length) out.push({ id: 'oraux-ecrits', label: 'Aucun oral pendant un écrit du candidat', severity: 'bloquant', issues: clash });
  return out;
}

export function canPublish(groups: CheckGroup[]): boolean {
  return groups.every(g => g.severity !== 'bloquant' || g.issues.length === 0 || !!g.derogation);
}

export function countIssues(groups: CheckGroup[]) {
  return {
    bloquants: groups.filter(g => g.severity === 'bloquant' && !g.derogation).reduce((a, g) => a + g.issues.length, 0),
    avertissements: groups.filter(g => g.severity === 'avertissement').reduce((a, g) => a + g.issues.length, 0),
  };
}
