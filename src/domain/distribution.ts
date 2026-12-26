/**
 * Moteur de répartition des candidats dans les salles.
 *
 * Modèle conservé : une salle par candidat pour la session (format `distribution`
 * historique, utilisé par toutes les convocations et listes).
 *
 * Règles obligatoires (jamais contournées) :
 *  - les salles sont choisies par l'établissement pour chaque niveau (3e, 1re, Terminale) ;
 *  - jamais deux niveaux dans une même salle au même moment, y compris entre sessions
 *    simultanées (DNB, bac et EAF la même semaine) ;
 *  - capacité de chaque salle à chaque instant ;
 *  - salles « spéciales » exclues de la répartition automatique ;
 *  - candidats verrouillés conservés dans leur salle.
 * Option « ne pas mélanger les classes » : une salle ne reçoit qu'une classe à la fois (les salles
 * d'élèves à aménagements séparés regroupent par nature plusieurs classes). Faute de place, une
 * classe est complétée dans la salle d'une autre et la salle est signalée.
 * Règle d'établissement : à partir de `papThreshold` élèves à aménagements dans un niveau,
 * ces élèves composent dans une salle séparée (salle aménagée en priorité).
 */
import { Exam, Room, Student } from '../types';
import { TimeWindow, candidateWindows, isAmenage, isTT, levelOf, peakOccupancy, roomIndex, seatFor, fmtMin, Niveau, NIVEAU_LABELS, hasOwnDistribution } from './enrollment';

/** Répartitions propres à certaines épreuves (épreuve → salle → identifiants). */
export type ByExam = Record<string, Record<string, string[]>>;

export interface DistributionOptions {
  /** 'completer' garde les affectations existantes ; 'reconstruire' repart de zéro (hors verrouillés). */
  mode: 'completer' | 'reconstruire';
  /** Jamais deux niveaux dans une même salle au même moment. */
  separateLevels: boolean;
  /** Regrouper les élèves d'une même classe. */
  groupByClass: boolean;
  /** Autoriser des candidats sans aménagement dans les salles aménagées (désactivé par défaut). */
  allowStdInTTRooms: boolean;
  /** Seuil d'élèves à aménagements, par niveau, déclenchant une salle séparée. */
  papThreshold: number;
  /** Terminale : regrouper les élèves ayant les mêmes spécialités (sujets et durées identiques par salle). */
  groupBySpecialty: boolean;
  /** Ne jamais mettre deux classes dans une même salle au même moment (hors salle séparée des aménagements). */
  noClassMixing: boolean;
}

export const DEFAULT_PAP_THRESHOLD = 4;

export const DEFAULT_DISTRIBUTION_OPTIONS: DistributionOptions = {
  mode: 'reconstruire',
  separateLevels: true,
  groupByClass: true,
  allowStdInTTRooms: false,
  papThreshold: DEFAULT_PAP_THRESHOLD,
  groupBySpecialty: true,
  noClassMixing: false,
};

/** Clé de spécialités d'un élève de Terminale (spécialité 1 puis 2). */
export const specialtyKey = (s: Student) => `${(s.specialty1 || '').trim().toUpperCase()}|${(s.specialty2 || '').trim().toUpperCase()}`;

export interface UnplacedCandidate {
  student: Student;
  reason: string;
  suggestions: string[];
}

export interface LevelSummary {
  niveau: Niveau | null;
  candidats: number;
  amenages: number;
  salleSeparee: boolean;
  salles: string[];
  places: number;
}

export interface DistributionResult {
  distribution: Record<string, Student[]>;
  unplaced: UnplacedCandidate[];
  moved: { studentId: string; from?: string; to: string }[];
  placedCount: number;
  warnings: string[];
  levels: LevelSummary[];
}

/** Occupation d'une salle : intervalle et niveau des candidats présents. */
export interface Occ { date: string; start: number; end: number; level: Niveau | null; session?: string; classe?: string }

const isAmenRoom = (r: Room) => !!(r.isTT || r.isAmen);

/** Salles que l'établissement a choisies pour ce niveau (toutes si aucun choix n'a été fait). */
export function roomsForLevel(rooms: Room[], level: Niveau | null): Room[] {
  const designated = rooms.some(r => (r.niveaux || []).length > 0);
  return rooms.filter(r => !r.isSpecial && (!designated || !level || (r.niveaux || []).includes(level)));
}

