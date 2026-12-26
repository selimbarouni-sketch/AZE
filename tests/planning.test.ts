import { describe, expect, it } from 'vitest';
import { classOf, config, ctx, DNB_EXAMS, exam, room, student, teacher, teachers } from './fixtures';
import { distributeCandidates, sessionOccupancy } from '../src/domain/distribution';
import { buildNeeds, generateSurveillance } from '../src/domain/surveillance';
import { runChecks, canPublish } from '../src/domain/checks';
import { candidateWindows, takesExam } from '../src/domain/enrollment';
import { computeFingerprints, obsoleteConvocations, diffDatasets } from '../src/domain/versions';
import { parseKey, roomKey } from '../src/domain/planningKeys';
import { getLevelRank } from '../src/lib/utils';
import { Student } from '../src/types';

const group = (groups: ReturnType<typeof runChecks>, id: string) => groups.find(g => g.id === id)!;

function dnbSession() {
  const students = [...classOf('3A', 26, 2), ...classOf('3B', 25, 1), ...classOf('3C', 24, 2)];
  const rooms = [room('101', 24), room('102', 24), room('103', 24), room('104', 24), room('CDI', 8, { isTT: true })];
  const exams = DNB_EXAMS;
  const dist = distributeCandidates(students, rooms, exams, {});
  return { students, rooms, exams, dist };
}


describe('Effectif de surveillance par salle', () => {
  it('signale quatre postes dans une salle sans bloquer les autres contrôles', () => {
    const candidates = classOf('3A', 12);
    const examHG = exam('Histoire-Géographie-EMC', '2027-01-11', '08:30', 120, 'DNB');
    const salle105 = room('105', 30, { nbSurv: 4 });
    const distribution = { '105': candidates };
    const c = ctx({
      students: candidates,
      rooms: [salle105],
      exams: [examHG],
      distribution,
      teachers: teachers(4),
      config: config({ nbSurv: 2, maxSurvParSalle: 2 }),
    });
    const needs = buildNeeds(c, c);
    expect(needs.filter(n => n.room === '105' && !n.volant)).toHaveLength(4);
    const checks = runChecks(c);
    expect(group(checks, 'surveillants-max').severity).toBe('avertissement');
    expect(group(checks, 'surveillants-max').issues).toEqual([
      'Histoire-Géographie-EMC – salle 105 : 4 postes de surveillance configurés (seuil d\'alerte : 2)',
    ]);
  });
});

describe('Niveau de classe', () => {
  it('lit le niveau en tête du nom de classe (1G3 est une 1ère, TG3 une Terminale)', () => {
    expect(getLevelRank('1G3')).toBe(20);
    expect(getLevelRank('TG3')).toBe(30);
    expect(getLevelRank('Tle 2')).toBe(30);
    expect(getLevelRank('3e B')).toBe(10);
    expect(getLevelRank('2nde 3')).toBe(15);
  });
});

describe('Scénario 1 – DNB blanc, plusieurs classes de 3e et plusieurs salles', () => {
  it('place tous les candidats en respectant capacité et tiers-temps', () => {
    const { students, rooms, exams, dist } = dnbSession();
    expect(dist.unplaced).toEqual([]);
    expect(dist.placedCount).toBe(students.length);
    const tt = dist.distribution['CDI'];
    expect(tt.every(s => s.tt)).toBe(true);
    expect(tt.length).toBe(5);
    Object.entries(dist.distribution).forEach(([r, list]) => {
      expect(list.length).toBeLessThanOrEqual(rooms.find(x => x.nom === r)!.capacite);
    });
    const checks = runChecks(ctx({ students, rooms, exams, distribution: dist.distribution }));
    expect(group(checks, 'affectation').issues).toEqual([]);
    expect(group(checks, 'capacite').issues).toEqual([]);
    expect(group(checks, 'amenagements').issues).toEqual([]);
  });

  it('génère des surveillances complètes, sans double affectation, équilibrées', () => {
    const { students, rooms, exams, dist } = dnbSession();
    const c = ctx({ students, rooms, exams, distribution: dist.distribution, teachers: teachers(12), config: config({ nbVolants: 1 }) });
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    expect(res.report.coverage).toBe(1);
    expect(res.report.uncovered).toEqual([]);
    const checks = runChecks({ ...c, planning: res.planning });
    expect(group(checks, 'couverture').issues).toEqual([]);
    expect(group(checks, 'enseignants-simultanes').issues).toEqual([]);
    // Équité : écart de charge limité à la durée d'une épreuve
    expect(res.report.maxMinutes - res.report.minMinutes).toBeLessThanOrEqual(240);
    // Chaque surveillance est comptabilisée individuellement
    const total = res.report.perTeacher.reduce((a, t) => a + t.count, 0);
    expect(total).toBe(buildNeeds(c, c).filter(n => !n.volant).length);
  });

  it('le TT dure plus longtemps et les surveillants de la salle TT couvrent toute la durée', () => {
    const { students, rooms, exams, dist } = dnbSession();
    const c = ctx({ students, rooms, exams, distribution: dist.distribution });
    const needs = buildNeeds(c, c).filter(n => n.examName === 'Mathématiques');
    const tt = needs.find(n => n.room === 'CDI')!;
    const std = needs.find(n => n.room === '101')!;
    expect(tt.type).toBe('tt');
    expect(tt.end - tt.start).toBe(160);
    expect(std.end - std.start).toBe(120);
  });
});

