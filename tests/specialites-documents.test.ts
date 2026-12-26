// Documents de spécialité : mêmes élèves dans l'émargement, les effectifs et le récapitulatif.
import { describe, expect, it } from 'vitest';
import { classOf, exam } from './fixtures';
import { NON_PLACE, buildSpeEmargement, speCounts, speRoomRecap, speRows } from '../src/lib/specialites';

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
