// Régénère Donnees/controles-site.json avec le code du site (src/domain/checks.ts : runChecks, canPublish, countIssues) :
//   npx tsx desktop/tests/outils/scenarios-controles.ts desktop/tests/ExamenVH.Core.Tests/Donnees/convocations-site.json desktop/tests/ExamenVH.Core.Tests/Donnees/controles-site.json
// (depuis la racine du dépôt)
import { readFileSync, writeFileSync } from 'fs';
import { contextFromDb, teacherName } from '../../../src/domain/context';
import { canPublish, countIssues, runChecks } from '../../../src/domain/checks';
import { computeFingerprints, diffDatasets } from '../../../src/domain/versions';
import { pickDataset } from '../../../src/domain/store';

const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out: any[] = [];
const diffs: any[] = [];
const clone = (x: any) => JSON.parse(JSON.stringify(x));

function sync(db: any) {
  const ds = db.datasets[db.uiState.activeDataset];
  Object.assign(ds, { students: db.students, exams: db.exams, distribution: db.distribution, planning: db.planning, session: db.session, orals: db.orals });
}

function resultat(nom: string, db: any) {
  const ctx = contextFromDb(db);
  const groups = runChecks(ctx, db.session);
  out.push({
    nom, projet: db,
    attendu: {
      groupes: groups.map(g => ({ id: g.id, libelle: g.label, gravite: g.severity, problemes: g.issues, derogation: g.derogation?.justification ?? null })),
      publiable: canPublish(groups), comptes: countIssues(groups),
    },
  });
}

src.scenarios.forEach((sc: any, i: number) => {
  // 1. Projet tel quel
  resultat(`${sc.nom} – brut`, clone(sc.projet));

  // 2. Anomalies de toutes sortes
  const db = clone(sc.projet);
  const ctx0 = contextFromDb(db);
  const fp = computeFingerprints(ctx0);
  const st = db.students as any[];
  db.exams[0].time = '';
  db.exams.push({ ...clone(db.exams[1]), id: 'xz', name: 'Épreuve TT courte', durStd: 60, durTT: 30 });
  if (db.exams[2]) db.exams[2].specialtySlot = 1;
  const rooms = Object.keys(db.distribution);
  const moved = db.distribution[rooms[0]].pop();
  db.distribution.FANTOME = [moved];
  st[5 + i].tt = true;
  st[6 + i].pap = true;
  // Copies des élèves dans la répartition tenues à jour (le site garde sinon d'anciennes copies)
  Object.values(db.distribution).forEach((l: any) => l.forEach((x: any) => { const s = st.find(y => y.id === x.id); if (s) Object.assign(x, { tt: s.tt, pap: s.pap }); }));
  const keys = Object.keys(db.planning);
  const byExam = new Map<string, string[]>();
  keys.forEach(k => { const e = k.split('_')[0]; if (!byExam.has(e)) byExam.set(e, []); byExam.get(e)!.push(k); });
  const t0 = teacherName(db.teachers[0]);
  const same = [...byExam.values()].find(l => l.length >= 2)!;
  db.planning[same[0]] = t0;
  db.planning[same[1]] = t0;
  db.planning[keys[keys.length - 1]] = 'INCONNU Personne';
  delete db.planning[keys[3]];
  db.config.minBreakBetweenSurv = 600;
  db.config.minSurvParSalle = 3;
  db.config.papSeuilSalle = 1;
  db.teachers[0].maxSurveillances = 1;
  db.teachers[1].availability = 'afternoon';
  db.teachers[2].unavailabilitySlots = [{ date: db.exams[1].date, start: '00:00', end: '23:59', motif: 'Formation' }];
  db.teachers[3].weeklyUnavailability = [{ weekday: 1, start: '08:00', end: '12:00', label: 'Cours' }];
  st.filter(s => /^T/i.test(s.classe)).slice(0, 2).forEach(s => { delete s.specialty1; });
  db.session = {
    ...(db.session || {}),
    derogations: [
      { checkId: 'horaires', justification: 'Épreuve orale sans horaire fixe', by: 'Direction', at: '2027-01-04T08:00:00.000Z' },
      { checkId: 'volants', justification: 'Aucun volant cette année', by: 'Direction', at: '2027-01-04T08:00:00.000Z' },
      { checkId: 'affectation', justification: 'Corrigé le jour même', by: 'Direction', at: '2027-01-04T08:00:00.000Z' },
    ],
    documentsGeneratedAt: { 'convocations-eleves': '2027-01-03T08:00:00.000Z' },
    generatedFingerprints: fp,
  };
  if (db.orals?.eaf) db.orals.eaf.prep = 25;
  db.exams[1].durStd = 75;
  db.exams[1].forcedRoom = 'B12';
  db.exams.splice(3, 1);
  const [retire] = st.splice(9, 1);
  Object.keys(db.distribution).forEach(r => { db.distribution[r] = db.distribution[r].filter((x: any) => x.id !== retire.id); });
  st.push({ id: 'nouveau', nom: 'NOUVEAU', prenom: 'Élève', classe: '3A', tt: false, grades: {} });
  sync(db);
  resultat(`${sc.nom} – anomalies`, db);
  const A = pickDataset(sc.projet), B = pickDataset(db);
  diffs.push({ nom: sc.nom, a: A, b: B, attendu: diffDatasets(A as any, B as any).map(c => ({ type: c.kind, majeur: c.major, libelle: c.label })) });

  // 3. Dérogation sur tous les groupes bloquants : publication possible
  const db3 = clone(db);
  const groups = runChecks(contextFromDb(db3), db3.session);
  db3.session.derogations = groups.filter(g => g.severity === 'bloquant' && g.issues.length)
    .map(g => ({ checkId: g.id, justification: `Dérogation ${g.id} motivée`, by: 'Direction', at: '2027-01-05T08:00:00.000Z' }));
  db3.session.documentsGeneratedAt = { 'convocations-eleves': 'x', 'convocations-surveillants': 'y' };
  sync(db3);
  resultat(`${sc.nom} – dérogations`, db3);
});
writeFileSync(process.argv[3], JSON.stringify({ scenarios: out, comparaisons: diffs }, null, 1));
