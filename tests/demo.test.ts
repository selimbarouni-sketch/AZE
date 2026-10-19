/** Vérifie que les résultats annoncés dans le guide de test (src/demo/scenarios.ts) sont exacts. */
import { describe, expect, it } from 'vitest';
import { buildDemoDb, DEMO_CSV, DEMO_KEYS } from '../src/demo/demoData';
import { contextFromDb } from '../src/domain/context';
import { distributeCandidates } from '../src/domain/distribution';
import { generateSurveillance, examinerBusy } from '../src/domain/surveillance';
import { runChecks } from '../src/domain/checks';
import { migrateDb, switchDataset } from '../src/domain/store';
import { oralCandidates, scheduleOrals, moveOralCandidate } from '../src/domain/orals';
import { autoMap, buildImportPlan, detectHeaderRow, parseCsv, Entity } from '../src/domain/imports';
import { parseKey } from '../src/domain/planningKeys';
import { DB } from '../src/types';

function prepare(db: DB) {
  const d = distributeCandidates(db.students, db.rooms, db.exams, db.distribution);
  const withDist = { ...db, distribution: d.distribution };
  const s = generateSurveillance(contextFromDb(withDist));
  return { db: { ...withDist, planning: s.planning }, dist: d, surv: s };
}
const sizes = (dist: Record<string, unknown[]>) => Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, v.length]));

describe('Jeu de test', () => {
  const start = migrateDb(buildDemoDb()).db;

  it('S01 – trois sessions en préparation, aucune migration nécessaire', () => {
    expect(Object.keys(start.datasets)).toEqual([DEMO_KEYS.dnb, DEMO_KEYS.bac, DEMO_KEYS.eaf]);
    expect(Object.values(start.datasets).every(d => d.session?.status === 'preparation')).toBe(true);
    expect(migrateDb(start).db).toBe(start);
  });

  it('S02/S03/S05 – DNB', () => {
    const { db, dist, surv } = prepare(start);
    expect(dist.unplaced).toEqual([]);
    expect(sizes(dist.distribution)).toEqual({ '101': 24, '102': 24, '103': 24, '104': 17, CDI: 7 });
    expect(dist.distribution.CDI.every(s => s.tt)).toBe(true);
    expect([surv.report.covered, surv.report.needs, surv.report.uncovered.length]).toEqual([28, 28, 0]);
    const keysOf = (name: string) => Object.entries(surv.planning).filter(([, v]) => v === name).map(([k]) => parseKey(k)!);
    expect(keysOf('LEROY Antoine').some(k => k.examIdx === 0)).toBe(false); // Français, 11/01 matin
    expect(keysOf('BENSALEM Karim')).toEqual([]);
    expect(keysOf('HADDAD Leïla')).toEqual([]);
    const fr = Object.entries(surv.planning).filter(([k]) => parseKey(k)!.examIdx === 0).map(([, v]) => v);
    ['ABIDI Nadia', 'BARKA Hichem', 'CHEBBI Sonia', 'DRIDI Walid'].forEach(n => expect(fr).not.toContain(n));
    const blocking = runChecks(contextFromDb(db), db.session).filter(g => g.severity === 'bloquant' && g.issues.length);
    expect(blocking.map(g => [g.id, g.issues.length])).toEqual([['documents', 2]]);
  });

  it('S07 – Bac : spécialités, philosophie en salle forcée, candidat en conflit', () => {
    const { db: dnbDone } = prepare(start);
    const bacDb = switchDataset(dnbDone, DEMO_KEYS.bac);
    const { db, dist, surv } = prepare(bacDb);
    expect(sizes(dist.distribution)).toEqual({ '101': 24, '102': 24, '103': 24, '104': 20, CDI: 4 });
    expect([surv.report.covered, surv.report.needs]).toEqual([45, 45]);
    expect(Object.keys(surv.planning).filter(k => parseKey(k)!.room === 'Salle polyvalente')).toHaveLength(4);
    const g = runChecks(contextFromDb(db), db.session).find(x => x.id === 'candidats-simultanes')!;
    expect(g.issues).toHaveLength(1);
    expect(g.issues[0]).toMatch(/Spécialité Mathématiques et Spécialité SES le 2027-02-08/);
    // Le DNB n'a pas bougé
    expect(Object.keys(db.datasets[DEMO_KEYS.dnb].planning)).toHaveLength(28);
  });

  it('S08/S09 – EAF : oraux', () => {
    const eafDb = prepare(switchDataset(start, DEMO_KEYS.eaf)).db;
    const ctx = contextFromDb(eafDb);
    const input = { exams: eafDb.exams, teachers: eafDb.teachers, busy: examinerBusy(ctx) };
    const r = scheduleOrals(oralCandidates(eafDb.students, eafDb.oralConfig!), eafDb.oralConfig!, input);
    expect([r.placed, r.unplaced.length, r.freeSlots]).toEqual([71, 0, 13]);
    const cls = (id?: string) => eafDb.students.find(s => s.id === id)?.classe;
    expect(r.juries[0].slots.some(s => cls(s.studentId) === '1G1')).toBe(false);
    const all = r.juries.flatMap(j => j.slots);
    expect(all.some(s => s.start < '13:30' && s.end > '12:00')).toBe(false);
    expect(all.map(s => s.start).sort()[0]).toBe('08:30');
    const g1 = eafDb.students.find(s => s.classe === '1G1')!;
    const refused = moveOralCandidate(r.juries, g1.id, 'demo-j1', 0, eafDb.students, eafDb.oralConfig!, input);
    expect(refused.reason).toMatch(/ABIDI Nadia enseigne dans la classe 1G1/);
    const free = r.juries[2].slots.findIndex(s => !s.studentId);
    expect(moveOralCandidate(r.juries, g1.id, 'demo-j3', free, eafDb.students, eafDb.oralConfig!, input).ok).toBe(true);
  });

  it('S10 – fichiers d\'import avec erreurs', () => {
    const plan = (entity: Entity, csv: string, existing: any[]) => {
      const rows = parseCsv(csv); const h = detectHeaderRow(entity, rows);
      return buildImportPlan(entity, rows.slice(h + 1), autoMap(entity, rows[h]), existing, start.exams, h + 2);
    };
    const e = plan('eleves', DEMO_CSV.eleves, start.students);
    expect(e.counts).toMatchObject({ nouveau: 2, doublon: 1, erreur: 2 });
    expect(e.rows.map(r => [r.line, r.status, r.errors[0] || ''])).toEqual([
      [2, 'nouveau', ''], [3, 'nouveau', ''], [4, 'doublon', 'Doublon de la ligne 3'], [5, 'erreur', 'Nom manquant'], [6, 'erreur', 'Classe manquant'],
    ]);
    expect(plan('eleves', DEMO_CSV.elevesPronote, start.students).rows.map(r => r.record.nom)).toEqual(['BEN AMOR', 'DE LA ROCHE']);
    const t = plan('enseignants', DEMO_CSV.enseignants, start.teachers);
    expect(t.counts).toMatchObject({ nouveau: 1, erreur: 1 });
    expect(t.rows[1].errors).toEqual(['Maximum de surveillances invalide : « x »', 'Date illisible : « lundi matin »']);
    const s = plan('salles', DEMO_CSV.salles, start.rooms);
    expect(s.counts).toMatchObject({ nouveau: 2, erreur: 1 });
  });
});
