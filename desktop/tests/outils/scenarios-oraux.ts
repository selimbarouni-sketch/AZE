// Régénère Donnees/oraux-site.json avec les moteurs d'oraux du site :
//   npx tsx desktop/tests/outils/scenarios-oraux.ts desktop/tests/ExamenVH.Core.Tests/Donnees/oraux-site.json
// (depuis la racine du dépôt)
import { distributeCandidates } from '../../../src/domain/distribution';
import { examTemplate } from '../../../src/domain/examTemplates';
import { contextFromDb } from '../../../src/domain/context';
import { buildNeeds, examinerBusy } from '../../../src/domain/surveillance';
import { jurorConflict, scheduleStage, suggestEafJuries, scheduleEaf, scheduleDnb } from '../../../src/domain/oralsExam';
import { stageTimes, eafPassageTimes, eafTimes, DEFAULT_EAF, DEFAULT_DNB, DEFAULT_STAGE } from '../../../src/domain/oralDuties';
import { generateDaySlots, scheduleOrals, moveOralCandidate, oralPlanningFromJuries, DEFAULT_ORAL_RULES } from '../../../src/domain/orals';
import { writeFileSync } from 'fs';

let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const SPE = ['MATHS', 'SVT', 'PC', 'SES', 'HGGSP', 'NSI', 'LLCER ANGLAIS', 'HLP'];
const MATIERES = ['Lettres modernes', 'Mathématiques', 'Anglais', 'Histoire-Géographie', 'Espagnol', 'Français', 'SVT', 'Arabe', 'Lettres classiques',
  'Physique-Chimie', 'EPS', 'Allemand', 'Technologie', 'Philosophie', 'SES', 'Anglais', 'Lettres modernes', 'Mathématiques'];
const NOMS = ['MARTIN', 'BERNARD', 'DUBOIS', 'THOMAS', 'ROBERT', 'RICHARD', 'PETIT', 'DURAND', 'LEROY', 'MOREAU', 'SIMON', 'LAURENT', 'LEFÈVRE', 'Élise', 'GARCIA', 'ben Ali', 'TRABELSI', 'ZOUARI', 'HADDAD', 'NASRI'];
const LANGUES = ['français', 'français', 'français', 'anglais', 'espagnol', 'arabe', 'allemand'];
let n = 0;
function eleve(classe: string) {
  n++;
  const s: any = { id: `e${n}`, nom: pick(NOMS), prenom: 'P' + n, classe, sexe: 'F', tt: rnd() < 0.12, grades: {} };
  if (/^T/.test(classe)) { s.specialty1 = pick(SPE); s.specialty2 = pick(SPE.filter(x => x !== s.specialty1)); }
  if (/^3/.test(classe)) { const l = pick(LANGUES); if (l !== 'français' || rnd() < 0.5) s.oralLangue = l; }
  return s;
}
const teacherName = (t: any) => `${t.nom} ${t.prenom}`.trim();
function profs(k: number, extra: (i: number, t: any) => void) {
  return Array.from({ length: k }, (_, i) => {
    const t: any = { id: i + 1, civ: 'Mme', nom: NOMS[i % NOMS.length] + (i >= NOMS.length ? ' ' + i : ''), prenom: pick(['Anne', 'Marc', 'Léa', 'Sami', 'Rim']), matiere: MATIERES[i % MATIERES.length] };
    extra(i, t);
    return t;
  });
}
const salles = (k: number) => Array.from({ length: k }, (_, i) => ({ id: i + 1, nom: `${101 + i}`, capacite: 18, isTT: false, isAmen: false }));
function ds(label: string, students: any[], exams: any[], rooms: any[], extra: any = {}) {
  const d: any = { students, exams, distribution: {}, planning: {}, planningLocks: {}, session: { label, year: '2026-2027', examType: 'MIXTE', status: 'preparation' }, ...extra };
  d.distribution = distributeCandidates(students, rooms, exams, {}, {}, {}).distribution;
  return d;
}
function base(datasets: Record<string, any>, active: string, rooms: any[], teachers: any[]) {
  return { schemaVersion: 5, config: { schoolName: 'LFI Victor Hugo', year: '2026-2027', examType: 'MIXTE', labels: [], nbSurv: 1 }, rooms, teachers, datasets, uiState: { activeDataset: active, locked: {} }, ...datasets[active] };
}
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const sc: any[] = [];
const busyStr = (m: Map<string, any[]>) => [...m.entries()].map(([k, v]) => `${k}=${v.map(b => `${b.date} ${b.start}-${b.end} ${b.label}`).join(';')}`);

