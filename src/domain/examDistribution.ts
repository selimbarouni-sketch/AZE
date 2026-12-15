/**
 * Répartition des candidats d'une seule épreuve (salle différente selon l'épreuve).
 *
 * Exemple : la philosophie en salle polyvalente le jour 1, puis les spécialités en salles 001 et 002.
 * Mêmes règles que la répartition de la session :
 *  - capacité à chaque instant, y compris avec les autres épreuves et les autres sessions au même moment ;
 *  - jamais deux niveaux dans une salle au même moment ;
 *  - élèves à aménagements regroupés à partir du seuil (salle aménagée en priorité).
 * En option, les élèves de Terminale sont regroupés selon la spécialité qu'ils passent pendant l'épreuve.
 * En option, les classes ne sont pas mélangées : une classe par salle (hors salle séparée des aménagements),
 * et la salle est signalée quand la place manque pour les séparer.
 *
 * Format enregistré dans la session : `distributionParEpreuve` = identifiant d'épreuve → salle → identifiants
 * d'élèves (même format que l'application Windows, qui relit et réécrit les mêmes données).
 */
import { Exam, Room, Student } from '../types';
import { candidateWindows, fmtMin, isAmenage, levelOf, NIVEAU_LABELS, Niveau, peakOccupancy, roomIndex, seatFor, TimeWindow } from './enrollment';
import { studentSpecialtyFor } from './disciplines';
import { ByExam, DEFAULT_PAP_THRESHOLD, DistributionResult, Occ, sessionOccupancy, UnplacedCandidate } from './distribution';

export interface ExamDistributionOptions {
  /** Salles utilisées pour cette épreuve, dans l'ordre de remplissage. */
  rooms: string[];
  /** Terminale : chaque salle ne reçoit que des élèves qui passent la même spécialité. */
  groupBySpecialty?: boolean;
  /** Seuil d'élèves à aménagements déclenchant une salle séparée. */
  papThreshold?: number;
  /** Jamais deux niveaux dans une même salle au même moment. */
  separateLevels?: boolean;
  /** Une seule classe par salle (hors salle séparée des aménagements). */
  noClassMixing?: boolean;
}

const isAmenRoom = (r: Room) => !!(r.isTT || r.isAmen);
const naturel = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true });

/** Spécialité passée par l'élève pendant l'épreuve (choix de l'élève, « Spécialité 1/2 », ou spécialité de l'épreuve). */
export function specialtyTaken(s: Student, exam: Exam): string {
  return ((studentSpecialtyFor(s, exam) || exam.specialty || '') + '').trim().toUpperCase();
}

/** Candidats de l'épreuve (ceux qui la passent). */
export const examCandidates = (students: Student[], exam: Exam) => students.filter(s => candidateWindows(s, exam).length > 0);

/** Plusieurs spécialités différentes parmi les Terminales de l'épreuve (l'option de regroupement a un sens). */
export const hasSeveralSpecialties = (exam: Exam, candidates: Student[]) =>
  new Set(candidates.filter(s => levelOf(s.classe) === 'Tle').map(s => specialtyTaken(s, exam)).filter(Boolean)).size > 1;

/** Occupation des salles pendant l'épreuve par les autres épreuves de la session (et par les autres sessions). */
export function occupancyAround(view: { name: string; students: Student[]; exams: Exam[]; distribution: Record<string, Student[]>; distributionParEpreuve?: ByExam; session?: { label: string } },
  exam: Exam, external: Map<string, Occ[]> = new Map()): Map<string, Occ[]> {
  const out = new Map<string, Occ[]>();
  const push = (k: string, v: Occ[]) => { if (!out.has(k)) out.set(k, []); out.get(k)!.push(...v); };
  external.forEach((v, k) => push(k, v));
  const others = view.exams.filter(x => x !== exam && (!x.id || x.id !== exam.id));
  sessionOccupancy(view.students, others, view.distribution, view.session?.label || view.name, view.distributionParEpreuve).forEach((v, k) => push(k, v));
  return out;
}

function fits(room: Room, occ: Occ[], add: TimeWindow[], level: Niveau | null, separate: boolean): string | null {
  for (const w of add) {
    const same = occ.filter(o => o.date === w.date && o.start < w.end && w.start < o.end);
    const clash = separate ? same.find(o => o.level !== level) : undefined;
    if (clash) return `Salle ${room.nom} occupée par un autre niveau le ${w.date} à ${fmtMin(Math.max(w.start, clash.start))} (${clash.session ? clash.session + ', ' : ''}${clash.level ? NIVEAU_LABELS[clash.level] : 'autre niveau'}).`;
    const { peak, at } = peakOccupancy([...same, w]);
    if (peak > room.capacite) return `Capacité insuffisante : salles choisies pleines (ex. ${room.nom} le ${w.date} à ${fmtMin(at)}).`;
  }
  return null;
}

