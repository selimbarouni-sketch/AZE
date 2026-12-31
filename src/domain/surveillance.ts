/**
 * Moteur d'affectation des surveillants.
 *
 * Règles obligatoires (jamais contournées par la génération automatique) :
 *  1. un enseignant n'est jamais à deux endroits au même moment (toutes sessions et oraux compris) ;
 *  2. jamais pendant une indisponibilité ni hors de ses plages de disponibilité ;
 *  3. chaque salle reçoit le nombre de surveillants configuré (sinon : signalé comme non couvert) ;
 *  4. les horaires suivent les durées réelles des candidats de la salle (tiers-temps, spécialités) ;
 *  5. pause minimale entre deux surveillances, nombre maximal de surveillances ;
 *  6. règles d'établissement : pas de surveillance dans sa discipline, pas de professeur de
 *     lettres au français du DNB, enseignant accompagnateur d'un candidat indisponible.
 * Les affectations verrouillées sont toujours conservées.
 */
import { Exam, Student, Teacher } from '../types';
import { PlanningContext, DatasetView, teacherName } from './context';
import { SlotType, candidateWindows, examWindows, overlaps, roomIndex, seatFor, timeToMinSafe } from './enrollment';
import { OralKind, oralDuties } from './oralDuties';
import { DisciplineKey, examDisciplines, isFrenchTeacher, teachesAny, teacherDisciplines } from './disciplines';
import { parseKey, roomKey, volantKey } from './planningKeys';

export interface Need {
  key: string;
  examIdx: number;
  examName: string;
  room: string | null;
  volant: boolean;
  type: SlotType;
  slotIdx: number;
  post: number;
  date: string;
  start: number;
  end: number;
  /** Épreuve gérée manuellement (exclue de l'auto-planning). */
  manual: boolean;
  /** Toutes les épreuves couvertes par ce poste (épreuves simultanées dans la même salle). */
  examIdxs?: number[];
  /** Dictée (DNB) : poste réservé à un professeur de français, à l'heure de la dictée. */
  dictee?: boolean;
}

