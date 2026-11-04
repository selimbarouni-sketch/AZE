/**
 * Contrôles de cohérence et « Contrôle avant publication ».
 * Chaque groupe est bloquant ou d'avertissement ; la publication n'est possible
 * que si chaque groupe bloquant est vide ou a fait l'objet d'une dérogation motivée.
 */
import { SessionMeta } from '../types';
import { PlanningContext, teacherName } from './context';
import { candidateWindows, fmtMin, isAmenage, levelOf, Niveau, NIVEAU_LABELS, overlaps, peakOccupancy, roomIndex, seatFor, timeToMinSafe } from './enrollment';
import { DEFAULT_PAP_THRESHOLD, Occ, roomsForLevel, sessionOccupancy } from './distribution';
import { availabilityRule, buildNeeds, externalBusy, keyWindow, subjectRule } from './surveillance';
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
  const rooms = roomIndex(ctx.distribution);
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
  const occ = sessionOccupancy(ctx.students, ctx.exams, ctx.distribution, ctx.name);
  const others = new Map<string, Occ[]>();
  ctx.others.forEach(v => sessionOccupancy(v.students, v.exams, v.distribution, v.session?.label || v.name).forEach((list, room) => {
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
        const exam = ctx.exams[list[i].examIdx];
        const sr = exam ? subjectRule(t, exam, ctx.config.ruleNoOwnSubject !== false) : null;
        if (sr) rules.push(`${display} : ${list[i].label} – ${sr}`);
      }
    }
    if (t?.maxSurveillances !== undefined && list.length > t.maxSurveillances) rules.push(`${display} : ${list.length} surveillances pour un maximum de ${t.maxSurveillances}`);
  });
  push('enseignants-simultanes', 'Aucun enseignant n\'est affecté à deux endroits en même temps', 'bloquant', teacherOverlaps);
  push('disponibilites', 'Les disponibilités des enseignants sont respectées', 'bloquant', availability);
  push('regles', 'Règles d\'établissement (discipline, pauses, maximum)', 'avertissement', rules);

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

export function canPublish(groups: CheckGroup[]): boolean {
  return groups.every(g => g.severity !== 'bloquant' || g.issues.length === 0 || !!g.derogation);
}

export function countIssues(groups: CheckGroup[]) {
  return {
    bloquants: groups.filter(g => g.severity === 'bloquant' && !g.derogation).reduce((a, g) => a + g.issues.length, 0),
    avertissements: groups.filter(g => g.severity === 'avertissement').reduce((a, g) => a + g.issues.length, 0),
  };
}
