/** Examens blancs : épreuves ouvertes à des classes choisies, import des autres classes. */
import { describe, expect, it } from 'vitest';
import { exam, room, student } from './fixtures';
import { candidateWindows, classesOf, takesExam } from '../src/domain/enrollment';
import { distributeCandidates } from '../src/domain/distribution';
import { templateFor } from '../src/domain/imports';

describe('Examens blancs (classes choisies)', () => {
  it('seules les classes cochées composent, Seconde comprise', () => {
    const blanc = exam('Français blanc', '2027-01-12', '08:00', 120, 'BLANC', { classes: ['2A', '2 b'] });
    expect(takesExam(student('2A'), blanc)).toBe(true);
    expect(takesExam(student('2B'), blanc)).toBe(true); // casse et espaces ignorés
    expect(takesExam(student('2C'), blanc)).toBe(false);
    expect(takesExam(student('3A'), blanc)).toBe(false);
    expect(candidateWindows(student('2A'), blanc)).toHaveLength(1);
  });

  it('un examen blanc sans classe choisie ne concerne personne', () => {
    const blanc = exam('Maths blanc', '2027-01-12', '14:00', 120, 'BLANC');
    expect(takesExam(student('2A'), blanc)).toBe(false);
    expect(takesExam(student('TG1'), blanc)).toBe(false);
  });

  it('les classes limitent aussi une épreuve d\'examen ; sans classes la règle par niveau reste', () => {
    const dnb = exam('Mathématiques', '2027-06-25', '14:00', 120, 'DNB');
    expect(takesExam(student('3B'), dnb)).toBe(true);
    const dnb3A = { ...dnb, classes: ['3A'] };
    expect(takesExam(student('3A'), dnb3A)).toBe(true);
    expect(takesExam(student('3B'), dnb3A)).toBe(false);
  });

  it('les dispenses restent prioritaires', () => {
    const blanc = exam('SVT blanc', '2027-01-13', '08:00', 60, 'BLANC', { classes: ['2A'] });
    expect(takesExam(student('2A', { dispenses: [blanc.id!] }), blanc)).toBe(false);
  });

  it('les élèves de Seconde sont répartis dans les salles', () => {
    const blanc = exam('Français blanc', '2027-01-12', '08:00', 120, 'BLANC', { classes: ['2A'] });
    const eleves = [student('2A'), student('2A'), student('2B')];
    const res = distributeCandidates(eleves, [room('101', 30)], [blanc], {});
    expect(Object.values(res.distribution).flat()).toHaveLength(2);
    expect(res.unplaced).toHaveLength(0);
  });

  it('liste des classes et modèle d\'import des autres classes', () => {
    expect(classesOf([student('2B'), student('2A'), student('2A'), student('10')])).toEqual(['2A', '2B', '10']);
    expect(templateFor('eleves')[1][3]).toBe('2A');
  });
});

import { formatSlots, parseSlots } from '../src/domain/imports';

describe('Indisponibilités saisies dans l\'application', () => {
  it('le texte affiché se relit à l\'identique', () => {
    const text = 'lundi matin ; mardi 14:00-17:00 ; mercredi ; 19/05/2026 14:00-17:00 ; 20/05/2026 ; 21/05/2026 après-midi';
    const { slots, weekly, errors } = parseSlots(text);
    expect(errors).toEqual([]);
    const shown = formatSlots({ unavailabilitySlots: slots, weeklyUnavailability: weekly });
    expect(shown).toBe(text);
    expect(parseSlots(shown)).toEqual({ slots, weekly, errors: [] });
  });

  it('aucune indisponibilité : texte vide', () => {
    expect(formatSlots({})).toBe('');
  });
});

import { getLevelRank } from '../src/lib/utils';
import { levelOf } from '../src/domain/enrollment';

describe('Noms de classe libres (Seconde, 5ième…)', () => {
  it.each([
    ['Seconde A', 15, null], ['2nde B', 15, null], ['2A', 15, null],
    ['5ième', 6, null], ['5ème B', 6, null], ['Cinquième 2', 6, null], ['Quatrième', 8, null], ['Sixième A', 4, null],
    ['Troisième A', 10, '3e'], ['3ème B', 10, '3e'], ['3A', 10, '3e'],
    ['Première G1', 20, '1re'], ['1G3', 20, '1re'],
    ['Terminale 1', 30, 'Tle'], ['TG2', 30, 'Tle'], ['Tle A', 30, 'Tle'],
  ])('%s', (classe, rank, niveau) => {
    expect(getLevelRank(classe)).toBe(rank);
    expect(levelOf(classe)).toBe(niveau);
  });

  it('un examen blanc ouvert à « Seconde A » et « 5ième » ne concerne que ces classes', () => {
    const blanc = exam('Français blanc', '2027-01-12', '08:00', 120, 'BLANC', { classes: ['Seconde A', '5ième'] });
    expect(takesExam(student('Seconde A'), blanc)).toBe(true);
    expect(takesExam(student('seconde a'), blanc)).toBe(true);
    expect(takesExam(student('5ième'), blanc)).toBe(true);
    expect(takesExam(student('Seconde B'), blanc)).toBe(false);
  });
});
