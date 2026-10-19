/** Jeux de données fictifs pour les tests (aucune donnée réelle). */
import { Config, Exam, Room, Student, Teacher } from '../src/types';
import { PlanningContext } from '../src/domain/context';

let n = 0;
const PRENOMS = ['Adam', 'Lina', 'Yasmine', 'Rayan', 'Inès', 'Sami', 'Nour', 'Youssef', 'Sarah', 'Amine', 'Léa', 'Mehdi'];

export function student(classe: string, extra: Partial<Student> = {}): Student {
  n++;
  return { id: `s${n}`, nom: `NOM${String(n).padStart(4, '0')}`, prenom: PRENOMS[n % PRENOMS.length], classe, sexe: n % 2 ? 'F' : 'M', tt: false, grades: {}, ...extra };
}

export function classOf(classe: string, size: number, ttCount = 0, extra: (i: number) => Partial<Student> = () => ({})): Student[] {
  return Array.from({ length: size }, (_, i) => student(classe, { tt: i < ttCount, ...extra(i) }));
}

export function teacher(nom: string, matiere: string, extra: Partial<Teacher> = {}): Teacher {
  return { id: `t-${nom}`, civ: 'M.', nom, prenom: 'P', matiere, ...extra };
}

export function teachers(count: number, matiere = 'EPS'): Teacher[] {
  return Array.from({ length: count }, (_, i) => teacher(`PROF${String(i + 1).padStart(2, '0')}`, matiere));
}

export function room(nom: string, capacite: number, extra: Partial<Room> = {}): Room {
  return { id: nom, nom, capacite, isTT: false, isAmen: false, ...extra };
}

export function exam(name: string, date: string, time: string, durStd: number, category: Exam['category'], extra: Partial<Exam> = {}): Exam {
  return { id: `ex-${name}-${date}-${time}`, name, date, time, timeTT: time, durStd, durTT: Math.round(durStd * 4 / 3), slots: { std: [], tt: [] }, category, ...extra };
}

export const config = (extra: Partial<Config> = {}): Config => ({
  schoolName: 'LFI Test', year: '2026', logo: '', nbSurv: 1, director: { civ: '', name: '' }, signature: '',
  scienceSubjects: [], city: '', examType: 'Test', nbVolants: 0, ...extra,
});

export function ctx(p: Partial<PlanningContext>): PlanningContext {
  return {
    name: 'Session test', students: [], exams: [], distribution: {}, planning: {}, planningLocks: {},
    rooms: [], teachers: [], config: config(), others: [], ...p,
  };
}

export const DNB_EXAMS = [
  exam('Français', '2026-05-11', '08:30', 180, 'DNB'),
  exam('Mathématiques', '2026-05-11', '14:00', 120, 'DNB'),
  exam('Histoire-Géographie EMC', '2026-05-12', '08:30', 120, 'DNB'),
  exam('Sciences', '2026-05-12', '14:00', 60, 'DNB'),
];
