/**
 * Inscriptions des candidats aux épreuves et calcul de leurs horaires réels.
 *
 * Reprend exactement les règles historiques de l'application (niveau de classe,
 * catégorie d'épreuve, spécialités de Terminale, durée selon la spécialité choisie)
 * et ajoute les inscriptions explicites (`student.epreuves`) et les dispenses.
 */
import { Exam, Student } from '../types';
import { getComputedSlots, getLevelRank, timeToMin } from '../lib/utils';
import { studentSpecialtyFor } from './disciplines';

export type SlotType = 'std' | 'tt';

export interface TimeWindow {
  date: string;
  start: number; // minutes depuis minuit
  end: number;
  slotIdx: number;
  type: SlotType;
}

/** Conversion « HH:MM » → minutes, tolérante aux valeurs vides. */
export const timeToMinSafe = (t?: string): number => (t && /^\d{1,2}:\d{2}/.test(t) ? timeToMin(t) : 0);

export const fmtMin = (m: number): string =>
  `${Math.floor(m / 60).toString().padStart(2, '0')}h${(m % 60).toString().padStart(2, '0')}`;

export const fmtHHMM = (m: number): string =>
  `${Math.floor(m / 60).toString().padStart(2, '0')}:${(m % 60).toString().padStart(2, '0')}`;

export function overlaps(a: { date: string; start: number; end: number }, b: { date: string; start: number; end: number }): boolean {
  return a.date === b.date && Math.max(a.start, b.start) < Math.min(a.end, b.end);
}

export const isTT = (s: Student) => !!(s.tt || s.tiersTemps);

export type Niveau = '3e' | '2nde' | '1re' | 'Tle';
export const NIVEAUX: Niveau[] = ['3e', '2nde', '1re', 'Tle'];
export const NIVEAU_LABELS: Record<Niveau, string> = { '3e': '3e', '2nde': '2nde', '1re': '1re', Tle: 'Terminale' };

export function levelOf(classe: string): Niveau | null {
  const r = getLevelRank(classe);
  return r === 10 ? '3e' : r === 15 ? '2nde' : r === 20 ? '1re' : r === 30 ? 'Tle' : null;
}

/** Aménagements qui justifient une salle séparée (PAP, PPS, tiers-temps, aides humaines ou matérielles). */
export const AMENAGEMENT_CODES = ['TTEMPS', 'PAP', 'ORDI', 'LECT', 'AESH', 'DICT', 'SCRIPT', 'TPSDECOMP'];

export const isAmenage = (s: Student) => isTT(s) || (s.labels || []).some(l => AMENAGEMENT_CODES.includes(l));

/** Élève bénéficiant d'un PAP (ou PPS). */
export const isPap = (s: Student) => (s.labels || []).includes('PAP');

export const studentType = (s: Student): SlotType => (isTT(s) ? 'tt' : 'std');

/** Nom de classe normalisé pour les comparaisons (« 2 a » = « 2A »). */
export const normClasse = (c?: string): string => (c || '').toUpperCase().replace(/\s+/g, '').trim();

