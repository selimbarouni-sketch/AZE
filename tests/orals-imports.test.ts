import { describe, expect, it } from 'vitest';
import { classOf, exam, student, teacher } from './fixtures';
import { generateDaySlots, moveOralCandidate, scheduleOrals, DEFAULT_ORAL_RULES } from '../src/domain/orals';
import { FIELDS, applyImportPlan, autoMap, buildImportPlan, detectHeaderRow, parseCsv, parseSlots } from '../src/domain/imports';
import { migrateDb, switchDataset, emptyDataset, pickDataset } from '../src/domain/store';
import { OralConfig, Student, DB } from '../src/types';

const cfg = (juries: OralConfig['juries'], extra: Partial<OralConfig> = {}): OralConfig => ({
  type: 'Français', dates: ['2026-06-08', '2026-06-09'], startTime: '08:00', endTime: '17:00',
  durationPrep: 30, durationPassage: 20, breakTime: 10, juries, ...extra,
});
const jury = (id: string, teachers: string[] = []) => ({ id, name: id, room: `S-${id}`, teachers, slots: [] });

describe('Scénario 4 – Session EAF avec plusieurs jurys et de nombreux candidats', () => {
  it('calcule les horaires selon les règles (préparation, passage, pause, déjeuner)', () => {
    const slots = generateDaySlots(cfg([]), { ...DEFAULT_ORAL_RULES, lunchStart: '12:00', lunchEnd: '13:30' }, '2026-06-08');
    expect(slots[0]).toEqual({ date: '2026-06-08', start: '08:30', end: '08:50' });
    expect(slots[1].start).toBe('09:00');
    expect(slots.some(s => s.start < '13:30' && s.end > '12:00')).toBe(false);
    expect(slots.find(s => s.start >= '13:30')!.start).toBe('13:30');
    expect(slots[slots.length - 1].end <= '17:00').toBe(true);
  });

  it('place 90 candidats sur 4 jurys, sans doublon, dans l\'ordre demandé', () => {
    const students = [...classOf('1G1', 30), ...classOf('1G2', 30), ...classOf('1G3', 30)];
    // 14 passages par jour et par jury (8h30-11h30, 13h30-16h30) × 2 jours × 4 jurys = 112 créneaux
    const res = scheduleOrals(students, cfg([jury('J1'), jury('J2'), jury('J3'), jury('J4')]), { exams: [], teachers: [], busy: new Map() });
    expect(res.freeSlots).toBe(112 - 90);
    expect(res.unplaced).toEqual([]);
    expect(res.placed).toBe(90);
    const assigned = res.juries.flatMap(j => j.slots.filter(s => s.studentId).map(s => ({ ...s, j: j.id })));
    expect(new Set(assigned.map(a => a.studentId)).size).toBe(90);
    // Ordre : classe puis nom → horaires non décroissants
    const order = [...students].sort((a, b) => a.classe.localeCompare(b.classe) || a.nom.localeCompare(b.nom));
    const time = (id: string) => { const a = assigned.find(x => x.studentId === id)!; return `${a.date} ${a.start}`; };
    for (let i = 1; i < order.length; i++) expect(time(order[i].id) >= time(order[i - 1].id)).toBe(true);
  });

  it('évite les écrits simultanés et les examinateurs de la classe du candidat', () => {
    const s1 = student('1G1');
    const ecrit = exam('Français écrit', '2026-06-08', '08:00', 240, 'EAF');
    const prof = teacher('LETTRES', 'Lettres', { classes: ['1G1'] });
    const res = scheduleOrals([s1], cfg([jury('J1', ['LETTRES P']), jury('J2', ['AUTRE P'])]), { exams: [ecrit], teachers: [prof, teacher('AUTRE', 'Lettres')], busy: new Map() });
    const slot = res.juries.flatMap(j => j.slots.map(s => ({ ...s, j: j.id }))).find(s => s.studentId === s1.id)!;
    expect(slot.j).toBe('J2');
    // Préparation (30 min) après la fin de l'écrit à 12:00
    expect(slot.date === '2026-06-09' || slot.start >= '12:30').toBe(true);
  });

  it('déplacement manuel : refusé s\'il viole une contrainte, échange sinon', () => {
    const a = student('1G1'), b = student('1G2');
    const ecrit = exam('Écrit', '2026-06-08', '08:00', 60, 'EAF', { id: 'e1' });
    const c = cfg([jury('J1')], { dates: ['2026-06-08'] });
    const input = { exams: [ecrit], teachers: [], busy: new Map() };
    // b est dispensé de l'écrit : il peut passer tôt, a non
    const bFree: Student = { ...b, dispenses: ['e1'] };
    const res = scheduleOrals([a, bFree], c, input, { order: 'liste' });
    const j = res.juries[0];
    const idxB = j.slots.findIndex(s => s.studentId === bFree.id);
    const idxA = j.slots.findIndex(s => s.studentId === a.id);
    expect(idxB).toBe(0);
    const refused = moveOralCandidate(res.juries, a.id, 'J1', 0, [a, bFree], c, input);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toMatch(/Épreuve écrite simultanée/);
    // Échange refusé : a reviendrait sur le créneau de l'écrit
    const swap = moveOralCandidate(res.juries, bFree.id, 'J1', idxA, [a, bFree], c, input);
    expect(swap.ok).toBe(false);
    if (!swap.ok) expect(swap.reason).toMatch(/^Échange impossible/);
    // Déplacement vers un créneau libre : accepté, l'ancien créneau est libéré
    const last = j.slots.length - 1;
    const ok = moveOralCandidate(res.juries, bFree.id, 'J1', last, [a, bFree], c, input);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.juries![0].slots[last].studentId).toBe(bFree.id);
      expect(ok.juries![0].slots[idxB].studentId).toBeUndefined();
    }
    // L'original n'est pas modifié
    expect(res.juries[0].slots[idxB].studentId).toBe(bFree.id);
  });

  it('signale les candidats impossibles à placer', () => {
    const res = scheduleOrals(classOf('1G1', 40), cfg([jury('J1')], { dates: ['2026-06-08'], endTime: '10:00' }), { exams: [], teachers: [], busy: new Map() });
    expect(res.unplaced.length).toBe(40 - res.placed);
    expect(res.unplaced[0].reason).toMatch(/Plus aucun créneau libre/);
  });
});

