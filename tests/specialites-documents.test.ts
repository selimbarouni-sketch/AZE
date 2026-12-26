// Documents de spécialité : mêmes élèves dans l'émargement, les effectifs et le récapitulatif.
import { describe, expect, it } from 'vitest';
import { classOf, exam } from './fixtures';
import { NON_PLACE, buildSpeEmargement, speCounts, speRoomRecap, speRows, suggestedSpeRoomRecap, sujetsParSalle, buildSpeRoomRecap, buildSujetsParSalle } from '../src/lib/specialites';
import { room } from './fixtures';

const tle = classOf('T A', 6, 1, i => ({ specialty1: i % 2 ? 'SES' : 'Mathématiques', specialty2: 'NSI', ...(i === 5 ? { cnedSpecialties: ['SES'] } : {}) }));
const db = {
  students: [...tle, ...classOf('3A', 2)],
  exams: [exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }), exam('Philosophie', '2027-01-13', '08:00', 240, 'BAC')],
  distribution: { '001': tle.slice(0, 3), '002': tle.slice(3, 4) }, config: { schoolName: 'LFI', year: '2027' },
} as any;

describe('Documents de spécialité', () => {
  const rows = speRows(db);
  it('exclut la philosophie, les autres niveaux et le CNED ; garde les élèves non placés', () => {
    expect(rows).toHaveLength(5);
    expect(rows.filter(r => r.room === NON_PLACE)).toHaveLength(1);
  });
  it('compte par spécialité et par salle avec des totaux concordants', () => {
    const [c] = speCounts(rows);
    expect(c.subjects.map(s => [s.subject, s.total, s.tt])).toEqual([['MATHEMATIQUES', 3, 1], ['SES', 2, 0]]);
    const [r] = speRoomRecap(rows);
    expect(r.foot).toEqual(['TOTAL', '3', '2', '5']);
  });
  it('ignore « CNED » saisi comme spécialité', () => {
    const s = { ...tle[0], specialty1: 'CNED' };
    expect(speRows({ ...db, students: [s] })).toHaveLength(0);
  });
  it('une page par salle effectivement occupée', () => expect(buildSpeEmargement(db)!.getNumberOfPages()).toBe(2));
});


describe('Organisation intelligente des spécialités', () => {
  it('regroupe deux spécialités successives par salle selon les effectifs de référence', () => {
    const day1 = [
      ...classOf('T A', 17, 0, () => ({ specialty1: 'Mathématiques' })),
      ...classOf('T A', 10, 0, () => ({ specialty1: 'SES' })),
      ...classOf('T A', 8, 0, () => ({ specialty1: 'SVT' })),
    ];
    const day2 = [
      ...classOf('T A', 7, 0, () => ({ specialty2: 'Mathématiques' })),
      ...classOf('T A', 11, 0, () => ({ specialty2: 'PC' })),
      ...classOf('T A', 5, 0, () => ({ specialty2: 'HGGSP' })),
      ...classOf('T A', 13, 0, () => ({ specialty2: 'NSI' })),
    ];
    const all = [...day1, ...day2];
    const db = {
      students: all,
      exams: [
        exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }),
        exam('Spécialité 2', '2027-01-12', '08:00', 240, 'BAC', { specialtySlot: 2 }),
      ],
      rooms: [room('001', 30), room('002', 20)],
      distribution: { '001': all },
      config: { schoolName: 'LFI', year: '2026-2027' },
    } as any;
    const [monday, tuesday] = suggestedSpeRoomRecap(db);
    expect(monday.body).toEqual([
      ['001', '17', '10', '', '27'],
      ['002', '', '', '8', '8'],
    ]);
    expect(tuesday.body).toEqual([
      ['001', '7', '11', '', '', '18'],
      ['002', '', '', '5', '13', '18'],
    ]);
    const subjects = sujetsParSalle(db);
    expect(subjects.filter(r => r.exam.date === '2027-01-11').map(r => [r.room, r.subject, r.total]))
      .toEqual([['001', 'MATHEMATIQUES', 17], ['001', 'SES', 10], ['002', 'SVT', 8]]);
    expect(subjects.filter(r => r.exam.date === '2027-01-12').map(r => [r.room, r.subject, r.total]))
      .toEqual([['001', 'MATHEMATIQUES', 7], ['001', 'PC', 11], ['002', 'HGGSP', 5], ['002', 'NSI', 13]]);
    // Deux dates avec des tableaux courts tiennent sur une seule page paysage.
    expect(buildSpeRoomRecap(db)!.getNumberOfPages()).toBe(1);
    expect(buildSujetsParSalle(db, subjects)!.getNumberOfPages()).toBe(1);
  });

  it('inclut les quatre niveaux dans le récapitulatif salle × spécialité', () => {
    const students = [
      ...classOf('3A', 2),
      ...classOf('2A', 3),
      ...classOf('1A', 4),
      ...classOf('T A', 5, 0, () => ({ specialty1: 'Mathématiques' })),
    ];
    const exams = [
      exam('Français DNB', '2027-01-10', '08:00', 120, 'DNB', { classes: ['3A'], discipline: 'Français' }),
      exam('Mathématiques 2nde', '2027-01-10', '08:00', 120, 'BLANC', { classes: ['2A'], discipline: 'Mathématiques' }),
      exam('Français EAF', '2027-01-10', '08:00', 120, 'EAF', { classes: ['1A'], discipline: 'Français' }),
      exam('Spécialité 1', '2027-01-10', '08:00', 120, 'BAC', { classes: ['T A'], specialtySlot: 1 }),
    ];
    const dbAll = { ...db, students, exams, rooms: [room('001', 30)], distribution: { '001': students } } as any;
    const pdf = buildSpeRoomRecap(dbAll);
    expect(pdf).not.toBeNull();
    expect(sujetsParSalle(dbAll).map(r => r.level).sort()).toEqual(['1re', '2nde', '3e', 'Tle'].sort());
  });

  it('compte les sujets par salle pour 3e, 2nde, 1re et Terminale', () => {
    const students = [
      ...classOf('3A', 2),
      ...classOf('2A', 3),
      ...classOf('1A', 4),
      ...classOf('T A', 5, 0, () => ({ specialty1: 'Mathématiques' })),
    ];
    const exams = [
      exam('Français DNB', '2027-01-10', '08:00', 120, 'DNB', { classes: ['3A'], discipline: 'Français' }),
      exam('Mathématiques 2nde', '2027-01-10', '08:00', 120, 'BLANC', { classes: ['2A'], discipline: 'Mathématiques' }),
      exam('Français EAF', '2027-01-10', '08:00', 120, 'EAF', { classes: ['1A'], discipline: 'Français' }),
      exam('Spécialité 1', '2027-01-10', '08:00', 120, 'BAC', { classes: ['T A'], specialtySlot: 1 }),
    ];
    const all = students;
    const db = {
      students, exams, rooms: [room('001', 30)],
      distribution: { '001': all },
      config: { schoolName: 'LFI', year: '2026-2027' },
    } as any;
    const rows = sujetsParSalle(db);
    expect(new Set(rows.map(r => r.level))).toEqual(new Set(['3e', '2nde', '1re', 'Tle']));
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(14);
  });
});
