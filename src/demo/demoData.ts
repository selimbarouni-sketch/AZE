/**
 * Jeu de test complet et fictif (aucune donnée réelle).
 *
 * Une session commune « Examens blancs – janvier 2027 » réunit DNB, bac et EAF la même
 * semaine, avec des épreuves simultanées, des salles choisies par niveau, des élèves à
 * aménagements au-dessus et en dessous du seuil de salle séparée, deux surveillants par
 * salle et des pièges volontaires. Une seconde session (« Rattrapage DNB ») utilise par
 * erreur une salle du bac au même moment, pour vérifier le contrôle entre sessions.
 * Les résultats attendus sont décrits dans src/demo/scenarios.ts et vérifiés par
 * tests/demo.test.ts.
 */
import { DB, Exam, ExamDataset, Room, SessionMeta, Student, Teacher } from '../types';
import { DEFAULT_LABELS } from '../lib/utils';
import { SCHEMA_VERSION } from '../domain/store';

const NOMS = ['AMARA', 'BEN ALI', 'BERNARD', 'BOUAZIZ', 'CHARFI', 'DAOUD', 'DUBOIS', 'DURAND', 'FERCHICHI', 'GARCIA',
  'GHARBI', 'HAMDI', 'JEBALI', 'KAROUI', 'LAMBERT', 'LEROUX', 'MANSOURI', 'MARTIN', 'MEJRI', 'MOREAU', 'NASRI', 'PETIT',
  'RIAHI', 'ROUSSEAU', 'SAIDI', 'SFAR', 'TRABELSI', 'VIDAL', 'ZAOUALI', 'ZRIBI', 'AYARI', 'BLANC', 'CHAOUCH', 'DHIFALLAH',
  'FAURE', 'GUESMI', 'HENRY', 'KHALFALLAH', 'LOPEZ', 'MAALEJ', 'NOUIRA', 'OUERTANI', 'PERRIN', 'REZGUI', 'SELLAMI'];
const PRENOMS_F = ['Amira', 'Chloé', 'Emma', 'Ines', 'Jade', 'Lina', 'Louise', 'Maya', 'Nour', 'Rania', 'Salma', 'Yasmine', 'Eya', 'Clara', 'Malak', 'Sarah', 'Zeineb'];
const PRENOMS_M = ['Adam', 'Amine', 'Elyes', 'Hugo', 'Karim', 'Louis', 'Mehdi', 'Nathan', 'Omar', 'Rayan', 'Sami', 'Youssef', 'Aziz', 'Théo', 'Iyed', 'Malek', 'Yanis'];

let seq = 0;
/** Une classe ; `amen(i)` donne les aménagements de l'élève n° i. */
function makeClass(classe: string, size: number, amen: (i: number) => Partial<Student> = () => ({}), extra: (i: number) => Partial<Student> = () => ({})): Student[] {
  return Array.from({ length: size }, (_, i) => {
    seq++;
    const f = seq % 2 === 0;
    return {
      id: `demo-${classe}-${String(i + 1).padStart(2, '0')}`,
      ine: `DEMO${String(seq).padStart(5, '0')}`,
      nom: NOMS[(seq * 7) % NOMS.length],
      prenom: (f ? PRENOMS_F : PRENOMS_M)[(seq * 5) % PRENOMS_F.length],
      classe, sexe: f ? 'F' : 'M', tt: false, labels: [], grades: {},
      ...amen(i), ...extra(i),
    };
  });
}
const TT = { tt: true, labels: ['TTEMPS'] };
const PAP = { labels: ['PAP'] };
const ORDI = { labels: ['ORDI'] };

const exam = (id: string, name: string, date: string, time: string, durStd: number, category: Exam['category'], extra: Partial<Exam> = {}): Exam => ({
  id, name, date, time, timeTT: time, durStd, durTT: Math.round(durStd * 4 / 3), slots: { std: [], tt: [] }, category, ...extra,
});

const T = (nom: string, prenom: string, civ: string, matiere: string, extra: Partial<Teacher> = {}): Teacher =>
  ({ id: `demo-p-${nom}`, civ, nom, prenom, matiere, noHSE: false, availability: 'full', availabilitySlots: [], ...extra });

