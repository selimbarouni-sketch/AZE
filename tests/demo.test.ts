/** Vérifie que les résultats annoncés dans le guide de test (src/demo/scenarios.ts) sont exacts. */
import { describe, expect, it } from 'vitest';
import { buildDemoDb, DEMO_CSV, DEMO_KEYS } from '../src/demo/demoData';
import { contextFromDb } from '../src/domain/context';
import { distributeCandidates, othersOccupancy } from '../src/domain/distribution';
import { buildNeeds, generateSurveillance, examinerBusy } from '../src/domain/surveillance';
import { runChecks } from '../src/domain/checks';
import { migrateDb, switchDataset } from '../src/domain/store';
import { oralCandidates, scheduleOrals, moveOralCandidate } from '../src/domain/orals';
import { autoMap, buildImportPlan, detectHeaderRow, parseCsv, Entity } from '../src/domain/imports';
import { isAmenage, levelOf } from '../src/domain/enrollment';
import { parseKey } from '../src/domain/planningKeys';
import { DB } from '../src/types';

const distribute = (db: DB) => {
  const d = distributeCandidates(db.students, db.rooms, db.exams, db.distribution, {}, { papThreshold: db.config.papSeuilSalle }, othersOccupancy(contextFromDb(db).others));
  return { db: { ...db, distribution: d.distribution }, d };
};
const sizes = (dist: Record<string, unknown[]>) => Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, v.length]));
const blocking = (db: DB) => runChecks(contextFromDb(db), db.session).filter(g => g.severity === 'bloquant' && g.issues.length);

/** Parcours complet du guide : S03 → S04 → S05. */
function fullRun() {
  let db = migrateDb(buildDemoDb()).db;
  const first = distribute(db); db = first.db;
  db = switchDataset(db, DEMO_KEYS.rattrapage);
  const ratChecks = blocking(db);
  const rat = distribute(db); db = rat.db;
  db = switchDataset(db, DEMO_KEYS.mixte);
  const second = distribute(db); db = second.db;
  const surv = generateSurveillance(contextFromDb(db), { mode: 'reequilibrer' });
  db = { ...db, planning: surv.planning };
  return { db, first: first.d, rat: rat.d, ratChecks, second: second.d, surv };
}

