/** Salle différente selon l'épreuve, et regroupement des Terminales selon la spécialité passée. */
import { describe, expect, it } from 'vitest';
import { classOf, ctx, exam, room, student } from './fixtures';
import { distributionFor, noCandidateReason, roomIndex, seatFor } from '../src/domain/enrollment';
import { distributeCandidates } from '../src/domain/distribution';
import { distributeExam, examCandidates, hasSeveralSpecialties, mergeIntoSession, occupancyAround, roomActiveFor, roomsInUse, specialtyTaken, withExamDistribution } from '../src/domain/examDistribution';
import { buildNeeds } from '../src/domain/surveillance';
import { runChecks } from '../src/domain/checks';
import { studentConvocation } from '../src/domain/versions';
import { pickDataset } from '../src/domain/store';

const poly = room('Salle polyvalente', 45, { niveaux: ['Tle'] });
const r001 = room('001', 24), r002 = room('002', 24), r003 = room('003', 24);
const rooms = [poly, r001, r002, r003];

// 36 Terminales : spécialité 1 = MATHS (20), SES (10), SVT (6)
const terminales = () => Array.from({ length: 36 }, (_, i) => student(i % 2 ? 'TG2' : 'TG1', {
  specialty1: i < 20 ? 'MATHS' : i < 30 ? 'SES' : 'SVT', specialty2: 'PHILO',
}));
const philo = exam('Philosophie', '2027-06-15', '08:00', 240, 'BAC', { id: 'philo' });
const spe1 = exam('Spécialité 1', '2027-06-16', '08:00', 240, 'BAC', { id: 'spe1', specialtySlot: 1 });
const francais = exam('Français', '2027-06-17', '08:00', 120, 'BAC', { id: 'fr' });
const ids = (d: Record<string, { id: string }[]>) => Object.fromEntries(Object.entries(d).map(([r, l]) => [r, l.map(s => s.id)]));

