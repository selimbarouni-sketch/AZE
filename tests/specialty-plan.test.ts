// Affectation des spécialités aux deux jours : nombre de sujets minimal, conforme à la correction du bac blanc.
import { describe, expect, it } from 'vitest';
import { planSpecialtyDays } from '../src/domain/specialtyPlan';

// Correction fournie : [élève, spécialité du lundi, spécialité du mardi]
const CORRECTION: [string, string, string][] = [
  ['AISSAINE', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'], ['BANNOUR', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'],
  ['BEN FRAJ', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'], ['BEN HADDADA', 'MATHÉMATIQUES', 'NSI'],
  ['BEN HAJ YOUSSEF', 'MATHÉMATIQUES', 'NSI'], ['BEN KHELIFA', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'],
  ['BEN SALAH', 'MATHÉMATIQUES', 'NSI'], ['BEN YOUSSEF Aous', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'],
  ['BEN YOUSSEF Saber', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'], ['CHAHBANI', 'MATHÉMATIQUES', 'NSI'],
  ['DHOUAFLI', 'MATHÉMATIQUES', 'NSI'], ['ELOREF', 'MATHÉMATIQUES', 'NSI'], ['HAMROUNI Youssef', 'MATHÉMATIQUES', 'NSI'],
  ['KHEDHER', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'], ['KHENISSI', 'MATHÉMATIQUES', 'PHYSIQUE-CHIMIE'],
  ['MILADI', 'MATHÉMATIQUES', 'NSI'], ['NEJI Rana', 'MATHÉMATIQUES', 'NSI'],
  ['AMER', 'SES', 'NSI'], ['AROUAY', 'SES', 'MATHÉMATIQUES'], ['BALALIOUI', 'SES', 'MATHÉMATIQUES'], ['BAROUNI', 'SES', 'MATHÉMATIQUES'],
  ['BEN ZAYED', 'SES', 'HGGSP'], ['BOUCHADEKH', 'SES', 'NSI'], ['DEBOUBA', 'SES', 'NSI'], ['GUECHI', 'SES', 'HGGSP'],
  ['MEHOUACHI', 'SES', 'HGGSP'], ['RAZGALLAH', 'SES', 'HGGSP'],
  ['BANOUSKOU', 'SVT', 'MATHÉMATIQUES'], ['BARBOUCHI', 'SVT', 'PHYSIQUE-CHIMIE'], ['BEN HASSEN', 'SVT', 'MATHÉMATIQUES'],
  ['HAMROUNI Mehdi', 'SVT', 'PHYSIQUE-CHIMIE'], ['MEDI', 'SVT', 'HGGSP'], ['NEJI Oumayma', 'SVT', 'MATHÉMATIQUES'],
  ['SAOUD', 'SVT', 'PHYSIQUE-CHIMIE'], ['SOUSSI', 'SVT', 'MATHÉMATIQUES'],
];

describe('Affectation des spécialités aux deux jours', () => {
  it('reproduit la correction du bac blanc : 3 sujets le lundi, 4 le mardi', () => {
    const cands = CORRECTION.map(([nom, lun, mar], i) => ({ id: `e${i}`, a: lun, b: mar }));
    const plan = planSpecialtyDays(cands)!;
    expect(plan.subjects1.length).toBe(3);
    expect(plan.subjects2.length).toBe(4);
    CORRECTION.forEach(([nom, lun, mar], i) => {
      expect([nom, plan.day1[`e${i}`], plan.day2[`e${i}`]]).toEqual([nom, lun, mar]);
    });
  });

  it('un élève qui n\'a qu\'une spécialité la passe le jour où elle est prévue', () => {
    const plan = planSpecialtyDays([{ id: 'x', a: '', b: 'NSI' }, { id: 'y', a: 'MATHS', b: 'NSI' }])!;
    expect(plan.day2['x']).toBe('NSI');
    expect(plan.day1['x']).toBeUndefined();
    expect(plan.day2['y']).toBe('NSI');
    expect(plan.day1['y']).toBe('MATHS');
  });

  it('reconnaît les libellés équivalents comme une seule épreuve', () => {
    const plan = planSpecialtyDays([{ id: 'a', a: 'Mathématiques', b: 'Physique-Chimie' }, { id: 'b', a: 'MATHS', b: 'PC' }])!;
    expect(plan.subjects1.length + plan.subjects2.length).toBe(2); // MATHS le jour 1, PC le jour 2
  });

  it('ne calcule pas de plan au-delà du nombre maximal de spécialités distinctes', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `z${i}`, a: `Spé ${i}A`, b: `Spé ${i}B` }));
    expect(planSpecialtyDays(many)).toBeNull();
  });
});