describe('Scénario 2 – Bac blanc avec spécialités différentes', () => {
  const tle = [
    ...classOf('TG1', 10, 0, i => ({ specialty1: i < 6 ? 'MATHS' : 'SES', specialty2: 'PC' })),
    ...classOf('TG2', 10, 0, i => ({ specialty1: 'SES', specialty2: i < 5 ? 'HGGSP' : 'SVT' })),
  ];
  const exams = [
    exam('Spécialité Mathématiques', '2026-05-11', '08:00', 240, 'BAC', { specialty: 'MATHS' }),
    exam('Spécialité SES', '2026-05-11', '08:00', 240, 'BAC', { specialty: 'SES' }),
    exam('Spécialité PC', '2026-05-12', '08:00', 210, 'BAC', { specialty: 'PC' }),
    exam('Philosophie', '2026-05-13', '08:00', 240, 'BAC'),
  ];

  it("respecte les inscriptions individuelles : chacun ne passe que ses épreuves", () => {
    const s = tle[0]; // MATHS + PC
    expect(exams.filter(e => takesExam(s, e)).map(e => e.name)).toEqual(['Spécialité Mathématiques', 'Spécialité PC', 'Philosophie']);
    const ses = tle[15]; // SES + SVT
    expect(exams.filter(e => takesExam(ses, e)).map(e => e.name)).toEqual(['Spécialité SES', 'Philosophie']);
  });

  it('ne crée de besoins de surveillance que pour les salles réellement occupées', () => {
    const rooms = [room('201', 30), room('202', 30)];
    const dist = distributeCandidates(tle, rooms, exams, {});
    expect(dist.unplaced).toEqual([]);
    const c = ctx({ students: tle, rooms, exams, distribution: dist.distribution });
    const needs = buildNeeds(c, c);
    const pcRooms = new Set(needs.filter(n => n.examName === 'Spécialité PC').map(n => n.room));
    const roomsWithPC = new Set(Object.entries(dist.distribution).filter(([, l]) => l.some(s => s.specialty2 === 'PC')).map(([r]) => r));
    expect(pcRooms).toEqual(roomsWithPC);
  });

  it('les inscriptions explicites et les dispenses priment sur les règles automatiques', () => {
    const s = student('TG1', { specialty1: 'MATHS', dispenses: [exams[3].id!] });
    expect(takesExam(s, exams[3])).toBe(false);
    const e = student('TG1', { epreuves: [exams[2].id!] });
    expect(exams.filter(x => takesExam(e, x)).map(x => x.name)).toEqual(['Spécialité PC']);
  });
});