export interface Busy { date: string; start: number; end: number; label: string }

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Créneau « fictif » des postes de dictée dans les clés de planning (jamais un créneau d'épreuve réel). */
const DICTEE_SLOT = 99;
/** Dictée d'une épreuve : 1h10 après le début de l'épreuve, pendant 20 minutes (avant la rédaction). */
export function dicteeWindow(exam: Exam): { start: number; end: number } {
  const start = timeToMinSafe(exam.time) + (exam.dictee?.apres ?? 70);
  return { start, end: start + (exam.dictee?.minutes ?? 20) };
}

/** Besoins de surveillance d'une session : un poste par surveillant requis, par salle et créneau. */
export function buildNeeds(view: DatasetView, ctx: Pick<PlanningContext, 'rooms' | 'config'>): Need[] {
  const rooms = roomIndex(view.distribution, view.distributionParEpreuve);
  const roomByName = new Map(ctx.rooms.map(r => [r.nom, r]));
  const defaultSurv = ctx.config.nbSurv || 1;
  const nbVolants = ctx.config.nbVolants ?? 2;
  interface Group { examIdx: number; room: string; type: SlotType; slotIdx: number; date: string; start: number; end: number; manual: boolean; names: string[]; idxs: number[] }
  const all: Group[] = [];

  view.exams.forEach((exam, examIdx) => {
    // (salle, type, créneau) -> fenêtre couvrant tous les candidats présents
    const groups = new Map<string, Group>();
    view.students.forEach(s => {
      const room = seatFor(s.id, exam, rooms);
      if (!room) return;
      candidateWindows(s, exam).forEach(w => {
        const g = `${room}\u0000${w.type}\u0000${w.slotIdx}`;
        const cur = groups.get(g);
        if (!cur) groups.set(g, { examIdx, room, type: w.type, slotIdx: w.slotIdx, date: w.date, start: w.start, end: w.end, manual: !!exam.excludeFromAutoPlanning, names: [exam.name], idxs: [examIdx] });
        else { cur.start = Math.min(cur.start, w.start); cur.end = Math.max(cur.end, w.end); }
      });
    });
    // Salle mixte (ex. salle forcée) : les surveillants restent jusqu'à la fin du tiers-temps
    [...groups.entries()].forEach(([k, g]) => {
      if (g.type !== 'tt') return;
      const std = groups.get(`${g.room}\u0000std\u0000${g.slotIdx}`);
      if (!std) return;
      std.start = Math.min(std.start, g.start);
      std.end = Math.max(std.end, g.end);
      groups.delete(k);
    });
    all.push(...groups.values());
  });

  // Une salle occupée au même moment par plusieurs épreuves (ex. spécialités simultanées)
  // n'a qu'une équipe de surveillants : les créneaux qui se chevauchent sont fusionnés.
  const merged: Group[] = [];
  const byRoomDay = new Map<string, Group[]>();
  all.forEach(g => {
    if (g.manual) { merged.push(g); return; }
    const k = `${g.room}\u0000${g.date}`;
    if (!byRoomDay.has(k)) byRoomDay.set(k, []);
    byRoomDay.get(k)!.push(g);
  });
  byRoomDay.forEach(list => {
    list.sort((a, b) => a.start - b.start || a.examIdx - b.examIdx);
    let cur: Group | null = null;
    list.forEach(g => {
      if (cur && g.start < cur.end) {
        cur.end = Math.max(cur.end, g.end);
        if (!cur.names.includes(g.names[0])) cur.names.push(g.names[0]);
        g.idxs.forEach(i => { if (!cur!.idxs.includes(i)) cur!.idxs.push(i); });
        if (g.examIdx < cur.examIdx) { cur.examIdx = g.examIdx; cur.type = g.type; cur.slotIdx = g.slotIdx; }
      } else {
        cur = { ...g, names: [...g.names], idxs: [...g.idxs] };
        merged.push(cur);
      }
    });
  });

  const needs: Need[] = [];
  merged
    .sort((a, b) => a.examIdx - b.examIdx || a.room.localeCompare(b.room, 'fr', { numeric: true }) || a.type.localeCompare(b.type) || a.slotIdx - b.slotIdx)
    .forEach(g => {
      const nb = roomByName.get(g.room)?.nbSurv || defaultSurv;
      for (let post = 0; post < nb; post++) {
        needs.push({
          key: roomKey(g.examIdx, g.room, g.type, g.slotIdx, post),
          examIdx: g.examIdx, examName: g.names.join(' / '), room: g.room, volant: false, type: g.type,
          slotIdx: g.slotIdx, post, date: g.date, start: g.start, end: g.end, manual: g.manual, examIdxs: [...g.idxs],
        });
      }
    });

  // Dictée (DNB) : un poste par salle qui passe l'épreuve, à l'heure de la dictée, réservé aux professeurs de français
  view.exams.forEach((exam, examIdx) => {
    if (!exam.dictee || !exam.date || !exam.time) return;
    const w = dicteeWindow(exam);
    const dictRooms = new Set<string>();
    view.students.forEach(s => {
      const r = seatFor(s.id, exam, rooms);
      if (r && candidateWindows(s, exam).length > 0) dictRooms.add(r);
    });
    [...dictRooms].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).forEach(room => {
      needs.push({
        key: roomKey(examIdx, room, 'std', DICTEE_SLOT, 0), examIdx, examName: `${exam.name} (dictée)`, room, volant: false,
        type: 'std', slotIdx: DICTEE_SLOT, post: 0, date: exam.date, start: w.start, end: w.end,
        manual: !!exam.excludeFromAutoPlanning, examIdxs: [examIdx], dictee: true,
      });
    });
  });

  // Volants : par plage horaire (épreuves simultanées regroupées), pas par épreuve
  const byDay = new Map<string, Group[]>();
  merged.filter(g => !g.manual && g.type === 'std').forEach(g => {
    if (!byDay.has(g.date)) byDay.set(g.date, []);
    byDay.get(g.date)!.push(g);
  });
  byDay.forEach(list => {
    list.sort((a, b) => a.start - b.start);
    const blocks: { date: string; start: number; end: number; examIdx: number; slotIdx: number; names: string[]; idxs: number[] }[] = [];
    list.forEach(g => {
      const last = blocks[blocks.length - 1];
      if (last && g.start < last.end) {
        last.end = Math.max(last.end, g.end);
        g.names.forEach(n => { if (!last.names.includes(n)) last.names.push(n); });
        g.idxs.forEach(i => { if (!last.idxs.includes(i)) last.idxs.push(i); });
        if (g.examIdx < last.examIdx) { last.examIdx = g.examIdx; last.slotIdx = g.slotIdx; }
      } else blocks.push({ date: g.date, start: g.start, end: g.end, examIdx: g.examIdx, slotIdx: g.slotIdx, names: [...g.names], idxs: [...g.idxs] });
    });
    blocks.forEach(bl => {
      for (let post = 0; post < nbVolants; post++) {
        needs.push({
          key: volantKey(bl.examIdx, bl.slotIdx, post), examIdx: bl.examIdx, examName: bl.names.join(' / '), room: null, volant: true,
          type: 'std', slotIdx: bl.slotIdx, post, date: bl.date, start: bl.start, end: bl.end, manual: false, examIdxs: [...bl.idxs],
        });
      }
    });
  });
  return needs;
}

/** Fenêtre horaire d'une clé de planning (besoin calculé, sinon horaire théorique de l'épreuve). */
export function keyWindow(key: string, view: DatasetView, needsByKey: Map<string, Need>): Need | null {
  const n = needsByKey.get(key);
  if (n) return n;
  const pk = parseKey(key);
  if (!pk) return null;
  const exam = view.exams[pk.examIdx];
  if (!exam) return null;
  if (pk.slotIdx === DICTEE_SLOT && exam.dictee && exam.date) {
    const d = dicteeWindow(exam);
    return { key, examIdx: pk.examIdx, examName: `${exam.name} (dictée)`, room: pk.room, volant: false, type: 'std', slotIdx: DICTEE_SLOT, post: pk.post, date: exam.date, start: d.start, end: d.end, manual: !!exam.excludeFromAutoPlanning, dictee: true };
  }
  const w = examWindows(exam, pk.type).find(x => x.slotIdx === pk.slotIdx) || examWindows(exam, pk.type)[0];
  if (!w) return null;
  return {
    key, examIdx: pk.examIdx, examName: exam.name, room: pk.room, volant: pk.volant, type: pk.type,
    slotIdx: pk.slotIdx, post: pk.post, date: w.date, start: w.start, end: w.end, manual: !!exam.excludeFromAutoPlanning,
  };
}

