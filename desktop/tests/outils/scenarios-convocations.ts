// Régénère Donnees/convocations-site.json avec le code du site (convocations, empreintes) :
//   npx tsx desktop/tests/outils/scenarios-convocations.ts desktop/tests/ExamenVH.Core.Tests/Donnees/surveillance-site.json desktop/tests/ExamenVH.Core.Tests/Donnees/convocations-site.json
// (depuis la racine du dépôt)
import { readFileSync, writeFileSync } from 'fs';
import { contextFromDb, teacherName } from '../../../src/domain/context';
import { generateSurveillance } from '../../../src/domain/surveillance';
import { shuffleArray } from '../../../src/lib/utils';
import { computeFingerprints, studentConvocation, teacherConvocation, hash } from '../../../src/domain/versions';

const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out: any[] = [];
src.scenarios.slice(0, 2).forEach((sc: any, i: number) => {
  const db = JSON.parse(JSON.stringify(sc.projet));
  const ctx0 = contextFromDb(db);
  db.planning = generateSurveillance(ctx0, sc.options).planning;
  db.datasets[db.uiState.activeDataset].planning = db.planning;
  const st = db.students as any[];
  const t = (k: number) => `${db.teachers[k].nom} ${db.teachers[k].prenom}`.trim();
  const d0 = db.exams[0]?.date || '2026-06-15';
  if (i === 0) {
    // Oraux par examen et ancien module : EAF, DNB, stage, jurys
    db.orals = {
      eaf: {
        dates: [d0], firstAccueil: '08:00', endTime: '17:30', accueilBefore: 5, prep: 30, passage: 20, interval: 30, pauses: [],
        juries: [{ id: 'j1', examiner: t(0), room: 'B12' }, { id: 'j2', examiner: t(1), room: '' }],
        passages: [{ studentId: st[0].id, juryId: 'j1', date: d0, passage: '09:00' }, { studentId: st[1].id, juryId: 'j1', date: d0, passage: '09:30' },
          { studentId: st[2].id, juryId: 'j2', date: '2026-06-20', passage: '14:10' }],
      },
      dnb: {
        creneaux: [{ start: '08:00', end: '08:15' }, { start: '08:15', end: '08:30' }],
        passages: [{ studentId: st[3].id, date: d0, creneau: 0, room: 'CDI' }, { studentId: st[3].id, date: d0, creneau: 5, room: 'CDI' }, { studentId: st[4].id, date: d0, creneau: 1, room: 'CDI' }],
        juries: { [`${d0}|0|CDI`]: [t(2), t(3)], [`${d0}|1|CDI`]: [t(2), 'Inconnu "X"'] },
      },
      stage: {
        candidates: [{ id: 'c1', nom: 'ALAOUI', prenom: 'Sara', classe: '3A', intitule: 'Pharmacie' }],
        passages: [{ candidateId: 'c1', date: d0, start: '10:00', end: '10:20', room: 'S1', jury: [t(4), t(5)] }],
      },
    };
    db.oralConfig = {
      type: 'Grand Oral', durationPrep: 20,
      juries: [{ name: 'Jury A', room: 'G1', teachers: [t(6).toLowerCase(), t(7)], slots: [{ studentId: st[5].id, date: d0, start: '13:00', end: '13:20' }, { studentId: st[6].id, date: d0, start: '13:20', end: '13:40' }, { studentId: '', date: '2026-06-21', start: '08:00', end: '08:20' }] },
        { name: 'Jury B', room: '', teachers: [t(6)], slots: [{ studentId: st[7].id, date: d0, start: '15:00', end: '15:20' }] }],
    };
    db.oralPlanning = { p1: { studentId: st[8].id, type: 'EAF', date: d0, time: '10:40', room: 'B3', jury: [t(0), t(1)] } };
    Object.assign(db.datasets[db.uiState.activeDataset], { orals: db.orals, oralConfig: db.oralConfig, oralPlanning: db.oralPlanning });
  }
  const ctx = contextFromDb(db);
  const eleves: Record<string, string> = {};
  ctx.students.forEach(s => { const l = studentConvocation(ctx, s); if (l.length) eleves[s.id] = JSON.stringify(l); });
  const enseignants: Record<string, string> = {};
  ctx.teachers.forEach(x => { const l = teacherConvocation(ctx, teacherName(x)); if (l.length) enseignants[teacherName(x)] = JSON.stringify(l); });
  out.push({ nom: sc.nom, projet: db, attendu: { eleves, enseignants, empreintes: computeFingerprints(ctx), hashes: ['', 'a', 'Épreuve « é »\n', '😀'].map(hash), melanges: ['2027-06-14_Français_101', 'x', 'Spécialité 1 – Mathématiques_TT'].map(g => shuffleArray(Array.from({ length: 40 }, (_, k) => k), g).join(',')) } });
});
writeFileSync(process.argv[3], JSON.stringify({ scenarios: out }, null, 1));
