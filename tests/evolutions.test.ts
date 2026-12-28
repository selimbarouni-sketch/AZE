/** Évolutions : sessions, imports par niveau, modèles d'épreuves, disciplines, répartition, surveillance, oraux, Pronote, logo. */
import { describe, expect, it } from 'vitest';
import { classOf, config, ctx, exam, room, student, teacher, teachers } from './fixtures';
import { deleteDataset, emptyDataset, findTestData, migrateDb, removeTestData, resetAllData, switchDataset, SCHEMA_VERSION } from '../src/domain/store';
import { applyImportPlan, autoMap, buildImportPlan, parseCsv, parseDateFr, templateFor } from '../src/domain/imports';
import { examTemplate, saturdayOf } from '../src/domain/examTemplates';
import { candidateWindows, takesExam } from '../src/domain/enrollment';
import { disciplineKeys, examDisciplines, isFrenchTeacher } from '../src/domain/disciplines';
import { availabilityRule, buildNeeds, generateSurveillance, subjectRule } from '../src/domain/surveillance';
import { distributeCandidates, specialtyKey } from '../src/domain/distribution';
import { runChecks } from '../src/domain/checks';
import { DEFAULT_DNB, DEFAULT_EAF, DEFAULT_STAGE, eafPassageTimes, eafTimes, oralDuties, stageTimes } from '../src/domain/oralDuties';
import { scheduleDnb, scheduleEaf, scheduleStage } from '../src/domain/oralsExam';
import { PdfPage, guessTeacher, parseEdtPages } from '../src/domain/pronote';
import { drawImageFit, fitInBox } from '../src/lib/pdfImage';
import { jsPDF } from 'jspdf';
import { replaceExams } from '../src/components/pilotage/ExamsByLevel';
import { studentConvocation, teacherConvocation } from '../src/domain/versions';
import { DB, Student } from '../src/types';
import { readFileSync } from 'node:fs';

const group = (checks: ReturnType<typeof runChecks>, id: string) => checks.find(g => g.id === id)!;

const baseDb = (): DB => {
  const a = { ...emptyDataset({ label: 'A', year: '2026', examType: 'DNB', status: 'preparation' }), students: [student('3A')] };
  const b = { ...emptyDataset({ label: 'B', year: '2026', examType: 'BAC', status: 'preparation' }), students: [student('TG1'), student('TG2')] };
  return {
    config: config(), rooms: [room('101', 20)], teachers: [teacher('X', 'EPS')], ...a,
    datasets: { A: a, B: b }, uiState: { activeDataset: 'A', locked: {}, isAdmin: true }, schemaVersion: SCHEMA_VERSION,
  } as DB;
};

describe('1. Suppression d\'une session', () => {
  it('supprime une session inactive et toutes ses données, sans toucher aux salles et enseignants', () => {
    const db = deleteDataset(baseDb(), 'B');
    expect(Object.keys(db.datasets)).toEqual(['A']);
    expect(db.students).toHaveLength(1);
    expect(db.rooms).toHaveLength(1);
    expect(db.teachers).toHaveLength(1);
  });
  it('supprime la session active : une autre session est ouverte, sans mélange', () => {
    const db = deleteDataset(baseDb(), 'A');
    expect(db.uiState.activeDataset).toBe('B');
    expect(db.students.map(s => s.classe)).toEqual(['TG1', 'TG2']);
    expect(db.datasets.A).toBeUndefined();
  });
  it('supprimer la dernière session crée une session vide', () => {
    const db = deleteDataset(deleteDataset(baseDb(), 'B'), 'A');
    expect(Object.keys(db.datasets)).toHaveLength(1);
    expect(db.students).toEqual([]);
    expect(db.exams).toEqual([]);
  });
  it('les données de la session active non encore synchronisées sont bien supprimées', () => {
    const start = switchDataset(baseDb(), 'B');
    const db = deleteDataset({ ...start, students: [...start.students, student('TG3')] }, 'B');
    expect(db.uiState.activeDataset).toBe('A');
    expect(Object.values(db.datasets).flatMap(d => d.students).some(s => s.classe === 'TG3')).toBe(false);
  });
});

describe('2. Données de l\'ancien jeu de test', () => {
  it('la migration retire uniquement les données fictives (identifiants « demo- ») et garde le reste', () => {
    const demoStudents: Student[] = [{ id: 'demo-3A-01', nom: 'A', prenom: 'B', classe: '3A', sexe: 'F', tt: false, grades: {} }];
    const real = emptyDataset({ label: 'Vraie', year: '2026', examType: 'DNB', status: 'preparation' });
    const demo = { ...emptyDataset({ label: 'Démo', year: '2026', examType: 'MIXTE', status: 'preparation' }), students: demoStudents };
    const input = {
      ...baseDb(), schemaVersion: 4, ...real,
      teachers: [teacher('VRAI', 'EPS'), { ...teacher('FAUX', 'EPS'), id: 'demo-p-FAUX' }],
      rooms: [room('101', 20), { ...room('CDI', 12), id: 'demo-r-CDI' }],
      datasets: { 'Vraie session': real, 'Examens blancs – janvier 2027': demo },
      uiState: { activeDataset: 'Vraie session', locked: {}, isAdmin: true },
    } as DB;
    const { db, notes } = migrateDb(input);
    expect(db.schemaVersion).toBe(5);
    expect(Object.keys(db.datasets)).toEqual(['Vraie session']);
    expect(db.teachers.map(t => t.nom)).toEqual(['VRAI']);
    expect(db.rooms.map(r => r.nom)).toEqual(['101']);
    expect(notes.join(' ')).toMatch(/jeu de test/);
  });
  it('une session réelle portant le même nom mais sans données fictives est conservée', () => {
    const real = { ...emptyDataset({ label: 'x', year: '', examType: 'MIXTE', status: 'preparation' }), students: [student('3A')] };
    const { db } = migrateDb({ ...baseDb(), schemaVersion: 4, datasets: { 'Examens blancs – janvier 2027': real }, uiState: { activeDataset: 'Examens blancs – janvier 2027', locked: {}, isAdmin: true } } as DB);
    expect(Object.keys(db.datasets)).toEqual(['Examens blancs – janvier 2027']);
  });
});

