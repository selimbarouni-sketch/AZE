/**
 * Versions et empreintes des convocations.
 *
 * Une empreinte résume le contenu exact d'une convocation (épreuves, dates, horaires, salle).
 * En comparant les empreintes publiées aux empreintes actuelles, on sait précisément quelles
 * convocations sont devenues obsolètes après une modification.
 */
import { ExamDataset, Student } from '../types';
import { PlanningContext, teacherName } from './context';
import { candidateWindows, fmtHHMM, roomIndex, seatFor, timeToMinSafe } from './enrollment';
import { teacherDuties } from './surveillance';
import { ORAL_LABELS, groupedDuties, oralDuties, studentOralPassages } from './oralDuties';
import { parseKey } from './planningKeys';
import { studentSpecialtyFor } from './disciplines';

export interface Fingerprints { students: Record<string, string>; teachers: Record<string, string> }

export function hash(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface ConvocationLine { epreuve: string; date: string; debut: string; fin: string; salle: string }

export function studentConvocation(ctx: PlanningContext, student: Student): ConvocationLine[] {
  const rooms = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
  const lines: ConvocationLine[] = [];
  ctx.exams.forEach(exam => {
    candidateWindows(student, exam).forEach(w => {
      const specialty = exam.specialtySlot ? studentSpecialtyFor(student, exam) : undefined;
      lines.push({
        epreuve: specialty ? `${exam.name} — ${specialty}` : exam.name,
        date: w.date, debut: fmtHHMM(w.start), fin: fmtHHMM(w.end),
        salle: seatFor(student.id, exam, rooms) || 'À définir',
      });
    });
  });
  (ctx.oralConfig?.juries || []).forEach(j => j.slots.forEach(s => {
    if (s.studentId === student.id) {
      lines.push({ epreuve: `Oral (${ctx.oralConfig!.type})`, date: s.date, debut: fmtHHMM(timeToMinSafe(s.start) - (ctx.oralConfig!.durationPrep || 0)), fin: s.end, salle: j.room || j.name });
    }
  }));
  // Oraux par examen (EAF, DNB) : l'heure de convocation est l'heure d'accueil quand elle existe
  studentOralPassages(ctx.orals, student.id).forEach(p => lines.push({
    epreuve: ORAL_LABELS[p.kind], date: p.date, debut: fmtHHMM(p.accueil ?? p.start), fin: fmtHHMM(p.end), salle: p.room || 'À définir',
  }));
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut));
}

export function teacherConvocation(ctx: PlanningContext, name: string): ConvocationLine[] {
  const lines: ConvocationLine[] = teacherDuties(ctx, name).map(n => ({
    epreuve: n.examName, date: n.date, debut: fmtHHMM(n.start), fin: fmtHHMM(n.end), salle: n.room || 'Volant',
  }));
  (ctx.oralConfig?.juries || []).forEach(j => {
    if (!j.teachers.some(t => t.toUpperCase() === name.toUpperCase())) return;
    const byDate = new Map<string, { start: number; end: number }>();
    j.slots.forEach(s => {
      const cur = byDate.get(s.date);
      const st = timeToMinSafe(s.start), en = timeToMinSafe(s.end);
      byDate.set(s.date, cur ? { start: Math.min(cur.start, st), end: Math.max(cur.end, en) } : { start: st, end: en });
    });
    byDate.forEach((w, date) => lines.push({ epreuve: `Jury ${j.name}`, date, debut: fmtHHMM(w.start), fin: fmtHHMM(w.end), salle: j.room }));
  });
  // Oraux par examen : une ligne par oral, journée et salle
  groupedDuties(oralDuties(ctx.orals), name).forEach(g => lines.push({
    epreuve: `Jury ${ORAL_LABELS[g.kind]} (${g.count} passage${g.count > 1 ? 's' : ''})`, date: g.date, debut: fmtHHMM(g.start), fin: fmtHHMM(g.end), salle: g.room,
  }));
  return lines.sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut));
}

export function computeFingerprints(ctx: PlanningContext): Fingerprints {
  const students: Record<string, string> = {};
  ctx.students.forEach(s => {
    const lines = studentConvocation(ctx, s);
    if (lines.length) students[s.id] = hash(JSON.stringify(lines));
  });
  const teachers: Record<string, string> = {};
  ctx.teachers.forEach(t => {
    const lines = teacherConvocation(ctx, teacherName(t));
    if (lines.length) teachers[teacherName(t)] = hash(JSON.stringify(lines));
  });
  return { students, teachers };
}