describe('Scénario 3 – Plusieurs épreuves simultanées', () => {
  it('compte l\'occupation réelle de chaque salle au créneau près', () => {
    const third = classOf('3A', 20);
    const tle = classOf('TG1', 20);
    const exams = [exam('Maths DNB', '2026-05-11', '08:00', 120, 'DNB'), exam('Philosophie', '2026-05-11', '08:00', 240, 'BAC')];
    const rooms = [room('A', 30), room('B', 30)];
    // Répartition manuelle volontairement fautive : 40 candidats simultanés dans A
    const distribution = { A: [...third, ...tle] };
    const checks = runChecks(ctx({ students: [...third, ...tle], rooms, exams, distribution }));
    expect(group(checks, 'capacite').issues).toHaveLength(1);
    expect(group(checks, 'capacite').issues[0]).toMatch(/A le 2026-05-11 à 08h00 : 40 candidats pour 30 places/);
    // Le moteur sépare les niveaux et respecte la capacité
    const res = distributeCandidates([...third, ...tle], rooms, exams, {});
    expect(res.unplaced).toEqual([]);
    expect(res.distribution.A.every(s => s.classe === res.distribution.A[0].classe)).toBe(true);
  });

  it('deux groupes jamais simultanés peuvent partager une salle', () => {
    const third = classOf('3A', 20);
    const tle = classOf('TG1', 20);
    const exams = [exam('Maths DNB', '2026-05-11', '08:00', 120, 'DNB'), exam('Philosophie', '2026-05-12', '08:00', 240, 'BAC')];
    const checks = runChecks(ctx({ students: [...third, ...tle], rooms: [room('A', 20)], exams, distribution: { A: [...third, ...tle] } }));
    expect(group(checks, 'capacite').issues).toEqual([]);
  });
});

describe('Scénario 5 – Enseignant indisponible sur un créneau', () => {
  it('n\'est jamais affecté pendant son indisponibilité et le contrôle signale une affectation manuelle', () => {
    const students = classOf('3A', 10);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB'), exam('Sciences', '2026-05-11', '14:00', 60, 'DNB')];
    const rooms = [room('A', 30)];
    const absent = teacher('ABSENT', 'EPS', { unavailabilitySlots: [{ date: '2026-05-11', start: '07:00', end: '12:00', motif: 'Formation' }] });
    const c = ctx({ students, exams, rooms, distribution: { A: students }, teachers: [absent] });
    const res = generateSurveillance(c);
    expect(res.planning[roomKey(0, 'A', 'std', 0, 0)]).toBeUndefined();
    expect(res.planning[roomKey(1, 'A', 'std', 0, 0)]).toBe('ABSENT P');
    const unc = res.report.uncovered.find(u => u.need.examIdx === 0)!;
    expect(Object.keys(unc.reasons)[0]).toMatch(/Indisponible \(Formation\)/);
    const checks = runChecks({ ...c, planning: { [roomKey(0, 'A', 'std', 0, 0)]: 'ABSENT P' } });
    expect(group(checks, 'disponibilites').issues[0]).toMatch(/ABSENT P/);
    expect(canPublish(checks)).toBe(false);
  });
});

describe('Scénario 6 – Enseignant déjà affecté à une autre salle', () => {
  it('le moteur ne le place pas deux fois et le contrôle détecte une double affectation manuelle', () => {
    const a = classOf('3A', 20), b = classOf('3B', 20);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')];
    const c = ctx({ students: [...a, ...b], exams, rooms: [room('A', 20), room('B', 20)], distribution: { A: a, B: b }, teachers: [teacher('SEUL', 'EPS')] });
    const res = generateSurveillance(c);
    expect(Object.values(res.planning)).toEqual(['SEUL P']);
    expect(res.report.uncovered).toHaveLength(1);
    const manual = { [roomKey(0, 'A', 'std', 0, 0)]: 'SEUL P', [roomKey(0, 'B', 'std', 0, 0)]: 'SEUL P' };
    expect(group(runChecks({ ...c, planning: manual }), 'enseignants-simultanes').issues).toHaveLength(1);
  });

  it('tient compte des surveillances des autres sessions', () => {
    const s = classOf('3A', 10);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')];
    const other = { name: 'BAC Blanc', students: classOf('TG1', 5), exams: [exam('Philo', '2026-05-11', '09:00', 240, 'BAC')], distribution: {}, planning: {}, planningLocks: {} };
    other.distribution = { Z: other.students };
    other.planning = { [roomKey(0, 'Z', 'std', 0, 0)]: 'PRIS P' };
    const c = ctx({ students: s, exams, rooms: [room('A', 20), room('Z', 20)], distribution: { A: s }, teachers: [teacher('PRIS', 'EPS'), teacher('LIBRE', 'EPS')], others: [other] });
    expect(generateSurveillance(c).planning[roomKey(0, 'A', 'std', 0, 0)]).toBe('LIBRE P');
  });
});