describe('2 bis. Bouton « Supprimer les données de test » et « Repartir de zéro »', () => {
  const mixed = (): DB => {
    const real = student('3A');
    const demo: Student = { id: 'demo-3A-02', nom: 'TEST', prenom: 'T', classe: '3A', sexe: 'F', tt: false, grades: {} };
    const a = { ...emptyDataset({ label: 'A', year: '', examType: 'DNB', status: 'preparation' }), students: [real, demo], distribution: { '101': [real, demo] } };
    const t = { ...emptyDataset({ label: 'T', year: '', examType: 'MIXTE', status: 'preparation' }), students: [{ ...demo, id: 'demo-x' }] };
    return { ...baseDb(), ...a, teachers: [teacher('VRAI', 'EPS'), { ...teacher('F', 'EPS'), id: 'demo-p-F' }], datasets: { A: a, 'Essai': t }, uiState: { activeDataset: 'A', locked: {}, isAdmin: true } } as DB;
  };
  it('détecte et supprime uniquement les données de test, y compris des élèves mêlés à une vraie session', () => {
    const r = findTestData(mixed());
    expect(r).toMatchObject({ sessions: ['Essai'], students: { A: 1 }, teachers: 1, rooms: 0 });
    const { db } = removeTestData(mixed());
    expect(Object.keys(db.datasets)).toEqual(['A']);
    expect(db.students).toHaveLength(1);
    expect(db.distribution['101']).toHaveLength(1);
    expect(db.teachers.map(t => t.nom)).toEqual(['VRAI']);
    expect(findTestData(db).total).toBe(0);
  });
  it('repartir de zéro garde les paramètres de l\'établissement', () => {
    const db = resetAllData({ ...mixed(), config: config({ schoolName: 'LFI Victor Hugo', logo: 'data:image/png;base64,xx' }) });
    expect(Object.keys(db.datasets)).toEqual(['Session 1']);
    expect([db.students.length, db.teachers.length, db.rooms.length]).toEqual([0, 0, 0]);
    expect(db.config.schoolName).toBe('LFI Victor Hugo');
    expect(db.config.logo).toBeTruthy();
  });
});

