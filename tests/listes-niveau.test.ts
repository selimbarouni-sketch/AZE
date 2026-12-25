// Listes d'émargement et étiquettes de table par niveau : un document par salle et par épreuve, 8 étiquettes par page.
import { describe, expect, it } from 'vitest';
import { classOf, exam, room, student } from './fixtures';
import { buildEmargements, buildEtiquettes } from '../src/lib/listesNiveau';

const db = (extra: Record<string, unknown> = {}) => {
  const tle = classOf('T A', 10).map((s, i) => ({ ...s, nom: `TLE${i}`, prenom: 'Lina', specialty1: i < 5 ? 'MATHÉMATIQUES' : 'SES', specialty2: 'NSI' }));
  const third = classOf('3A', 6);
  const students = [...tle, ...third];
  const spe1 = { ...exam('Spécialité 1', '2027-01-11', '08:00', 240, 'BAC', { specialtySlot: 1 }), id: 'SP1' };
  const dnb = { ...exam('Français', '2027-06-01', '08:30', 180, 'DNB'), id: 'FR' };
  return {
    students, exams: [spe1, dnb], distribution: { '001': tle.slice(0, 5), '002': [...tle.slice(5), ...third] }, distributionParEpreuve: undefined,
    rooms: [room('001', 18), room('002', 18)], teachers: [], planning: {}, planningLocks: {},
    config: { schoolName: 'LFI', year: '2026-2027', examType: 'Test', logo: '', signatureImage: '', director: { name: 'X' }, headTitle: 'Le Chef' },
    session: { label: 'Session 1' }, uiState: { activeDataset: 'x' }, ...extra,
  } as any;
};

describe('Listes d\'émargement par niveau', () => {
  it('une page par salle et par épreuve, uniquement les candidats du niveau', () => {
    const d = db();
    const terminale = buildEmargements(d, 'Tle')!;
    // Spé 1 : salle 001 (5 élèves) et salle 002 (5 élèves) ; l'épreuve de français n'est pas une épreuve de Terminale
    expect(terminale.getNumberOfPages()).toBe(2);
    const troisieme = buildEmargements(d, '3e')!;
    expect(troisieme.getNumberOfPages()).toBe(1);
    expect(buildEmargements(d, '1re')).toBeNull();
  });
});

describe('Étiquettes de table par niveau', () => {
  it('une carte par élève et par épreuve, huit par page', () => {
    const d = db();
    const et = buildEtiquettes(d, 'Tle')!;
    expect(et.count).toBe(10 * 1); // une épreuve de spécialité ; chaque élève de Terminale la passe
    expect(et.doc.getNumberOfPages()).toBe(2); // 10 étiquettes : 8 + 2
  });
});
