// Spécialités suivies au CNED (pas d'épreuve en salle pour cette spécialité) et dictée du DNB de 9h10 à 9h30.
import { describe, expect, it } from 'vitest';
import { exam, student } from './fixtures';
import { takesExam } from '../src/domain/enrollment';
import { dicteeWindow } from '../src/domain/surveillance';

const spe1 = { ...exam('Spécialité 1', '2027-06-15', '08:00', 240, 'BAC', { specialtySlot: 1 }), id: 'S1' };
const spe2 = { ...exam('Spécialité 2', '2027-06-16', '08:00', 240, 'BAC', { specialtySlot: 2 }), id: 'S2' };

describe('Spécialités des Terminales', () => {
  it('sans affectation, un élève de Terminale est convoqué aux deux épreuves de spécialité', () => {
    const s = student('Tle A', { specialty1: 'SES', specialty2: 'NSI' });
    expect(takesExam(s, spe1)).toBe(true);
    expect(takesExam(s, spe2)).toBe(true);
  });

  it('un élève affecté à un seul jour ne passe que cette épreuve', () => {
    const s = student('Tle A', { specialty1: 'SES', specialtyChoice: { 'Spécialité 2': 'NSI' } });
    expect(takesExam(s, spe1)).toBe(false);
    expect(takesExam(s, spe2)).toBe(true);
  });

  it('une spécialité suivie au CNED n\'est pas passée en salle', () => {
    const s = student('Tle A', { specialty1: 'SES', specialty2: 'NSI', cnedSpecialties: ['SES'], specialtyChoice: { 'Spécialité 2': 'NSI' } });
    expect(takesExam(s, spe1)).toBe(false);
    expect(takesExam(s, spe2)).toBe(true);
  });

  it('même choisie à la main, une spécialité suivie au CNED reste hors salle', () => {
    const s = student('Tle A', { specialty1: 'SES', specialty2: 'NSI', cnedSpecialties: ['SES'], specialtyChoice: { 'Spécialité 1': 'SES' } });
    expect(takesExam(s, spe1)).toBe(false);
  });
});

describe('Dictée du DNB', () => {
  it('se déroule de 9h10 à 9h30 (20 minutes) par défaut', () => {
    const francais = { ...exam('Français', '2027-06-01', '08:00', 180, 'DNB'), id: 'FR', dictee: {} };
    expect(dicteeWindow(francais)).toEqual({ start: 9 * 60 + 10, end: 9 * 60 + 30 });
  });
});
