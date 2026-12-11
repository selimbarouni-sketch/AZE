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

export type Niveau = '3e' | '1re' | 'Tle';
export const NIVEAUX: Niveau[] = ['3e', '1re', 'Tle'];
export const NIVEAU_LABELS: Record<Niveau, string> = { '3e': '3e', '1re': '1re', Tle: 'Terminale' };

export function levelOf(classe: string): Niveau | null {
  const r = getLevelRank(classe);
  return r === 10 ? '3e' : r === 20 ? '1re' : r === 30 ? 'Tle' : null;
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
  if (level === 30 && student.specialtyChoice && student.specialtyChoice[exam.name]) return true;
  // « Spécialité 1 / 2 » : chaque candidat compose dans sa propre spécialité
  if (level === 30 && exam.specialtySlot) return true;
  if (level === 30 && exam.specialty) {
    const s1 = (student.specialty1 || '').toUpperCase().trim();
    const s2 = (student.specialty2 || '').toUpperCase().trim();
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

/** Index élève → salle à partir de la répartition historique (salle unique par session). */
export function roomIndex(distribution: Record<string, Student[]>): Map<string, string> {
  const idx = new Map<string, string>();
  Object.entries(distribution || {}).forEach(([room, list]) => {
    (list || []).forEach(s => {
      if (!idx.has(s.id)) idx.set(s.id, room);
    });
  });
  return idx;
}

/** Salle où le candidat compose une épreuve (salle forcée prioritaire). */
export function seatFor(studentId: string, exam: Exam, rooms: Map<string, string>): string | undefined {
  return exam.forcedRoom || rooms.get(studentId);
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
