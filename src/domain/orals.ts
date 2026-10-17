/**
 * Planification des oraux (EAF, DNB, Grand oral).
 *
 * Un créneau de jury = temps de passage. La préparation (durée configurable) précède
 * immédiatement le passage. Les règles de calcul des horaires sont paramétrables :
 * début, fin, pause entre candidats, pause méridienne, pause du jury toutes les N passages.
 *
 * Contraintes obligatoires lors de l'attribution :
 *  - un candidat n'a qu'un passage ;
 *  - préparation + passage ne chevauchent aucune épreuve écrite du candidat ;
 *  - un examinateur n'interroge pas ses propres élèves (si ses classes sont renseignées) ;
 *  - un examinateur n'est pas indisponible ni déjà occupé (surveillance, autre jury).
 */
import { Exam, Jury, OralConfig, Student, Teacher } from '../types';
import { getLevelRank } from '../lib/utils';
import { Busy, availabilityRule } from './surveillance';
import { candidateWindows, fmtHHMM, overlaps, timeToMinSafe } from './enrollment';

export interface OralRules {
  lunchStart?: string; // « 12:00 »
  lunchEnd?: string;   // « 13:30 »
  /** Pause du jury après N passages consécutifs (0 = jamais). */
  pauseEvery: number;
  pauseDuration: number;
  /** Ordre de passage des candidats. */
  order: 'alphabetique' | 'classe' | 'liste';
  /** Remplissage : en parallèle sur tous les jurys, ou jury par jury. */
  fill: 'parallele' | 'sequentiel';
  avoidOwnTeacher: boolean;
  /** Conserver les candidats déjà placés. */
  keepExisting: boolean;
}

export const DEFAULT_ORAL_RULES: OralRules = {
  lunchStart: '12:00',
  lunchEnd: '13:30',
  pauseEvery: 0,
  pauseDuration: 10,
  order: 'classe',
  fill: 'parallele',
  avoidOwnTeacher: true,
  keepExisting: false,
};

export type JurySlot = Jury['slots'][number];

/** Génère les créneaux de passage d'une journée selon les règles. */
export function generateDaySlots(cfg: OralConfig, rules: OralRules, date: string): JurySlot[] {
  const slots: JurySlot[] = [];
  const passage = Math.max(1, cfg.durationPassage || 0);
  const gap = cfg.breakTime || 0;
  const dayEnd = timeToMinSafe(cfg.endTime);
  const ls = rules.lunchStart ? timeToMinSafe(rules.lunchStart) : null;
  const le = rules.lunchEnd ? timeToMinSafe(rules.lunchEnd) : null;
  // Le premier passage commence après la préparation du premier candidat
  let t = timeToMinSafe(cfg.startTime) + (cfg.durationPrep || 0);
  let consecutive = 0;
  while (t + passage <= dayEnd) {
    if (ls !== null && le !== null && le > ls && t < le && t + passage > ls) {
      t = le; // reprise à la fin de la pause (la préparation peut se faire pendant la pause)
      consecutive = 0;
      continue;
    }
    slots.push({ date, start: fmtHHMM(t), end: fmtHHMM(t + passage) });
    t += passage + gap;
    consecutive++;
    if (rules.pauseEvery > 0 && consecutive >= rules.pauseEvery) {
      t += rules.pauseDuration;
      consecutive = 0;
    }
  }
  return slots;
}

/** Candidats concernés par le type d'oral (règle historique par niveau). */
export function oralCandidates(students: Student[], cfg: OralConfig): Student[] {
  return students.filter(s => {
    const level = getLevelRank(s.classe);
    if (cfg.type === 'Français') return level === 20;
    if (cfg.type === 'DNB') return level === 10;
    if (cfg.type === 'Grand Oral') return level === 30;
    return true;
  });
}