/** Occupation induite par les salles forcées des épreuves et par les épreuves réparties à part. */
function forcedOccupancy(students: Student[], exams: Exam[], byExam: ByExam = {}): Map<string, Occ[]> {
  const occ = new Map<string, Occ[]>();
  const idx = roomIndex({}, byExam);
  exams.forEach(exam => {
    const own = hasOwnDistribution(exam, byExam);
    if (!exam.forcedRoom && !own) return;
    students.forEach(s => {
      const room = own ? seatFor(s.id, exam, idx) : exam.forcedRoom!;
      if (!room) return;
      candidateWindows(s, exam).forEach(w => {
        if (!occ.has(room)) occ.set(room, []);
        occ.get(room)!.push({ ...w, level: levelOf(s.classe) });
      });
    });
  });
  return occ;
}

/** Occupation des salles par d'autres sessions (pour gérer DNB, bac et EAF en même période). */
export function sessionOccupancy(students: Student[], exams: Exam[], distribution: Record<string, Student[]>, session?: string, byExam?: ByExam): Map<string, Occ[]> {
  const occ = new Map<string, Occ[]>();
  const idx = roomIndex(distribution, byExam);
  const add = (room: string, o: Occ) => { if (!occ.has(room)) occ.set(room, []); occ.get(room)!.push(o); };
  exams.forEach(exam => students.forEach(s => {
    const room = seatFor(s.id, exam, idx);
    if (!room) return;
    candidateWindows(s, exam).forEach(w => add(room, { date: w.date, start: w.start, end: w.end, level: levelOf(s.classe), session }));
  }));
  return occ;
}

/** Créneaux pendant lesquels le candidat occupe sa salle « habituelle » (hors salle imposée et épreuves réparties à part). */
function homeWindows(student: Student, exams: Exam[], byExam: ByExam = {}): TimeWindow[] {
  return exams.filter(e => !e.forcedRoom && !hasOwnDistribution(e, byExam)).flatMap(e => candidateWindows(student, e));
}

type Fail = { ok: false; why: 'capacite' | 'niveau' | 'classe'; date: string; at: number; peak?: number; other?: string };
type FitResult = { ok: true } | Fail;