describe('3. Import des élèves par niveau', () => {
  const csv = 'Nom;Prénom;Né(e) le;Classe;PAP;Spécialité 1;Spécialité 2\nDupont;Marie;14/05/2008;TG1;oui;maths;pc\nMartin;Léo;2008-01-02;TG2;non;SES;HGGSP\nErreur;Niveau;01/01/2010;3A;non;;\n';
  it('Terminale : date de naissance, PAP et spécialités ; refuse une classe d\'un autre niveau', () => {
    const rows = parseCsv(csv);
    const mapping = autoMap('eleves', rows[0], 'Tle');
    const plan = buildImportPlan('eleves', rows.slice(1), mapping, [], [], 2, 'Tle');
    expect(plan.missingRequired).toEqual([]);
    expect(plan.rows[0].record).toMatchObject({ nom: 'DUPONT', prenom: 'Marie', dateNaissance: '2008-05-14', classe: 'TG1', pap: true, specialty1: 'MATHS', specialty2: 'PC' });
    expect(plan.rows[1].record.dateNaissance).toBe('2008-01-02');
    expect(plan.rows[2].status).toBe('erreur');
    expect(plan.rows[2].errors[0]).toMatch(/n'est pas une classe de Terminale/);
    const res = applyImportPlan('eleves', [], plan, false);
    expect(res.items).toHaveLength(2);
    expect(res.items[0].labels).toContain('PAP');
    expect(res.items[1].labels).not.toContain('PAP');
    expect((res.items[0] as any).pap).toBeUndefined();
  });
  it('3e / Première : pas de colonnes de spécialité ; PAP « non » retire l\'aménagement à la mise à jour', () => {
    const rows = parseCsv('Nom;Prénom;Classe;PAP;Spécialité 1\nDupont;Marie;3A;non;MATHS\n');
    const mapping = autoMap('eleves', rows[0], '3e');
    expect('specialty1' in mapping).toBe(false);
    const existing: Student[] = [{ id: 'm', nom: 'DUPONT', prenom: 'Marie', classe: '3A', sexe: 'F', tt: false, labels: ['PAP', 'ORDI'], grades: {} }];
    const plan = buildImportPlan('eleves', rows.slice(1), mapping, existing, [], 2, '3e');
    expect(plan.rows[0]).toMatchObject({ status: 'mise_a_jour', changes: ['PAP (oui/non) : oui → non'] });
    const res = applyImportPlan('eleves', existing, plan, true);
    expect(res.items[0].labels).toEqual(['ORDI']);
  });
  it('dates : formats français, ISO et numéro de série Excel', () => {
    expect(parseDateFr('05/09/2010')).toBe('2010-09-05');
    expect(parseDateFr('5.9.10')).toBe('2010-09-05');
    expect(parseDateFr('40000')).toBe('2009-07-06');
    expect(parseDateFr('pas une date')).toBeNull();
  });
  it('modèles Excel conformes aux colonnes demandées', () => {
    expect(templateFor('eleves', 'Tle')[0]).toEqual(['Nom', 'Prénom', 'Né(e) le', 'Classe', 'PAP', 'Spécialité 1', 'Spécialité 2', 'Choix Spécialité 1', 'Choix Spécialité 2']);
    expect(templateFor('eleves', '3e')[0]).toEqual(['Nom', 'Prénom', 'Né(e) le', 'Classe', 'PAP']);
    expect(templateFor('enseignants')[0]).toEqual(['Civilité', 'Nom', 'Prénom', 'Discipline', 'Indisponibilités de surveillance']);
  });
});

describe('5. Import des professeurs et indisponibilités', () => {
  it('lit civilité, discipline et indisponibilités datées ou récurrentes', () => {
    const rows = parseCsv('Civilité;Nom;Prénom;Discipline;Indisponibilités de surveillance\nMme;Martin;Claire;Lettres modernes;"lundi matin ; 19/05/2026 14:00-17:00"\n');
    const plan = buildImportPlan('enseignants', rows.slice(1), autoMap('enseignants', rows[0]), []);
    expect(plan.rows[0].errors).toEqual([]);
    const t = applyImportPlan('enseignants', [], plan, false).items[0];
    expect(t).toMatchObject({ civ: 'Mme', nom: 'MARTIN', matiere: 'Lettres modernes' });
    expect(t.weeklyUnavailability).toEqual([{ weekday: 1, start: '07:00', end: '12:30' }]);
    expect(availabilityRule(t, { date: '2026-05-18', start: 9 * 60, end: 11 * 60 })).toMatch(/lundi/); // 18/05/2026 = lundi
    expect(availabilityRule(t, { date: '2026-05-18', start: 14 * 60, end: 16 * 60 })).toBeNull();
    expect(availabilityRule(t, { date: '2026-05-19', start: 15 * 60, end: 16 * 60 })).toMatch(/Indisponible/);
  });
});

describe('4. Modèles d\'épreuves par examen', () => {
  it('bac : spécialités 1 et 2, philosophie le samedi', () => {
    const ex = examTemplate('BAC', '2026-06-15'); // lundi
    expect(ex.map(e => e.name)).toEqual(['Spécialité 1', 'Spécialité 2', 'Philosophie']);
    expect(ex[2].date).toBe('2026-06-20');
    expect(new Date('2026-06-20T12:00:00').getDay()).toBe(6);
    expect(saturdayOf('2026-06-20')).toBe('2026-06-20');
    expect(ex.slice(0, 2).map(e => e.specialtySlot)).toEqual([1, 2]);
  });
  it('chaque élève passe ses spécialités, avec la durée de sa spécialité', () => {
    const [spe1] = examTemplate('BAC', '2026-06-15');
    const svt = student('TG1', { specialty1: 'SVT', specialty2: 'MATHS' });
    const ses = student('TG1', { specialty1: 'SES', specialty2: 'HGGSP' });
    expect(takesExam(svt, spe1)).toBe(true);
    expect(candidateWindows(svt, spe1)[0].end - candidateWindows(svt, spe1)[0].start).toBe(210);
    expect(candidateWindows(ses, spe1)[0].end - candidateWindows(ses, spe1)[0].start).toBe(240);
    expect(takesExam(student('3A'), spe1)).toBe(false);
  });
  it('EAF : français le matin, mathématiques l\'après-midi ; DNB : 5 épreuves sur 2 jours, dictée comprise', () => {
    const eaf = examTemplate('EAF', '2026-06-15');
    expect(eaf.map(e => [e.name, e.date, e.time])).toEqual([['Français', '2026-06-15', '08:00'], ['Mathématiques', '2026-06-15', '14:00']]);
    const dnb = examTemplate('DNB', '2026-06-15');
    expect(dnb).toHaveLength(5);
    expect(dnb.filter(e => e.date === '2026-06-15').map(e => e.name)).toEqual(['Français – partie 1 (dont dictée)', 'Français – partie 2', 'Mathématiques']);
    expect(dnb.filter(e => e.date === '2026-06-16').map(e => e.name)).toEqual(['Histoire-géographie-EMC', 'Sciences']);
    expect(takesExam(student('3A'), dnb[0])).toBe(true); // la partie « dont dictée » est bien convoquée
    expect(dnb.map(e => [e.time, e.durStd])).toEqual([['08:30', 90], ['10:15', 90], ['14:00', 120], ['08:30', 120], ['10:45', 60]]);
    // Tiers-temps : aucune épreuve ne chevauche la précédente
    const tt = student('3A', { tt: true });
    const w = dnb.flatMap(e => candidateWindows(tt, e)).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    w.forEach((x, k) => { if (k && w[k - 1].date === x.date) expect(x.start).toBeGreaterThanOrEqual(w[k - 1].end); });
  });
  it('remplacer des épreuves renumérote les surveillances au lieu de les décaler', () => {
    const db = { ...baseDb(), exams: [exam('A', '2026-05-11', '08:00', 60, 'DNB'), exam('B', '2026-05-11', '10:00', 60, 'BAC')], planning: { '0_101_std_0_0': 'X P', '1_101_std_0_0': 'Y P' }, planningLocks: { '1_101_std_0_0': true } } as DB;
    const next = replaceExams(db, [db.exams[1]]);
    expect(next.planning).toEqual({ '0_101_std_0_0': 'Y P' });
    expect(next.planningLocks).toEqual({ '0_101_std_0_0': true });
  });
});

describe('Disciplines', () => {
  it('normalise les intitulés', () => {
    expect([...disciplineKeys('Lettres modernes')]).toEqual(['FRANCAIS']);
    expect([...disciplineKeys('Histoire-Géographie')]).toEqual(['HG']);
    expect(disciplineKeys('Sciences').has('SVT')).toBe(true);
    expect(disciplineKeys('Physique-Chimie').has('PC')).toBe(true);
    expect(isFrenchTeacher({ matiere: 'Français' })).toBe(true);
    expect(isFrenchTeacher({ matiere: 'Mathématiques' })).toBe(false);
  });
  it('spécialité : la discipline est celle des élèves de la salle', () => {
    const [spe1] = examTemplate('BAC', '2026-06-15');
    const keys = examDisciplines(spe1, [student('TG1', { specialty1: 'MATHS' }), student('TG1', { specialty1: 'SES' })]);
    expect([...keys].sort()).toEqual(['MATHS', 'SES']);
    expect(subjectRule(teacher('M', 'Mathématiques'), spe1, true, [student('TG1', { specialty1: 'MATHS' })])).toMatch(/Discipline/);
    expect(subjectRule(teacher('M', 'Mathématiques'), spe1, true, [student('TG1', { specialty1: 'SVT' })])).toBeNull();
  });
});

describe('5/8. Surveillance : jamais sa discipline, charge équilibrée', () => {
  it('un professeur ne surveille jamais sa discipline, même en spécialité ; la règle ne se désactive pas', () => {
    const [spe1] = examTemplate('BAC', '2027-01-11');
    const maths = classOf('TG1', 10, 0, () => ({ specialty1: 'MATHS', specialty2: 'PC' }));
    const svt = classOf('TG2', 10, 0, () => ({ specialty1: 'SVT', specialty2: 'PC' }));
    const c = ctx({
      students: [...maths, ...svt], exams: [spe1], rooms: [room('A', 20), room('B', 20)], distribution: { A: maths, B: svt },
      teachers: [teacher('MAT', 'Mathématiques'), teacher('BIO', 'SVT')], config: config({ ruleNoOwnSubject: false, nbVolants: 0 }),
    });
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    expect(res.planning['0_A_std_0_0']).toBe('BIO P');
    expect(res.planning['0_B_std_0_0']).toBe('MAT P');
    const bad = runChecks({ ...c, planning: { '0_A_std_0_0': 'MAT P', '0_B_std_0_0': 'BIO P' } });
    expect(group(bad, 'discipline').severity).toBe('bloquant');
    expect(group(bad, 'discipline').issues).toHaveLength(2);
  });
  it('équilibre les heures en salle (volants non comptés) : écart max − min au plus la durée d\'un poste', () => {
    const s = classOf('3A', 20);
    const days = ['2026-05-11', '2026-05-12', '2026-05-13'];
    const exams = days.flatMap(d => [exam(`E1 ${d}`, d, '08:00', 240, 'DNB'), exam(`E2 ${d}`, d, '13:00', 60, 'DNB'), exam(`E3 ${d}`, d, '15:00', 120, 'DNB')]);
    const rooms = ['R1', 'R2', 'R3', 'R4'].map(n => room(n, 5, { nbSurv: 2 }));
    const dist = { R1: s.slice(0, 5), R2: s.slice(5, 10), R3: s.slice(10, 15), R4: s.slice(15) };
    const c = ctx({ students: s, exams, rooms, distribution: dist, teachers: teachers(13), config: config({ nbVolants: 1 }) });
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    expect(res.report.coverage).toBe(1);
    expect(res.report.maxMinutes - res.report.minMinutes).toBeLessThanOrEqual(240);
    const total = res.report.perTeacher.reduce((a, t) => a + t.minutes, 0);
    const mean = total / 13;
    res.report.perTeacher.forEach(t => expect(Math.abs(t.minutes - mean)).toBeLessThanOrEqual(240));
  });
  it('un juré d\'oral n\'est pas affecté en surveillance pendant son jury', () => {
    const s = classOf('3A', 10);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')];
    const c = ctx({
      students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('JURE', 'EPS'), teacher('LIBRE', 'EPS')],
      orals: { stage: { ...DEFAULT_STAGE, passages: [{ candidateId: 'x', date: '2026-05-11', start: '09:00', end: '09:20', room: 'B', jury: ['JURE P', ''] }] } },
    });
    expect(generateSurveillance(c).planning['0_A_std_0_0']).toBe('LIBRE P');
  });
});