/** Occupations d'un enseignant hors de la session courante : autres sessions et jurys d'oral. */
export function externalBusy(ctx: PlanningContext): Map<string, Busy[]> {
  const busy = new Map<string, Busy[]>();
  const add = (name: string, b: Busy) => {
    const k = norm(name);
    if (!busy.has(k)) busy.set(k, []);
    busy.get(k)!.push(b);
  };
  ctx.others.forEach(view => {
    const needs = new Map(buildNeeds(view, ctx).map(n => [n.key, n]));
    Object.entries(view.planning).forEach(([key, name]) => {
      if (!name) return;
      const w = keyWindow(key, view, needs);
      if (w) add(name, { date: w.date, start: w.start, end: w.end, label: `${view.name} – ${w.examName} (${w.room || 'volant'})` });
    });
  });
  [ctx as DatasetView, ...ctx.others].forEach(view => {
    (view.oralConfig?.juries || []).forEach(j => {
      (j.slots || []).forEach(s => {
        const start = timeToMinSafe(s.start), end = timeToMinSafe(s.end);
        if (!s.date || end <= start) return;
        j.teachers.forEach(t => add(t, { date: s.date, start, end, label: `${view.name} – jury ${j.name}` }));
      });
    });
  });
  // Oraux par examen (stage, EAF, DNB) de toutes les sessions
  [ctx as DatasetView, ...ctx.others].forEach(view => {
    oralDuties(view.orals).forEach(d => add(d.name, { date: d.date, start: d.start, end: d.end, label: `${view.name} – ${d.label}` }));
  });
    // Accompagnement : l'enseignant accompagnateur est pris pendant les épreuves de son élève
  ctx.students.forEach(s => {
    if (!s.profRepetiteur) return;
    ctx.exams.forEach(exam => {
      candidateWindows(s, exam).forEach(w => add(s.profRepetiteur!, {
        date: w.date, start: w.start, end: w.end, label: `Accompagnement de ${s.nom} (${exam.name})`,
      }));
    });
  });
  return busy;
}

/**
 * Règle d'établissement (obligatoire) : un professeur ne surveille jamais une épreuve de sa
 * propre discipline. Pour « Spécialité 1/2 », la discipline est celle des candidats de la salle.
 * Les oraux ne sont pas concernés. Renvoie un motif ou null.
 */
export function subjectRule(teacher: Teacher, exam: Exam, _legacyToggle = true, studentsInRoom: Student[] = []): string | null {
  const ex = `${exam.name} ${exam.discipline || ''}`.toUpperCase();
  if (ex.includes('ORAL')) return null;
  return disciplineConflict(teacher, examDisciplines(exam, studentsInRoom));
}

export function disciplineConflict(teacher: Teacher, keys: Set<DisciplineKey>): string | null {
  if (!keys.size || !teachesAny(teacher, keys)) return null;
  const common = [...teacherDisciplines(teacher)].filter(k => keys.has(k));
  return `Discipline de l'épreuve (${teacher.matiere}${common.length ? ` : ${common.map(k => DISCIPLINE_NAMES[k]).join(', ')}` : ''})`;
}

export const DISCIPLINE_NAMES: Record<DisciplineKey, string> = {
  FRANCAIS: 'français', MATHS: 'mathématiques', HG: 'histoire-géographie', SVT: 'SVT', PC: 'physique-chimie', TECHNO: 'technologie',
  PHILO: 'philosophie', SES: 'SES', NSI: 'NSI', ANGLAIS: 'anglais', ESPAGNOL: 'espagnol', ALLEMAND: 'allemand', ARABE: 'arabe',
  ITALIEN: 'italien', LATIN: 'langues anciennes', EPS: 'EPS', ARTS: 'arts', MUSIQUE: 'musique', SI: 'sciences de l\'ingénieur',
};

/**
 * Disciplines évaluées pendant un poste de surveillance : toutes les épreuves couvertes par le poste,
 * avec, pour les épreuves de spécialité, les spécialités des candidats de la salle.
 * Un volant circule dans toutes les salles de son créneau : disciplines de tous les candidats présents (spécialités comprises).
 */
