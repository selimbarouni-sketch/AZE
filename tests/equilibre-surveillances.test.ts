// Équilibre des surveillances : heures en salle seulement (volants non comptés), option au prorata des heures
// d'enseignement, raison des enseignants sans surveillance, période des épreuves, date d'une nouvelle épreuve.
import { describe, expect, it } from 'vitest';
import { classOf, config, ctx, exam, room, teacher, teachers } from './fixtures';
import { generateSurveillance, loadFactors } from '../src/domain/surveillance';
import { examPeriod, hoursRecap, noDutyReason } from '../src/domain/hoursRecap';
import { newExamDate } from '../src/domain/examTemplates';

const session = (extra: Parameters<typeof ctx>[0] = {}) => {
  const s = classOf('3A', 20);
  const days = ['2026-12-12', '2026-12-14', '2026-12-15'];
  const exams = days.flatMap(d => [exam(`E1 ${d}`, d, '08:00', 240, 'DNB'), exam(`E2 ${d}`, d, '13:00', 60, 'DNB'), exam(`E3 ${d}`, d, '15:00', 120, 'DNB')]);
  const rooms = ['R1', 'R2', 'R3', 'R4'].map(n => room(n, 5, { nbSurv: 2 }));
  const dist = { R1: s.slice(0, 5), R2: s.slice(5, 10), R3: s.slice(10, 15), R4: s.slice(15) };
  return ctx({ students: s, exams, rooms, distribution: dist, teachers: teachers(12), config: config({ nbVolants: 1 }), ...extra });
};