describe('7. Répartition : PAP regroupés, spécialités en Terminale', () => {
  it('les élèves PAP d\'un niveau sont regroupés dans le moins de salles possible', () => {
    const s = classOf('3A', 20, 0, i => (i < 4 ? { labels: ['PAP'] } : {}));
    const s2 = classOf('3B', 20, 0, i => (i < 4 ? { labels: ['PAP'] } : {}));
    const rooms = [room('101', 16), room('102', 16), room('103', 16), room('CDI', 10, { isAmen: true })];
    const res = distributeCandidates([...s, ...s2], rooms, [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')], {}, {}, { papThreshold: 4 });
    expect(res.unplaced).toEqual([]);
    const papRooms = new Set(Object.entries(res.distribution).filter(([, l]) => l.some(x => x.labels?.includes('PAP'))).map(([r]) => r));
    expect([...papRooms]).toEqual(['CDI']);
    expect(res.distribution.CDI).toHaveLength(8);
  });
  it('Terminale : mêmes spécialités dans la même salle', () => {
    const s: Student[] = [];
    ['TG1', 'TG2', 'TG3'].forEach(c => s.push(...classOf(c, 12, 0, i => ({ specialty1: ['MATHS', 'SES', 'SVT'][i % 3], specialty2: 'PC' }))));
    const rooms = [room('301', 12), room('302', 12), room('303', 12)];
    const res = distributeCandidates(s, rooms, examTemplate('BAC', '2027-01-11'), {});
    expect(res.unplaced).toEqual([]);
    Object.values(res.distribution).forEach(list => expect(new Set(list.map(specialtyKey)).size).toBe(1));
  });
});

describe('10. Oral de français (EAF)', () => {
  it('un candidat toutes les 30 min : accueil 08:00, préparation 08:05-08:35, passage 08:35-08:55, pauses respectées', () => {
    const times = eafPassageTimes(DEFAULT_EAF);
    expect(times.slice(0, 4)).toEqual(['08:35', '09:05', '09:35', '10:20']);
    expect(eafTimes(DEFAULT_EAF, '08:35')).toEqual({ accueil: '08:00', prep: '08:05', passage: '08:35', fin: '08:55' });
    expect(times).not.toContain('12:20');
    expect(times.filter(t => t > '12:00' && t < '13:30')).toEqual([]);
    // Après la pause méridienne : accueil à 13:30 (fin de pause), préparation 13:35, passage 14:05
    expect(times.filter(t => t > '12:00')[0]).toBe('14:05');
    expect(eafTimes(DEFAULT_EAF, '14:05').accueil).toBe('13:30');
    // Après la pause de 09:55-10:20 (sans reprise), le candidat a préparé pendant la pause
    expect(eafTimes(DEFAULT_EAF, '10:20')).toMatchObject({ accueil: '09:45', prep: '09:50' });
  });
  it('uniquement des professeurs de français, séries équilibrées, jamais son propre professeur', () => {
    const students = [...classOf('1G1', 20), ...classOf('1G2', 20)];
    const t = [teacher('FR1', 'Lettres', { classes: ['1G1'] }), teacher('FR2', 'Français'), teacher('MATH', 'Mathématiques')];
    const cfg = { ...DEFAULT_EAF, dates: ['2026-06-15', '2026-06-16'], juries: [
      { id: 'j1', room: '201', examiner: 'FR1 P', dates: ['2026-06-15', '2026-06-16'] },
      { id: 'j2', room: '202', examiner: 'FR2 P', dates: ['2026-06-15', '2026-06-16'] },
    ] };
    const res = scheduleEaf(cfg, students, { teachers: t, busy: new Map(), exams: [] });
    expect(res.unplaced).toEqual([]);
    expect(res.passages).toHaveLength(40);
    expect(res.passages.filter(p => p.juryId === 'j1').length).toBe(20);
    const ownClass = res.passages.filter(p => p.juryId === 'j1').map(p => students.find(s => s.id === p.studentId)!.classe);
    expect(ownClass.every(c => c !== '1G1')).toBe(true);
    const bad = scheduleEaf({ ...cfg, juries: [{ ...cfg.juries[1], examiner: 'MATH P' }] }, students, { teachers: t, busy: new Map(), exams: [] });
    expect(bad.warnings.join(' ')).toMatch(/n'est pas professeur de français/);
    const c = ctx({ students, teachers: t, orals: { eaf: { ...cfg, juries: [{ ...cfg.juries[0], examiner: 'MATH P' }], passages: res.passages.filter(p => p.juryId === 'j1') } } });
    expect(group(runChecks(c), 'oral-eaf').issues.join(' ')).toMatch(/pas professeur de français/);
  });
  it('apparaît sur la convocation du candidat (heure d\'accueil) et de l\'examinateur', () => {
    const s = student('1G1');
    const c = ctx({ students: [s], teachers: [teacher('FR', 'Lettres')], orals: { eaf: { ...DEFAULT_EAF, juries: [{ id: 'j', room: '201', examiner: 'FR P', dates: ['2026-06-15'] }], passages: [{ studentId: s.id, juryId: 'j', date: '2026-06-15', passage: '08:35' }] } } });
    expect(studentConvocation(c, s)).toEqual([{ epreuve: 'Oral de français (EAF)', date: '2026-06-15', debut: '08:00', fin: '08:55', salle: '201' }]);
    expect(teacherConvocation(c, 'FR P')[0].epreuve).toMatch(/Jury Oral de français/);
  });
});

describe('Convocations des spécialités de Terminale', () => {
  it('affiche le choix retenu pour chaque jour, et non la spécialité simplement suivie', () => {
    const s = student('TG1', {
      specialty1: 'PC', specialty2: 'MATHS',
      specialtyChoice1: 'MATHS', specialtyChoice2: 'NSI',
      specialtyChoice: { 'Spécialité 1': 'PC', 'Spécialité 2': 'MATHS' },
    });
    const c = ctx({
      students: [s],
      exams: [
        exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }),
        exam('Spécialité 2', '2027-01-12', '08:00', 240, 'BAC', { specialtySlot: 2 }),
      ],
      distribution: { '001': [s] },
    });
    expect(studentConvocation(c, s).map(l => l.epreuve)).toEqual([
      'Spécialité 1 — MATHS',
      'Spécialité 2 — NSI',
    ]);
  });

  it('ne convoque pas en salle le jour où le choix est CNED', () => {
    const s = student('TG1', {
      specialty1: 'MATHS', specialty2: 'NSI',
      specialtyChoice1: 'CNED', specialtyChoice2: 'NSI',
    });
    const c = ctx({
      students: [s],
      exams: [
        exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }),
        exam('Spécialité 2', '2027-01-12', '08:00', 240, 'BAC', { specialtySlot: 2 }),
      ],
      distribution: { '001': [s] },
    });
    expect(studentConvocation(c, s).map(l => l.epreuve)).toEqual(['Spécialité 2 — NSI']);
  });
});

