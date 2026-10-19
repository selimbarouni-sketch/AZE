/**
 * Jeu de test complet et fictif (aucune donnée réelle) : trois sessions (DNB blanc,
 * bac blanc, EAF) partageant salles et enseignants, avec des pièges volontaires
 * décrits dans le guide de test (src/demo/scenarios.ts).
 */
import { DB, Exam, ExamDataset, Room, SessionMeta, Student, Teacher } from '../types';
import { DEFAULT_LABELS } from '../lib/utils';
import { SCHEMA_VERSION } from '../domain/store';

const NOMS = ['AMARA', 'BEN ALI', 'BERNARD', 'BOUAZIZ', 'CHARFI', 'DAOUD', 'DUBOIS', 'DURAND', 'FERCHICHI', 'GARCIA', 'GHARBI', 'HAMDI', 'JEBALI', 'KAROUI', 'LAMBERT', 'LEROUX', 'MANSOURI', 'MARTIN', 'MEJRI', 'MOREAU', 'NASRI', 'PETIT', 'RIAHI', 'ROUSSEAU', 'SAIDI', 'SFAR', 'TRABELSI', 'VIDAL', 'ZAOUALI', 'ZRIBI'];
const PRENOMS_F = ['Amira', 'Chloé', 'Emma', 'Ines', 'Jade', 'Lina', 'Louise', 'Maya', 'Nour', 'Rania', 'Salma', 'Yasmine'];
const PRENOMS_M = ['Adam', 'Amine', 'Elyes', 'Hugo', 'Karim', 'Louis', 'Mehdi', 'Nathan', 'Omar', 'Rayan', 'Sami', 'Youssef'];

let seq = 0;
function makeClass(classe: string, size: number, ttCount: number, extra: (i: number) => Partial<Student> = () => ({})): Student[] {
  return Array.from({ length: size }, (_, i) => {
    seq++;
    const f = seq % 2 === 0;
    return {
      id: `demo-${classe}-${String(i + 1).padStart(2, '0')}`,
      ine: `DEMO${String(seq).padStart(5, '0')}`,
      nom: NOMS[(seq * 7) % NOMS.length],
      prenom: (f ? PRENOMS_F : PRENOMS_M)[(seq * 5) % 12],
      classe, sexe: f ? 'F' : 'M',
      tt: i < ttCount, labels: i < ttCount ? ['TTEMPS'] : [],
      grades: {}, ...extra(i),
    };
  });
}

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
  T('LEROY', 'Antoine', 'M.', 'Physique-Chimie', { unavailabilitySlots: [{ date: '2027-01-11', start: '08:00', end: '12:00', motif: 'Formation académique' }] }),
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
];

export const DEMO_ROOMS: Room[] = [
  ...['101', '102', '103', '104', '105'].map(n => ({ id: `demo-r-${n}`, nom: n, capacite: 24, isTT: false, isAmen: false, accessible: n === '101' })),
  { id: 'demo-r-CDI', nom: 'CDI', capacite: 10, isTT: true, isAmen: false, accessible: true, contraintes: 'Salle tiers-temps, ordinateurs disponibles' },
  { id: 'demo-r-POLY', nom: 'Salle polyvalente', capacite: 120, isTT: false, isAmen: false, isSpecial: true, nbSurv: 4, contraintes: 'Réservée aux épreuves à salle forcée' },
];

const meta = (label: string, examType: SessionMeta['examType'], dates: string[]): SessionMeta =>
  ({ label, year: '2026-2027', examType, status: 'preparation', startDate: dates[0], endDate: dates[dates.length - 1] });

const base = (m: SessionMeta): ExamDataset => ({
  students: [], distribution: {}, planning: {}, oralPlanning: {}, exams: [],
  corrections: { settings: {}, lots: {} },
  locked: { students: false, rooms: false, teachers: false, distrib: false, grades: false, simul: false },
  planningLocks: {}, distributionLocks: {}, session: m, incidents: [],
});

export const DEMO_KEYS = { dnb: 'DNB blanc – janvier 2027', bac: 'Bac blanc – février 2027', eaf: 'EAF blanc – mai 2027' };