/** `classe` renseignée : la salle ne doit contenir aucune autre classe au même moment. */
function fits(room: Room, occ: Occ[], add: TimeWindow[], level: Niveau | null, separateLevels: boolean, classe?: string): FitResult {
  for (const w of add) {
    const sameTime = occ.filter(o => o.date === w.date && o.start < w.end && w.start < o.end);
    if (classe !== undefined) {
      const other = sameTime.find(o => o.classe !== undefined && o.classe !== classe);
      if (other) return { ok: false, why: 'classe', date: w.date, at: Math.max(w.start, other.start), other: other.classe };
    }
    if (separateLevels) {
      const clash = sameTime.find(o => o.level !== level);
      if (clash) return { ok: false, why: 'niveau', date: w.date, at: Math.max(w.start, clash.start), other: clash.session ? `${clash.session}, ${clash.level ? NIVEAU_LABELS[clash.level] : 'autre niveau'}` : (clash.level ? NIVEAU_LABELS[clash.level] : 'autre niveau') };
    }
    const { peak, at } = peakOccupancy([...sameTime, w]);
    if (peak > room.capacite) return { ok: false, why: 'capacite', date: w.date, at, peak };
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
  external: Map<string, Occ[]> = new Map(),
  byExam: ByExam = {},
): DistributionResult {
  const opts = { ...DEFAULT_DISTRIBUTION_OPTIONS, ...options };
  const currentIdx = roomIndex(current);
  const byId = new Map(students.map(s => [s.id, s]));
  const warnings: string[] = [];

  const distribution: Record<string, Student[]> = {};
  const occupancy = new Map<string, Occ[]>();
  const pushOcc = (room: string, o: Occ[]) => { if (!occupancy.has(room)) occupancy.set(room, []); occupancy.get(room)!.push(...o); };
  external.forEach((v, k) => pushOcc(k, v));
  forcedOccupancy(students, exams, byExam).forEach((v, k) => pushOcc(k, v));
  const classesIn = new Map<string, Set<string>>();
  const spe1In = new Map<string, Map<string, number>>();
  const pairIn = new Map<string, Map<string, number>>();
  const bump = (m: Map<string, Map<string, number>>, room: string, k: string) => {
    if (!m.has(room)) m.set(room, new Map());
    m.get(room)!.set(k, (m.get(room)!.get(k) || 0) + 1);
  };
  /** Nature d'une salle une fois ouverte : élèves à aménagements séparés, ou non. */
  const kind = new Map<string, 'pap' | 'std'>();

  // Candidats concernés par niveau et décision « salle séparée »
  const candidats = students.filter(s => homeWindows(s, exams, byExam).length > 0);
  const level = (s: Student) => levelOf(s.classe);
  const amenCount = new Map<Niveau | null, number>();
  candidats.forEach(s => { if (isAmenage(s)) amenCount.set(level(s), (amenCount.get(level(s)) || 0) + 1); });
  const separate = (l: Niveau | null) => (amenCount.get(l) || 0) >= opts.papThreshold;
  const wantsPap = (s: Student) => isAmenage(s) && separate(level(s));

  /** Élèves de chaque classe restant à placer (pour ouvrir une salle à la taille de la classe). */
  const remaining = new Map<string, number>();
  const place = (s: Student, roomName: string, k: 'pap' | 'std') => {
    if (!distribution[roomName]) distribution[roomName] = [];
    distribution[roomName].push(s);
    if (remaining.has(s.classe)) remaining.set(s.classe, remaining.get(s.classe)! - 1);
    // Les salles séparées des aménagements regroupent plusieurs classes : leur classe n'est pas suivie
    const kk = kind.get(roomName) || k;
    pushOcc(roomName, homeWindows(s, exams, byExam).map(w => ({ ...w, level: level(s), classe: kk === 'std' ? s.classe : undefined })));
    if (!classesIn.has(roomName)) classesIn.set(roomName, new Set());
    classesIn.get(roomName)!.add(s.classe);
    if (level(s) === 'Tle') {
      bump(spe1In, roomName, (s.specialty1 || '').trim().toUpperCase());
      bump(pairIn, roomName, specialtyKey(s));
    }
    if (!kind.has(roomName)) kind.set(roomName, k);
  };

  // 1. Candidats conservés : verrouillés, puis (mode compléter) déjà placés
  const kept = new Set<string>();
  students.forEach(s => {
    const r = currentIdx.get(s.id);
    if (!r) return;
    if (locks[s.id] || opts.mode === 'completer') {
      place(byId.get(s.id)!, r, wantsPap(s) ? 'pap' : 'std');
      kept.add(s.id);
    }
  });

  // 2. Ordre : élèves sans salle séparée d'abord (ils remplissent les salles du niveau),
  //    puis élèves à aménagements séparés dans les salles restantes (aménagées en priorité)
  const rank = (s: Student) => ({ '3e': 1, '2nde': 2, '1re': 3, Tle: 4 } as Record<string, number>)[level(s) || ''] || 9;
  const bySpe = (s: Student) => opts.groupBySpecialty && level(s) === 'Tle' && !wantsPap(s);
  const byClass = (a: Student, b: Student) => opts.noClassMixing ? a.classe.localeCompare(b.classe, 'fr', { numeric: true }) : 0;
  const toPlace = candidats
    .filter(s => !kept.has(s.id))
    .sort((a, b) =>
      Number(wantsPap(a)) - Number(wantsPap(b)) ||
      rank(a) - rank(b) ||
      byClass(a, b) ||
      (bySpe(a) && bySpe(b) ? specialtyKey(a).localeCompare(specialtyKey(b)) : 0) ||
      a.classe.localeCompare(b.classe, 'fr', { numeric: true }) ||
      a.nom.localeCompare(b.nom) ||
      a.prenom.localeCompare(b.prenom));

  const sortedRooms = [...rooms].sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', { numeric: true }));
  const unplaced: UnplacedCandidate[] = [];
  /** Salles refusées parce qu'un autre niveau (éventuellement d'une autre session) les occupe. */
  const blocked = new Map<string, string>();

  toPlace.forEach(s => remaining.set(s.classe, (remaining.get(s.classe) || 0) + 1));
  /** Salles où des classes ont dû être mélangées faute de place. */
  const mixedRooms = new Set<string>();

  const tryPlace = (s: Student, pool: Room[], k: 'pap' | 'std', preferAmen: boolean, strictClass = false) => {
    const windows = homeWindows(s, exams, byExam);
    let best: { room: Room; score: number } | null = null;
    let lastFail: (Fail & { room: string }) | null = null;
    pool.forEach((room, order) => {
      if (kind.has(room.nom) && kind.get(room.nom) !== k) return;
      const res = fits(room, occupancy.get(room.nom) || [], windows, level(s), opts.separateLevels, strictClass && k === 'std' ? s.classe : undefined);
      if (!res.ok) {
        lastFail = { ...(res as Fail), room: room.nom };
        if ((res as Fail).why === 'niveau') blocked.set(room.nom, (res as Fail).other || 'autre niveau');
        return;
      }
      let score = 0;
      const filled = (distribution[room.nom]?.length || 0) > 0;
      if (bySpe(s)) {
        // Terminale : mêmes spécialités dans la même salle (sujets, durées et surveillance homogènes)
        score += 30 * Math.min(1, (pairIn.get(room.nom)?.get(specialtyKey(s)) || 0));
        score += 15 * Math.min(1, (spe1In.get(room.nom)?.get((s.specialty1 || '').trim().toUpperCase()) || 0));
      } else if (opts.groupByClass && classesIn.get(room.nom)?.has(s.classe)) score += 30;
      if (filled) score += 5; // remplir avant d'ouvrir une salle
      else if (strictClass && k === 'std') {
        // Classes séparées : ouvrir de préférence la salle dont la taille convient au reste de la classe
        const rest = Math.max(1, remaining.get(s.classe) || 1);
        score += room.capacite >= rest ? 4 - Math.min(3, (room.capacite - rest) * 0.05) : Math.min(0.9, room.capacite * 0.01);
      }
      // Sans salle séparée disponible : les élèves à aménagements restent regroupés autant que possible
      if (k !== 'pap' && wantsPap(s) && (distribution[room.nom] || []).some(wantsPap)) score += 40;
      if (k === 'pap') {
        // Élèves à aménagements regroupés dans le moins de salles possible : compléter une salle
        // déjà ouverte, sinon ouvrir la plus grande salle disponible
        score += filled ? 60 : Math.min(room.capacite, 60) * 0.5;
      }
      if (preferAmen && isAmenRoom(room)) score += 50;
      if (!preferAmen && isAmenRoom(room)) score -= 50;
      score -= order * 0.01;
      if (!best || score > best.score) best = { room, score };
    });
    return { best: best as { room: Room; score: number } | null, lastFail: lastFail as (Fail & { room: string }) | null };
  };

  toPlace.forEach(s => {
    const l = level(s);
    const levelRooms = sortedRooms.filter(r => roomsForLevel(sortedRooms, l).includes(r));
    const pap = wantsPap(s);
    // Salles possibles : élèves séparés → toute salle du niveau (aménagée en priorité) ;
    // autres → salles non aménagées du niveau (les élèves à aménagement sous le seuil restent avec leur classe)
    const pool = pap ? levelRooms : levelRooms.filter(r => !isAmenRoom(r) || opts.allowStdInTTRooms || (isAmenage(s) && !separate(l)));
    let { best, lastFail } = tryPlace(s, pool, pap ? 'pap' : 'std', pap, opts.noClassMixing);
    if (!best && !pap && opts.noClassMixing) {
      // Plus de salle libre pour la classe : on la complète avec une autre classe, et on le signale
      ({ best, lastFail } = tryPlace(s, pool, 'std', false));
      if (best) mixedRooms.add(best.room.nom);
    }
    if (!best && pap) {
      // Pas de salle séparée disponible : l'élève compose avec son niveau, et on le signale
      const fallback = levelRooms.filter(r => !isAmenRoom(r) || opts.allowStdInTTRooms);
      ({ best, lastFail } = tryPlace(s, fallback, 'std', false, opts.noClassMixing));
      if (!best && opts.noClassMixing) {
        ({ best, lastFail } = tryPlace(s, fallback, 'std', false));
        if (best) mixedRooms.add(best.room.nom);
      }
      if (best) warnings.push(`${s.nom} ${s.prenom} (${s.classe}) : pas de salle séparée disponible pour les aménagements du niveau ${l ? NIVEAU_LABELS[l] : ''}, placé(e) avec sa classe.`);
    }
    if (best) { place(s, best.room.nom, kind.get(best.room.nom) || (pap ? 'pap' : 'std')); return; }

    const suggestions: string[] = [];
    let reason = '';
    if (levelRooms.length === 0) {
      reason = `Aucune salle n'est choisie pour le niveau ${l ? NIVEAU_LABELS[l] : '(classe non reconnue)'}.`;
      suggestions.push(`Cochez des salles pour ce niveau dans « Répartition dans les salles > Salles par niveau ».`);
    } else if (lastFail && lastFail.why === 'niveau') {
      reason = `Salles du niveau déjà occupées par un autre niveau au même moment (ex. ${lastFail.room} le ${lastFail.date} à ${fmtMin(lastFail.at)} : ${lastFail.other}).`;
      suggestions.push('Choisir d\'autres salles pour ce niveau, ou décaler une épreuve.');
    } else {
      reason = lastFail
        ? `Capacité insuffisante : salles du niveau pleines (ex. ${lastFail.room} le ${lastFail.date} à ${fmtMin(lastFail.at)}).`
        : 'Capacité insuffisante dans les salles du niveau.';
      const levelBlocked = levelRooms.filter(r => blocked.has(r.nom));
      if (levelBlocked.length) {
        reason += ` Salle(s) du niveau occupée(s) au même moment par un autre niveau : ${levelBlocked.map(r => `${r.nom} (${blocked.get(r.nom)})`).join(', ')}.`;
        suggestions.push(`Libérer ${levelBlocked.map(r => r.nom).join(', ')} dans l'autre session, ou choisir une autre salle pour ce niveau.`);
      }
      suggestions.push('Ajouter une salle à ce niveau ou augmenter une capacité.');
      if (isTT(s) || isAmenage(s)) suggestions.push('Choisir une salle aménagée supplémentaire pour ce niveau.');
    }
    unplaced.push({ student: s, reason, suggestions });
  });

  [...mixedRooms].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).forEach(room => {
    const cls = [...new Set((distribution[room] || []).map(s => s.classe))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    warnings.push(`Salle ${room} : classes ${cls.join(', ')} ensemble (pas assez de salles libres pour séparer les classes).`);
  });

  const moved: DistributionResult['moved'] = [];
  Object.entries(distribution).forEach(([room, list]) => {
    list.forEach(s => {
      const from = currentIdx.get(s.id);
      if (from !== room) moved.push({ studentId: s.id, from, to: room });
    });
  });

  const levels: LevelSummary[] = [...new Set(candidats.map(level))].map(l => {
    const salles = roomsForLevel(sortedRooms, l);
    return {
      niveau: l,
      candidats: candidats.filter(s => level(s) === l).length,
      amenages: amenCount.get(l) || 0,
      salleSeparee: separate(l),
      salles: salles.map(r => r.nom),
      places: salles.reduce((a, r) => a + r.capacite, 0),
    };
  });

  return { distribution, unplaced, moved, placedCount: Object.values(distribution).reduce((a, l) => a + l.length, 0), warnings, levels };
}

/** Occupation des salles par toutes les autres sessions (à passer à `distributeCandidates`). */
export function othersOccupancy(others: { name: string; students: Student[]; exams: Exam[]; distribution: Record<string, Student[]>; distributionParEpreuve?: ByExam; session?: { label: string } }[]): Map<string, Occ[]> {
  const out = new Map<string, Occ[]>();
  others.forEach(v => sessionOccupancy(v.students, v.exams, v.distribution, v.session?.label || v.name, v.distributionParEpreuve).forEach((list, room) => {
    if (!out.has(room)) out.set(room, []);
    out.get(room)!.push(...list);
  }));
  return out;
}