function run(nom: string, db: any, rules: any, moves: [string, string, number][]) {
  const ctx = contextFromDb(db);
  const orals = db.orals || {};
  const envOf = (k?: any) => ({ teachers: db.teachers, busy: examinerBusy(ctx, k), exams: db.exams });
  const att: any = {};
  // Occupations des examinateurs
  att.occupations = { stage: busyStr(examinerBusy(ctx, 'stage')), eaf: busyStr(examinerBusy(ctx, 'eaf')), dnb: busyStr(examinerBusy(ctx, 'dnb')), ancien: busyStr(examinerBusy(ctx)) };
  // Disponibilité des jurés
  const env0 = envOf('stage');
  const windows = [{ date: '2027-06-14', start: 480, end: 540 }, { date: '2027-06-15', start: 600, end: 720 }, { date: '2027-06-16', start: 840, end: 900 }, { date: '2027-06-17', start: 480, end: 1020 }];
  att.conflits = db.teachers.flatMap((t: any) => windows.flatMap(w => [jurorConflict(t, w, env0) ?? '', jurorConflict(t, w, env0, true) ?? '']));
  // Stage
  const stage = { ...clone(DEFAULT_STAGE), ...clone(orals.stage || {}) };
  att.stageHeures = stageTimes(stage).map(x => `${x.start}-${x.end}#${x.serie}`);
  const st = (keep: boolean) => {
    const r = scheduleStage(clone(stage), envOf('stage'), keep);
    return { passages: r.passages.map(p => `${p.candidateId}|${p.date}|${p.start}-${p.end}|${p.room}|${p.jury.join('+')}`), nonPlaces: r.unplaced.map(u => `${u.id}|${u.reason}`), incomplets: r.incomplete, charge: [...r.load.entries()].map(([k, v]) => `${k}=${v}`) };
  };
  att.stage = st(false); att.stageConserve = st(true);
  // EAF
  const eaf = { ...clone(DEFAULT_EAF), ...clone(orals.eaf || {}) };
  att.eafHeures = eafPassageTimes(eaf);
  att.eafHoraires = att.eafHeures.map((p: string) => { const h = eafTimes(eaf, p); return `${h.accueil}|${h.prep}|${h.passage}|${h.fin}`; });
  const sug = suggestEafJuries(clone(eaf), envOf('eaf'), 3, ['201', '202', '203']);
  att.eafSuggestion = { juries: sug.juries.map(j => `${j.room}|${j.examiner}|${j.dates.join(',')}`), alertes: sug.warnings };
  const ea = (keep: boolean) => {
    const r = scheduleEaf(clone(eaf), db.students, envOf('eaf'), keep);
    return { passages: r.passages.map(p => `${p.studentId}|${p.juryId}|${p.date}|${p.passage}`), nonPlaces: r.unplaced.map(u => `${u.id}|${u.reason}`), alertes: r.warnings };
  };
  att.eaf = ea(false); att.eafConserve = ea(true);
  // DNB
  const dnb = { ...clone(DEFAULT_DNB), ...clone(orals.dnb || {}) };
  const dn = (kp: boolean, kj: boolean) => {
    const r = scheduleDnb(clone(dnb), db.students, envOf('dnb'), { keepPassages: kp, keepJuries: kj });
    return { passages: r.passages.map(p => `${p.studentId}|${p.date}|${p.creneau}|${p.room}`), juries: Object.entries(r.juries).map(([k, v]) => `${k}=${v.join('+')}`), nonPlaces: r.unplaced.map(u => `${u.id}|${u.reason}`), alertes: r.warnings };
  };
  att.dnb = dn(false, false); att.dnbConserve = dn(true, true);
  // Ancien module
  if (db.oralConfig) {
    const cfg = db.oralConfig;
    const r = { ...DEFAULT_ORAL_RULES, ...rules };
    att.creneauxJour = cfg.dates.map((d: string) => generateDaySlots(cfg, r, d).map(s => `${s.date} ${s.start}-${s.end}`).join(','));
    const input = { exams: db.exams, teachers: db.teachers, busy: examinerBusy(ctx) };
    const res = scheduleOrals(db.students, cfg, input, rules, rules.regenerate !== false);
    att.ancien = {
      juries: res.juries.map(j => `${j.id}:${j.slots.map(s => `${s.date} ${s.start}-${s.end}=${s.studentId ?? ''}`).join(',')}`),
      places: res.placed, nonPlaces: res.unplaced.map(u => `${u.student.id}|${u.reason}`), libres: res.freeSlots,
    };
    att.deplacements = moves.map(([sid, jid, idx]) => {
      const m = moveOralCandidate(res.juries, sid, jid, idx, db.students, cfg, input, rules);
      return m.ok ? 'ok:' + m.juries!.map(j => j.slots.map(s => s.studentId ?? '').join(',')).join('/') : 'refus:' + m.reason;
    });
    att.planning = Object.entries(oralPlanningFromJuries(res.juries, cfg)).map(([k, v]) => `${k}=${v.date} ${v.time} ${v.prepStart} ${v.room} ${v.jury.join('+')} ${v.type}`);
  }
  sc.push({ nom, regles: rules, projet: db, attendu: att });
}