describe('Scénario 7 – Salle dont la capacité est dépassée', () => {
  it('ne dépasse jamais la capacité : explique le conflit et propose des solutions', () => {
    const students = classOf('3A', 30);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')];
    const res = distributeCandidates(students, [room('A', 24), room('TT', 10, { isTT: true })], exams, {});
    expect(res.placedCount).toBe(24);
    expect(res.unplaced).toHaveLength(6);
    expect(res.unplaced[0].reason).toMatch(/Capacité insuffisante/);
    expect(res.unplaced[0].suggestions.join(' ')).toMatch(/Ajouter une salle/);
    // Option explicite : utiliser la salle aménagée
    const res2 = distributeCandidates(students, [room('A', 24), room('TT', 10, { isTT: true })], exams, {}, {}, { allowStdInTTRooms: true });
    expect(res2.unplaced).toEqual([]);
  });
});

describe('Niveaux, salles choisies et élèves à aménagements', () => {
  const exams = [exam('Français DNB', '2027-01-11', '08:30', 180, 'DNB'), exam('Spé maths', '2027-01-11', '08:00', 240, 'BAC'), exam('Français écrit', '2027-01-11', '08:00', 240, 'EAF')];

  it('chaque niveau va dans les salles choisies pour lui, sans jamais mélanger', () => {
    const s = [...classOf('3A', 20), ...classOf('1G1', 20), ...classOf('TG1', 20)];
    const rooms = [room('101', 24, { niveaux: ['3e'] }), room('201', 24, { niveaux: ['1re'] }), room('301', 24, { niveaux: ['Tle'] }), room('999', 60)];
    const res = distributeCandidates(s, rooms, exams, {});
    expect(res.unplaced).toEqual([]);
    expect(res.distribution['101'].every(x => x.classe === '3A')).toBe(true);
    expect(res.distribution['201'].every(x => x.classe === '1G1')).toBe(true);
    expect(res.distribution['301'].every(x => x.classe === 'TG1')).toBe(true);
    expect(res.distribution['999']).toBeUndefined(); // salle non choisie pour un niveau
  });

  it('niveau sans salle choisie : explication claire', () => {
    const res = distributeCandidates(classOf('TG1', 5), [room('101', 24, { niveaux: ['3e'] })], exams, {});
    expect(res.unplaced[0].reason).toMatch(/Aucune salle n'est choisie pour le niveau Terminale/);
  });

  it('à partir du seuil, les élèves à aménagements d\'un niveau sont dans une salle séparée', () => {
    const s = classOf('3A', 24, 0, i => (i < 4 ? { labels: ['PAP'] } : {}));
    const rooms = [room('101', 30, { niveaux: ['3e'] }), room('CDI', 10, { niveaux: ['3e'], isAmen: true })];
    const res = distributeCandidates(s, rooms, exams, {}, {}, { papThreshold: 4 });
    expect(res.distribution.CDI.map(x => x.labels)).toEqual([['PAP'], ['PAP'], ['PAP'], ['PAP']]);
    expect(res.distribution['101']).toHaveLength(20);
    expect(res.levels[0]).toMatchObject({ niveau: '3e', amenages: 4, salleSeparee: true });
  });

  it('sous le seuil, ils restent avec leur classe ; sans salle disponible au-dessus du seuil, c\'est signalé', () => {
    const few = classOf('1G1', 20, 2);
    const r1 = distributeCandidates(few, [room('201', 30, { niveaux: ['1re'] })], exams, {}, {}, { papThreshold: 4 });
    expect(r1.distribution['201']).toHaveLength(20);
    expect(r1.warnings).toEqual([]);
    const many = classOf('1G1', 20, 5);
    const r2 = distributeCandidates(many, [room('201', 30, { niveaux: ['1re'] })], exams, {}, {}, { papThreshold: 4 });
    expect(r2.unplaced).toEqual([]);
    expect(r2.warnings).toHaveLength(5);
  });

  it('sessions simultanées : une salle occupée par un autre niveau dans une autre session est évitée', () => {
    const tle = classOf('TG1', 10);
    const other = sessionOccupancy(tle, [exams[1]], { '101': tle }, 'Bac blanc');
    const s = classOf('3A', 10);
    const res = distributeCandidates(s, [room('101', 30), room('102', 30)], exams, {}, {}, {}, other);
    expect(Object.keys(res.distribution)).toEqual(['102']);
    const only = distributeCandidates(s, [room('101', 30)], exams, {}, {}, {}, other);
    expect(only.unplaced[0].reason).toMatch(/occupées par un autre niveau.*Bac blanc/);
  });
});

describe('Scénario 8 – Candidat inscrit à deux épreuves incompatibles', () => {
  it('est signalé comme conflit bloquant', () => {
    const exams = [exam('Spé A', '2026-05-11', '08:00', 240, 'BAC'), exam('Spé B', '2026-05-11', '10:00', 120, 'BAC')];
    const s = student('TG1', { epreuves: [exams[0].id!, exams[1].id!] });
    const checks = runChecks(ctx({ students: [s], exams, rooms: [room('A', 10)], distribution: { A: [s] } }));
    expect(group(checks, 'candidats-simultanes').issues[0]).toMatch(/Spé A et Spé B le 2026-05-11 se chevauchent/);
    expect(canPublish(checks)).toBe(false);
  });
});

describe('Scénario 9 – Changement d\'horaire après génération des convocations', () => {
  it('identifie exactement les convocations devenues obsolètes', () => {
    const a = classOf('3A', 5), t = classOf('TG1', 5);
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB'), exam('Philo', '2026-05-12', '08:00', 240, 'BAC')];
    const base = ctx({ students: [...a, ...t], exams, rooms: [room('A', 20)], distribution: { A: [...a, ...t] }, teachers: [teacher('X', 'EPS')], planning: { [roomKey(0, 'A', 'std', 0, 0)]: 'X P' } });
    const before = computeFingerprints(base);
    const moved = [{ ...exams[0], time: '09:00' }, exams[1]];
    const after = computeFingerprints({ ...base, exams: moved });
    const obs = obsoleteConvocations(before, after);
    expect(obs.students.sort()).toEqual(a.map(s => s.id).sort());
    expect(obs.teachers).toEqual(['X P']);
    const changes = diffDatasets({ ...base, corrections: { settings: {}, lots: {} }, locked: {} } as any, { ...base, exams: moved, corrections: { settings: {}, lots: {} }, locked: {} } as any);
    expect(changes).toEqual([{ kind: 'epreuve', major: true, label: 'Maths – heure : 08:00 → 09:00' }]);
    // Le contrôle avant publication bloque tant que les convocations ne sont pas régénérées
    const checks = runChecks({ ...base, exams: moved }, {
      label: '', year: '2026', examType: 'MIXTE', status: 'valide',
      documentsGeneratedAt: { 'convocations-eleves': 'x', 'convocations-surveillants': 'x' }, generatedFingerprints: before,
    });
    expect(group(checks, 'documents').issues).toEqual([
      '5 convocation(s) candidat à (re)générer : contenu modifié ou jamais généré',
      '1 convocation(s) surveillant à (re)générer : contenu modifié ou jamais généré',
    ]);
  });
});

describe('Scénario 10 – Affectation manuelle verrouillée', () => {
  it('« Rééquilibrer » conserve les affectations verrouillées, même déséquilibrées', () => {
    const s = classOf('3A', 10);
    const exams = [0, 1, 2, 3].map(i => exam(`E${i}`, '2026-05-11', `${8 + i * 2}:00`.padStart(5, '0'), 90, 'DNB'));
    const locked: Record<string, boolean> = {};
    const planning: Record<string, string> = {};
    exams.forEach((_, i) => { const k = roomKey(i, 'A', 'std', 0, 0); planning[k] = 'CHARGE P'; if (i < 3) locked[k] = true; });
    const c = ctx({ students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('CHARGE', 'EPS'), teacher('LIBRE', 'EPS')], planning, planningLocks: locked });
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    [0, 1, 2].forEach(i => expect(res.planning[roomKey(i, 'A', 'std', 0, 0)]).toBe('CHARGE P'));
    expect(res.planning[roomKey(3, 'A', 'std', 0, 0)]).toBe('LIBRE P');
    expect(res.changes).toEqual([{ key: roomKey(3, 'A', 'std', 0, 0), before: 'CHARGE P', after: 'LIBRE P' }]);
  });

  it('« Compléter » ne modifie aucune affectation existante', () => {
    const s = classOf('3A', 10);
    const exams = [exam('E0', '2026-05-11', '08:00', 90, 'DNB'), exam('E1', '2026-05-11', '10:00', 90, 'DNB')];
    const planning = { [roomKey(0, 'A', 'std', 0, 0)]: 'A P', [roomKey(1, 'A', 'std', 0, 0)]: 'A P' };
    const c = ctx({ students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('A', 'EPS'), teacher('B', 'EPS')], planning });
    expect(generateSurveillance(c, { mode: 'completer' }).changes).toEqual([]);
  });
});