export const DEMO_TEACHERS: Teacher[] = [
  T('ABIDI', 'Nadia', 'Mme', 'Lettres', { classes: ['1G1', '3A'] }),
  T('BARKA', 'Hichem', 'M.', 'Lettres', { classes: ['1G2'] }),
  T('CHEBBI', 'Sonia', 'Mme', 'Lettres', { classes: ['1G3'] }),
  T('DRIDI', 'Walid', 'M.', 'Lettres', { classes: ['3B', '3C'] }),
  T('ESSID', 'Mouna', 'Mme', 'Mathématiques'),
  T('FOURATI', 'Anis', 'M.', 'Mathématiques'),
  T('GARNIER', 'Sophie', 'Mme', 'Mathématiques', { maxSurveillances: 3 }),
  T('HAMMAMI', 'Rym', 'Mme', 'Histoire-Géographie'),
  T('IDRISSI', 'Yassine', 'M.', 'Histoire-Géographie'),
  T('JOUINI', 'Leila', 'Mme', 'SVT'),
  T('KHEMIRI', 'Fares', 'M.', 'Physique-Chimie'),
  T('LEROY', 'Antoine', 'M.', 'Physique-Chimie', { unavailabilitySlots: [{ date: '2027-01-11', start: '07:30', end: '12:30', motif: 'Formation académique' }] }),
  T('MABROUK', 'Ons', 'Mme', 'Anglais'),
  T('NAJAR', 'Slim', 'M.', 'Anglais'),
  T('OUESLATI', 'Hela', 'Mme', 'Espagnol'),
  T('PERRIN', 'Julie', 'Mme', 'Espagnol'),
  T('RAJHI', 'Mehdi', 'M.', 'Arabe'),
  T('SALHI', 'Imen', 'Mme', 'Arabe'),
  T('TLILI', 'Bilel', 'M.', 'EPS'),
  T('URBAIN', 'Claire', 'Mme', 'EPS'),
  T('VALLET', 'Marc', 'M.', 'Technologie'),
  T('WERFELLI', 'Asma', 'Mme', 'Arts plastiques'),
  T('YAHIA', 'Tarek', 'M.', 'Musique'),
  T('ZAIER', 'Olfa', 'Mme', 'SES'),
  T('AOUADI', 'Nizar', 'M.', 'SES'),
  T('BENSALEM', 'Karim', 'M.', 'Documentation'),
  T('CHAABANE', 'Dorra', 'Mme', 'NSI'),
  T('DAHMANI', 'Samir', 'M.', 'Philosophie'),
  T('ELLOUZE', 'Mariem', 'Mme', 'Philosophie'),
  T('FAKHFAKH', 'Lotfi', 'M.', 'Histoire-Géographie'),
  T('GUERFALI', 'Sana', 'Mme', 'SVT'),
  T('HADDAD', 'Leïla', 'Mme', 'Vie scolaire (CPE)', { excludeFromAutoPlanning: true, fonctions: 'CPE – coordination des examens' }),
  T('ISSAOUI', 'Rafik', 'M.', 'Physique-Chimie', { noHSE: true }),
  T('JLASSI', 'Amel', 'Mme', 'Anglais'),
  T('KAMOUN', 'Hatem', 'M.', 'Allemand'),
  T('LAHMAR', 'Souad', 'Mme', 'Italien'),
  T('MZOUGHI', 'Nabil', 'M.', 'EPS'),
  T('NEFZI', 'Ines', 'Mme', 'Technologie'),
  T('OTHMANI', 'Riadh', 'M.', 'Économie-gestion'),
  T('POIRIER', 'Anne', 'Mme', 'Anglais'),
  T('RIDENE', 'Kais', 'M.', 'Arabe'),
  T('SGHAIER', 'Wafa', 'Mme', 'Documentation'),
  T('TRIKI', 'Moez', 'M.', 'EPS'),
  T('VERNET', 'Paul', 'M.', 'Espagnol'),
  T('YOUSFI', 'Dalila', 'Mme', 'Arts plastiques'),
  T('ZOUARI', 'Jamel', 'M.', 'Musique'),
];

const R = (nom: string, capacite: number, extra: Partial<Room> = {}): Room => ({ id: `demo-r-${nom}`, nom, capacite, isTT: false, isAmen: false, ...extra });

/** Salles choisies par l'établissement pour chaque niveau. */
export const DEMO_ROOMS: Room[] = [
  ...['101', '102', '103', '104', '106'].map(n => R(n, 26, { niveaux: ['3e'] })),
  R('CDI', 12, { niveaux: ['3e'], isAmen: true, contraintes: 'Salle aménagée : ordinateurs, calme' }),
  ...['201', '202', '203'].map(n => R(n, 26, { niveaux: ['1re'] })),
  ...['301', '302', '303', '304'].map(n => R(n, 26, { niveaux: ['Tle'] })),
  R('305', 12, { niveaux: ['Tle'], isAmen: true, contraintes: 'Salle aménagée' }),
  R('Salle polyvalente', 120, { isSpecial: true, nbSurv: 4, contraintes: 'Réservée aux épreuves à salle imposée' }),
];