export function orderCandidates(students: Student[], order: OralRules['order']): Student[] {
  if (order === 'liste') return [...students];
  return [...students].sort((a, b) =>
    (order === 'classe' ? a.classe.localeCompare(b.classe, 'fr', { numeric: true }) : 0) ||
    a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
}

export interface OralConflictInput {
  exams: Exam[];
  teachers: Teacher[];
  /** Occupations externes des examinateurs (surveillances, autres sessions). */
  busy: Map<string, Busy[]>;
}

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Motif empêchant de placer ce candidat sur ce créneau de ce jury, ou null. */
export function oralSlotConflict(
  student: Student, jury: Jury, slot: JurySlot, cfg: OralConfig, input: OralConflictInput, rules: OralRules,
): string | null {
  const start = timeToMinSafe(slot.start), end = timeToMinSafe(slot.end);
  const span = { date: slot.date, start: start - (cfg.durationPrep || 0), end };
  for (const exam of input.exams) {
    const w = candidateWindows(student, exam).find(x => overlaps(x, span));
    if (w) return `Épreuve écrite simultanée : ${exam.name}`;
  }
  if (jury.specialty) {
    const specs = [student.specialty1, student.specialty2, student.specialty].map(x => norm(x || ''));
    if (!specs.includes(norm(jury.specialty))) return `Jury réservé à la spécialité ${jury.specialty}`;
  }
  for (const name of jury.teachers) {
    const t = input.teachers.find(x => norm(`${x.nom} ${x.prenom}`) === norm(name));
    if (!t) continue;
    if (rules.avoidOwnTeacher && t.classes?.some(c => norm(c) === norm(student.classe))) {
      return `${name} enseigne dans la classe ${student.classe}`;
    }
    const a = availabilityRule(t, { date: slot.date, start, end });
    if (a) return `${name} : ${a}`;
    const b = (input.busy.get(norm(name)) || []).find(x => overlaps(x, { date: slot.date, start, end }));
    if (b) return `${name} : déjà occupé (${b.label})`;
  }
  return null;
}

export interface OralScheduleResult {
  juries: Jury[];
  placed: number;
  unplaced: { student: Student; reason: string }[];
  freeSlots: number;
}

/**
 * Construit les créneaux (si les jurys n'en ont pas) puis attribue les candidats dans l'ordre souhaité.
 * Ne modifie pas les objets reçus.
 */
export function scheduleOrals(
  students: Student[], cfg: OralConfig, input: OralConflictInput, rules: Partial<OralRules> = {}, regenerateSlots = true,
): OralScheduleResult {
  const r = { ...DEFAULT_ORAL_RULES, ...rules };
  const juries: Jury[] = (cfg.juries || []).map(j => ({
    ...j,
    teachers: [...j.teachers],
    slots: regenerateSlots && !r.keepExisting
      ? cfg.dates.flatMap(d => generateDaySlots(cfg, r, d))
      : (j.slots || []).map(s => ({ ...s, studentId: r.keepExisting ? s.studentId : undefined })),
  }));

  const placedIds = new Set<string>();
  juries.forEach(j => j.slots.forEach(s => { if (s.studentId) placedIds.add(s.studentId); }));

  // Liste ordonnée des créneaux libres
  const free: { j: number; s: number }[] = [];
  juries.forEach((jury, j) => jury.slots.forEach((slot, s) => { if (!slot.studentId) free.push({ j, s }); }));
  if (r.fill === 'parallele') {
    free.sort((a, b) => {
      const A = juries[a.j].slots[a.s], B = juries[b.j].slots[b.s];
      return A.date.localeCompare(B.date) || timeToMinSafe(A.start) - timeToMinSafe(B.start) || a.j - b.j;
    });
  }

  const unplaced: OralScheduleResult['unplaced'] = [];
  orderCandidates(students, r.order).forEach(st => {
    if (placedIds.has(st.id)) return;
    let lastReason = 'Plus aucun créneau libre : ajouter un jury, une date ou élargir les horaires.';
    const idx = free.findIndex(({ j, s }) => {
      const reason = oralSlotConflict(st, juries[j], juries[j].slots[s], cfg, input, r);
      if (reason) lastReason = reason;
      return !reason;
    });
    if (idx === -1) { unplaced.push({ student: st, reason: lastReason }); return; }
    const { j, s } = free.splice(idx, 1)[0];
    juries[j].slots[s] = { ...juries[j].slots[s], studentId: st.id };
    placedIds.add(st.id);
  });

  return { juries, placed: placedIds.size, unplaced, freeSlots: free.length };
}

export interface MoveResult { ok: boolean; juries?: Jury[]; reason?: string }

/**
 * Déplace (ou échange) un candidat vers un créneau. Refuse si une contrainte obligatoire
 * serait violée, pour le candidat déplacé comme pour celui éventuellement échangé.
 */
export function moveOralCandidate(
  juries: Jury[], studentId: string, toJuryId: string, toSlot: number,
  students: Student[], cfg: OralConfig, input: OralConflictInput, rules: Partial<OralRules> = {},
): MoveResult {
  const r = { ...DEFAULT_ORAL_RULES, ...rules };
  const next = juries.map(j => ({ ...j, slots: j.slots.map(s => ({ ...s })) }));
  const target = next.find(j => j.id === toJuryId);
  if (!target || !target.slots[toSlot]) return { ok: false, reason: 'Créneau introuvable.' };
  const student = students.find(s => s.id === studentId);
  if (!student) return { ok: false, reason: 'Candidat introuvable.' };

  let origin: { jury: Jury; idx: number } | null = null;
  next.forEach(j => j.slots.forEach((s, i) => { if (s.studentId === studentId) origin = { jury: j, idx: i }; }));

  const displaced = target.slots[toSlot].studentId;
  const c1 = oralSlotConflict(student, target, target.slots[toSlot], cfg, input, r);
  if (c1) return { ok: false, reason: `${student.nom} ${student.prenom} : ${c1}` };
  if (displaced && displaced !== studentId) {
    const other = students.find(s => s.id === displaced);
    if (!origin) return { ok: false, reason: 'Créneau occupé : choisir un créneau libre ou un candidat déjà planifié pour un échange.' };
    const o = origin as { jury: Jury; idx: number };
    if (other) {
      const c2 = oralSlotConflict(other, o.jury, o.jury.slots[o.idx], cfg, input, r);
      if (c2) return { ok: false, reason: `Échange impossible – ${other.nom} ${other.prenom} : ${c2}` };
    }
    o.jury.slots[o.idx].studentId = displaced;
  } else if (origin) {
    const o = origin as { jury: Jury; idx: number };
    o.jury.slots[o.idx].studentId = undefined;
  }
  target.slots[toSlot].studentId = studentId;
  return { ok: true, juries: next };
}

/** Index candidat → passage, à partir des jurys (reconstruit entièrement, sans entrées obsolètes). */
export function oralPlanningFromJuries(juries: Jury[], cfg: OralConfig) {
  const out: Record<string, { studentId: string; time: string; room: string; jury: string[]; type: string; date: string; prepStart: string }> = {};
  juries.forEach(j => j.slots.forEach(s => {
    if (!s.studentId) return;
    out[s.studentId] = {
      studentId: s.studentId, time: s.start, room: j.room, jury: j.teachers, type: cfg.type, date: s.date,
      prepStart: fmtHHMM(timeToMinSafe(s.start) - (cfg.durationPrep || 0)),
    };
  }));
  return out;
}
