/**
 * Affectation des spécialités des Terminales aux deux jours d'épreuves (« Spécialité 1 » le jour 1,
 * « Spécialité 2 » le jour 2), en minimisant le nombre de sujets à imprimer.
 *
 * Chaque élève passe ses deux spécialités, une par jour. Un sujet = une spécialité un jour donné.
 * On cherche les ensembles de spécialités du jour 1 (M) et du jour 2 (T) tels que chaque élève puisse
 * passer l'une le jour 1 et l'autre le jour 2 (ou une seule s'il n'en a qu'une), avec |M| + |T| minimal.
 * À égalité, on minimise d'abord les sujets du jour 1 (puis on équilibre les élèves entre les deux
 * orientations possibles). La recherche est exacte : elle énumère les couples (M, T) ; au-delà de
 * MAX_SUBJECTS spécialités distinctes, le plan n'est pas calculé (null).
 */
import { disciplineKeys } from './disciplines';

export const MAX_SUBJECTS = 10;

export interface SpecialtyCandidate { id: string; a?: string; b?: string }

export interface SpecialtyPlan {
  /** Spécialité passée le jour 1, par élève (libellé d'origine). */
  day1: Record<string, string>;
  /** Spécialité passée le jour 2, par élève (libellé d'origine). */
  day2: Record<string, string>;
  /** Sujets distincts du jour 1 et du jour 2 (un libellé par épreuve). */
  subjects1: string[];
  subjects2: string[];
}

/** Clé canonique d'une spécialité : « Mathématiques », « MATHS » et « Maths experts » désignent la même épreuve. */
export function specialtyKey(label: string): string {
  const keys = [...disciplineKeys(label)].sort();
  if (keys.length) return keys.join('+');
  return (label || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
}

const popcount = (n: number) => { let c = 0; for (let x = n; x; x &= x - 1) c++; return c; };

export function planSpecialtyDays(candidates: SpecialtyCandidate[]): SpecialtyPlan | null {
  // Libellé d'origine par clé (le premier rencontré) et liste des clés
  const raw = new Map<string, string>();
  const pairs = [...candidates].sort((x, y) => x.id.localeCompare(y.id)).map(c => {
    const list = [c.a, c.b].map(v => (v || '').trim()).filter(v => v && v.toUpperCase() !== 'CNED');
    const keys = [...new Set(list.map(v => { const k = specialtyKey(v); if (!raw.has(k)) raw.set(k, v); return k; }))];
    return { id: c.id, keys };
  });
  const subjects = [...new Set(pairs.flatMap(p => p.keys))].sort();
  if (subjects.length > MAX_SUBJECTS) return null;
  const index = new Map(subjects.map((k, i) => [k, i]));
  const bit = (k: string) => 1 << index.get(k)!;
  const needs = pairs.map(p => p.keys.map(bit));

  // Recherche exacte des meilleurs (M, T)
  const n = subjects.length;
  let best: { M: number; T: number; cost: number } | null = null;
  for (let M = 0; M < 1 << n; M++) {
    for (let T = 0; T < 1 << n; T++) {
      const cost = popcount(M) + popcount(T);
      if (best && (cost > best.cost || (cost === best.cost && popcount(M) >= popcount(best.M)))) continue;
      const ok = needs.every(bs => {
        if (bs.length === 0) return true;
        if (bs.length === 1) return !!((M | T) & bs[0]);
        const [x, y] = bs;
        return !!((M & x && T & y) || (M & y && T & x));
      });
      if (ok) best = { M, T, cost };
    }
  }
  if (!best) return null;

  // Affectation élève par élève, en équilibrant les jours entre les deux orientations possibles
  const inM = (k: string) => !!(best!.M & bit(k));
  const inT = (k: string) => !!(best!.T & bit(k));
  const day1: Record<string, string> = {}, day2: Record<string, string> = {};
  const load1 = new Map<string, number>();
  const sorted = pairs.slice().sort((x, y) => x.keys.length - y.keys.length || x.id.localeCompare(y.id));
  sorted.forEach(p => {
    if (p.keys.length === 0) return;
    if (p.keys.length === 1) {
      const k = p.keys[0];
      if (inM(k)) { day1[p.id] = raw.get(k)!; load1.set(k, (load1.get(k) || 0) + 1); } else day2[p.id] = raw.get(k)!;
      return;
    }
    const [x, y] = p.keys;
    const xFirst = inM(x) && inT(y), yFirst = inM(y) && inT(x);
    const pick = xFirst && yFirst ? ((load1.get(x) || 0) <= (load1.get(y) || 0) ? x : y) : xFirst ? x : y;
    const other = pick === x ? y : x;
    day1[p.id] = raw.get(pick)!;
    day2[p.id] = raw.get(other)!;
    load1.set(pick, (load1.get(pick) || 0) + 1);
  });

  // Sujets distincts d'un jour, avec un libellé lisible (le premier rencontré pour chaque épreuve)
  const labels = (rec: Record<string, string>) => {
    const m = new Map<string, string>();
    Object.values(rec).forEach(v => { const k = specialtyKey(v); if (!m.has(k)) m.set(k, v); });
    return [...m.values()].sort((x, y) => x.localeCompare(y, 'fr'));
  };
  return { day1, day2, subjects1: labels(day1), subjects2: labels(day2) };
}