export function needDisciplines(view: DatasetView, need: Need, rooms = roomIndex(view.distribution, view.distributionParEpreuve)): Set<DisciplineKey> {
  const keys = new Set<DisciplineKey>();
  if (need.dictee) return keys; // dictée : professeurs de français, règle de discipline levée
  (need.examIdxs || [need.examIdx]).forEach(i => {
    const exam = view.exams[i];
    if (!exam || `${exam.name} ${exam.discipline || ''}`.toUpperCase().includes('ORAL')) return;
    // Salle : les candidats de cette salle. Volant : il circule entre les salles pendant son créneau,
    // il lui faut donc éviter les disciplines de tous les candidats présents à ce moment-là (spécialités comprises).
    const present = view.students.filter(s => {
      if (need.room) return seatFor(s.id, exam, rooms) === need.room && candidateWindows(s, exam).length > 0;
      return seatFor(s.id, exam, rooms) !== undefined && candidateWindows(s, exam).some(w => overlaps(w, need));
    });
    examDisciplines(exam, present).forEach(k => keys.add(k));
  });
  return keys;
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const weekdayOf = (iso: string) => new Date(`${iso}T12:00:00`).getDay();
export const weekdayName = (d: number) => WEEKDAYS[d] || '?';

/** Disponibilité déclarée de l'enseignant pour un intervalle. */
export function availabilityRule(t: Teacher, w: { date: string; start: number; end: number }): string | null {
  const un = (t.unavailabilitySlots || []).find(u => overlaps({ date: u.date, start: timeToMinSafe(u.start), end: timeToMinSafe(u.end) }, w));
  if (un) return `Indisponible (${un.motif || `${un.start}-${un.end}`})`;
  if (w.date && (t.weeklyUnavailability || []).length) {
    const wd = weekdayOf(w.date);
    const r = (t.weeklyUnavailability || []).find(u => u.weekday === wd && Math.max(timeToMinSafe(u.start), w.start) < Math.min(timeToMinSafe(u.end), w.end));
    if (r) return `Indisponible le ${weekdayName(wd)}${r.start === '00:00' && r.end >= '23:59' ? '' : ` ${r.start}-${r.end}`}${r.label ? ` (${r.label})` : ''}`;
  }
  if (t.availabilitySlots && t.availabilitySlots.length > 0) {
    const day = t.availabilitySlots.filter(s => s.date === w.date);
    if (day.length === 0) return 'Indisponible ce jour';
    if (!day.some(s => w.start >= timeToMinSafe(s.start) && w.end <= timeToMinSafe(s.end))) return 'Hors plages de disponibilité';
  } else if (t.availability === 'morning' && w.end > 13 * 60) return "Indisponible l'après-midi";
  else if (t.availability === 'afternoon' && w.start < 13 * 60) return 'Indisponible le matin';
  return null;
}

export interface TeacherReport { name: string; count: number; minutes: number; volants: number; volantMinutes: number }

export interface SurveillanceReport {
  perTeacher: TeacherReport[];
  unassignedTeachers: string[];
  uncovered: { need: Need; reasons: Record<string, number> }[];
  needs: number;
  covered: number;
  coverage: number; // 0..1
  minMinutes: number;
  maxMinutes: number;
}

export interface SurveillanceResult {
  planning: Record<string, string>;
  changes: { key: string; before?: string; after?: string }[];
  report: SurveillanceReport;
}

export interface SurveillanceOptions {
  /** completer : garder toutes les affectations existantes ; reequilibrer : ne garder que les verrouillées. */
  mode: 'completer' | 'reequilibrer';
  /** Poids des volants dans l'équilibrage. Par défaut, les volants ne comptent pas (seules les heures en salle sont
   *  équilibrées) : leur poids très faible sert seulement à départager deux enseignants à égalité. */
  volantWeight: number;
  /** Nombre de passes d'amélioration locale. */
  passes: number;
  /** Recuit simulé avant l'amélioration locale (équilibrage beaucoup plus fin quand les épreuves sont simultanées). */
  annealing: boolean;
  /** Rééquilibrer aussi les affectations verrouillées (les verrous sont alors ignorés). */
  ignoreLocks: boolean;
}

export const DEFAULT_VOLANT_WEIGHT = 0.01;
const DEFAULT_OPTIONS: SurveillanceOptions = { mode: 'completer', volantWeight: DEFAULT_VOLANT_WEIGHT, passes: 40, annealing: true, ignoreLocks: false };

/** Heures d'enseignement renseignées (> 0), sinon null. */
export const teachingHoursOf = (t: Teacher): number | null => (typeof t.teachingHours === 'number' && t.teachingHours > 0 ? t.teachingHours : null);

/** Facteurs de l'option « au prorata des heures d'enseignement » : (moyenne des heures) / (heures de l'enseignant).
 *  Un enseignant qui fait deux fois plus d'heures de cours reçoit deux fois plus d'heures en salle ; une fiche sans heures
 *  compte pour la moyenne. Sans l'option (ou sans aucune heure renseignée), tous les facteurs valent 1. */
export function loadFactors(ctx: Pick<PlanningContext, 'teachers' | 'config'>): { of: (normName: string) => number; mean: number } {
  const hours = ctx.teachers.filter(t => !t.excludeFromAutoPlanning).map(teachingHoursOf).filter((h): h is number => h !== null);
  if (!ctx.config.balanceByTeachingHours || hours.length === 0) return { of: () => 1, mean: 0 };
  const mean = hours.reduce((a, b) => a + b, 0) / hours.length;
  const byName = new Map(ctx.teachers.map(t => [norm(teacherName(t)), mean / (teachingHoursOf(t) ?? mean)]));
  return { of: k => byName.get(k) ?? 1, mean };
}

interface Slot { key: string; date: string; start: number; end: number; room: string | null }

/** État courant d'affectation pendant l'optimisation. */
class State {
  byTeacher = new Map<string, Slot[]>();
  load = new Map<string, number>();
  count = new Map<string, number>();
  constructor(private weight: (n: Need) => number) {}
  add(name: string, n: Need) {
    const k = norm(name);
    if (!this.byTeacher.has(k)) this.byTeacher.set(k, []);
    this.byTeacher.get(k)!.push({ key: n.key, date: n.date, start: n.start, end: n.end, room: n.room });
    this.load.set(k, (this.load.get(k) || 0) + this.weight(n));
    this.count.set(k, (this.count.get(k) || 0) + 1);
  }
  remove(name: string, n: Need) {
    const k = norm(name);
    this.byTeacher.set(k, (this.byTeacher.get(k) || []).filter(s => s.key !== n.key));
    this.load.set(k, (this.load.get(k) || 0) - this.weight(n));
    this.count.set(k, (this.count.get(k) || 0) - 1);
  }
}

export function generateSurveillance(ctx: PlanningContext, options: Partial<SurveillanceOptions> = {}): SurveillanceResult {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const factors = loadFactors(ctx);
  const F = factors.of;
  const needs = buildNeeds(ctx, ctx);
  const needsByKey = new Map(needs.map(n => [n.key, n]));
  const external = externalBusy(ctx);
  const minBreak = ctx.config.minBreakBetweenSurv ?? 0;
  const seats = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
  const discCache = new Map<string, Set<DisciplineKey>>();
  const disciplinesOf = (n: Need) => {
    if (!discCache.has(n.key)) discCache.set(n.key, needDisciplines(ctx, n, seats));
    return discCache.get(n.key)!;
  };
  const teachers = [...ctx.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b)));
  const byName = new Map(teachers.map(t => [norm(teacherName(t)), t]));
  const weight = (n: Need) => (n.end - n.start) * (n.volant ? opts.volantWeight : 1);
  const state = new State(weight);
  const planning: Record<string, string> = {};

  // 1. Affectations conservées
  Object.entries(ctx.planning).forEach(([key, name]) => {
    if (!name) return;
    const need = needsByKey.get(key);
    const locked = !opts.ignoreLocks && !!ctx.planningLocks[key];
    const keep = locked || opts.mode === 'completer' || !need || need.manual;
    if (!keep) return;
    planning[key] = name;
    const w = need || keyWindow(key, ctx, needsByKey);
    if (w) state.add(name, w);
  });

  /** Motif d'inéligibilité d'un enseignant pour un poste, ou null. */
  const ineligible = (t: Teacher, n: Need): string | null => {
    if (t.excludeFromAutoPlanning) return 'Exclu de la planification automatique';
    const k = norm(teacherName(t));
    const a = availabilityRule(t, n);
    if (a) return a;
    const ext = (external.get(k) || []).find(b => overlaps(b, n));
    if (ext) return `Déjà occupé : ${ext.label}`;
    const mine = state.byTeacher.get(k) || [];
    if (mine.some(s => overlaps(s, n))) return 'Déjà affecté sur ce créneau';
    if (minBreak > 0 && mine.some(s => s.date === n.date && !overlaps(s, n) && Math.max(s.start - n.end, n.start - s.end) < minBreak)) {
      return `Pause inférieure à ${minBreak} min`;
    }
    if (t.maxSurveillances !== undefined && t.maxSurveillances !== null && (state.count.get(k) || 0) >= t.maxSurveillances) {
      return `Maximum de ${t.maxSurveillances} surveillance(s) atteint`;
    }
    // Dictée : réservée aux professeurs de français (règle de discipline levée pour ce poste)
    if (n.dictee && !isFrenchTeacher(t)) return 'Dictée : réservée aux professeurs de français';
    // Règle obligatoire : jamais une épreuve de sa propre discipline
    const sr = disciplineConflict(t, disciplinesOf(n));
    if (sr) return sr;
    return null;
  };

  const cost = (t: Teacher, n: Need): number => {
    const k = norm(teacherName(t));
    let c = (state.load.get(k) || 0) * F(k);
    const mine = state.byTeacher.get(k) || [];
    const adjacent = mine.filter(s => s.date === n.date && Math.max(s.start - n.end, n.start - s.end) <= 15);
    adjacent.forEach(s => { c += s.room && s.room === n.room ? 10 : 40; });
    if (t.noHSE) c += 60;
    const exam = ctx.exams[n.examIdx];
    const mat = norm(t.matiere);
    const cat = (exam?.category || '').toUpperCase();
    if ((cat === 'DNB' && /3E|3EME|3°/.test(mat)) || (cat === 'BAC' && /TLE|TERM/.test(mat)) || (cat === 'EAF' && /1ERE|1E\b/.test(mat))) c -= 20;
    return c;
  };

  // 2. Postes à pourvoir, du plus contraint au moins contraint
  const open = needs.filter(n => !n.manual && !planning[n.key]);
  const eligibleCount = new Map(open.map(n => [n.key, teachers.filter(t => !ineligible(t, n)).length]));
  open.sort((a, b) => (eligibleCount.get(a.key)! - eligibleCount.get(b.key)!) || a.date.localeCompare(b.date) || a.start - b.start || a.key.localeCompare(b.key));

  open.forEach(n => {
    let best: Teacher | null = null;
    let bestCost = Infinity;
    for (const t of teachers) {
      if (ineligible(t, n)) continue;
      const c = cost(t, n);
      if (c < bestCost) { best = t; bestCost = c; }
    }
    if (best) {
      planning[n.key] = teacherName(best);
      state.add(planning[n.key], n);
    }
  });

  // 3. Amélioration locale : on minimise la somme des carrés des charges (équivaut à réduire
  //    l'écart entre enseignants, le total d'heures étant fixe), par déplacements puis échanges,
  //    sans jamais enfreindre une règle obligatoire (chaque mouvement est revérifié).
  const movable = (key: string) => (opts.ignoreLocks || !ctx.planningLocks[key]) && needsByKey.has(key) && !needsByKey.get(key)!.manual
    && (opts.mode === 'reequilibrer' || !ctx.planning[key]);
  const loadOf = (k: string) => state.load.get(k) || 0;
  const relative = (k: string) => loadOf(k) * F(k);
  const eligibleTeachers = teachers.filter(t => !t.excludeFromAutoPlanning);
  // 3 a'. Recuit simulé : déplacements et échanges tirés au hasard (graine fixe, résultat reproductible), en acceptant
  //       parfois une étape moins bonne pour sortir des blocages (épreuves simultanées : un enseignant moins chargé
  //       est souvent déjà pris au même moment). La meilleure répartition rencontrée est conservée.
  if (opts.annealing) anneal();
  function anneal() {
    const keys = Object.keys(planning).filter(movable);
    if (keys.length < 2 || eligibleTeachers.length < 2) return;
    let seed = 0x9e3779b9;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
    const sq = (k: string, l: number) => F(k) * l * l;
    let energy = 0;
    eligibleTeachers.forEach(t => { const k = norm(teacherName(t)); energy += sq(k, loadOf(k)); });
    let bestEnergy = energy;
    let best = { ...planning };
    const meanW = keys.reduce((a, k) => a + weight(needsByKey.get(k)!), 0) / keys.length;
    const iterations = Math.min(400_000, 3_000 * keys.length);
    const t0 = 2 * meanW * meanW, t1 = 0.01 * meanW * meanW;
    for (let i = 0; i < iterations; i++) {
      const temp = t0 * Math.pow(t1 / t0, i / iterations);
      const p = pick(keys);
      const np = needsByKey.get(p)!;
      const from = planning[p], fk = norm(from), ta = byName.get(fk);
      if (!ta) continue;
      const wp = weight(np), la = loadOf(fk);
      if (rnd() < 0.5) {
        // Déplacement du poste p vers un autre enseignant
        const tb = pick(eligibleTeachers), bk = norm(teacherName(tb));
        if (bk === fk) continue;
        const lb = loadOf(bk);
        const d = sq(fk, la - wp) - sq(fk, la) + sq(bk, lb + wp) - sq(bk, lb);
        if (d > 0 && rnd() >= Math.exp(-d / temp)) continue;
        state.remove(from, np);
        if (ineligible(tb, np)) { state.add(from, np); continue; }
        state.add(teacherName(tb), np);
        planning[p] = teacherName(tb);
        energy += d;
      } else {
        // Échange de deux postes entre deux enseignants
        const q = pick(keys);
        const nq = needsByKey.get(q)!;
        const other = planning[q], bk = norm(other), tb = byName.get(bk);
        if (!tb || bk === fk) continue;
        const wq = weight(nq), lb = loadOf(bk);
        const d = sq(fk, la - wp + wq) - sq(fk, la) + sq(bk, lb - wq + wp) - sq(bk, lb);
        if (d > 0 && rnd() >= Math.exp(-d / temp)) continue;
        state.remove(from, np); state.remove(other, nq);
        const okB = !ineligible(tb, np);
        if (okB) state.add(other, np);
        const okA = okB && !ineligible(ta, nq);
        if (!okA) {
          if (okB) state.remove(other, np);
          state.add(from, np); state.add(other, nq);
          continue;
        }
        state.add(from, nq);
        planning[p] = other; planning[q] = from;
        energy += d;
      }
      if (energy < bestEnergy - 1e-6) { bestEnergy = energy; best = { ...planning }; }
    }
    // Retour à la meilleure répartition rencontrée
    keys.forEach(k => { if (planning[k] !== best[k]) { state.remove(planning[k], needsByKey.get(k)!); } });
    keys.forEach(k => { if (planning[k] !== best[k]) { planning[k] = best[k]; state.add(best[k], needsByKey.get(k)!); } });
  }

  for (let pass = 0; pass < opts.passes; pass++) {
    let improved = false;
    // 3 a. Déplacement d'un poste vers l'enseignant éligible le moins chargé, si l'écart diminue
    const keys = Object.keys(planning).filter(movable)
      .sort((a, b) => relative(norm(planning[b])) - relative(norm(planning[a])) || a.localeCompare(b));
    for (const key of keys) {
      const n = needsByKey.get(key)!;
      const from = planning[key];
      const fk = norm(from);
      const w = weight(n);
      const lf = loadOf(fk);
      state.remove(from, n);
      let best: Teacher | null = null;
      let bestDelta = -1e-9;
      for (const t of eligibleTeachers) {
        const k = norm(teacherName(t));
        if (k === fk) continue;
        // variation de Σ f·charge² : f_t((lt + w)² − lt²) + f_d((lf − w)² − lf²) (sans l'option : 2w(lt − lf + w))
        const d = F(k) * (2 * w * loadOf(k) + w * w) + F(fk) * (w * w - 2 * w * lf);
        if (d >= bestDelta) continue;
        if (ineligible(t, n)) continue;
        best = t; bestDelta = d;
      }
      if (best) {
        planning[key] = teacherName(best);
        state.add(planning[key], n);
        improved = true;
      } else {
        state.add(from, n);
      }
    }

    // 3 b. Échange d'un poste long d'un enseignant chargé contre un poste plus court d'un enseignant
    //      moins chargé (les deux restent éligibles et l'écart diminue).
    const assigned = new Map<string, string[]>();
    Object.keys(planning).filter(movable).forEach(k => {
      const t = norm(planning[k]);
      if (!assigned.has(t)) assigned.set(t, []);
      assigned.get(t)!.push(k);
    });
    const order = [...assigned.keys()].sort((a, b) => relative(b) - relative(a));
    const all = eligibleTeachers.map(t => norm(teacherName(t))).sort((a, b) => relative(a) - relative(b));
    swapLoop: for (const a of order) {
      for (const b of all) {
        const gap = relative(a) - relative(b);
        if (b === a || gap <= 0) break;
        const ta = byName.get(a), tb = byName.get(b);
        if (!ta || !tb) continue;
        const ka = (assigned.get(a) || []).filter(k => planning[k] && norm(planning[k]) === a);
        const kb = (assigned.get(b) || []).filter(k => planning[k] && norm(planning[k]) === b);
        // b peut aussi n'avoir aucun poste : c'est alors un déplacement, déjà traité en 3 a
        for (const p of ka) {
          const np = needsByKey.get(p)!;
          for (const q of kb) {
            const nq = needsByKey.get(q)!;
            const d = weight(np) - weight(nq);
            if (d <= 0) continue;
            const la = loadOf(a), lb = loadOf(b);
            if (F(a) * (d * d - 2 * d * la) + F(b) * (d * d + 2 * d * lb) >= 0) continue; // sans l'option : 0 < d < écart
            state.remove(a, np); state.remove(b, nq);
            const okB = !ineligible(tb, np);
            if (okB) state.add(b, np);
            const okA = okB && !ineligible(ta, nq);
            if (okA) {
              state.add(a, nq);
              planning[p] = teacherName(tb); planning[q] = teacherName(ta);
              improved = true;
              continue swapLoop;
            }
            if (okB) state.remove(b, np);
            state.add(a, np); state.add(b, nq);
          }
        }
      }
    }
    if (!improved) break;
  }

  // 4. Rapport
  const changes: SurveillanceResult['changes'] = [];
  new Set([...Object.keys(ctx.planning), ...Object.keys(planning)]).forEach(key => {
    const before = ctx.planning[key] || undefined;
    const after = planning[key] || undefined;
    if (before !== after) changes.push({ key, before, after });
  });

  const uncovered = needs.filter(n => !planning[n.key]).map(n => {
    const reasons: Record<string, number> = {};
    teachers.forEach(t => {
      const r = n.manual ? 'Épreuve en planification manuelle' : ineligible(t, n);
      if (r) reasons[r] = (reasons[r] || 0) + 1;
    });
    return { need: n, reasons };
  });

  return { planning, changes, report: buildReport(ctx, planning, needs, uncovered) };
}

