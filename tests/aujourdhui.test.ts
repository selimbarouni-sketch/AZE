// Écran « Aujourd'hui » (téléphone) : épreuves du jour, salles, candidats, surveillants.
import { describe, expect, it } from 'vitest';
import { classOf, config, ctx, exam, room, teachers } from './fixtures';
import { generateSurveillance } from '../src/domain/surveillance';
import { dayPlan, defaultDay, examDates, studentDay } from '../src/domain/dayPlan';

const session = () => {
  const s = classOf('3A', 20, 2);
  const exams = [exam('Français', '2026-12-15', '08:00', 180, 'DNB'), exam('Maths', '2026-12-15', '14:00', 120, 'DNB'), exam('Sciences', '2026-12-16', '08:00', 60, 'DNB')];
  const rooms = ['R1', 'R2'].map(n => room(n, 10, { nbSurv: 2 }));
  const c = ctx({ students: s, exams, rooms, distribution: { R1: s.slice(0, 10), R2: s.slice(10) }, teachers: teachers(8), config: config({ nbVolants: 1 }) });
  return { ...c, planning: generateSurveillance(c).planning };
};

describe('Aujourd\'hui', () => {
  it('jour par défaut : aujourd\'hui, sinon la prochaine date d\'épreuve, sinon la dernière', () => {
    const d = examDates(session());
    expect(d).toEqual(['2026-12-15', '2026-12-16']);
    expect(defaultDay(d, '2026-12-15')).toBe('2026-12-15');
    expect(defaultDay(d, '2026-12-01')).toBe('2026-12-15');
    expect(defaultDay(d, '2027-01-10')).toBe('2026-12-16');
    expect(defaultDay([], '2026-12-15')).toBeNull();
  });

  it('épreuves du jour dans l\'ordre, salles, candidats, surveillants et volants', () => {
    const c = session();
    const plan = dayPlan(c, '2026-12-15');
    expect(plan.map(e => e.name)).toEqual(['Français', 'Maths']);
    const fr = plan[0];
    expect(fr.rooms.map(r => r.room)).toEqual(['R1', 'R2']);
    expect(fr.rooms[0].students).toHaveLength(10);
    expect(fr.rooms[0].tt).toBe(2);
    expect(fr.rooms.every(r => r.surveillants.length === 2 && r.vacant === 0)).toBe(true);
    expect(fr.volants).toHaveLength(1);
    expect(fr.start).toBe(8 * 60);
    expect(fr.end).toBe(8 * 60 + 240); // tiers temps compris
    expect(fr.candidates).toBe(20);
  });

  it('postes non pourvus signalés', () => {
    const c = { ...session(), planning: {} };
    const r = dayPlan(c, '2026-12-15')[0].rooms[0];
    expect(r.surveillants).toEqual([]);
    expect(r.vacant).toBe(2);
  });

  it('recherche d\'un candidat : salle et horaire de chacune de ses épreuves du jour', () => {
    const c = session();
    const plan = dayPlan(c, '2026-12-15');
    const s = c.students[12];
    const where = studentDay(plan, s.id);
    expect(where.map(w => `${w.exam.name}:${w.room.room}`)).toEqual(['Français:R2', 'Maths:R2']);
  });
});