export function buildDemoDb(): DB {
  seq = 0;
  // DNB : 4 classes de 3e, 7 tiers-temps, un élève accompagné
  const dnb = base(meta(DEMO_KEYS.dnb, 'DNB', ['2027-01-11', '2027-01-12']));
  dnb.students = [
    ...makeClass('3A', 25, 2, i => (i === 5 ? { profRepetiteur: 'BENSALEM Karim' } : {})),
    ...makeClass('3B', 24, 2), ...makeClass('3C', 24, 2), ...makeClass('3D', 23, 1),
  ];
  dnb.exams = [
    exam('demo-dnb-fr', 'Français', '2027-01-11', '08:30', 180, 'DNB', { discipline: 'Français' }),
    exam('demo-dnb-ma', 'Mathématiques', '2027-01-11', '14:00', 120, 'DNB', { discipline: 'Mathématiques' }),
    exam('demo-dnb-hg', 'Histoire-Géographie EMC', '2027-01-12', '08:30', 120, 'DNB', { discipline: 'Histoire-Géographie' }),
    exam('demo-dnb-sc', 'Sciences', '2027-01-12', '14:00', 60, 'DNB', { discipline: 'Sciences' }),
  ];

  // Bac : 4 classes de Terminale avec spécialités, philosophie en salle forcée,
  // un candidat inscrit par erreur à deux épreuves simultanées
  const bac = base(meta(DEMO_KEYS.bac, 'BAC', ['2027-02-08', '2027-02-10']));
  const SPE1 = ['MATHS', 'SES', 'HGGSP', 'MATHS', 'SES'];
  const SPE2 = ['PC', 'SVT', 'PC', 'NSI', 'SVT'];
  bac.exams = [
    exam('demo-bac-maths', 'Spécialité Mathématiques', '2027-02-08', '08:00', 240, 'BAC', { specialty: 'MATHS', discipline: 'Mathématiques' }),
    exam('demo-bac-ses', 'Spécialité SES', '2027-02-08', '08:00', 240, 'BAC', { specialty: 'SES', discipline: 'SES' }),
    exam('demo-bac-hggsp', 'Spécialité HGGSP', '2027-02-08', '08:00', 240, 'BAC', { specialty: 'HGGSP', discipline: 'Histoire-Géographie' }),
    exam('demo-bac-pc', 'Spécialité Physique-Chimie', '2027-02-09', '08:00', 210, 'BAC', { specialty: 'PC', discipline: 'Physique-Chimie' }),
    exam('demo-bac-svt', 'Spécialité SVT', '2027-02-09', '08:00', 210, 'BAC', { specialty: 'SVT', discipline: 'SVT' }),
    exam('demo-bac-nsi', 'Spécialité NSI', '2027-02-09', '08:00', 210, 'BAC', { specialty: 'NSI', discipline: 'NSI' }),
    exam('demo-bac-philo', 'Philosophie', '2027-02-10', '08:00', 240, 'BAC', { forcedRoom: 'Salle polyvalente', discipline: 'Philosophie' }),
  ];
  bac.students = ['TG1', 'TG2', 'TG3', 'TG4'].flatMap(c =>
    makeClass(c, 24, 1, i => ({ specialty1: SPE1[i % 5], specialty2: SPE2[(i + c.length) % 5] })));
  const conflict = bac.students.find(s => s.classe === 'TG2' && s.specialty1 === 'MATHS')!;
  conflict.epreuves = ['demo-bac-maths', 'demo-bac-ses', 'demo-bac-philo'];

  // EAF : 3 classes de Première, écrit puis oraux sur deux jours, trois commissions
  const eaf = base(meta(DEMO_KEYS.eaf, 'EAF', ['2027-05-03', '2027-05-18']));
  eaf.students = [...makeClass('1G1', 24, 2), ...makeClass('1G2', 24, 1), ...makeClass('1G3', 23, 2)];
  eaf.exams = [exam('demo-eaf-ecrit', 'Français écrit', '2027-05-03', '08:00', 240, 'EAF', { discipline: 'Français' })];
  eaf.oralConfig = {
    type: 'Français', dates: ['2027-05-17', '2027-05-18'], startTime: '08:00', endTime: '17:00',
    durationPrep: 30, durationPassage: 20, breakTime: 10,
    juries: [
      { id: 'demo-j1', name: 'Commission 1', room: '201', teachers: ['ABIDI Nadia'], slots: [] },
      { id: 'demo-j2', name: 'Commission 2', room: '202', teachers: ['BARKA Hichem'], slots: [] },
      { id: 'demo-j3', name: 'Commission 3', room: '203', teachers: ['DRIDI Walid'], slots: [] },
    ],
  };

  return {
    ...dnb,
    config: {
      schoolName: 'LFI Victor Hugo – Djerba (JEU DE TEST)', year: '2026-2027', logo: '', nbSurv: 1, nbVolants: 2,
      minBreakBetweenSurv: 0, ruleNoOwnSubject: true,
      director: { civ: 'Le Proviseur', name: 'Proviseur (test)' }, signature: '', scienceSubjects: ['SVT', 'PC', 'TECH'],
      city: 'Djerba', examType: 'Examen Blanc (DNB/BAC/EAF)', labels: DEFAULT_LABELS,
    },
    rooms: DEMO_ROOMS.map(r => ({ ...r })),
    teachers: DEMO_TEACHERS.map(t => ({ ...t })),
    datasets: { [DEMO_KEYS.dnb]: dnb, [DEMO_KEYS.bac]: bac, [DEMO_KEYS.eaf]: eaf },
    uiState: { activeDataset: DEMO_KEYS.dnb, locked: { teachers: false, rooms: false }, isAdmin: true, currentUser: 'Testeur', currentRole: 'admin' },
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
  salles: ['Salle;Capacité;Type;Surveillants', '106;24;standard;1', 'Labo;0;standard;1', 'Salle TT 2;8;tiers-temps;1'].join('\n'),
};