export function buildReport(
  ctx: PlanningContext,
  planning: Record<string, string>,
  needs: Need[] = buildNeeds(ctx, ctx),
  uncovered?: SurveillanceReport['uncovered'],
): SurveillanceReport {
  const needsByKey = new Map(needs.map(n => [n.key, n]));
  const per = new Map<string, TeacherReport>();
  ctx.teachers.forEach(t => per.set(norm(teacherName(t)), { name: teacherName(t), count: 0, minutes: 0, volants: 0, volantMinutes: 0 }));
  Object.entries(planning).forEach(([key, name]) => {
    if (!name) return;
    const w = keyWindow(key, ctx, needsByKey);
    if (!w) return;
    const k = norm(name);
    if (!per.has(k)) per.set(k, { name, count: 0, minutes: 0, volants: 0, volantMinutes: 0 });
    const r = per.get(k)!;
    if (w.volant) { r.volants++; r.volantMinutes += w.end - w.start; } else { r.count++; r.minutes += w.end - w.start; }
  });
  const perTeacher = [...per.values()].sort((a, b) => a.name.localeCompare(b.name));
  const covered = needs.filter(n => planning[n.key]).length;
  // Équilibre : heures en salle seulement (les volants ne sont pas comptés)
  const active = perTeacher.filter(r => byNameExists(ctx, r.name)).map(r => r.minutes);
  return {
    perTeacher,
    unassignedTeachers: perTeacher.filter(r => r.count + r.volants === 0).map(r => r.name),
    uncovered: uncovered || needs.filter(n => !planning[n.key]).map(need => ({ need, reasons: {} })),
    needs: needs.length,
    covered,
    coverage: needs.length ? covered / needs.length : 1,
    minMinutes: active.length ? Math.min(...active) : 0,
    maxMinutes: active.length ? Math.max(...active) : 0,
  };
}