/** Convocations dont le contenu a changé (ou qui sont apparues/disparues) depuis la référence. */
export function obsoleteConvocations(reference: Fingerprints, current: Fingerprints) {
  const diff = (a: Record<string, string>, b: Record<string, string>) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).sort();
  return { students: diff(reference.students, current.students), teachers: diff(reference.teachers, current.teachers) };
}

export interface Snapshot {
  id: string;
  at: string;
  by: string;
  label: string;
  dataset: string;
  validated?: boolean;
  data: ExamDataset;
}

export interface Change { kind: 'epreuve' | 'candidat' | 'salle' | 'surveillance' | 'oral'; major: boolean; label: string }

/** Différences lisibles entre deux versions d'une session. */
export function diffDatasets(a: ExamDataset, b: ExamDataset): Change[] {
  const changes: Change[] = [];
  const examKey = (e: { id?: string; name: string }, i: number) => e.id || `${i}:${e.name}`;
  const aEx = new Map(a.exams.map((e, i) => [examKey(e, i), e]));
  const bEx = new Map(b.exams.map((e, i) => [examKey(e, i), e]));
  bEx.forEach((e, k) => {
    const o = aEx.get(k);
    if (!o) { changes.push({ kind: 'epreuve', major: true, label: `Épreuve ajoutée : ${e.name} (${e.date} ${e.time})` }); return; }
    const fields: [keyof typeof e, string][] = [['name', 'intitulé'], ['date', 'date'], ['time', 'heure'], ['timeTT', 'heure TT'], ['durStd', 'durée'], ['durTT', 'durée TT'], ['forcedRoom', 'salle forcée'], ['specialty', 'spécialité']];
    fields.forEach(([f, label]) => {
      if (String(o[f] ?? '') !== String(e[f] ?? '')) {
        changes.push({ kind: 'epreuve', major: f !== 'name', label: `${e.name} – ${label} : ${o[f] ?? '∅'} → ${e[f] ?? '∅'}` });
      }
    });
    if (JSON.stringify(o.slots) !== JSON.stringify(e.slots)) changes.push({ kind: 'epreuve', major: true, label: `${e.name} – créneaux modifiés` });
  });
  aEx.forEach((e, k) => { if (!bEx.has(k)) changes.push({ kind: 'epreuve', major: true, label: `Épreuve supprimée : ${e.name}` }); });

  const aSt = new Map(a.students.map(s => [s.id, s]));
  const bSt = new Map(b.students.map(s => [s.id, s]));
  bSt.forEach((s, id) => { if (!aSt.has(id)) changes.push({ kind: 'candidat', major: true, label: `Candidat ajouté : ${s.nom} ${s.prenom} (${s.classe})` }); });
  aSt.forEach((s, id) => { if (!bSt.has(id)) changes.push({ kind: 'candidat', major: true, label: `Candidat retiré : ${s.nom} ${s.prenom}` }); });

  const ra = roomIndex(a.distribution, a.distributionParEpreuve), rb = roomIndex(b.distribution, b.distributionParEpreuve);
  bSt.forEach((s, id) => {
    if (ra.get(id) !== rb.get(id)) changes.push({ kind: 'salle', major: true, label: `${s.nom} ${s.prenom} : salle ${ra.get(id) || '∅'} → ${rb.get(id) || '∅'}` });
  });

  new Set([...Object.keys(a.planning), ...Object.keys(b.planning)]).forEach(k => {
    if ((a.planning[k] || '') === (b.planning[k] || '')) return;
    const pk = parseKey(k);
    const ex = pk ? (b.exams[pk.examIdx] || a.exams[pk.examIdx])?.name : '';
    const where = pk ? `${ex} – ${pk.volant ? 'volant' : `salle ${pk.room}`}${pk.type === 'tt' ? ' (TT)' : ''} poste ${pk.post + 1}` : k;
    changes.push({ kind: 'surveillance', major: true, label: `${where} : ${a.planning[k] || '∅'} → ${b.planning[k] || '∅'}` });
  });

  const oral = (d: ExamDataset) => JSON.stringify((d.oralConfig?.juries || []).map(j => [j.name, j.room, j.teachers, j.slots]));
  if (oral(a) !== oral(b)) changes.push({ kind: 'oral', major: true, label: 'Planning des oraux modifié' });
  (['stage', 'eaf', 'dnb'] as const).forEach(k => {
    if (JSON.stringify(a.orals?.[k] || null) !== JSON.stringify(b.orals?.[k] || null)) changes.push({ kind: 'oral', major: true, label: `${ORAL_LABELS[k]} modifié` });
  });
  return changes;
}