describe('11. Oral du DNB', () => {
  it('groupes d\'environ 4 élèves, 2 jurés, professeur de la langue privilégié, jamais deux salles à la fois', () => {
    const students = [...classOf('3A', 18), ...classOf('3B', 6, 0, i => ({ oralLangue: i < 4 ? 'anglais' as const : 'espagnol' as const }))];
    const t = [teacher('ANG', 'Anglais'), teacher('ESP', 'Espagnol'), ...teachers(6, 'EPS')];
    const cfg = { ...DEFAULT_DNB, dates: ['2026-05-18'], rooms: ['005', '006'] };
    const res = scheduleDnb(cfg, students, { teachers: t, busy: new Map(), exams: [] });
    expect(res.unplaced).toEqual([]);
    const sizes = new Map<string, number>();
    res.passages.forEach(p => sizes.set(`${p.creneau}|${p.room}`, (sizes.get(`${p.creneau}|${p.room}`) || 0) + 1));
    [...sizes.values()].forEach(n => expect(n).toBeLessThanOrEqual(4));
    Object.values(res.juries).forEach(j => { expect(j).toHaveLength(2); expect(j[0]).not.toBe(j[1]); });
    const angGroup = res.passages.find(p => students.find(s => s.id === p.studentId)!.oralLangue === 'anglais')!;
    expect(res.juries[`${angGroup.date}|${angGroup.creneau}|${angGroup.room}`]).toContain('ANG P');
    const espGroup = res.passages.find(p => students.find(s => s.id === p.studentId)!.oralLangue === 'espagnol')!;
    expect(res.juries[`${espGroup.date}|${espGroup.creneau}|${espGroup.room}`]).toContain('ESP P');
    // Jamais deux salles au même créneau
    const byCreneau = new Map<number, string[]>();
    Object.entries(res.juries).forEach(([k, j]) => { const ci = Number(k.split('|')[1]); byCreneau.set(ci, [...(byCreneau.get(ci) || []), ...j]); });
    byCreneau.forEach(list => expect(new Set(list).size).toBe(list.length));
    const c = ctx({ students, teachers: t, orals: { dnb: { ...cfg, passages: res.passages, juries: res.juries } } });
    expect(group(runChecks(c), 'oral-dnb').issues).toEqual([]);
    expect(group(runChecks(c), 'oraux-examinateurs').issues).toEqual([]);
  });
  it('jury incomplet signalé comme bloquant', () => {
    const s = student('3A');
    const c = ctx({ students: [s], teachers: [teacher('A', 'EPS')], orals: { dnb: { ...DEFAULT_DNB, dates: ['2026-05-18'], rooms: ['005'], passages: [{ studentId: s.id, date: '2026-05-18', creneau: 0, room: '005' }], juries: { '2026-05-18|0|005': ['A P'] } } } });
    const g = group(runChecks(c), 'oral-dnb');
    expect(g.severity).toBe('bloquant');
    expect(g.issues[0]).toMatch(/1 juré\(s\) sur 2/);
  });
});