/** Calcule la répartition d'une épreuve dans les salles choisies (rien n'est enregistré). */
export function distributeExam(students: Student[], rooms: Room[], exam: Exam, options: ExamDistributionOptions,
  around: Map<string, Occ[]> = new Map(), before: Map<string, string> = new Map()): DistributionResult {
  const opts = { groupBySpecialty: false, papThreshold: DEFAULT_PAP_THRESHOLD, separateLevels: true, noClassMixing: false, ...options };
  const byName = new Map(rooms.map(r => [r.nom, r] as const));
  const chosen = [...new Set(opts.rooms)].map(n => byName.get(n)).filter((r): r is Room => !!r);
  const occupancy = new Map<string, Occ[]>();
  around.forEach((v, k) => occupancy.set(k, [...v]));
  const distribution: Record<string, Student[]> = {};
  const speIn = new Map<string, Set<string>>();
  const kind = new Map<string, 'pap' | 'std'>();
  const mixed = new Set<string>();
  const warnings: string[] = [];
  const unplaced: UnplacedCandidate[] = [];
  const candidates = examCandidates(students, exam);
  const level = (s: Student) => levelOf(s.classe);
  const amen = new Map<string, number>();
  candidates.filter(isAmenage).forEach(s => amen.set(level(s) || '', (amen.get(level(s) || '') || 0) + 1));
  const wantsPap = (s: Student) => isAmenage(s) && (amen.get(level(s) || '') || 0) >= opts.papThreshold;
  const bySpe = (s: Student) => !!opts.groupBySpecialty && level(s) === 'Tle';
  // Élèves à aménagements séparés : regroupés ensemble, quelle que soit leur spécialité
  // Classes séparées : le groupe d'un élève est aussi sa classe
  const key = (s: Student) => wantsPap(s) ? '' : `${bySpe(s) ? specialtyTaken(s, exam) : ''}${opts.noClassMixing ? `|${s.classe}` : ''}`;
  const grouped = (s: Student) => !wantsPap(s) && (bySpe(s) || !!opts.noClassMixing);

  const place = (s: Student, r: Room, k: 'pap' | 'std') => {
    (distribution[r.nom] ||= []).push(s);
    if (!occupancy.has(r.nom)) occupancy.set(r.nom, []);
    occupancy.get(r.nom)!.push(...candidateWindows(s, exam).map(w => ({ date: w.date, start: w.start, end: w.end, level: level(s) })));
    if (!speIn.has(r.nom)) speIn.set(r.nom, new Set());
    speIn.get(r.nom)!.add(key(s));
    if (!kind.has(r.nom)) kind.set(r.nom, k);
  };

  // Ordre : élèves à aménagements séparés d'abord (salles aménagées), puis groupes de la plus nombreuse à la moins nombreuse
  const sizes = new Map<string, number>();
  candidates.filter(s => !wantsPap(s)).forEach(s => sizes.set(key(s), (sizes.get(key(s)) || 0) + 1));
  const order = [...candidates].sort((a, b) =>
    Number(wantsPap(b)) - Number(wantsPap(a)) ||
    (level(a) || '~').localeCompare(level(b) || '~') ||
    (!wantsPap(a) ? ((sizes.get(key(b)) || 0) - (sizes.get(key(a)) || 0) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)) : 0) ||
    naturel(a.classe, b.classe) ||
    a.nom.localeCompare(b.nom, 'fr') ||
    a.prenom.localeCompare(b.prenom, 'fr'));

  let lastReason: string | null = null;
  const choose = (s: Student, k: 'pap' | 'std', preferAmen: boolean, allowMix: boolean): Room | undefined => {
    const windows = candidateWindows(s, exam);
    const possible = chosen.filter(r => {
      if (kind.has(r.nom) && kind.get(r.nom) !== k) return false;
      const why = fits(r, occupancy.get(r.nom) || [], windows, level(s), opts.separateLevels);
      if (why) { lastReason = why; return false; }
      return true;
    });
    if (!possible.length) return undefined;
    const used = (r: Room) => (distribution[r.nom]?.length || 0) > 0;
    const sameGroup = (r: Room) => used(r) && speIn.get(r.nom)?.size === 1 && speIn.get(r.nom)!.has(key(s));
    // Tri stable : salles aménagées en tête (ou en queue), ordre de remplissage conservé sinon
    const pref = (l: Room[]) => [...l].sort((a, b) => preferAmen ? Number(isAmenRoom(b)) - Number(isAmenRoom(a)) : Number(isAmenRoom(a)) - Number(isAmenRoom(b)));
    // 1. salle déjà ouverte pour le même groupe ; 2. salle vide ; 3. (si permis) salle d'un autre groupe
    return pref(possible.filter(sameGroup))[0] || pref(possible.filter(r => !used(r)))[0] || (allowMix ? pref(possible)[0] : undefined);
  };

  order.forEach(s => {
    const pap = wantsPap(s);
    const k = pap ? 'pap' : 'std';
    let r = choose(s, k, pap, !grouped(s));
    if (!r && grouped(s)) {
      r = choose(s, k, false, true);
      if (r) mixed.add(r.nom);
    }
    if (!r && pap) {
      r = choose(s, 'std', false, true);
      if (r) warnings.push(`${s.nom} ${s.prenom} (${s.classe}) : pas de salle séparée libre pour les aménagements, placé(e) avec les autres candidats.`);
    }
    if (r) { place(s, r, kind.get(r.nom) || k); return; }
    unplaced.push({
      student: s,
      reason: chosen.length === 0 ? "Aucune salle n'est choisie pour cette épreuve." : lastReason || 'Capacité insuffisante dans les salles choisies.',
      suggestions: chosen.length === 0
        ? ["Cochez les salles de l'épreuve."]
        : ["Ajouter une salle à l'épreuve ou augmenter une capacité.", 'Vérifier les autres épreuves au même moment dans ces salles.'],
    });
  });
  [...mixed].sort(naturel).forEach(m => {
    const list = (distribution[m] || []).filter(x => !wantsPap(x));
    const classes = [...new Set(list.map(x => x.classe))].sort(naturel);
    const spes = new Set(list.filter(bySpe).map(x => specialtyTaken(x, exam)));
    if (opts.noClassMixing && classes.length > 1) warnings.push(`${m} : classes ${classes.join(', ')} ensemble (pas assez de salles pour séparer les classes).`);
    if (spes.size > 1) warnings.push(`${m} : plusieurs spécialités dans la salle (pas assez de salles pour les séparer).`);
  });

  const moved: DistributionResult['moved'] = [];
  Object.entries(distribution).forEach(([room, list]) => list.forEach(s => {
    const from = before.get(s.id);
    if (from !== room) moved.push({ studentId: s.id, from, to: room });
  }));
  const levels = [...new Set(candidates.map(level))].map(l => ({
    niveau: l,
    candidats: candidates.filter(s => level(s) === l).length,
    amenages: amen.get(l || '') || 0,
    salleSeparee: (amen.get(l || '') || 0) >= opts.papThreshold,
    salles: chosen.map(r => r.nom),
    places: chosen.reduce((a, r) => a + r.capacite, 0),
  }));
  return { distribution, unplaced, moved, placedCount: Object.values(distribution).reduce((a, l) => a + l.length, 0), warnings, levels };
}

