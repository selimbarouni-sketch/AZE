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
import { NIVEAUX, levelOf } from '../src/domain/enrollment';
import { roomsForLevel } from '../src/domain/distribution';
import { room as makeRoom } from './fixtures';

describe('Quatre niveaux pris en charge par les règles de salles', () => {
  it('reconnaît la Seconde comme niveau distinct dans le paramétrage', () => {
    expect(levelOf('2A')).toBe('2nde');
    expect(levelOf('Seconde B')).toBe('2nde');
    expect(NIVEAUX).toEqual(['3e', '2nde', '1re', 'Tle']);
  });

  it('filtre les salles autorisées pour chacun des quatre niveaux', () => {
    const rooms = [
      makeRoom('R3', 30, { niveaux: ['3e'] }),
      makeRoom('R2', 30, { niveaux: ['2nde'] }),
      makeRoom('R1', 30, { niveaux: ['1re'] }),
      makeRoom('RT', 30, { niveaux: ['Tle'] }),
    ];
    expect(roomsForLevel(rooms, levelOf('3A')) .map(r => r.nom)).toEqual(['R3']);
    expect(roomsForLevel(rooms, levelOf('2A')).map(r => r.nom)).toEqual(['R2']);
    expect(roomsForLevel(rooms, levelOf('1G1')).map(r => r.nom)).toEqual(['R1']);
    expect(roomsForLevel(rooms, levelOf('TG1')).map(r => r.nom)).toEqual(['RT']);
  });
});


describe('Noms de classe libres (Seconde, 5ième…)', () => {
  it.each([
    ['Seconde A', 15, '2nde'], ['2nde B', 15, '2nde'], ['2A', 15, '2nde'],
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


describe('Recette intégrée des quatre niveaux (3e, 2nde, 1re, Terminale)', () => {
  it('répartit chaque niveau dans ses salles dédiées lors d’épreuves blanches simultanées', () => {
    const classes = ['3A', '2A', '1G1', 'TG1'];
    const learners = classes.map(classe => student(classe));
    const exams = classes.map((classe, i) =>
      exam(`Épreuve blanche ${classe}`, '2027-01-12', '08:30', 120, 'BLANC', { id: `blanc-${i}`, classes: [classe] })
    );
    const levels = ['3e', '2nde', '1re', 'Tle'] as const;
    const rooms = levels.map((niveau, i) => room(`SALLE-${niveau}`, 30, { niveaux: [niveau] }));

    const result = distributeCandidates(learners, rooms, exams, {}, {}, {
      mode: 'reconstruire',
      separateLevels: true,
    });

    expect(result.unplaced).toHaveLength(0);
    expect(result.placedCount).toBe(4);
    expect(Object.fromEntries(Object.entries(result.distribution).map(([name, list]) => [name, list.map(s => s.classe)]))).toEqual({
      'SALLE-3e': ['3A'],
      'SALLE-2nde': ['2A'],
      'SALLE-1re': ['1G1'],
      'SALLE-Tle': ['TG1'],
    });
  });
});
