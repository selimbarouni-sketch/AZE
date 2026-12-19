// Dictée du DNB (un professeur de français par salle, à 9h30) et règle « jamais sa propre discipline » pour les volants.
import { describe, expect, it } from 'vitest';
import { classOf, config, ctx, exam, room, teacher } from './fixtures';
import { generateSurveillance } from '../src/domain/surveillance';

const dnbSession = (frenchTeachers: number) => {
  const s = classOf('3A', 20);
  const francais = { ...exam('Français', '2027-06-01', '08:30', 180, 'DNB'), id: 'FR', dictee: {} };
  const rooms = ['R1', 'R2', 'R3', 'R4'].map(n => room(n, 5, { nbSurv: 2 }));
  const dist = { R1: s.slice(0, 5), R2: s.slice(5, 10), R3: s.slice(10, 15), R4: s.slice(15) };
  const profs = [
    ...Array.from({ length: frenchTeachers }, (_, i) => teacher(`FR${i + 1}`, 'Français')),
    ...Array.from({ length: 8 }, (_, i) => teacher(`EPS${i + 1}`, 'EPS')), // 8 postes ordinaires (4 salles × 2)
  ];
  return ctx({ students: s, exams: [francais], rooms, distribution: dist, teachers: profs, config: config({ nbVolants: 0 }) });
};

describe('Dictée du DNB', () => {
  it('un professeur de français par salle, à l\'heure de la dictée', () => {
    const c = dnbSession(4);
    const res = generateSurveillance(c, { mode: 'completer' });
    const dictee = Object.entries(res.planning).filter(([k]) => k.includes('_99_'));
    expect(dictee.length).toBe(4); // une par salle
    dictee.forEach(([, name]) => expect(name).toMatch(/^FR\d P$/));
    expect(new Set(dictee.map(([, n]) => n)).size).toBe(4); // quatre professeurs différents
    expect(res.report.uncovered.length).toBe(0);
  });

  it('sans assez de professeurs de français, les postes restants sont signalés', () => {
    const res = generateSurveillance(dnbSession(2), { mode: 'completer' });
    const dictee = Object.entries(res.planning).filter(([k]) => k.includes('_99_'));
    expect(dictee.length).toBe(2);
    dictee.forEach(([, name]) => expect(name).toMatch(/^FR\d P$/));
    expect(res.report.uncovered.filter(u => u.need.dictee).length).toBe(2);
  });
});

describe('Volants : jamais une discipline présente dans les salles du créneau', () => {
  it('un professeur de maths ni de physique-chimie ne circule pendant une spécialité où leurs élèves composent', () => {
    const s = classOf('TleA', 20);
    s.forEach((st, i) => { st.specialty1 = i < 10 ? 'MATHÉMATIQUES' : 'PHYSIQUE-CHIMIE'; st.specialty2 = 'SES'; });
    const spe1 = { ...exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }), id: 'SP1' };
    const rooms = [room('R1', 10, { nbSurv: 1 }), room('R2', 10, { nbSurv: 1 })];
    const profs = [
      teacher('MATHS1', 'Mathématiques'), teacher('PC1', 'Physique-Chimie'), teacher('SES1', 'SES'),
      teacher('EPS1', 'EPS'), teacher('EPS2', 'EPS'), teacher('EPS3', 'EPS'),
    ];
    const c = ctx({ students: s, exams: [spe1], rooms, distribution: { R1: s.slice(0, 10), R2: s.slice(10) }, teachers: profs, config: config({ nbVolants: 2 }) });
    const res = generateSurveillance(c, { mode: 'completer' });
    const volants = Object.entries(res.planning).filter(([k]) => k.includes('VOLANT'));
    expect(volants.length).toBe(2);
    volants.forEach(([, name]) => expect(['MATHS1 P', 'PC1 P']).not.toContain(name));
  });
});