describe('9. Oral de stage', () => {
  it('l\'import de la liste n\'accepte que des élèves de 3e', () => {
    const rows = parseCsv('Nom;Prénom;Classe;Intitulé du stage\nA;B;3A;Garage\nC;D;TG1;Banque\n');
    const plan = buildImportPlan('stage', rows.slice(1), autoMap('stage', rows[0]), []);
    expect(plan.rows[0].status).toBe('nouveau');
    expect(plan.rows[1].errors[0]).toMatch(/n'est pas une classe de 3e/);
  });
  it('2 jurés par élève, emploi du temps respecté, charge équilibrée', () => {
    const candidates = Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, nom: `N${String(i).padStart(2, '0')}`, prenom: 'P', classe: '3A', intitule: 'Stage' }));
    const t = teachers(8, 'EPS');
    t[0] = { ...t[0], edt: [{ weekday: 1, start: '08:00', end: '18:00' }] }; // toujours en cours le lundi
    const cfg = { ...DEFAULT_STAGE, candidates, dates: ['2026-05-18'], rooms: ['A', 'B'], startTime: '08:30', endTime: '13:30', pauses: [] };
    const res = scheduleStage(cfg, { teachers: t, busy: new Map(), exams: [] });
    expect(res.unplaced).toEqual([]);
    expect(res.incomplete).toEqual([]);
    res.passages.forEach(p => { expect(p.jury).toHaveLength(2); expect(p.jury[0]).not.toBe(p.jury[1]); });
    expect(res.passages.some(p => p.jury.includes('PROF01 P'))).toBe(false);
    const duties = oralDuties({ stage: { ...cfg, passages: res.passages } });
    for (let i = 0; i < duties.length; i++) for (let j = i + 1; j < duties.length; j++) {
      const a = duties[i], b = duties[j];
      if (a.name === b.name && a.date === b.date && a.room !== b.room) expect(a.start >= b.end || b.start >= a.end).toBe(true);
    }
    const loads = [...res.load.entries()].filter(([k]) => k !== 'PROF01 P').map(([, v]) => v);
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(cfg.duration * 6);
  });
  it('créneaux : passages réguliers et séries séparées par les pauses', () => {
    const times = stageTimes({ ...DEFAULT_STAGE, startTime: '08:00', endTime: '10:00', duration: 25, gap: 5, pauses: [{ start: '09:00', end: '09:15' }] });
    expect(times.map(t => t.start)).toEqual(['08:00', '08:30', '09:15']);
    expect(times.map(t => t.serie)).toEqual([0, 0, 1]);
  });
});