describe('Scénario 11 – Import avec doublons et colonnes manquantes', () => {
  const csv = 'Liste des élèves\nPrénom;Nom;Classe;Tiers-temps\nMarie;Dupont;3A;oui\nLéo;Martin;3B;\nMarie;Dupont;3A;oui\nSans;;3A;\n';

  it('détecte l\'en-tête, ne confond pas « Prénom » et « Nom », signale doublons et lignes incomplètes', () => {
    const rows = parseCsv(csv);
    const h = detectHeaderRow('eleves', rows);
    expect(h).toBe(1);
    const mapping = autoMap('eleves', rows[h]);
    expect(mapping.prenom).toBe(0);
    expect(mapping.nom).toBe(1);
    expect(mapping.classe).toBe(2);
    const plan = buildImportPlan('eleves', rows.slice(h + 1), mapping, [], [], h + 2);
    expect(plan.counts).toEqual({ nouveau: 2, identique: 0, mise_a_jour: 0, erreur: 1, doublon: 1 });
    expect(plan.rows[2].errors[0]).toBe('Doublon de la ligne 3');
    expect(plan.rows[3]).toMatchObject({ line: 6, status: 'erreur', errors: ['Nom manquant'] });
    expect(plan.rows[0].record).toMatchObject({ nom: 'DUPONT', prenom: 'Marie', tt: true });
  });

  it('signale une colonne obligatoire absente', () => {
    const rows = parseCsv('Nom,Prénom\nDupont,Marie\n');
    const plan = buildImportPlan('eleves', rows.slice(1), autoMap('eleves', rows[0]), []);
    expect(plan.missingRequired).toEqual(['Classe']);
    expect(plan.rows[0].errors).toEqual(['Classe manquant']);
  });

  it('ne remplace jamais silencieusement : mise à jour seulement si demandée, aucune suppression', () => {
    const existing: Student[] = [{ id: 'keep', nom: 'DUPONT', prenom: 'Marie', classe: '3A', sexe: 'F', tt: false, grades: { maths: 12 } }, { id: 'other', nom: 'ZED', prenom: 'Z', classe: '3C', sexe: 'M', tt: false, grades: {} }];
    const rows = parseCsv('Nom;Prénom;Classe;Tiers-temps\nDupont;Marie;3A;oui\nNouveau;Né;3B;\n');
    const plan = buildImportPlan('eleves', rows.slice(1), autoMap('eleves', rows[0]), existing);
    expect(plan.rows[0]).toMatchObject({ status: 'mise_a_jour', matchId: 'keep', changes: ['Tiers-temps (facultatif) : non → oui'] });
    const noUpdate = applyImportPlan('eleves', existing, plan, false);
    expect(noUpdate).toMatchObject({ added: 1, updated: 0, skipped: 1 });
    expect(noUpdate.items.find(s => s.id === 'keep')!.tt).toBe(false);
    const withUpdate = applyImportPlan('eleves', existing, plan, true);
    const kept = withUpdate.items.find(s => s.id === 'keep')!;
    expect(kept.tt).toBe(true);
    expect(kept.grades).toEqual({ maths: 12 }); // données existantes conservées
    expect(withUpdate.items).toHaveLength(3);
  });

  it('import Pronote « NOM Prénom » en une colonne, et enseignants avec disponibilités', () => {
    const rows = parseCsv('Élève;Classe\nDE LA FONTAINE Jean-Paul;1G2\n');
    const plan = buildImportPlan('eleves', rows.slice(1), autoMap('eleves', rows[0]), []);
    expect(plan.missingRequired).toEqual([]);
    expect(plan.rows[0].record).toMatchObject({ nom: 'DE LA FONTAINE', prenom: 'Jean-Paul', classe: '1G2' });
    const t = parseCsv('Nom;Prénom;Discipline;Indisponibilités;Max surveillances\nMartin;Claire;Lettres;12/05/2026 14h-17h;x\n');
    const tp = buildImportPlan('enseignants', t.slice(1), autoMap('enseignants', t[0]), []);
    expect(tp.rows[0].status).toBe('erreur');
    expect(tp.rows[0].errors).toEqual(['Maximum de surveillances invalide : « x »']);
    expect(tp.rows[0].record.unavailabilitySlots).toEqual([{ date: '2026-05-12', start: '14:00', end: '17:00' }]);
  });

  it('les salles ne s\'importent pas (création manuelle uniquement)', () => {
    expect(Object.keys(FIELDS)).toEqual(['eleves', 'enseignants', 'stage']);
  });

  it('plages horaires', () => {
    expect(parseSlots('2026-05-11 08:00-12:00 ; 12/05/2026')).toEqual({ slots: [{ date: '2026-05-11', start: '08:00', end: '12:00' }, { date: '2026-05-12', start: '00:00', end: '23:59' }], weekly: [], errors: [] });
    expect(parseSlots('lundi matin ; vendredi 14h-17h, mercredi')).toEqual({ slots: [], weekly: [
      { weekday: 1, start: '07:00', end: '12:30' }, { weekday: 5, start: '14:00', end: '17:00' }, { weekday: 3, start: '00:00', end: '23:59' },
    ], errors: [] });
    expect(parseSlots('19/05/2026 après-midi').slots).toEqual([{ date: '2026-05-19', start: '12:30', end: '19:00' }]);
    expect(parseSlots('bientôt').errors).toHaveLength(1);
  });
});

