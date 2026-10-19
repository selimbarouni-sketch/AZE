/**
 * Moteur de répartition des candidats dans les salles.
 *
 * Modèle conservé : une salle par candidat pour la session (format `distribution`
 * historique, utilisé par toutes les convocations et listes). La contrainte de capacité
 * est vérifiée au créneau près : deux groupes qui ne composent jamais en même temps
 * peuvent partager une salle. Les salles forcées d'une épreuve (ex. Philosophie)
 * sont prises en compte dans l'occupation.
 *
 * Contraintes obligatoires (jamais contournées) :
 *  - capacité de chaque salle à chaque instant ;
 *  - candidats tiers-temps uniquement en salle TT / aménagée (sauf option explicite) ;
 *  - salles « spéciales » exclues de la répartition automatique ;
 *  - candidats verrouillés conservés dans leur salle.
 */
import { Exam, Room, Student } from '../types';
import { getLevelRank } from '../lib/utils';
import { TimeWindow, candidateWindows, isTT, peakOccupancy, roomIndex, fmtMin } from './enrollment';

export interface DistributionOptions {
  /** 'completer' garde les affectations existantes ; 'reconstruire' repart de zéro (hors verrouillés). */
  mode: 'completer' | 'reconstruire';
  /** Éviter de mélanger les niveaux dans une même salle. */
  separateLevels: boolean;
  /** Regrouper les élèves d'une même classe. */
  groupByClass: boolean;
  /** Autoriser des candidats sans tiers-temps dans les salles TT (désactivé par défaut). */
  allowStdInTTRooms: boolean;
}

export const DEFAULT_DISTRIBUTION_OPTIONS: DistributionOptions = {
  mode: 'reconstruire',
  separateLevels: true,
  groupByClass: true,
  allowStdInTTRooms: false,
};

export interface UnplacedCandidate {
  student: Student;
  reason: string;
  suggestions: string[];
}

export interface DistributionResult {
  distribution: Record<string, Student[]>;
  unplaced: UnplacedCandidate[];
  moved: { studentId: string; from?: string; to: string }[];
  placedCount: number;
}

interface Occ { date: string; start: number; end: number }

const roomAccepts = (room: Room, student: Student, opts: DistributionOptions) => {
  if (room.isSpecial) return false;
  const ttRoom = room.isTT || room.isAmen;
  if (isTT(student)) return ttRoom;
  return !ttRoom || opts.allowStdInTTRooms;
};

/** Occupation induite par les salles forcées des épreuves. */
function forcedOccupancy(students: Student[], exams: Exam[]): Map<string, Occ[]> {
  const occ = new Map<string, Occ[]>();
  exams.forEach(exam => {
    if (!exam.forcedRoom) return;
    students.forEach(s => {
      candidateWindows(s, exam).forEach(w => {
        if (!occ.has(exam.forcedRoom!)) occ.set(exam.forcedRoom!, []);
        occ.get(exam.forcedRoom!)!.push(w);
      });
    });
  });
  return occ;
}

/** Créneaux pendant lesquels le candidat occupe sa salle « habituelle ». */
function homeWindows(student: Student, exams: Exam[]): TimeWindow[] {
  return exams.filter(e => !e.forcedRoom).flatMap(e => candidateWindows(student, e));
}

function fits(room: Room, occ: Occ[], add: TimeWindow[]): { ok: boolean; overflow?: { date: string; at: number; peak: number } } {
  for (const w of add) {
    const sameDay = occ.filter(o => o.date === w.date && o.start < w.end && w.start < o.end);
    const { peak, at } = peakOccupancy([...sameDay, w]);
    if (peak > room.capacite) return { ok: false, overflow: { date: w.date, at, peak } };
  }
  return { ok: true };
}