/** Salle actuelle de chaque candidat pour l'épreuve (pour compter les changements). */
export function seatsBefore(students: Student[], exam: Exam, distribution: Record<string, Student[]>, byExam?: ByExam): Map<string, string> {
  const idx = roomIndex(distribution, byExam);
  const out = new Map<string, string>();
  students.forEach(s => { const r = seatFor(s.id, exam, idx); if (r) out.set(s.id, r); });
  return out;
}

/** Enregistre (ou retire, avec `null`) la répartition propre d'une épreuve. */
export function withExamDistribution(byExam: ByExam | undefined, examId: string, dist: Record<string, (Student | string)[]> | null): ByExam {
  const next: ByExam = { ...(byExam || {}) };
  if (dist === null) { delete next[examId]; return next; }
  next[examId] = Object.fromEntries(Object.entries(dist)
    .map(([room, list]) => [room, (list || []).map(x => (typeof x === 'string' ? x : x.id))] as const)
    .filter(([, ids]) => ids.length > 0));
  return next;
}

/** Les salles de l'épreuve deviennent la salle habituelle de ses candidats (toute la session). */
export function mergeIntoSession(distribution: Record<string, Student[]>, own: Record<string, string[]>, students: Student[]): Record<string, Student[]> {
  const byId = new Map(students.map(s => [s.id, s]));
  const moving = new Set(Object.values(own).flat());
  const next: Record<string, Student[]> = {};
  Object.entries(distribution || {}).forEach(([room, list]) => { next[room] = (list || []).filter(s => !moving.has(s.id)); });
  Object.entries(own).forEach(([room, ids]) => ids.forEach(id => {
    const s = byId.get(id);
    if (s) (next[room] ||= []).push(s);
  }));
  return Object.fromEntries(Object.entries(next).filter(([, l]) => l.length > 0));
}

/** Salles utilisées par la session : salles habituelles et salles des épreuves réparties à part. */
export function roomsInUse(distribution: Record<string, Student[]>, byExam?: ByExam): Set<string> {
  const out = new Set(Object.entries(distribution || {}).filter(([, l]) => (l || []).length > 0).map(([r]) => r));
  Object.values(byExam || {}).forEach(d => Object.entries(d || {}).forEach(([r, ids]) => { if ((ids || []).length) out.add(r); }));
  return out;
}

/** La salle sert-elle pendant l'épreuve ? Répartition propre à l'épreuve, sinon salle imposée, sinon toutes. */
export function roomActiveFor(exam: Exam, room: Pick<Room, 'nom' | 'isSpecial'>, byExam?: ByExam): boolean {
  const own = exam.id ? byExam?.[exam.id] : undefined;
  if (own) return (own[room.nom]?.length || 0) > 0 || !!room.isSpecial;
  return !exam.forcedRoom || room.nom === exam.forcedRoom;
}