describe('Équilibre des surveillances', () => {
  it('équilibre les heures en salle : les volants ne comptent pas', () => {
    const c = session();
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    expect(res.report.coverage).toBe(1);
    const rooms = res.report.perTeacher.map(t => t.minutes);
    // 3 jours × (240 + 60 + 120) min × 8 postes = 10 080 min pour 12 enseignants : 840 min chacun en moyenne
    expect(Math.max(...rooms) - Math.min(...rooms)).toBeLessThanOrEqual(120);
    expect(res.report.maxMinutes).toBe(Math.max(...rooms));
    // Les volants sont répartis, mais à part
    expect(res.report.perTeacher.filter(t => t.volants > 0).length).toBeGreaterThan(1);
  });

  it('avec l\'ancien poids (volants comptés), l\'écart en salle est plus grand qu\'avec le nouveau', () => {
    const c = session();
    const spread = (w?: number) => {
      const r = generateSurveillance(c, { mode: 'reequilibrer', ...(w === undefined ? {} : { volantWeight: w }) }).report.perTeacher.map(t => t.minutes);
      return Math.max(...r) - Math.min(...r);
    };
    expect(spread()).toBeLessThan(spread(1));
  });

  it('au prorata des heures d\'enseignement : 18 h de cours reçoivent deux fois plus d\'heures en salle que 9 h', () => {
    const profs = [...teachers(6).map(t => ({ ...t, teachingHours: 18 })), ...teachers(12).slice(6).map(t => ({ ...t, teachingHours: 9 }))];
    const c = session({ teachers: profs, config: config({ nbVolants: 1, balanceByTeachingHours: true }) });
    const f = loadFactors(c);
    expect(f.mean).toBe(13.5);
    const res = generateSurveillance(c, { mode: 'reequilibrer' });
    const m = (name: string) => res.report.perTeacher.find(t => t.name === name)!.minutes;
    const full = profs.slice(0, 6).map(t => m(`${t.nom} ${t.prenom}`));
    const half = profs.slice(6).map(t => m(`${t.nom} ${t.prenom}`));
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    // total 10 080 min : 18 h → 1 120 min, 9 h → 560 min
    expect(avg(full)).toBeGreaterThan(1000);
    expect(avg(half)).toBeLessThan(680);
    const recap = hoursRecap(c, res.report);
    expect(recap.prorata).toBe(true);
    expect(Math.round(recap.rows.find(r => r.report.name === `${profs[0].nom} ${profs[0].prenom}`)!.target)).toBe(1120);
    expect(recap.stdev).toBeLessThan(90);
    // Sans l'option, même fiches : tout le monde reçoit la même part
    const plain = generateSurveillance({ ...c, config: { ...c.config, balanceByTeachingHours: false } }, { mode: 'reequilibrer' }).report.perTeacher.map(t => t.minutes);
    expect(Math.max(...plain) - Math.min(...plain)).toBeLessThanOrEqual(120);
  });

  it('une fiche sans heures d\'enseignement compte pour la moyenne', () => {
    const profs = [teacher('A', 'EPS', { teachingHours: 18 }), teacher('B', 'EPS', { teachingHours: 9 }), teacher('C', 'EPS')];
    const f = loadFactors({ teachers: profs, config: config({ balanceByTeachingHours: true }) });
    expect(f.of('C P')).toBe(1);
    expect(f.of('A P')).toBeCloseTo(13.5 / 18);
    expect(loadFactors({ teachers: profs, config: config() }).of('A P')).toBe(1);
  });

  it('le récapitulatif ne compte pas les volants et explique les enseignants sans surveillance', () => {
    const profs = [...teachers(12), teacher('EXCLU', 'EPS', { excludeFromAutoPlanning: true }), teacher('MATIN', 'EPS', { availability: 'morning' })];
    const c = session({ teachers: profs });
    const res = generateSurveillance(c, { mode: 'completer' });
    const recap = hoursRecap(c, res.report);
    const ex = recap.rows.find(r => r.report.name === 'EXCLU P')!;
    expect(ex.active).toBe(false);
    expect(ex.remark).toBe('Exclu de la planification automatique');
    expect(recap.active).toBe(13);
    const actives = recap.rows.filter(r => r.active).map(r => r.report.minutes);
    expect(recap.mean).toBeCloseTo(actives.reduce((a, b) => a + b, 0) / actives.length);
    // Un enseignant disponible mais sans poste parce que tout était déjà affecté (mode Compléter)
    const full = Object.fromEntries(Object.entries(res.planning).map(([k, v]) => [k, v === 'MATIN P' ? 'PROF01 P' : v]));
    const c2 = { ...c, planning: full };
    const t = profs.find(x => x.nom === 'MATIN')!;
    expect(noDutyReason(c2, t)).toMatch(/Disponible pour \d+ poste\(s\) : lancez « Équilibrer »/);
    expect(noDutyReason(c2, { ...t, availabilitySlots: [{ date: '2027-01-01', start: '08:00', end: '12:00' }] })).toBe('Indisponible ce jour');
  });

  it('la période se rapporte aux jours d\'examen, pas au jour d\'impression', () => {
    expect(examPeriod(session())).toBe('Épreuves du samedi 12 au mardi 15 décembre 2026 (3 jours)');
    expect(examPeriod(ctx({ exams: [exam('X', '2026-12-12', '08:00', 60, 'Autre')] }))).toBe('Épreuves du samedi 12 décembre 2026');
    expect(examPeriod(ctx({}))).toBe('');
  });

  it('une nouvelle épreuve prend un jour d\'examen de la session, pas la date du jour', () => {
    const today = new Date(2026, 11, 15);
    expect(newExamDate(['2026-12-12', '2026-12-14'], [], undefined, today)).toBe('2026-12-14');
    expect(newExamDate([], ['2027-01-12', '2027-01-11'], '2027-01-04', today)).toBe('2027-01-12');
    expect(newExamDate([], [], '2027-01-04', today)).toBe('2027-01-04');
    expect(newExamDate([], [''], undefined, today)).toBe('2026-12-15');
  });
});

describe('Surveillances verrouillées et rééquilibrage', () => {
  it('« Rééquilibrer » garde les verrous ; avec ignoreLocks, il rééquilibre tout', () => {
    // Planning déséquilibré : tout sur les deux premiers enseignants possibles, puis tout verrouillé
    const base = session();
    const first = generateSurveillance(base, { mode: 'reequilibrer' });
    const names = [...new Set(Object.values(first.planning))];
    const skew: Record<string, string> = {};
    Object.entries(first.planning).forEach(([k, v], i) => { skew[k] = i % 3 === 0 ? v : names[i % 2]; });
    const c = { ...base, planning: skew, planningLocks: Object.fromEntries(Object.keys(skew).map(k => [k, true])) };
    const kept = generateSurveillance(c, { mode: 'reequilibrer' });
    expect(kept.changes.length).toBe(0);
    const all = generateSurveillance(c, { mode: 'reequilibrer', ignoreLocks: true });
    expect(all.changes.length).toBeGreaterThan(0);
    const spread = (r: typeof all) => r.report.maxMinutes - r.report.minMinutes;
    expect(spread(all)).toBeLessThan(spread(kept));
    expect(spread(all)).toBeLessThanOrEqual(120);
  });
});