describe('Répartition propre à une épreuve', () => {
  it('une salle par épreuve, capacité respectée et non placés expliqués', () => {
    const el = terminales();
    let r = distributeExam(el, rooms, philo, { rooms: ['Salle polyvalente'] });
    expect(r.unplaced).toHaveLength(0);
    expect(r.distribution['Salle polyvalente']).toHaveLength(36);
    r = distributeExam(el, rooms, francais, { rooms: ['001', '002'] });
    expect(r.distribution['001']).toHaveLength(24);
    expect(r.distribution['002']).toHaveLength(12);
    r = distributeExam(el, rooms, francais, { rooms: ['001'] });
    expect(r.unplaced).toHaveLength(12);
    expect(r.unplaced[0].reason).toContain('Capacité insuffisante');
  });

  it('Terminale : regroupement selon la spécialité passée (option)', () => {
    const el = terminales();
    expect(hasSeveralSpecialties(spe1, el)).toBe(true);
    expect(hasSeveralSpecialties(philo, el)).toBe(false);
    expect(specialtyTaken(el[25], spe1)).toBe('SES');
    let r = distributeExam(el, rooms, spe1, { rooms: ['001', '002', '003'], groupBySpecialty: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    const spe = Object.fromEntries(Object.entries(r.distribution).map(([k, l]) => [k, [...new Set(l.map(s => s.specialty1))]]));
    expect(spe).toEqual({ '001': ['MATHS'], '002': ['SES'], '003': ['SVT'] });
    expect(['001', '002', '003'].map(k => r.distribution[k].length)).toEqual([20, 10, 6]);
    // Sans l'option : remplissage dans l'ordre
    r = distributeExam(el, rooms, spe1, { rooms: ['001', '002', '003'] });
    expect(r.distribution['001']).toHaveLength(24);
    expect(r.distribution['003']).toBeUndefined();
    // Pas assez de salles : tout le monde est placé, avec un avertissement
    r = distributeExam(el, rooms, spe1, { rooms: ['001', '002'], groupBySpecialty: true });
    expect(r.unplaced).toHaveLength(0);
    expect(r.warnings.some(w => w.includes('plusieurs spécialités'))).toBe(true);
  });

  it('élèves à aménagements regroupés en salle aménagée à partir du seuil', () => {
    const el = terminales();
    el.slice(0, 5).forEach(s => { s.tt = true; });
    const amen = room('TT', 10, { isAmen: true });
    const r = distributeExam(el, [...rooms, amen], philo, { rooms: ['001', '002', 'TT'], papThreshold: 4 });
    expect(r.unplaced).toHaveLength(0);
    expect(r.distribution['TT'].map(s => s.id).sort()).toEqual(el.slice(0, 5).map(s => s.id).sort());
  });

  it('capacité partagée avec les autres épreuves au même moment', () => {
    const el = terminales();
    const a = { ...philo, classes: ['TG1'] };
    const b = exam('Langue', a.date, a.time, 120, 'BAC', { id: 'lv', classes: ['TG2'] });
    const parEpreuve = { lv: { '001': el.filter(s => s.classe === 'TG2').map(s => s.id) } };
    const around = occupancyAround({ name: 'Bac', students: el, exams: [a, b], distribution: {}, distributionParEpreuve: parEpreuve }, a);
    const r = distributeExam(el, rooms, a, { rooms: ['001', '002'] }, around);
    // 18 élèves de TG2 en 001 pendant la langue : 6 places pour les 18 de TG1
    expect(r.distribution['001']).toHaveLength(6);
    expect(r.distribution['002']).toHaveLength(12);
  });
});

describe('Salle de chaque épreuve partout', () => {
  it('convocations, surveillances, planning des salles et contrôles', () => {
    const el = terminales();
    const exams = [philo, spe1, francais];
    const session = { '001': el.slice(0, 24), '002': el.slice(24) };
    const parEpreuve = {
      philo: { 'Salle polyvalente': el.map(s => s.id) },
      spe1: ids(distributeExam(el, rooms, spe1, { rooms: ['001', '002', '003'], groupBySpecialty: true }).distribution),
    };
    const c = ctx({ students: el, exams, distribution: session, distributionParEpreuve: parEpreuve, rooms });
    // Élève de SVT : polyvalente le jour 1, 003 le jour 2, sa salle habituelle (002) le jour 3
    expect(studentConvocation(c, el[32]).map(l => l.salle)).toEqual(['Salle polyvalente', '003', '002']);
    const needs = buildNeeds(c, c);
    const roomsOf = (i: number) => [...new Set(needs.filter(n => n.examIdx === i && n.room).map(n => n.room))].sort();
    expect(roomsOf(0)).toEqual(['Salle polyvalente']);
    expect(roomsOf(1)).toEqual(['001', '002', '003']);
    expect(roomsOf(2)).toEqual(['001', '002']);
    expect(roomActiveFor(philo, poly, parEpreuve)).toBe(true);
    expect(roomActiveFor(philo, r001, parEpreuve)).toBe(false);
    expect(roomsInUse(session, parEpreuve).has('Salle polyvalente')).toBe(true);
    expect(distributionFor(el, session, parEpreuve, spe1)['003']).toHaveLength(6);
    expect(distributionFor(el, session, parEpreuve, francais)).toBe(session);
    expect(runChecks(c).find(g => g.id === 'affectation')!.issues).toHaveLength(0);
    // Élève retiré de la répartition de l'épreuve : signalé « aucune salle », et non sa salle habituelle
    const sans = { ...parEpreuve, philo: { 'Salle polyvalente': el.slice(1).map(s => s.id) } };
    const idx = roomIndex(session, sans);
    expect(seatFor(el[0].id, philo, idx)).toBeUndefined();
    expect(seatFor(el[0].id, francais, idx)).toBe('001');
    expect(runChecks({ ...c, distributionParEpreuve: sans }).find(g => g.id === 'affectation')!.issues.some(x => x.includes('Philosophie'))).toBe(true);
  });

  it('la répartition de la session ignore les épreuves réparties à part', () => {
    const el = terminales();
    const parEpreuve = { philo: { 'Salle polyvalente': el.map(s => s.id) } };
    // La polyvalente est la seule salle : libre pour la session le jour 3 (pas de conflit avec la philosophie)
    const r = distributeCandidates(el, [poly], [philo, francais], {}, {}, {}, new Map(), parEpreuve);
    expect(r.unplaced).toHaveLength(0);
    expect(r.distribution['Salle polyvalente']).toHaveLength(36);
  });

  it('garder les salles d\'une épreuve pour toute la session', () => {
    const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(id => student('TG1', { id }));
    const merged = mergeIntoSession({ '001': [a, b, c], '002': [d] }, { '101': ['a', 'e'], '002': ['b'] }, [a, b, c, d, e]);
    expect(ids(merged)).toEqual({ '001': ['c'], '002': ['d', 'b'], '101': ['a', 'e'] });
  });

  it('enregistrement dans la session (même format que l\'application Windows)', () => {
    const el = terminales();
    const r = distributeExam(el, rooms, philo, { rooms: ['Salle polyvalente'] });
    let byExam = withExamDistribution(undefined, 'philo', r.distribution);
    expect(byExam.philo['Salle polyvalente']).toHaveLength(36);
    expect(typeof byExam.philo['Salle polyvalente'][0]).toBe('string');
    // Conservé quand on change de session (champ propre à la session)
    expect(pickDataset({ distributionParEpreuve: byExam } as any).distributionParEpreuve).toEqual(byExam);
    byExam = withExamDistribution(byExam, 'philo', null);
    expect(byExam).toEqual({});
  });
});

describe('Aménagements et spécialités', () => {
  it('les élèves à aménagements de spécialités différentes partagent la même salle séparée', () => {
    const el = terminales();
    // 5 tiers-temps de spécialités différentes (MATHS, SES, SVT)
    [0, 1, 20, 21, 30].forEach(i => { el[i].tt = true; });
    const r = distributeExam(el, rooms, spe1, { rooms: ['001', '002', '003', 'Salle polyvalente'], groupBySpecialty: true, papThreshold: 1 });
    expect(r.unplaced).toHaveLength(0);
    const tt = Object.entries(r.distribution).filter(([, l]) => l.some(s => s.tt));
    expect(tt).toHaveLength(1);
    expect(tt[0][1].every(s => s.tt)).toBe(true);
  });
});

describe('Explications quand personne ne compose', () => {
  it('examen blanc sans classe, classes inconnues, date manquante, catégorie sans élève du niveau', () => {
    const el = classOf('3A', 3);
    const blanc = (classes?: string[]) => exam('Maths blanc', '2027-01-10', '08:00', 120, 'BLANC', { classes });
    expect(noCandidateReason(blanc(), el)).toContain('sans classe choisie');
    expect(noCandidateReason(blanc(['3B']), el)).toContain('ne correspond');
    expect(noCandidateReason(blanc(['3A']), el)).toBeUndefined();
    expect(noCandidateReason({ ...blanc(['3A']), date: '' }, el)).toContain('date ou heure');
    expect(noCandidateReason(exam('Philo', '2027-06-15', '08:00', 240, 'BAC'), el)).toContain("aucun élève de la session n'est de ce niveau");
  });

  it('les Secondes d\'un examen blanc sont réparties dans toutes les salles', () => {
    const secondes = [...classOf('2ndA', 15), ...classOf('2nd B', 15)];
    const fr = exam('Français', '2027-01-12', '08:00', 120, 'BLANC', { id: 'frb', classes: ['2ndA', '2ndB'] });
    expect(examCandidates(secondes, fr)).toHaveLength(30);
    // Aucune salle n'est désignée par niveau dans ce scénario : toutes sont disponibles pour la Seconde.
    const secondRooms = rooms.filter(r => r.nom !== 'Salle polyvalente');
    const r = distributeCandidates(secondes, secondRooms, [fr], {});
    expect(r.unplaced).toHaveLength(0);
    expect(r.placedCount).toBe(30);
    expect(distributeExam(secondes, secondRooms, fr, { rooms: ['001', '002'] }).placedCount).toBe(30);
  });
});