const byNameExists = (ctx: PlanningContext, name: string) =>
  ctx.teachers.some(t => norm(teacherName(t)) === norm(name) && !t.excludeFromAutoPlanning);

/** Liste des surveillances d'un enseignant (pour convocations et contrôles). */
export function teacherDuties(ctx: PlanningContext, name: string): Need[] {
  const needsByKey = new Map(buildNeeds(ctx, ctx).map(n => [n.key, n]));
  return Object.entries(ctx.planning)
    .filter(([, v]) => v && norm(v) === norm(name))
    .map(([k]) => keyWindow(k, ctx, needsByKey))
    .filter((x): x is Need => !!x)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

/** Occupations des examinateurs d'oral : surveillances de la session, autres sessions (hors jurys de la session). */
export function examinerBusy(ctx: PlanningContext, exclude?: OralKind): Map<string, Busy[]> {
  // Sans « exclude » : ancien module d'oraux (ses propres jurys ne sont pas comptés).
  // Avec « exclude » : oral par examen ; tout le reste (autres oraux, ancien module) est compté.
  const orals = exclude && ctx.orals ? { ...ctx.orals, [exclude]: undefined } : ctx.orals;
  const busy = externalBusy({ ...ctx, oralConfig: exclude ? ctx.oralConfig : undefined, orals });
  const needsByKey = new Map(buildNeeds(ctx, ctx).map(n => [n.key, n]));
  Object.entries(ctx.planning).forEach(([key, name]) => {
    if (!name) return;
    const w = keyWindow(key, ctx, needsByKey);
    if (!w) return;
    const k = norm(name);
    if (!busy.has(k)) busy.set(k, []);
    busy.get(k)!.push({ date: w.date, start: w.start, end: w.end, label: `surveillance ${w.examName} (${w.room || 'volant'})` });
  });
  return busy;
}

export interface ReplacementCandidate {
  name: string;
  minutes: number;
  count: number;
}

/**
 * Propose des remplaçants pour une surveillance déjà affectée.
 * Le poste absent est retiré du calcul de charge et de conflits ; toutes les autres
 * surveillances, indisponibilités, oraux, accompagnements et règles de discipline restent actifs.
 */
export function replacementCandidates(ctx: PlanningContext, key: string): ReplacementCandidate[] {
  const needs = buildNeeds(ctx, ctx);
  const need = needs.find(n => n.key === key);
  if (!need || !ctx.planning[key]) return [];
  const minBreak = ctx.config.minBreakBetweenSurv ?? 0;
  const external = externalBusy(ctx);
  const seats = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
  const disciplines = needDisciplines(ctx, need, seats);
  const remaining = Object.entries(ctx.planning).filter(([k, name]) => k !== key && !!name);
  const workload = new Map<string, { minutes: number; count: number; duties: Need[] }>();
  ctx.teachers.forEach(t => workload.set(norm(teacherName(t)), { minutes: 0, count: 0, duties: [] }));
  const needsByKey = new Map(needs.map(n => [n.key, n]));
  remaining.forEach(([assignedKey, name]) => {
    const w = keyWindow(assignedKey, ctx, needsByKey);
    if (!w) return;
    const k = norm(name);
    if (!workload.has(k)) workload.set(k, { minutes: 0, count: 0, duties: [] });
    const entry = workload.get(k)!;
    entry.minutes += w.end - w.start;
    entry.count++;
    entry.duties.push(w);
  });

  return ctx.teachers
    .filter(t => {
      if (t.excludeFromAutoPlanning) return false;
      const name = teacherName(t), k = norm(name);
      if (availabilityRule(t, need)) return false;
      if ((external.get(k) || []).some(b => overlaps(b, need))) return false;
      const duties = workload.get(k)?.duties || [];
      if (duties.some(d => overlaps(d, need))) return false;
      if (minBreak > 0 && duties.some(d => d.date === need.date && !overlaps(d, need)
        && Math.max(d.start - need.end, need.start - d.end) < minBreak)) return false;
      const max = t.maxSurveillances;
      if (max !== undefined && max !== null && (workload.get(k)?.count || 0) >= max) return false;
      if (need.dictee && !isFrenchTeacher(t)) return false;
      if (disciplineConflict(t, disciplines)) return false;
      return true;
    })
    .map(t => {
      const entry = workload.get(norm(teacherName(t))) || { minutes: 0, count: 0, duties: [] };
      return { name: teacherName(t), minutes: entry.minutes, count: entry.count };
    })
    .sort((a, b) => a.minutes - b.minutes || a.count - b.count || a.name.localeCompare(b.name, 'fr'));
}
