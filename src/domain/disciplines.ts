/**
 * Disciplines normalisées.
 *
 * Les intitulés saisis par l'établissement varient (« Lettres modernes », « Français »,
 * « Histoire-Géographie », « HGGSP », « Physique-Chimie », « SPC »…). On les ramène à des
 * clés canoniques pour appliquer de façon fiable :
 *  - la règle « un professeur ne surveille jamais une épreuve de sa propre discipline » ;
 *  - le choix des examinateurs (professeurs de français pour l'oral de l'EAF, professeurs
 *    de langue pour l'oral du DNB présenté dans une langue étrangère).
 */
import { Exam, OralLangue, Student, Teacher } from '../types';

export type DisciplineKey =
  | 'FRANCAIS' | 'MATHS' | 'HG' | 'SVT' | 'PC' | 'TECHNO' | 'PHILO' | 'SES' | 'NSI'
  | 'ANGLAIS' | 'ESPAGNOL' | 'ALLEMAND' | 'ARABE' | 'ITALIEN' | 'LATIN' | 'EPS' | 'ARTS' | 'MUSIQUE' | 'SI';

const norm = (s: string) => ` ${(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim()} `;

/** Mots-clés (mots entiers) → disciplines. L'ordre n'a pas d'importance : toutes les correspondances sont retenues. */
const RULES: [RegExp, DisciplineKey[]][] = [
  [/ (FRANCAIS|LETTRES?|LITTERATURE|FR) /, ['FRANCAIS']],
  [/ (HLP|HUMANITES) /, ['FRANCAIS', 'PHILO']],
  [/ (MATHS?|MATHEMATIQUES?|MATHEMATIQUE|MATH EXPERTES|MATHS EXPERTES) /, ['MATHS']],
  [/ (HISTOIRE|GEOGRAPHIE|GEO|HG|EMC|HGGSP|HISTOIRE GEO|HIST) /, ['HG']],
  [/ (SVT|BIOLOGIE|SCIENCES DE LA VIE) /, ['SVT']],
  [/ (PC|SPC|PHYSIQUE|CHIMIE|PHYSIQUE CHIMIE|SCIENCES PHYSIQUES) /, ['PC']],
  [/ (TECHNOLOGIE|TECHNO|TECH) /, ['TECHNO']],
  [/ (SI|SCIENCES DE L INGENIEUR) /, ['SI']],
  [/ (PHILOSOPHIE|PHILO) /, ['PHILO']],
  [/ (SES|ECONOMIE|SCIENCES ECONOMIQUES) /, ['SES']],
  [/ (NSI|INFORMATIQUE|NUMERIQUE) /, ['NSI']],
  [/ (ANGLAIS|ENGLISH|AMC|LLCER ANGLAIS|LLCE ANGLAIS|LVA ANGLAIS) /, ['ANGLAIS']],
  [/ (ESPAGNOL|SPANISH|LLCER ESPAGNOL) /, ['ESPAGNOL']],
  [/ (ALLEMAND|GERMAN|DEUTSCH|LLCER ALLEMAND) /, ['ALLEMAND']],
  [/ (ARABE|ARABIC|LLCER ARABE) /, ['ARABE']],
  [/ (ITALIEN) /, ['ITALIEN']],
  [/ (LATIN|LCA|GREC) /, ['LATIN']],
  [/ (EPS|SPORT) /, ['EPS']],
  [/ (ARTS?|ARTS PLASTIQUES|CINEMA|THEATRE) /, ['ARTS']],
  [/ (MUSIQUE|EDUCATION MUSICALE) /, ['MUSIQUE']],
];

/** Clés de discipline d'un intitulé libre (discipline d'enseignant, nom d'épreuve, spécialité). */
export function disciplineKeys(text: string): Set<DisciplineKey> {
  const n = norm(text);
  const out = new Set<DisciplineKey>();
  RULES.forEach(([re, keys]) => {
    // Plusieurs mots-clés peuvent apparaître : on teste chaque alternative sur le texte entier
    if (re.test(n)) keys.forEach(k => out.add(k));
  });
  // « Sciences » seules (épreuve de sciences du DNB) : physique-chimie, SVT et technologie
  if (/ SCIENCES /.test(n) && !/ SCIENCES (ECONOMIQUES|DE L INGENIEUR|DE LA VIE|PHYSIQUES) /.test(n) && out.size === 0) {
    ['PC', 'SVT', 'TECHNO'].forEach(k => out.add(k as DisciplineKey));
  }
  return out;
}

export const teacherDisciplines = (t: Pick<Teacher, 'matiere'>) => disciplineKeys(t.matiere || '');

const intersects = (a: Set<string>, b: Set<string>) => [...a].some(x => b.has(x));

/** Spécialité du candidat pour une épreuve « Spécialité n » (ou son choix explicite). */
export function studentSpecialtyFor(student: Student, exam: Exam): string | undefined {
  // Dès qu'une des nouvelles colonnes est renseignée, la paire importée fait autorité :
  // un choix manquant pour un jour ne doit pas être remplacé par une ancienne valeur.
  if (student.specialtyChoice1 || student.specialtyChoice2) {
    return exam.specialtySlot === 1 ? student.specialtyChoice1 || undefined
      : exam.specialtySlot === 2 ? student.specialtyChoice2 || undefined
      : undefined;
  }
  // Repli pour les sessions historiques sans les nouvelles colonnes de choix.
  const choice = student.specialtyChoice?.[exam.name];
  if (choice) return choice;
  if (exam.specialtySlot === 1) return student.specialty1 || undefined;
  if (exam.specialtySlot === 2) return student.specialty2 || undefined;
  return undefined;
}

/**
 * Disciplines réellement évaluées pendant une épreuve dans une salle donnée.
 * Pour « Spécialité 1/2 », ce sont les spécialités des candidats présents dans la salle.
 */
export function examDisciplines(exam: Exam, studentsInRoom: Student[] = []): Set<DisciplineKey> {
  const keys = disciplineKeys(`${exam.discipline || ''} ${exam.specialty || ''} ${exam.specialtySlot ? '' : exam.name}`);
  if (exam.specialtySlot) {
    studentsInRoom.forEach(s => disciplineKeys(studentSpecialtyFor(s, exam) || '').forEach(k => keys.add(k)));
  }
  return keys;
}

/** Le professeur enseigne-t-il une des disciplines évaluées ? */
export function teachesAny(t: Pick<Teacher, 'matiere'>, keys: Set<DisciplineKey>): boolean {
  return intersects(teacherDisciplines(t), keys);
}

export const isFrenchTeacher = (t: Pick<Teacher, 'matiere'>) => teacherDisciplines(t).has('FRANCAIS');

export const LANGUES: OralLangue[] = ['français', 'arabe', 'anglais', 'allemand', 'espagnol'];

const LANGUE_KEY: Record<OralLangue, DisciplineKey> = {
  français: 'FRANCAIS', arabe: 'ARABE', anglais: 'ANGLAIS', allemand: 'ALLEMAND', espagnol: 'ESPAGNOL',
};

export const teachesLanguage = (t: Pick<Teacher, 'matiere'>, l: OralLangue) => teacherDisciplines(t).has(LANGUE_KEY[l]);