// 1. Session de juin : écrits DNB/bac, surveillances, les trois oraux par examen et l'ancien module (Grand oral)
{
  n = 0; seed = 7;
  const rooms = salles(8);
  const st = [...Array.from({ length: 34 }, (_, i) => eleve(`3${'AB'[i % 2]}`)), ...Array.from({ length: 30 }, (_, i) => eleve(`1${'AB'[i % 2]}`)), ...Array.from({ length: 16 }, (_, i) => eleve(`T${'AB'[i % 2]}`))];
  const ex = [...examTemplate('DNB', '2027-06-15'), ...examTemplate('BAC', '2027-06-16')];
  ex.forEach((e: any, i: number) => (e.id = `x${i}`));
  const teachers = profs(24, (i, t) => {
    if (i === 1) t.unavailabilitySlots = [{ date: '2027-06-14', start: '08:00', end: '12:00', motif: 'Formation' }];
    if (i === 2) t.weeklyUnavailability = [{ weekday: 2, start: '00:00', end: '23:59', label: 'Temps partiel' }];
    if (i === 3) t.classes = ['1A', '3B'];
    if (i === 5) { t.classes = ['1B']; t.edt = [{ weekday: 1, start: '08:00', end: '10:00', label: '1B' }, { weekday: 3, start: '14:00', end: '16:00' }]; }
    if (i === 6) t.excludeFromAutoPlanning = true;
    if (i === 7) t.availability = 'morning';
    if (i === 8) t.edt = [{ weekday: 4, start: '10:00', end: '12:00', label: 'TA' }];
    if (i === 9) t.availabilitySlots = [{ date: '2027-06-17', start: '07:30', end: '13:00' }];
    if (i === 16) t.classes = ['TA'];
  });
  const stageCands = Array.from({ length: 13 }, (_, i) => ({ id: `c${i + 1}`, nom: pick(NOMS), prenom: 'S' + i, classe: `2${'AB'[i % 2]}`, intitule: `Stage ${i}` }));
  const d = ds('Juin', st, ex, rooms, {
    orals: {
      stage: { candidates: stageCands, dates: ['2027-06-14', '2027-06-17'], startTime: '08:30', endTime: '12:30', duration: 20, gap: 5, pauses: [{ start: '10:00', end: '10:15', label: 'Pause' }], rooms: ['101', '102'], passages: [] },
      eaf: { dates: ['2027-06-14', '2027-06-17'], firstAccueil: '08:00', endTime: '12:30', accueilBefore: 5, prep: 30, passage: 20, interval: 30, pauses: DEFAULT_EAF.pauses, juries: [], passages: [] },
      dnb: { dates: ['2027-06-14', '2027-06-17'], creneaux: DEFAULT_DNB.creneaux, rooms: ['104', '105', '106'], groupSize: 4, passages: [], juries: {} },
    },
    oralConfig: { type: 'Grand Oral', dates: ['2027-06-14', '2027-06-18'], startTime: '08:00', endTime: '12:00', durationPrep: 20, durationPassage: 20, breakTime: 5,
      juries: [{ id: 'g1', name: 'Jury 1', room: '201', teachers: [teacherName(teachers[16]), teacherName(teachers[1])], slots: [] },
        { id: 'g2', name: 'Jury 2', room: '202', specialty: 'MATHS', teachers: [teacherName(teachers[17])], slots: [] }] },
  });
  // Surveillances déjà planifiées dans la session
  const ctx0 = contextFromDb(base({ S: d }, 'S', rooms, teachers) as any);
  const needs = buildNeeds(ctx0, ctx0);
  needs.slice(0, 12).forEach((x, i) => { d.planning[x.key] = teacherName(teachers[(i * 5) % 24]); });
  // Jurys EAF fixes (ids stables) et quelques passages existants
  d.orals.eaf.juries = [{ id: 'q1', room: '201', examiner: teacherName(teachers[0]), dates: ['2027-06-14', '2027-06-17'] },
    { id: 'q2', room: '202', examiner: teacherName(teachers[5]), dates: ['2027-06-17'] },
    { id: 'q3', room: '203', examiner: teacherName(teachers[1]), dates: ['2027-06-14'] }];
  d.orals.eaf.passages = [{ studentId: st[40].id, juryId: 'q2', date: '2027-06-17', passage: '09:00' }];
  d.orals.dnb.passages = [{ studentId: st[0].id, date: '2027-06-17', creneau: 1, room: '105' }];
  d.orals.dnb.juries = { '2027-06-17|1|105': [teacherName(teachers[12])] };
  d.orals.stage.passages = [{ candidateId: 'c3', date: '2027-06-17', start: '08:30', end: '08:50', room: '102', jury: [teacherName(teachers[10]), ''] }];
  // Autre session : oraux et surveillances qui occupent des enseignants
  const oth = ds('Blanc', [], [], rooms, { planning: {},
    oralConfig: { type: 'DNB', dates: [], startTime: '08:00', endTime: '12:00', durationPrep: 0, durationPassage: 15, juries: [{ id: 'j', name: 'A', room: '101', teachers: [teacherName(teachers[13])], slots: [{ date: '2027-06-14', start: '08:00', end: '12:00' }] }] },
    orals: { stage: { passages: [{ date: '2027-06-17', start: '08:00', end: '09:20', room: '201', jury: [teacherName(teachers[14]), ''] }] } } });
  const db = base({ S: d, O: oth }, 'S', rooms, teachers);
  run('juin', db, { order: 'classe', fill: 'parallele', pauseEvery: 3, pauseDuration: 10 }, [['e65', 'g1', 0], ['e66', 'g2', 1], ['e70', 'g1', 3], ['e65', 'g1', 200], ['zz', 'g1', 0]]);
  run('juin séquentiel', clone(db), { order: 'alphabetique', fill: 'sequentiel', avoidOwnTeacher: false, lunchStart: '10:00', lunchEnd: '10:30' }, [['e66', 'g1', 1], ['e67', 'g1', 2]]);
}
// 2. Oral de français (ancien module) avec créneaux existants conservés, pénurie de jurés
{
  n = 0; seed = 3;
  const rooms = salles(4);
  const st = [...Array.from({ length: 22 }, (_, i) => eleve(`1${'ABC'[i % 3]}`)), ...Array.from({ length: 9 }, () => eleve('3A'))];
  const teachers = profs(5, (i, t) => { if (i === 0) t.classes = ['1A']; if (i === 4) t.matiere = 'Lettres modernes'; });
  const cfg: any = { type: 'Français', dates: ['2027-06-21'], startTime: '08:00', endTime: '11:00', durationPrep: 30, durationPassage: 20, breakTime: 10,
    juries: [{ id: 'f1', name: 'Jury A', room: '101', teachers: [teacherName(teachers[0])], slots: [{ date: '2027-06-21', start: '08:30', end: '08:50', studentId: 'e2' }, { date: '2027-06-21', start: '09:00', end: '09:20' }, { date: '2027-06-21', start: '09:30', end: '09:50' }] },
      { id: 'f2', name: 'Jury B', room: '102', teachers: [teacherName(teachers[4]), 'Inconnu X'], slots: [{ date: '2027-06-21', start: '08:30', end: '08:50' }, { date: '2027-06-21', start: '10:00', end: '10:20', studentId: 'e5' }] }] };
  const d = ds('Français', st, [], rooms, { oralConfig: cfg, orals: { dnb: { ...clone(DEFAULT_DNB), dates: [] }, eaf: { ...clone(DEFAULT_EAF), dates: ['2027-06-21'] }, stage: clone(DEFAULT_STAGE) } });
  const db = base({ F: d }, 'F', rooms, teachers);
  run('français conservé', db, { order: 'liste', keepExisting: true, regenerate: false }, [['e3', 'f1', 0], ['e2', 'f2', 0], ['e1', 'f2', 1]]);
}
writeFileSync(process.argv[2], JSON.stringify({ scenarios: sc }, null, 1));
console.log(sc.map(s => `${s.nom}: stage ${s.attendu.stage.passages.length}, eaf ${s.attendu.eaf.passages.length}, dnb ${s.attendu.dnb.passages.length}, ancien ${s.attendu.ancien?.places}`).join('\n'));