describe('Sessions et migration', () => {
  const legacy = (): DB => ({
    config: { schoolName: '', year: '2026', logo: '', nbSurv: 1, director: { civ: '', name: '' }, signature: '', scienceSubjects: [], city: '', examType: 'DNB Blanc' },
    rooms: [], teachers: [{ id: 1, civ: 'Mme', nom: 'ADDAD', prenom: 'X', matiere: 'Philo' }, { id: 2, civ: 'M.', nom: 'B', prenom: 'Y', matiere: 'EPS' }],
    students: [student('3A')], distribution: {}, planning: { '0_VOLANT_0_1': 'B Y', '0_101_std_0_0': 'B Y' }, exams: [exam('Maths', '2026-05-11', '08:00', 120, 'DNB', { id: undefined })],
    corrections: { settings: {}, lots: {} }, locked: {},
    datasets: { 'DNB Blanc': emptyDataset({ label: '', year: '', examType: 'DNB', status: 'brouillon' }), 'BAC Blanc': { ...emptyDataset({ label: 'BAC', year: '2026', examType: 'BAC', status: 'brouillon' }), students: [student('TG1')] } },
    uiState: { activeDataset: 'DNB Blanc', locked: {}, isAdmin: true },
  } as DB);

  it('migre sans perte : identifiants d\'épreuves, clés de volants, exclusions historiques', () => {
    const { db, notes } = migrateDb(legacy());
    expect(db.schemaVersion).toBe(5);
    expect(Object.values(db.datasets).every(d => d.session?.status === 'preparation')).toBe(true);
    expect(db.exams[0].id).toBeTruthy();
    expect(db.planning).toEqual({ '0_VOLANT_std_0_1': 'B Y', '0_101_std_0_0': 'B Y' });
    expect(db.teachers[0].excludeFromAutoPlanning).toBe(true);
    expect(db.teachers[1].excludeFromAutoPlanning).toBeUndefined();
    expect(db.students).toHaveLength(1);
    expect(db.datasets['DNB Blanc'].students).toHaveLength(1);
    expect(notes.length).toBeGreaterThan(0);
    expect(migrateDb(db).db).toBe(db); // idempotent
  });

  it('change de session sans mélanger les données', () => {
    const { db } = migrateDb(legacy());
    const bac = switchDataset(db, 'BAC Blanc');
    expect(bac.uiState.activeDataset).toBe('BAC Blanc');
    expect(bac.students.map(s => s.classe)).toEqual(['TG1']);
    expect(bac.planning).toEqual({});
    expect(bac.datasets['DNB Blanc'].students.map(s => s.classe)).toEqual(['3A']);
    const back = switchDataset(bac, 'DNB Blanc');
    expect(back.students.map(s => s.classe)).toEqual(['3A']);
    expect(Object.keys(back.planning)).toHaveLength(2);
    expect(pickDataset(back).students).toHaveLength(1);
  });
});

describe('Schéma 3', () => {
  it('une base déjà au schéma 2 avec des sessions « brouillon » passe « en préparation »', () => {
    const v2 = { ...migrateDb({ config: { year: '2026', examType: 'DNB Blanc' }, rooms: [], teachers: [], students: [], distribution: {}, planning: {}, exams: [], corrections: { settings: {}, lots: {} }, locked: {}, datasets: {}, uiState: { activeDataset: 'DNB Blanc', locked: {}, isAdmin: true } } as any).db };
    const back: any = { ...v2, schemaVersion: 2, session: { ...v2.session, status: 'brouillon' } };
    back.datasets = { 'DNB Blanc': { ...v2.datasets['DNB Blanc'], session: { ...v2.datasets['DNB Blanc'].session, status: 'brouillon' } } };
    const { db } = migrateDb(back);
    expect(db.schemaVersion).toBe(5);
    expect(db.session?.status).toBe('preparation');
    expect(db.datasets['DNB Blanc'].session?.status).toBe('preparation');
  });
});