export function distributeCandidates(
  students: Student[],
  rooms: Room[],
  exams: Exam[],
  current: Record<string, Student[]>,
  locks: Record<string, boolean> = {},
  options: Partial<DistributionOptions> = {},
): DistributionResult {
  const opts = { ...DEFAULT_DISTRIBUTION_OPTIONS, ...options };
  const currentIdx = roomIndex(current);
  const byId = new Map(students.map(s => [s.id, s]));

  const distribution: Record<string, Student[]> = {};
  const occupancy = new Map<string, Occ[]>();
  forcedOccupancy(students, exams).forEach((v, k) => occupancy.set(k, [...v]));
  const levelsIn = new Map<string, Set<number>>();
  const classesIn = new Map<string, Set<string>>();

  const place = (s: Student, roomName: string) => {
    if (!distribution[roomName]) distribution[roomName] = [];
    distribution[roomName].push(s);
    if (!occupancy.has(roomName)) occupancy.set(roomName, []);
    occupancy.get(roomName)!.push(...homeWindows(s, exams));
    if (!levelsIn.has(roomName)) levelsIn.set(roomName, new Set());
    levelsIn.get(roomName)!.add(getLevelRank(s.classe));
    if (!classesIn.has(roomName)) classesIn.set(roomName, new Set());
    classesIn.get(roomName)!.add(s.classe);
  };

  // 1. Candidats conservés : verrouillés, puis (mode compléter) déjà placés
  const kept = new Set<string>();
  students.forEach(s => {
    const r = currentIdx.get(s.id);
    if (!r) return;
    if (locks[s.id] || opts.mode === 'completer') {
      place(byId.get(s.id)!, r);
      kept.add(s.id);
    }
  });

  // 2. Candidats à placer : ceux qui passent au moins une épreuve en salle habituelle
  const toPlace = students
    .filter(s => !kept.has(s.id) && homeWindows(s, exams).length > 0)
    .sort((a, b) =>
      Number(isTT(b)) - Number(isTT(a)) ||
      getLevelRank(a.classe) - getLevelRank(b.classe) ||
      a.classe.localeCompare(b.classe) ||
      a.nom.localeCompare(b.nom) ||
      a.prenom.localeCompare(b.prenom));

  const usableRooms = [...rooms].filter(r => !r.isSpecial).sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', { numeric: true }));
  const unplaced: UnplacedCandidate[] = [];

  toPlace.forEach(s => {
    const windows = homeWindows(s, exams);
    const level = getLevelRank(s.classe);
    let best: { room: Room; score: number } | null = null;
    let lastOverflow: { room: string; date: string; at: number; peak: number } | null = null;

    usableRooms.forEach((room, order) => {
      if (!roomAccepts(room, s, opts)) return;
      const res = fits(room, occupancy.get(room.nom) || [], windows);
      if (!res.ok) {
        if (res.overflow) lastOverflow = { room: room.nom, ...res.overflow };
        return;
      }
      const lv = levelsIn.get(room.nom);
      const cl = classesIn.get(room.nom);
      let score = 0;
      if (opts.groupByClass && cl?.has(s.classe)) score += 30;
      if (lv?.has(level)) score += 20;
      if (opts.separateLevels && lv && lv.size > 0 && !lv.has(level)) score -= 50;
      if ((distribution[room.nom]?.length || 0) > 0) score += 5; // remplir avant d'ouvrir une salle
      score -= order * 0.01; // ordre stable
      if (!best || score > best.score) best = { room, score };
    });

    if (best) {
      place(s, (best as { room: Room }).room.nom);
      return;
    }

    // Aucune salle possible : expliquer précisément et proposer des solutions
    const suggestions: string[] = [];
    const compatible = usableRooms.filter(r => roomAccepts(r, s, opts));
    let reason: string;
    if (compatible.length === 0) {
      reason = isTT(s)
        ? 'Aucune salle tiers-temps ou aménagée n\'est définie.'
        : 'Aucune salle standard n\'est définie.';
      suggestions.push(isTT(s) ? 'Créer une salle tiers-temps (Préparer > Salles).' : 'Créer une salle standard (Préparer > Salles).');
    } else {
      const o = lastOverflow as { room: string; date: string; at: number; peak: number } | null;
      reason = o
        ? `Capacité insuffisante : toutes les salles compatibles sont pleines (ex. ${o.room} le ${o.date} à ${fmtMin(o.at)}).`
        : 'Capacité insuffisante dans les salles compatibles.';
      suggestions.push('Augmenter la capacité d\'une salle ou ajouter une salle.');
      if (!isTT(s)) {
        const ttFree = rooms.filter(r => (r.isTT || r.isAmen) && !r.isSpecial && fits(r, occupancy.get(r.nom) || [], windows).ok);
        if (ttFree.length) suggestions.push(`Autoriser les candidats standard en salle TT (places libres : ${ttFree.map(r => r.nom).join(', ')}).`);
      }
      suggestions.push('Décaler une épreuve simultanée sur un autre créneau.');
    }
    unplaced.push({ student: s, reason, suggestions });
  });

  const moved: DistributionResult['moved'] = [];
  Object.entries(distribution).forEach(([room, list]) => {
    list.forEach(s => {
      const from = currentIdx.get(s.id);
      if (from !== room) moved.push({ studentId: s.id, from, to: room });
    });
  });

  return {
    distribution,
    unplaced,
    moved,
    placedCount: Object.values(distribution).reduce((a, l) => a + l.length, 0),
  };
}
