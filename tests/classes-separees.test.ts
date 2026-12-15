/** Option « ne pas mélanger les classes » de la répartition des élèves. */
import { describe, expect, it } from 'vitest';
import { classOf, DNB_EXAMS, exam, room } from './fixtures';
import { distributeCandidates } from '../src/domain/distribution';
import { distributeExam } from '../src/domain/examDistribution';

const classesPar = (d: Record<string, { classe: string }[]>) =>
  Object.fromEntries(Object.entries(d).map(([r, l]) => [r, [...new Set(l.map(s => s.classe))].sort()]));

describe('Ne pas mélanger les classes (session)', () => {
  const eleves = () => [...classOf('3A', 18), ...classOf('3B', 14), ...classOf('3C', 10)];
  const salles = [room('101', 20), room('102', 20), room('103', 20), room('104', 20)];

  it('sans l\'option, les salles sont remplies dans l\'ordre (classes mélangées)', () => {
    const r = distributeCandidates(eleves(), salles, DNB_EXAMS, {}, {}, { mode: 'reconstruire' });
    expect(r.unplaced).toHaveLength(0);
    expect(Object.values(classesPar(r.distribution)).some(c => c.length > 1)).toBe(true);
  });

  it('avec l\'option, une seule classe par salle', () => {
    const r = distributeCandidates(eleves(), salles, DNB_EXAMS, {}, {}, { mode: 'reconstruire', noClassMixing: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    expect(Object.values(classesPar(r.distribution)).every(c => c.length === 1)).toBe(true);
    expect(Object.keys(r.distribution)).toHaveLength(3);
  });

  it('une classe plus grande qu\'une salle occupe plusieurs salles, sans autre classe', () => {
    const el = [...classOf('3A', 28), ...classOf('3B', 12)];
    const r = distributeCandidates(el, salles, DNB_EXAMS, {}, {}, { mode: 'reconstruire', noClassMixing: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    const c = classesPar(r.distribution);
    expect(Object.values(c).filter(x => x[0] === '3A')).toHaveLength(2);
    expect(Object.values(c).every(x => x.length === 1)).toBe(true);
  });

  it('pas assez de salles : tout le monde est placé et la salle mélangée est signalée', () => {
    const r = distributeCandidates(eleves(), [room('101', 24), room('102', 24)], DNB_EXAMS, {}, {}, { mode: 'reconstruire', noClassMixing: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings.some(w => /classes .* ensemble/.test(w))).toBe(true);
  });

  it('la salle séparée des aménagements regroupe plusieurs classes', () => {
    const el = [...classOf('3A', 16, 3), ...classOf('3B', 16, 2)];
    const r = distributeCandidates(el, [room('101', 20), room('102', 20), room('TT', 10, { isTT: true })], DNB_EXAMS, {}, {},
      { mode: 'reconstruire', noClassMixing: true, papThreshold: 4 });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    const c = classesPar(r.distribution);
    expect(c['TT']).toEqual(['3A', '3B']);
    expect(c['101']).toHaveLength(1);
    expect(c['102']).toHaveLength(1);
  });
});

describe('Ne pas mélanger les classes (épreuve)', () => {
  const philo = exam('Philosophie', '2027-06-15', '08:00', 240, 'BAC', { id: 'philo' });
  const el = () => [...classOf('TG1', 15), ...classOf('TG2', 12)];

  it('une classe par salle pour l\'épreuve', () => {
    const r = distributeExam(el(), [room('001', 30), room('002', 30)], philo, { rooms: ['001', '002'], noClassMixing: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    expect(classesPar(r.distribution)).toEqual({ '001': ['TG1'], '002': ['TG2'] });
    // Sans l'option : une seule salle
    const s = distributeExam(el(), [room('001', 30), room('002', 30)], philo, { rooms: ['001', '002'] });
    expect(Object.keys(s.distribution)).toEqual(['001']);
  });

  it('une seule salle : placés quand même, avec un avertissement sur les classes', () => {
    const r = distributeExam(el(), [room('001', 30)], philo, { rooms: ['001'], noClassMixing: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings.some(w => w.includes('classes TG1, TG2 ensemble'))).toBe(true);
  });
});
