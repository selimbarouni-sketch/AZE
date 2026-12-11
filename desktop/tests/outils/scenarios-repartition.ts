// Régénère Donnees/repartition-site.json avec le moteur du site :
//   npx tsx desktop/tests/outils/scenarios-repartition.ts desktop/tests/ExamenVH.Core.Tests/Donnees/repartition-site.json
// (depuis la racine du dépôt)
import { distributeCandidates, othersOccupancy } from '../../../src/domain/distribution';
import { examTemplate } from '../../../src/domain/examTemplates';
import { contextFromDb } from '../../../src/domain/context';
import { takesExam, candidateWindows } from '../../../src/domain/enrollment';
import { writeFileSync } from 'fs';

let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const SPE = ['MATHS', 'SVT', 'PC', 'SES', 'HGGSP', 'NSI', 'LLCER ANGLAIS', 'HLP'];
const NOMS = ['MARTIN', 'BERNARD', 'DUBOIS', 'THOMAS', 'ROBERT', 'RICHARD', 'PETIT', 'DURAND', 'LEROY', 'MOREAU', 'SIMON', 'LAURENT', 'Élie', 'ÉTIENNE', 'ben ali', 'Ben Salah'];
const PRE = ['Lina', 'Adam', 'Yasmine', 'Sami', 'Ines', 'Omar', 'Lea', 'Hugo', 'Emma', 'Noah'];
let n = 0;
function eleve(classe: string, opts: any = {}) {
  n++;
  const s: any = { id: `e${n}`, nom: pick(NOMS), prenom: pick(PRE), classe, sexe: pick(['F', 'M']), tt: rnd() < 0.12, grades: {} };
  const r = rnd();
  if (r < 0.08) s.labels = ['PAP']; else if (r < 0.12) s.labels = ['ORDI']; else if (r < 0.14) s.labels = ['AUTRE'];
  if (/^T/.test(classe)) { s.specialty1 = pick(SPE); s.specialty2 = pick(SPE.filter(x => x !== s.specialty1)); }
  return Object.assign(s, opts);
}
function salles(k: number, cfg: (i: number) => any) {
  return Array.from({ length: k }, (_, i) => ({ id: i + 1, nom: `Salle ${100 + i * 3 + (i % 2)}`, capacite: 8 + Math.floor(rnd() * 14), isTT: false, isAmen: false, ...cfg(i) }));
}
function dataset(label: string, students: any[], exams: any[], distribution: any = {}) {
  return { students, exams, distribution, planning: {}, planningLocks: {}, session: { label, year: '2026-2027', examType: 'MIXTE', status: 'preparation' } };
}
function projet(datasets: Record<string, any>, active: string, rooms: any[], seuil?: number) {
  const config: any = { schoolName: 'LFI Victor Hugo', year: '2026-2027', examType: 'MIXTE', labels: [], nbSurv: 2 };
  if (seuil !== undefined) config.papSeuilSalle = seuil;
  return { schemaVersion: 5, config, rooms, teachers: [], datasets, uiState: { activeDataset: active, locked: {} }, ...datasets[active] };
}
const sc: any[] = [];
function run(nom: string, p: any, locks: Record<string, boolean> = {}, mode: 'reconstruire' | 'completer' = 'reconstruire') {
  const db: any = p;
  db.distributionLocks = locks;
  p.datasets[p.uiState.activeDataset].distributionLocks = locks;
  const res = distributeCandidates(db.students, db.rooms, db.exams, db.distribution, locks, { mode, papThreshold: db.config.papSeuilSalle ?? 4 }, othersOccupancy(contextFromDb(db).others));
  const inscriptions = db.students.map((s: any) => db.exams.map((e: any) => takesExam(s, e) ? candidateWindows(s, e).map((w: any) => `${w.date} ${w.start}-${w.end}`).join(',') : '-').join('|'));
  sc.push({
    nom, mode, projet: p, inscriptions,
    attendu: {
      distribution: Object.fromEntries(Object.entries(res.distribution).map(([k, v]: any) => [k, v.map((s: any) => s.id)])),
      nonPlaces: res.unplaced.map(u => ({ id: u.student.id, raison: u.reason, suggestions: u.suggestions })),
      avertissements: res.warnings,
      deplaces: res.moved.length,
      niveaux: res.levels,
    },
  });
}
// 1. Trois examens simultanés, salles par niveau, salles aménagées, seuil par défaut
{
  n = 0; seed = 7;
  const st = [...Array.from({ length: 40 }, (_, i) => eleve(`3${'ABC'[i % 3]}`)), ...Array.from({ length: 30 }, (_, i) => eleve(`1${'AB'[i % 2]}`)), ...Array.from({ length: 35 }, (_, i) => eleve(`T${'ABC'[i % 3]}`))];
  const ex = [...examTemplate('DNB', '2027-06-14'), ...examTemplate('EAF', '2027-06-15'), ...examTemplate('BAC', '2027-06-14')];
  ex.forEach((e: any, i: number) => (e.id = `x${i}`));
  const rooms = salles(12, i => ({ niveaux: i < 4 ? ['3e'] : i < 7 ? ['1re'] : i < 11 ? ['Tle'] : ['3e', 'Tle'], isAmen: i === 3 || i === 10 }));
  run('trois examens', projet({ S1: dataset('Session juin', st, ex) }, 'S1', rooms));
}
// 2. Capacité insuffisante, aucune salle choisie pour un niveau, verrous, mode compléter
{
  n = 0; seed = 99;
  const st = [...Array.from({ length: 50 }, (_, i) => eleve(`3${'AB'[i % 2]}`)), ...Array.from({ length: 6 }, () => eleve('1A')), eleve('2C'), eleve('Terminale 2')];
  const ex = [...examTemplate('DNB', '2027-06-21'), ...examTemplate('EAF', '2027-06-21')];
  ex.forEach((e: any, i: number) => (e.id = `y${i}`));
  const rooms = salles(4, i => ({ niveaux: ['3e'], isSpecial: i === 3 }));
  const distribution = { [rooms[1].nom]: [st[0], st[5]], [rooms[0].nom]: [st[2]]};
  run('capacité et verrous', projet({ S1: dataset('DNB', st, ex, distribution) }, 'S1', rooms, 2), { e1: true, e6: true });
  run('mode compléter', projet({ S1: dataset('DNB', st, ex, distribution) }, 'S1', rooms, 2), {}, 'completer');
}
// 3. Examen blanc par classes, salle imposée, autre session occupant les salles au même moment
{
  n = 0; seed = 2024;
  const st = Array.from({ length: 45 }, (_, i) => eleve(`2${'ABC'[i % 3]}`));
  const other = Array.from({ length: 20 }, () => eleve('3A'));
  const ex: any[] = [
    { id: 'b1', name: 'Mathématiques', date: '2027-01-12', time: '08:00', timeTT: '08:00', durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['2A', '2 b'] },
    { id: 'b2', name: 'Mathématiques', date: '2027-01-12', time: '10:30', timeTT: '10:30', durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['2C'] },
    { id: 'b3', name: 'Français', date: '2027-01-13', time: '08:00', timeTT: '08:00', durStd: 240, durTT: 320, slots: { std: [], tt: [] }, category: 'BLANC', classes: [] },
    { id: 'b4', name: 'Oral', date: '2027-01-13', time: '14:00', timeTT: '14:00', durStd: 60, durTT: 80, slots: { std: [{ start: '14:00', end: '15:00' }, { start: '15:30', end: '16:00' }], tt: [] }, category: 'BLANC', classes: ['2A'], forcedRoom: 'CDI' },
  ];
  const exo = [{ id: 'o1', name: 'Brevet blanc', date: '2027-01-12', time: '08:00', timeTT: '08:00', durStd: 180, durTT: 240, slots: { std: [], tt: [] }, category: 'BLANC', classes: ['3A'] }];
  const rooms = [...salles(5, () => ({})), { id: 99, nom: 'CDI', capacite: 30, isTT: false, isAmen: false, isSpecial: true }];
  const otherDist = { [rooms[0].nom]: other.slice(0, 12), [rooms[2].nom]: other.slice(12) };
  run('blanc et autre session', projet({ S1: dataset('Blanc secondes', st, ex), S2: dataset('Brevet blanc', other, exo, otherDist) }, 'S1', rooms, 3));
}
writeFileSync(process.argv[2], JSON.stringify({ scenarios: sc }, null, 1));
console.log(sc.map(s => `${s.nom}: ${Object.values(s.attendu.distribution).flat().length} placés, ${s.attendu.nonPlaces.length} non placés, ${s.attendu.avertissements.length} avert.`).join('\n'));
