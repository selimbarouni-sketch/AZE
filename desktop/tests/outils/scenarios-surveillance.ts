// Régénère Donnees/surveillance-site.json avec le moteur du site :
//   npx tsx desktop/tests/outils/scenarios-surveillance.ts desktop/tests/ExamenVH.Core.Tests/Donnees/surveillance-site.json
// (depuis la racine du dépôt)
import { distributeCandidates } from '../../../src/domain/distribution';
import { examTemplate } from '../../../src/domain/examTemplates';
import { contextFromDb } from '../../../src/domain/context';
import { generateSurveillance, buildNeeds, teacherDuties } from '../../../src/domain/surveillance';
import { writeFileSync } from 'fs';

let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const SPE = ['MATHS', 'SVT', 'PC', 'SES', 'HGGSP', 'NSI', 'LLCER ANGLAIS', 'HLP'];
const MATIERES = ['Lettres modernes', 'Mathématiques', 'Histoire-Géographie', 'SVT', 'Physique-Chimie', 'Anglais', 'Espagnol', 'Arabe', 'EPS',
  'Technologie', 'Philosophie', 'SES', 'NSI', 'Arts plastiques', 'Éducation musicale', 'Documentation', 'Maths 3e', 'Lettres Tle', 'Allemand'];
const NOMS = ['MARTIN', 'BERNARD', 'DUBOIS', 'THOMAS', 'ROBERT', 'RICHARD', 'PETIT', 'DURAND', 'LEROY', 'MOREAU', 'SIMON', 'LAURENT', 'LEFÈVRE', 'Élise', 'GARCIA', 'ben Ali', 'TRABELSI', 'ZOUARI', 'HADDAD', 'NASRI'];
let n = 0;
function eleve(classe: string) {
  n++;
  const s: any = { id: `e${n}`, nom: pick(NOMS), prenom: 'P' + n, classe, sexe: 'F', tt: rnd() < 0.12, grades: {} };
  if (rnd() < 0.06) s.labels = ['PAP'];
  if (/^T/.test(classe)) { s.specialty1 = pick(SPE); s.specialty2 = pick(SPE.filter(x => x !== s.specialty1)); }
  return s;
}
function profs(k: number, extra: (i: number, t: any) => void) {
  return Array.from({ length: k }, (_, i) => {
    const t: any = { id: i + 1, civ: 'Mme', nom: NOMS[i % NOMS.length] + (i >= NOMS.length ? ' ' + i : ''), prenom: pick(['Anne', 'Marc', 'Léa', 'Sami', 'Rim']), matiere: MATIERES[i % MATIERES.length] };
    extra(i, t);
    return t;
  });
}
const sc: any[] = [];
function run(nom: string, db: any, opts: any) {
  const ctx = contextFromDb(db);
  const res = generateSurveillance(ctx, opts);
  const needs = buildNeeds(ctx, ctx);
  sc.push({
    nom, options: opts, projet: db,
    attendu: {
      besoins: needs.map(x => `${x.key}|${x.examName}|${x.date}|${x.start}-${x.end}|${x.manual}|${(x.examIdxs || []).join(',')}`),
      planning: Object.entries(res.planning).map(([k, v]) => `${k}=${v}`),
      changements: res.changes.length,
      parEnseignant: res.report.perTeacher.map(r => `${r.name}:${r.count}:${r.minutes}:${r.volants}:${r.volantMinutes}`),
      sansSurveillance: res.report.unassignedTeachers,
      nonCouverts: res.report.uncovered.map(u => `${u.need.key}|${Object.entries(u.reasons).map(([r, c]) => `${r}=${c}`).join(';')}`),
      couverts: res.report.covered, minMinutes: res.report.minMinutes, maxMinutes: res.report.maxMinutes,
      services: ctx.teachers.slice(0, 5).map(t => teacherDuties({ ...ctx, planning: res.planning }, `${t.nom} ${t.prenom}`.trim()).map(d => d.key).join(',')),
    },
  });
}
function base(datasets: Record<string, any>, active: string, rooms: any[], teachers: any[], config: any = {}) {
  return { schemaVersion: 5, config: { schoolName: 'LFI Victor Hugo', year: '2026-2027', examType: 'MIXTE', labels: [], nbSurv: 2, ...config }, rooms, teachers, datasets, uiState: { activeDataset: active, locked: {} }, ...datasets[active] };
}
function ds(label: string, students: any[], exams: any[], rooms: any[], extra: any = {}) {
  const d: any = { students, exams, distribution: {}, planning: {}, planningLocks: {}, session: { label, year: '2026-2027', examType: 'MIXTE', status: 'preparation' }, ...extra };
  if (!extra.distribution) {
    const r = distributeCandidates(students, rooms, exams, {}, {}, {});
    d.distribution = r.distribution;
  }
  return d;
}
const salles = (k: number, f: (i: number) => any = () => ({})) => Array.from({ length: k }, (_, i) => ({ id: i + 1, nom: `${101 + i}`, capacite: 18, isTT: false, isAmen: false, nbSurv: i % 4 === 0 ? 1 : undefined, ...f(i) }));