describe('Règles d\'établissement', () => {
  it('pas de surveillance dans sa discipline ni de professeur de lettres au français du DNB', () => {
    const s = classOf('3A', 10);
    const exams = [exam('Mathématiques', '2026-05-11', '08:00', 120, 'DNB'), exam('Français', '2026-05-12', '08:00', 180, 'DNB')];
    const c = ctx({ students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('MATH', 'Mathématiques'), teacher('LET', 'Lettres modernes')] });
    const res = generateSurveillance(c);
    expect(res.planning[roomKey(0, 'A', 'std', 0, 0)]).toBe('LET P');
    expect(res.planning[roomKey(1, 'A', 'std', 0, 0)]).toBe('MATH P');
  });

  it('respecte le maximum de surveillances et la pause minimale', () => {
    const s = classOf('3A', 10);
    const exams = [exam('E0', '2026-05-11', '08:00', 60, 'DNB'), exam('E1', '2026-05-11', '09:10', 60, 'DNB'), exam('E2', '2026-05-11', '14:00', 60, 'DNB')];
    const c = ctx({ students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('UN', 'EPS', { maxSurveillances: 2 })], config: config({ minBreakBetweenSurv: 30, nbVolants: 0 }) });
    const res = generateSurveillance(c);
    expect(res.report.perTeacher[0].count).toBe(2);
    expect(res.planning[roomKey(1, 'A', 'std', 0, 0)]).toBeUndefined(); // 10 min de pause seulement
    expect(Object.keys(res.report.uncovered[0].reasons)[0]).toMatch(/Pause inférieure à 30 min/);
  });

  it('l\'enseignant accompagnateur d\'un candidat n\'est pas affecté pendant ses épreuves', () => {
    const s = [student('3A', { profRepetiteur: 'ACC P' }), ...classOf('3A', 5)];
    const exams = [exam('Maths', '2026-05-11', '08:00', 120, 'DNB')];
    const c = ctx({ students: s, exams, rooms: [room('A', 20)], distribution: { A: s }, teachers: [teacher('ACC', 'EPS'), teacher('AUTRE', 'EPS')] });
    expect(generateSurveillance(c).planning[roomKey(0, 'A', 'std', 0, 0)]).toBe('AUTRE P');
  });

  it('épreuve à salle forcée : tous les candidats dans la salle forcée', () => {
    const s = classOf('TG1', 30);
    const philo = exam('Philosophie', '2026-05-13', '08:00', 240, 'BAC', { forcedRoom: 'Polyvalente' });
    const c = ctx({ students: s, exams: [philo], rooms: [room('A', 30), room('Polyvalente', 100, { isSpecial: true, nbSurv: 3 })], distribution: { A: s } });
    const needs = buildNeeds(c, c);
    expect(needs.map(n => n.room)).toEqual(['Polyvalente', 'Polyvalente', 'Polyvalente']);
  });
});