describe('9. Emplois du temps Pronote (PDF)', () => {
  const names = [{ nom: 'MARTIN', prenom: 'Claire', full: 'MARTIN Claire' }, { nom: 'DURAND', prenom: 'Paul', full: 'DURAND Paul' }];
  const T = (str: string, x: number, y: number, w = 30, h = 8) => ({ str, x, y, w, h });
  // Grille : colonnes Lundi (x≈100) et Mardi (x≈200), 1 heure = 40 points à partir de 8h00 (y=100)
  const grid = (withRects: boolean): PdfPage => ({
    page: 1, width: 600, height: 800,
    items: [
      T('Emploi du temps de Mme MARTIN Claire', 50, 30, 200),
      T('Lundi', 85, 80), T('Mardi', 185, 80),
      T('8h00', 20, 103), T('9h00', 20, 143), T('10h00', 20, 183), T('11h00', 20, 223), T('12h00', 20, 263),
      T('FRANCAIS', 60, 115, 60), T('3A', 60, 125, 20),
      T('FRANCAIS', 160, 155, 60), T('1G2', 160, 165, 20), T('Salle 104', 160, 175, 40),
    ],
    rects: withRects ? [
      { x: 52, y: 100, w: 96, h: 40 }, // lundi 8h-9h
      { x: 152, y: 140, w: 96, h: 80 }, // mardi 9h-11h
      { x: 0, y: 0, w: 600, h: 800, white: true },
    ] : [],
  });
  it('lit la grille (cases colorées) et reconnaît l\'enseignant', () => {
    const [r] = parseEdtPages([grid(true)], names);
    expect(r.teacher).toBe('MARTIN Claire');
    expect(r.method).toBe('grille');
    expect(r.slots.map(s => [s.weekday, s.start, s.end])).toEqual([[1, '08:00', '09:00'], [2, '09:00', '11:00']]);
  });
  it('sans cases : regroupe les textes d\'un même cours (durée estimée)', () => {
    const [r] = parseEdtPages([grid(false)], names);
    expect(r.method).toBe('grille');
    expect(r.slots.map(s => s.weekday)).toEqual([1, 2]);
    expect(r.slots[0].start).toBe('08:00');
    expect(r.slots[1].start).toBe('09:00');
  });
  it('export en liste : jour puis plages horaires', () => {
    const page: PdfPage = { page: 1, width: 600, height: 800, rects: [], items: [
      T('DURAND Paul', 10, 20, 100), T('Lundi', 10, 60), T('08h00 - 10h00', 60, 80, 80), T('MATHS 3B', 150, 80, 60), T('Jeudi', 10, 120), T('14h00 - 15h00', 60, 140, 80),
    ] };
    const [r] = parseEdtPages([page], names);
    expect(r.teacher).toBe('DURAND Paul');
    expect(r.method).toBe('liste');
    expect(r.slots.map(s => [s.weekday, s.start, s.end])).toEqual([[1, '08:00', '10:00'], [4, '14:00', '15:00']]);
  });
  it('PDF Pronote réel (anonymisé) : grille non proportionnelle, heures en paires, demi-cases Q1/Q2', () => {
    const page = JSON.parse(readFileSync(new URL('./fixtures/pronote-grille.json', import.meta.url), 'utf8')) as PdfPage;
    const [r] = parseEdtPages([page], [{ nom: 'DUPONT', prenom: 'Jean', full: 'DUPONT Jean' }]);
    expect(r.teacher).toBe('DUPONT Jean');
    expect(r.method).toBe('grille');
    expect(r.slots.map(s => `${s.weekday} ${s.start}-${s.end}`)).toEqual([
      '1 08:00-09:55', '1 10:10-11:05', '1 13:20-14:15', '1 14:20-15:15',
      '2 09:00-09:55', '2 10:10-11:05', '2 11:10-12:05',
      '3 08:00-08:55', '3 09:00-09:55', '3 10:10-12:05', '3 13:20-15:15',
      '4 08:00-08:55', '4 09:00-09:55', '4 10:10-11:05', '4 13:20-14:15',
      '5 08:00-09:55', '5 10:10-10:40',
    ]);
  });
  it('repère l\'enseignant sans confondre les homonymes partiels', () => {
    expect(guessTeacher('M. DURANDEAU', names)).toBeUndefined();
    expect(guessTeacher('Mme Martin Claire', names)).toBe('MARTIN Claire');
  });
});