export const DEMO_KEYS = { mixte: 'Examens blancs – janvier 2027', rattrapage: 'Rattrapage DNB – janvier 2027' };

const meta = (label: string, examType: SessionMeta['examType'], dates: string[]): SessionMeta =>
  ({ label, year: '2026-2027', examType, status: 'preparation', startDate: dates[0], endDate: dates[dates.length - 1] });

const base = (m: SessionMeta): ExamDataset => ({
  students: [], distribution: {}, planning: {}, oralPlanning: {}, exams: [],
  corrections: { settings: {}, lots: {} },
  locked: { students: false, rooms: false, teachers: false, distrib: false, grades: false, simul: false },
  planningLocks: {}, distributionLocks: {}, session: m, incidents: [],
});

export function buildDemoDb(): DB {
  seq = 0;
  const s = base(meta(DEMO_KEYS.mixte, 'MIXTE', ['2027-01-11', '2027-01-15']));

  // 3e : 7 élèves à aménagements (≥ seuil 4) → salle séparée (CDI)
  const g3 = [
    ...makeClass('3A', 25, i => (i < 2 ? PAP : i === 2 ? TT : {}), i => (i === 5 ? { profRepetiteur: 'BENSALEM Karim' } : {})),
    ...makeClass('3B', 24, i => (i < 2 ? TT : {})),
    ...makeClass('3C', 24, i => (i === 0 ? PAP : {})),
    ...makeClass('3D', 23, i => (i === 0 ? ORDI : {})),
  ];
  // 1re : 2 élèves à aménagements (< seuil) → ils composent avec leur classe
  const g1 = [...makeClass('1G1', 24, i => (i === 0 ? TT : {})), ...makeClass('1G2', 24, i => (i === 0 ? PAP : {})), ...makeClass('1G3', 23)];
  // Terminale : 5 élèves à aménagements (≥ seuil) → salle séparée (305)
  const SPE1 = ['MATHS', 'SES', 'HGGSP', 'MATHS', 'SES'];
  const SPE2 = ['PC', 'SVT', 'PC', 'NSI', 'SVT'];
  const gT = ['TG1', 'TG2', 'TG3', 'TG4'].flatMap(c =>
    makeClass(c, 24, i => (i === 0 ? TT : c === 'TG2' && i === 1 ? PAP : {}), i => ({ specialty1: SPE1[i % 5], specialty2: SPE2[(i + c.length) % 5] })));
  // Piège : erreur de saisie, spécialité 2 = SES au lieu de PC → deux épreuves en même temps le lundi
  const conflict = gT.find(x => x.classe === 'TG3' && x.specialty1 === 'MATHS' && !x.tt)!;
  conflict.specialty2 = 'SES';
  s.students = [...g3, ...g1, ...gT];

  s.exams = [
    // Lundi 11 : les trois examens en même temps le matin
    exam('demo-dnb-fr', 'DNB – Français', '2027-01-11', '08:30', 180, 'DNB', { discipline: 'Français' }),
    exam('demo-bac-maths', 'Bac – Spécialité Mathématiques', '2027-01-11', '08:00', 240, 'BAC', { specialty: 'MATHS', discipline: 'Mathématiques' }),
    exam('demo-bac-ses', 'Bac – Spécialité SES', '2027-01-11', '08:00', 240, 'BAC', { specialty: 'SES', discipline: 'SES' }),
    exam('demo-bac-hggsp', 'Bac – Spécialité HGGSP', '2027-01-11', '08:00', 240, 'BAC', { specialty: 'HGGSP', discipline: 'Histoire-Géographie' }),
    exam('demo-eaf-ecrit', 'EAF – Français écrit', '2027-01-11', '08:00', 240, 'EAF', { discipline: 'Français' }),
    exam('demo-dnb-ma', 'DNB – Mathématiques', '2027-01-11', '14:00', 120, 'DNB', { discipline: 'Mathématiques' }),
    // Mardi 12
    exam('demo-bac-pc', 'Bac – Spécialité Physique-Chimie', '2027-01-12', '08:00', 210, 'BAC', { specialty: 'PC', discipline: 'Physique-Chimie' }),
    exam('demo-bac-svt', 'Bac – Spécialité SVT', '2027-01-12', '08:00', 210, 'BAC', { specialty: 'SVT', discipline: 'SVT' }),
    exam('demo-bac-nsi', 'Bac – Spécialité NSI', '2027-01-12', '08:00', 210, 'BAC', { specialty: 'NSI', discipline: 'NSI' }),
    exam('demo-dnb-hg', 'DNB – Histoire-Géographie EMC', '2027-01-12', '08:30', 120, 'DNB', { discipline: 'Histoire-Géographie' }),
    exam('demo-dnb-sc', 'DNB – Sciences', '2027-01-12', '14:00', 60, 'DNB', { discipline: 'Sciences' }),
    // Mercredi 13 : philosophie en salle imposée
    exam('demo-bac-philo', 'Bac – Philosophie', '2027-01-13', '08:00', 240, 'BAC', { forcedRoom: 'Salle polyvalente', discipline: 'Philosophie' }),
  ];
  // Oraux EAF jeudi et vendredi : trois commissions
  s.oralConfig = {
    type: 'Français', dates: ['2027-01-14', '2027-01-15'], startTime: '08:00', endTime: '17:00',
    durationPrep: 30, durationPassage: 20, breakTime: 10,
    juries: [
      { id: 'demo-j1', name: 'Commission 1', room: '401', teachers: ['ABIDI Nadia'], slots: [] },
      { id: 'demo-j2', name: 'Commission 2', room: '402', teachers: ['BARKA Hichem'], slots: [] },
      { id: 'demo-j3', name: 'Commission 3', room: '403', teachers: ['DRIDI Walid'], slots: [] },
    ],
  };

  // Session séparée : 3 candidats placés par erreur en salle 301 (bac) le lundi matin
  const r = base(meta(DEMO_KEYS.rattrapage, 'DNB', ['2027-01-11']));
  r.students = makeClass('3E-R', 3).map(x => ({ ...x, classe: '3e R' }));
  r.exams = [exam('demo-rat-fr', 'DNB rattrapage – Français', '2027-01-11', '08:30', 180, 'DNB', { discipline: 'Français' })];
  r.distribution = { '301': r.students };

  return {
    ...s,
    config: {
      schoolName: 'Lycée français international Victor Hugo – Djerba (JEU DE TEST)', year: '2026-2027', logo: '',
      nbSurv: 2, nbVolants: 1, minSurvParSalle: 2, papSeuilSalle: 4, minBreakBetweenSurv: 0, ruleNoOwnSubject: true,
      director: { civ: 'Le Proviseur', name: 'M. le Proviseur (test)' }, signature: '', scienceSubjects: ['SVT', 'PC', 'TECH'],
      city: 'Djerba', examType: 'Examen Blanc (DNB/BAC/EAF)', labels: DEFAULT_LABELS, headTitle: 'Le Proviseur',
    },
    rooms: DEMO_ROOMS.map(x => ({ ...x })),
    teachers: DEMO_TEACHERS.map(t => ({ ...t })),
    datasets: { [DEMO_KEYS.mixte]: s, [DEMO_KEYS.rattrapage]: r },
    uiState: { activeDataset: DEMO_KEYS.mixte, locked: { teachers: false, rooms: false }, isAdmin: true, currentUser: 'Testeur', currentRole: 'admin' },
    audit: [],
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Fichiers d'import volontairement imparfaits (doublons, colonnes manquantes, erreurs). */
export const DEMO_CSV = {
  eleves: [
    'INE;Prénom;Nom;Classe;Tiers-temps;Aménagements',
    'DEMO90001;Léna;NOUVEAU;3A;oui;ORDI',
    'DEMO90002;Iyed;ESSAI;3B;;',
    'DEMO90002;Iyed;ESSAI;3B;;',
    ';Sarra;;3C;;',
    'DEMO90004;Ali;TEST;;non;',
  ].join('\n'),
  elevesPronote: ['Élève;Classe', 'BEN AMOR Aziz;3D', 'DE LA ROCHE Marie-Anne;3D'].join('\n'),
  enseignants: [
    'Identifiant;Civilité;Nom;Prénom;Discipline;Classes;Indisponibilités;Max surveillances',
    'P900;Mme;NOUVELLE;Alia;Lettres;3A;12/01/2027 08h-12h;4',
    'P901;M.;ERREUR;Fadi;Maths;;lundi matin;x',
  ].join('\n'),
  salles: ['Salle;Capacité;Type;Surveillants', '107;24;standard;2', 'Labo;0;standard;2', 'Salle TT 2;8;tiers-temps;2'].join('\n'),
};