describe('Jeu de test', () => {
  const start = migrateDb(buildDemoDb()).db;
  const run = fullRun();

  it('S01 – deux sessions, épreuves simultanées le lundi matin', () => {
    expect(Object.keys(start.datasets)).toEqual([DEMO_KEYS.mixte, DEMO_KEYS.rattrapage]);
    expect(start.students).toHaveLength(263);
    expect(start.exams).toHaveLength(12);
    expect(start.datasets[DEMO_KEYS.rattrapage].students).toHaveLength(3);
    expect(start.exams.filter(e => e.date === '2027-01-11' && e.time <= '08:30').map(e => e.category)).toEqual(['DNB', 'BAC', 'BAC', 'BAC', 'EAF']);
    expect(migrateDb(start).db).toBe(start);
  });

  it('S02 – salles par niveau et seuil des aménagements', () => {
    expect(run.first.levels.map(l => [l.niveau, l.candidats, l.amenages, l.salleSeparee])).toEqual([['3e', 96, 7, true], ['1re', 71, 2, false], ['Tle', 96, 5, true]]);
    expect(start.rooms.filter(r => !r.isSpecial).every(r => (r.nbSurv || start.config.nbSurv) === 2)).toBe(true);
  });

  it('S03 – premier essai : 14 Terminale non placés à cause de la salle 301 de l\'autre session', () => {
    expect([run.first.placedCount, run.first.unplaced.length]).toEqual([249, 14]);
    expect(run.first.unplaced.every(u => levelOf(u.student.classe) === 'Tle')).toBe(true);
    expect(run.first.unplaced[0].reason).toMatch(/301 \(Rattrapage DNB – janvier 2027, 3e\)/);
  });

  it('S04 – correction de l\'autre session puis répartition complète', () => {
    expect(run.ratChecks.find(g => g.id === 'salles-niveau')!.issues).toHaveLength(3);
    expect(sizes(run.rat.distribution)).toEqual({ '104': 3 });
    expect(run.second.unplaced).toEqual([]);
    expect(run.second.placedCount).toBe(263);
    const d = run.second.distribution;
    expect(d.CDI.length).toBe(7);
    expect(d.CDI.every(s => isAmenage(s) && levelOf(s.classe) === '3e')).toBe(true);
    expect(d['305'].every(s => isAmenage(s) && levelOf(s.classe) === 'Tle')).toBe(true);
    expect(d['305']).toHaveLength(5);
    const firstYear = Object.values(d).flat().filter(s => levelOf(s.classe) === '1re' && isAmenage(s));
    expect(firstYear).toHaveLength(2);
    Object.entries(d).forEach(([room, list]) => {
      expect(new Set(list.map(s => levelOf(s.classe))).size).toBe(1);
      expect(list.length).toBeLessThanOrEqual(start.rooms.find(r => r.nom === room)!.capacite);
    });
    const ids = blocking(run.db).map(g => g.id);
    expect(ids).not.toContain('capacite');
    expect(ids).not.toContain('niveaux');
    expect(ids).not.toContain('salles-niveau');
    expect(ids).not.toContain('affectation');
  });

  it('S05 – 2 surveillants par salle, toutes les règles, charge équilibrée', () => {
    const { surv, db } = run;
    expect([surv.report.covered, surv.report.needs, surv.report.uncovered.length]).toEqual([75, 75, 0]);
    const c = contextFromDb(db);
    const posts = buildNeeds(c, c).filter(n => !n.volant);
    const perRoom = new Map<string, number>();
    posts.forEach(n => perRoom.set(`${n.examIdx}|${n.room}`, (perRoom.get(`${n.examIdx}|${n.room}`) || 0) + 1));
    perRoom.forEach((n, k) => expect(n).toBe(k.endsWith('Salle polyvalente') ? 4 : 2));
    expect(posts.filter(n => n.room === '301' && n.date === '2027-01-11').map(n => n.examName)).toEqual(Array(2).fill('Bac – Spécialité Mathématiques / Bac – Spécialité SES / Bac – Spécialité HGGSP'));
    const loads = surv.report.perTeacher.filter(t => t.name !== 'HADDAD Leïla').map(t => t.minutes + t.volantMinutes);
    expect(Math.min(...loads)).toBeGreaterThanOrEqual(4 * 60);
    expect(Math.max(...loads)).toBeLessThanOrEqual(7 * 60);
    const keysOf = (name: string) => Object.entries(surv.planning).filter(([, v]) => v === name).map(([k]) => parseKey(k)!);
    const exams = db.exams;
    expect(keysOf('LEROY Antoine').some(k => exams[k.examIdx].date === '2027-01-11' && exams[k.examIdx].time < '12:00')).toBe(false);
    expect(keysOf('BENSALEM Karim').map(k => exams[k.examIdx].name)).toEqual(['Bac – Philosophie']);
    expect(keysOf('HADDAD Leïla')).toEqual([]);
    expect(keysOf('GARNIER Sophie').length).toBeLessThanOrEqual(3);
    const lettres = ['ABIDI Nadia', 'BARKA Hichem', 'CHEBBI Sonia', 'DRIDI Walid'];
    posts.filter(n => /Français/.test(n.examName)).forEach(n => expect(lettres).not.toContain(surv.planning[n.key]));
  });

  it('S07 – oraux EAF', () => {
    const ctx = contextFromDb(run.db);
    const input = { exams: run.db.exams, teachers: run.db.teachers, busy: examinerBusy(ctx) };
    const r = scheduleOrals(oralCandidates(run.db.students, run.db.oralConfig!), run.db.oralConfig!, input);
    expect([r.placed, r.unplaced.length, r.freeSlots]).toEqual([71, 0, 13]);
    const cls = (id?: string) => run.db.students.find(s => s.id === id)?.classe;
    expect(r.juries[0].slots.some(s => cls(s.studentId) === '1G1')).toBe(false);
    const all = r.juries.flatMap(j => j.slots);
    expect(all.some(s => s.start < '13:30' && s.end > '12:00')).toBe(false);
    expect(all.map(s => s.start).sort()[0]).toBe('08:30');
    const g1 = run.db.students.find(s => s.classe === '1G1')!;
    expect(moveOralCandidate(r.juries, g1.id, 'demo-j1', 0, run.db.students, run.db.oralConfig!, input).reason).toMatch(/ABIDI Nadia enseigne dans la classe 1G1/);
  });

  it('S08 – erreur de saisie de spécialité détectée puis corrigée', () => {
    const ids = blocking(run.db).map(g => [g.id, g.issues.length]);
    expect(ids).toEqual([['candidats-simultanes', 1], ['documents', 2]]);
    expect(blocking(run.db)[0].issues[0]).toBe('BOUAZIZ Nathan : Bac – Spécialité Mathématiques et Bac – Spécialité SES le 2027-01-11 se chevauchent');
    const fixed = { ...run.db, students: run.db.students.map(s => (s.nom === 'BOUAZIZ' && s.prenom === 'Nathan' && s.classe === 'TG3' ? { ...s, specialty2: 'PC' } : s)) };
    expect(blocking(fixed).map(g => g.id)).toEqual(['documents']);
  });

  it('S11 – fichiers d\'import avec erreurs', () => {
    const plan = (entity: Entity, csv: string, existing: any[]) => {
      const rows = parseCsv(csv); const h = detectHeaderRow(entity, rows);
      return buildImportPlan(entity, rows.slice(h + 1), autoMap(entity, rows[h]), existing, start.exams, h + 2);
    };
    const e = plan('eleves', DEMO_CSV.eleves, start.students);
    expect(e.rows.map(r => [r.line, r.status, r.errors[0] || ''])).toEqual([
      [2, 'nouveau', ''], [3, 'nouveau', ''], [4, 'doublon', 'Doublon de la ligne 3'], [5, 'erreur', 'Nom manquant'], [6, 'erreur', 'Classe manquant'],
    ]);
    expect(plan('enseignants', DEMO_CSV.enseignants, start.teachers).counts).toMatchObject({ nouveau: 1, erreur: 1 });
    expect(plan('salles', DEMO_CSV.salles, start.rooms).counts).toMatchObject({ nouveau: 2, erreur: 1 });
  });
});
