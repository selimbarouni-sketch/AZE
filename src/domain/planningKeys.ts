/**
 * Clés du planning de surveillance, au format historique :
 *   salle  : `${examIdx}_${salle}_${type}_${slotIdx}_${poste}`
 *   volant : `${examIdx}_VOLANT_${type}_${slotIdx}_${poste}`
 * Le nom de salle peut contenir « _ » : il est reconstitué à partir des segments centraux.
 */
import type { SlotType } from './enrollment';

export interface PlanningKey {
  examIdx: number;
  room: string | null; // null pour un volant
  volant: boolean;
  type: SlotType;
  slotIdx: number;
  post: number;
}

export function roomKey(examIdx: number, room: string, type: SlotType, slotIdx: number, post: number) {
  return `${examIdx}_${room}_${type}_${slotIdx}_${post}`;
}

export function volantKey(examIdx: number, slotIdx: number, post: number) {
  return `${examIdx}_VOLANT_std_${slotIdx}_${post}`;
}

export function parseKey(key: string): PlanningKey | null {
  const parts = key.split('_');
  const examIdx = parseInt(parts[0]);
  if (isNaN(examIdx) || parts.length < 4) return null;
  if (parts[1] === 'VOLANT') {
    // Ancien format erroné de l'auto-planning : `${examIdx}_VOLANT_${slotIdx}_${poste}`
    if (parts.length === 4) {
      return { examIdx, room: null, volant: true, type: 'std', slotIdx: parseInt(parts[2]) || 0, post: parseInt(parts[3]) || 0 };
    }
    return { examIdx, room: null, volant: true, type: parts[2] === 'tt' ? 'tt' : 'std', slotIdx: parseInt(parts[3]) || 0, post: parseInt(parts[4]) || 0 };
  }
  if (parts.length < 5) return null;
  const post = parseInt(parts[parts.length - 1]);
  const slotIdx = parseInt(parts[parts.length - 2]);
  const type = parts[parts.length - 3];
  if (type !== 'std' && type !== 'tt') return null;
  return { examIdx, room: parts.slice(1, -3).join('_'), volant: false, type, slotIdx: slotIdx || 0, post: post || 0 };
}

/** Corrige les clés de volants écrites par l'ancien auto-planning (illisibles par l'interface). */
export function normalizeVolantKeys(planning: Record<string, string>): { planning: Record<string, string>; fixed: number } {
  const out: Record<string, string> = {};
  let fixed = 0;
  Object.entries(planning || {}).forEach(([k, v]) => {
    const parts = k.split('_');
    if (parts[1] === 'VOLANT' && parts.length === 4) {
      const nk = volantKey(parseInt(parts[0]), parseInt(parts[2]) || 0, parseInt(parts[3]) || 0);
      if (!out[nk] && !planning[nk]) { out[nk] = v; fixed++; }
      return;
    }
    out[k] = v;
  });
  return { planning: out, fixed };
}