describe('Clés de planning', () => {
  it('gère les noms de salle contenant « _ » et l\'ancien format des volants', () => {
    expect(parseKey('3_Salle_B_tt_1_0')).toMatchObject({ examIdx: 3, room: 'Salle_B', type: 'tt', slotIdx: 1, post: 0 });
    expect(parseKey('2_VOLANT_0_1')).toMatchObject({ examIdx: 2, volant: true, slotIdx: 0, post: 1 });
  });
});

describe('Grande session (performance)', () => {
  it('600 candidats, 25 salles, 70 enseignants, 8 épreuves en moins de 3 s', () => {
    const students: Student[] = [];
    ['3A', '3B', '3C', '3D', '3E', '3F', '3G', '3H'].forEach(c => students.push(...classOf(c, 28, 2)));
    ['TG1', 'TG2', 'TG3', 'TG4', 'TG5', 'TG6', 'TG7', 'TG8', 'TG9', 'TG10', 'TG11', 'TG12'].forEach(c => students.push(...classOf(c, 30, 1, i => ({ specialty1: ['MATHS', 'SES', 'HGGSP'][i % 3], specialty2: ['PC', 'SVT'][i % 2] }))));
    const exams = [
      ...DNB_EXAMS,
      exam('Spé MATHS', '2026-05-11', '08:00', 240, 'BAC', { specialty: 'MATHS' }),
      exam('Spé SES', '2026-05-11', '08:00', 240, 'BAC', { specialty: 'SES' }),
      exam('Spé HGGSP', '2026-05-11', '08:00', 240, 'BAC', { specialty: 'HGGSP' }),
      exam('Philosophie', '2026-05-13', '08:00', 240, 'BAC'),
    ];
    const rooms = [...Array.from({ length: 22 }, (_, i) => room(`R${100 + i}`, 30)), room('TT1', 12, { isTT: true }), room('TT2', 12, { isTT: true }), room('TT3', 12, { isTT: true })];
    const t0 = Date.now();
    const dist = distributeCandidates(students, rooms, exams, {});
    const c = ctx({ students, rooms, exams, distribution: dist.distribution, teachers: teachers(70), config: config({ nbVolants: 2 }) });
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    const checks = runChecks({ ...c, planning: res.planning });
    const elapsed = Date.now() - t0;
    expect(dist.unplaced).toEqual([]);
    expect(res.report.coverage).toBe(1);
    expect(group(checks, 'capacite').issues).toEqual([]);
    expect(group(checks, 'enseignants-simultanes').issues).toEqual([]);
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('Fenêtres candidats', () => {
  it('applique la durée propre à la spécialité choisie (règle des convocations)', () => {
    const e = exam('Spécialité 1', '2026-05-11', '08:00', 210, 'BAC');
    const s = student('TG1', { specialtyChoice: { 'Spécialité 1': 'Mathématiques' } });
    expect(candidateWindows(s, e)[0].end - candidateWindows(s, e)[0].start).toBe(240);
    const tt = student('TG1', { tt: true, specialtyChoice: { 'Spécialité 1': 'SVT' } });
    expect(candidateWindows(tt, e)[0].end - candidateWindows(tt, e)[0].start).toBe(280);
  });
});

describe('Salle mixte', () => {
  it('standard et tiers-temps dans la même salle : mêmes surveillants jusqu\'à la fin du tiers-temps', () => {
    const s = [...classOf('TG1', 10), ...classOf('TG2', 2, 2)];
    const philo = exam('Philosophie', '2026-05-13', '08:00', 240, 'BAC', { forcedRoom: 'Poly' });
    const c = ctx({ students: s, exams: [philo], rooms: [room('A', 30), room('Poly', 100, { nbSurv: 2 })], distribution: { A: s } });
    const needs = buildNeeds(c, c);
    expect(needs.map(n => [n.room, n.type])).toEqual([['Poly', 'std'], ['Poly', 'std']]);
    expect(needs[0].end - needs[0].start).toBe(320);
  });
});

describe('Épreuves simultanées dans une même salle', () => {
  it('une seule équipe de 2 surveillants par salle, et des volants par plage horaire', () => {
    const s = classOf('TG1', 20, 0, i => ({ specialty1: i % 2 ? 'MATHS' : 'SES' }));
    const exams = [exam('Spé maths', '2027-01-11', '08:00', 240, 'BAC', { specialty: 'MATHS' }), exam('Spé SES', '2027-01-11', '08:00', 240, 'BAC', { specialty: 'SES' })];
    const c = ctx({ students: s, exams, rooms: [room('301', 30)], distribution: { '301': s }, config: config({ nbSurv: 2, nbVolants: 1 }) });
    const needs = buildNeeds(c, c);
    expect(needs.filter(n => !n.volant).map(n => [n.room, n.examName])).toEqual([['301', 'Spé maths / Spé SES'], ['301', 'Spé maths / Spé SES']]);
    expect(needs.filter(n => n.volant)).toHaveLength(1);
  });
});