/** Classes présentes parmi les élèves, triées. */
export const classesOf = (students: Student[]): string[] =>
  [...new Set(students.map(s => (s.classe || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));

export const isCned = (specialty?: string): boolean => (specialty || '').trim().toUpperCase() === 'CNED';

/** L'élève passe-t-il cette épreuve ? */
export function takesExam(student: Student, exam: Exam): boolean {
  if (exam.id && student.dispenses?.includes(exam.id)) return false;
  if (student.epreuves && student.epreuves.length > 0) {
    return !!exam.id && student.epreuves.includes(exam.id);
  }
  const level = getLevelRank(student.classe);
  const cat = (exam.category || '').toUpperCase();
  const classes = (exam.classes || []).map(normClasse).filter(Boolean);
  if (classes.length > 0) {
    // Classes choisies explicitement (examens blancs, épreuve propre à certaines classes) : tout niveau accepté
    if (!classes.includes(normClasse(student.classe))) return false;
  } else {
    // Examen blanc sans classe choisie : personne ne compose
    if (cat === 'BLANC') return false;
    if (level === 10 && cat !== 'DNB') return false;
    if (level === 20 && cat !== 'EAF') return false;
    if (level === 30 && cat !== 'BAC') return false;
    // Niveaux sans examen (2nde, collège hors 3e) : aucune épreuve
    if (level !== 10 && level !== 20 && level !== 30) return false;
  }
  // La dictée DNB ne figure pas sur les convocations (règle historique)
  // (épreuve distincte nommée « Dictée » ; une partie de français « dont dictée » est bien convoquée)
  if (cat === 'DNB' && /^dict[ée]e\b/i.test(exam.name.trim())) return false;
  // Les choix affectés aux jours 1 et 2 priment sur les anciennes spécialités suivies.
  // Une spécialité CNED ne génère jamais de candidat en salle.
  const chosen = student.specialtyChoice?.[exam.name];
  if (level === 30 && exam.specialtySlot) {
    const hasImportedChoices = !!(student.specialtyChoice1 || student.specialtyChoice2);
    const hasManualExamChoices = Object.values(student.specialtyChoice || {}).some(Boolean);
    const selected = hasImportedChoices ? studentSpecialtyFor(student, exam)
      : hasManualExamChoices ? chosen
      : studentSpecialtyFor(student, exam);
    return !!selected && !isCned(selected) && !(student.cnedSpecialties || []).some(v => v.trim().toUpperCase() === selected.trim().toUpperCase());
  }
  if (level === 30 && chosen) return !isCned(chosen) && !(student.cnedSpecialties || []).some(v => v.trim().toUpperCase() === chosen.trim().toUpperCase());
  if (level === 30 && exam.specialty) {
    const s1 = (student.specialtyChoice1 || student.specialty1 || '').toUpperCase().trim();
    const s2 = (student.specialtyChoice2 || student.specialty2 || '').toUpperCase().trim();
    const ex = exam.specialty.toUpperCase().trim();
    if (ex && ex !== s1 && ex !== s2) return false;
  }
  return true;
}

/** Durée propre à la spécialité choisie (règle historique des convocations). */
export function specialtyDuration(student: Student, exam: Exam): number | undefined {
  if (getLevelRank(student.classe) !== 30) return undefined;
  const choice = studentSpecialtyFor(student, exam);
  if (!choice) return undefined;
  const c = choice.toLowerCase().trim();
  let d: number | undefined;
  if (c.includes('svt') || c.includes('pc') || c.includes('physique') || c.includes('chimie') || c.includes('nsi')) d = 210;
  else if (c.includes('math') || c.includes('philo') || c.includes('hggsp') || c.includes('ses') || c.includes('llce')) d = 240;
  if (d === undefined) return undefined;
  return isTT(student) ? Math.round(d * 1.333) : d;
}

/** Créneaux de l'épreuve pour un type de candidat (sans surcharge de durée). */
export function examWindows(exam: Exam, type: SlotType, durationOverride?: number): TimeWindow[] {
  if (!exam.date || !exam.time) return [];
  return getComputedSlots(exam, type, durationOverride).map((s: any) => ({
    date: exam.date,
    start: timeToMin(s.start),
    end: timeToMin(s.end),
    slotIdx: s.originalIdx ?? 0,
    type,
  }));
}

/** Horaires réels d'un candidat pour une épreuve (vide s'il ne la passe pas). */
export function candidateWindows(student: Student, exam: Exam): TimeWindow[] {
  if (!takesExam(student, exam)) return [];
  return examWindows(exam, studentType(student), specialtyDuration(student, exam));
}

/** Index élève → salle habituelle, avec en plus (le cas échéant) la salle de chaque épreuve répartie à part. */
export type RoomIndex = Map<string, string> & { byExam?: Map<string, Map<string, string>> };

/**
 * Index élève → salle à partir de la répartition de la session (salle habituelle, unique pour la session),
 * complété par les répartitions propres à certaines épreuves (salle différente selon l'épreuve).
 */
export function roomIndex(distribution: Record<string, Student[]>, byExam?: Record<string, Record<string, string[]>>): RoomIndex {
  const idx: RoomIndex = new Map<string, string>();
  Object.entries(distribution || {}).forEach(([room, list]) => {
    (list || []).forEach(s => {
      if (!idx.has(s.id)) idx.set(s.id, room);
    });
  });
  const entries = Object.entries(byExam || {});
  if (entries.length) {
    idx.byExam = new Map();
    entries.forEach(([examId, rooms]) => {
      const m = new Map<string, string>();
      Object.entries(rooms || {}).forEach(([room, ids]) => (ids || []).forEach(id => { if (!m.has(id)) m.set(id, room); }));
      idx.byExam!.set(examId, m);
    });
  }
  return idx;
}

/**
 * Salle où le candidat compose une épreuve : répartition propre à l'épreuve si elle en a une
 * (undefined si l'élève n'y est pas placé), sinon salle imposée, sinon salle habituelle.
 */
export function seatFor(studentId: string, exam: Exam, rooms: RoomIndex): string | undefined {
  const own = exam.id ? rooms.byExam?.get(exam.id) : undefined;
  if (own) return own.get(studentId);
  return exam.forcedRoom || rooms.get(studentId);
}

/** L'épreuve a-t-elle sa propre répartition ? */
export const hasOwnDistribution = (exam: Exam, byExam?: Record<string, Record<string, string[]>>) =>
  !!exam.id && !!byExam && Object.prototype.hasOwnProperty.call(byExam, exam.id);

/**
 * Répartition (salle → élèves) à utiliser pour une épreuve : la sienne si elle est répartie à part,
 * sinon celle de la session (filtrée sur la salle imposée le cas échéant par l'appelant).
 */
export function distributionFor(students: Student[], distribution: Record<string, Student[]>, byExam: Record<string, Record<string, string[]>> | undefined, exam: Exam): Record<string, Student[]> {
  if (!hasOwnDistribution(exam, byExam)) return distribution;
  const byId = new Map(students.map(s => [s.id, s]));
  return Object.fromEntries(Object.entries(byExam![exam.id!] || {}).map(([room, ids]) => [room, (ids || []).map(id => byId.get(id)).filter((s): s is Student => !!s)]));
}

/** Pourquoi aucun élève ne compose dans cette épreuve (undefined si au moins un candidat). */
export function noCandidateReason(exam: Exam, students: Student[]): string | undefined {
  if (students.some(s => candidateWindows(s, exam).length > 0)) return undefined;
  const nom = `« ${exam.name} »`;
  if (students.length === 0) return `${nom} : la session ne contient aucun élève.`;
  if (!exam.date || !exam.time) return `${nom} : date ou heure de début non renseignée.`;
  const classes = (exam.classes || []).map(normClasse).filter(Boolean);
  const cat = (exam.category || '').toUpperCase();
  if (classes.length) {
    const all = classesOf(students);
    return students.some(s => classes.includes(normClasse(s.classe)))
      ? `${nom} : les élèves des classes choisies (${(exam.classes || []).join(', ')}) en sont dispensés ou ont une liste d'épreuves qui ne la contient pas.`
      : `${nom} : aucune classe choisie (${(exam.classes || []).join(', ')}) ne correspond aux classes des élèves de la session (${all.slice(0, 8).join(', ')}${all.length > 8 ? '…' : ''}).`;
  }
  if (cat === 'BLANC') return `${nom} : examen blanc sans classe choisie, personne ne compose. Cochez les classes concernées dans « Épreuves et horaires ».`;
  const rank = cat === 'DNB' ? 10 : cat === 'EAF' ? 20 : cat === 'BAC' ? 30 : 0;
  if (!rank) return `${nom} : catégorie « ${exam.category || ''} » sans classe choisie, personne ne compose. Cochez les classes concernées dans « Épreuves et horaires ».`;
  if (!students.some(s => getLevelRank(s.classe) === rank))
    return `${nom} : épreuve ${cat} sans classe choisie, et aucun élève de la session n'est de ce niveau (${rank === 10 ? '3e' : rank === 20 ? 'Première' : 'Terminale'}). Cochez les classes concernées ou corrigez la catégorie.`;
  return `${nom} : aucun candidat (dispenses, listes d'épreuves des élèves ou spécialité ne correspondant à aucun élève).`;
}

/** Pic d'occupation simultanée d'une liste d'intervalles d'une même journée. */
export function peakOccupancy(intervals: { start: number; end: number }[]): { peak: number; at: number } {
  const events: [number, number][] = [];
  intervals.forEach(i => {
    events.push([i.start, 1]);
    events.push([i.end, -1]);
  });
  // Les fins avant les débuts à instant égal (intervalles semi-ouverts)
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let cur = 0, peak = 0, at = 0;
  for (const [t, d] of events) {
    cur += d;
    if (cur > peak) { peak = cur; at = t; }
  }
  return { peak, at };
}