describe('13. Logo : proportions conservées', () => {
  it('ajuste l\'image dans la boîte sans la déformer', () => {
    const a = fitInBox(604, 91, 48, 16);
    expect(a.w).toBe(48);
    expect(a.h).toBeCloseTo(48 * 91 / 604);
    expect(fitInBox(500, 500, 48, 16)).toEqual({ w: 16, h: 16 });
    const r = fitInBox(1200, 300, 100, 15);
    expect(r.w / r.h).toBeCloseTo(4);
  });
  it('dans un vrai PDF : un logo 8×2 dans une boîte 48×16 mm est dessiné en 48×12 mm (non étiré)', () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAACCAIAAADq9gq6AAAAEUlEQVR4nGOQt4rHihhwSQAAG8ELgXWqTZUAAAAASUVORK5CYII=';
    const doc = new jsPDF();
    const box = drawImageFit(doc, png, { x: 16, y: 10, w: 48, h: 16 }, 'left');
    expect(box).toMatchObject({ x: 16, w: 48, h: 12 });
    expect(drawImageFit(doc, 'data:image/png;base64,AAAA', { x: 0, y: 0, w: 10, h: 10 })).toBeNull(); // image illisible : ignorée
  });
});

describe('12. Contrôle avant publication', () => {
  it('contrôle les choix affectés aux deux jours, pas les seules spécialités suivies', () => {
    const s = [
      student('TG1', { specialty1: 'PC', specialty2: 'MATHS', specialtyChoice1: 'MATHS', specialtyChoice2: 'NSI' }),
      // Les anciennes colonnes sont remplies, mais aucun choix de jour n'est renseigné.
      student('TG1', { specialty1: 'SES', specialty2: 'PC' }),
    ];
    const c = ctx({ students: s, exams: examTemplate('BAC', '2027-01-11'), rooms: [room('A', 20)], distribution: { A: s } });
    expect(group(runChecks(c), 'specialites').issues).toHaveLength(1);
    expect(buildNeeds(c, c).length).toBeGreaterThan(0);
  });

  it('accepte un choix CNED explicitement renseigné comme choix du jour', () => {
    const s = student('TG1', { specialtyChoice1: 'CNED', specialtyChoice2: 'NSI' });
    const c = ctx({ students: [s], exams: examTemplate('BAC', '2027-01-11') });
    expect(group(runChecks(c), 'specialites').issues).toEqual([]);
  });
});

describe('Thèmes de l\'interface', () => {
  it('4 thèmes, anciennes valeurs reprises, accent appliqué aux nuances', async () => {
    const { THEMES, themeOf, themeStyle, accentScale, onAccent } = await import('../src/lib/themes');
    expect(THEMES.map(t => t.label)).toEqual(['W3Schools', 'Eduka', 'Canva', 'Sombre']);
    expect(themeOf('midnight').id).toBe('nuit');
    expect(themeOf('sepia').id).toBe('canva');
    expect(themeOf(undefined).id).toBe('w3schools');
    expect(accentScale('#e0334f')[600]).toBe('#e0334f');
    expect((themeStyle('canva') as any)['--color-indigo-600']).toBe('#7657e8');
    expect((themeStyle('canva', '#0f9a6b') as any)['--color-indigo-600']).toBe('#0f9a6b');
    expect(onAccent('#facc15')).toBe('#111111');
    expect(onAccent('#25168c')).toBe('#ffffff');
  });
});