// 1. DNB + bac la même semaine, contraintes variées
{
  n = 0; seed = 11;
  const rooms = salles(9, i => ({ niveaux: i < 4 ? ['3e'] : ['Tle'], isAmen: i === 3 }));
  const st = [...Array.from({ length: 60 }, (_, i) => eleve(`3${'ABC'[i % 3]}`)), ...Array.from({ length: 70 }, (_, i) => eleve(`T${'AB'[i % 2]}`))];
  st[3].profRepetiteur = 'HADDAD Anne';
  const ex = [...examTemplate('DNB', '2027-06-14'), ...examTemplate('BAC', '2027-06-15')];
  ex.forEach((e: any, i: number) => (e.id = `x${i}`));
  ex[2].excludeFromAutoPlanning = true;
  const teachers = profs(26, (i, t) => {
    if (i === 1) t.unavailabilitySlots = [{ date: '2027-06-14', start: '08:00', end: '12:00', motif: 'Formation' }];
    if (i === 2) t.weeklyUnavailability = [{ weekday: 2, start: '00:00', end: '23:59', label: 'Temps partiel' }];
    if (i === 4) t.availabilitySlots = [{ date: '2027-06-15', start: '07:30', end: '13:00' }];
    if (i === 5) t.availability = 'morning';
    if (i === 6) t.maxSurveillances = 2;
    if (i === 7) t.noHSE = true;
    if (i === 8) t.excludeFromAutoPlanning = true;
    if (i === 9) t.availability = 'afternoon';
  });
  const d = ds('Juin', st, ex, rooms);
  // une affectation existante verrouillée et une libre
  const ctx0 = contextFromDb(base({ S: d }, 'S', rooms, teachers) as any);
  const needs = buildNeeds(ctx0, ctx0);
  d.planning[needs[0].key] = teacherName(teachers[10]); d.planningLocks[needs[0].key] = true;
  d.planning[needs[5].key] = teacherName(teachers[11]);
  d.planning['0_ANCIENNE_std_0_0'] = teacherName(teachers[12]);
  const oth = ds('Oraux', [], [], rooms, { distribution: {}, planning: {}, oralConfig: { type: 'DNB', dates: [], startTime: '08:00', endTime: '12:00', durationPrep: 0, durationPassage: 15, juries: [{ id: 'j', name: 'A', room: '101', teachers: [teacherName(teachers[13])], slots: [{ date: '2027-06-14', start: '08:00', end: '12:00' }] }] },
    orals: { stage: { passages: [{ date: '2027-06-15', start: '14:00', end: '14:20', room: '201', jury: [teacherName(teachers[14]), ''] }] },
      dnb: { creneaux: [{ start: '08:55', end: '09:55' }], passages: [{ date: '2027-06-15', creneau: 0, room: '105' }], juries: { '2027-06-15|0|105': [teacherName(teachers[15])] } },
      eaf: { passage: 20, juries: [{ id: 'q', examiner: teacherName(teachers[16]), room: '106' }], passages: [{ juryId: 'q', date: '2027-06-16', passage: '08:35' }] } } });
  const db = base({ S: d, O: oth }, 'S', rooms, teachers, { minBreakBetweenSurv: 15, nbVolants: 1 });
  run('juin compléter', db, { mode: 'completer' });
  run('juin rééquilibrer', JSON.parse(JSON.stringify(db)), { mode: 'reequilibrer' });
  run('juin poids volant 0,5', JSON.parse(JSON.stringify(db)), { mode: 'reequilibrer', volantWeight: 0.5, passes: 3 });
  // Équilibre au prorata des heures d'enseignement (une fiche sur cinq sans heures : elle compte pour la moyenne)
  const pro = JSON.parse(JSON.stringify(db));
  pro.config.balanceByTeachingHours = true;
  pro.teachers.forEach((t: any, i: number) => { if (i % 5 !== 4) t.teachingHours = [18, 9, 15, 20, 12.5][i % 5]; });
  run('juin prorata heures', pro, { mode: 'reequilibrer' });
}
// 2. Pénurie : peu d'enseignants, autre session déjà planifiée au même moment
{
  n = 0; seed = 5;
  const rooms = salles(6);
  const stA = Array.from({ length: 70 }, (_, i) => eleve(`2${'ABCD'[i % 4]}`));
  const exA: any[] = [
    { id: 'm1', name: 'Mathématiques', date: '2027-01-12', time: '08:00', timeTT: '08:00', durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['2A', '2B', '2C', '2D'] },
    { id: 'm2', name: 'Français', date: '2027-01-12', time: '13:30', timeTT: '13:30', durStd: 180, durTT: 240, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['2A', '2B'] },
    { id: 'm3', name: 'Oral anglais', date: '2027-01-13', time: '08:00', timeTT: '08:00', durStd: 60, durTT: 80, slots: { std: [{ start: '08:00', end: '09:00' }, { start: '09:30', end: '10:30' }], tt: [] }, category: 'BLANC', classes: ['2C'] },
  ];
  const teachers = profs(8, () => {});
  const dA = ds('Blanc 2nde', stA, exA, rooms);
  const stB = Array.from({ length: 20 }, () => eleve('1A'));
  const exB = [{ id: 'f1', name: 'Français', date: '2027-01-12', time: '08:00', timeTT: '08:00', durStd: 240, durTT: 320, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['1A'] }];
  const dB = ds('Blanc 1re', stB, exB, rooms);
  dB.planning = { '0_101_std_0_0': teacherName(teachers[0]), '0_102_std_0_0': teacherName(teachers[1]), '0_VOLANT_0_0': teacherName(teachers[2]) };
  run('pénurie', base({ A: dA, B: dB }, 'A', rooms, teachers, { nbSurv: 1 }), { mode: 'completer' });
}
function teacherName(t: any) { return `${t.nom} ${t.prenom}`.trim(); }
writeFileSync(process.argv[2], JSON.stringify({ scenarios: sc }, null, 1));
console.log(sc.map(s => `${s.nom}: ${s.attendu.besoins.length} postes, ${s.attendu.couverts} couverts, ${s.attendu.nonCouverts.length} non couverts, ${s.attendu.changements} changements`).join('\n'));
