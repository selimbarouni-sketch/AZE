/**
 * Horaires dérivés des oraux par examen (stage, EAF, DNB) : passages des candidats et
 * missions des examinateurs. Module sans dépendance aux moteurs, utilisé par la surveillance
 * (un juré n'est pas affecté en surveillance pendant son jury), les convocations et les contrôles.
 */
import { DnbOral, EafOral, OralPause, OralsData, StageOral } from '../types';
import { fmtHHMM, timeToMinSafe } from './enrollment';

export type OralKind = 'stage' | 'eaf' | 'dnb';
export const ORAL_LABELS: Record<OralKind, string> = { stage: 'Oral de stage', eaf: 'Oral de français (EAF)', dnb: 'Oral du DNB' };

export interface OralDuty { name: string; kind: OralKind; date: string; start: number; end: number; room: string; label: string }

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export const sameName = (a: string, b: string) => norm(a) === norm(b);

/* ------------------------------------------------------------------------------ EAF */

export const DEFAULT_EAF: EafOral = {
  dates: [], firstAccueil: '08:00', endTime: '17:30', accueilBefore: 5, prep: 30, passage: 20, interval: 30,
  pauses: [{ start: '09:55', end: '10:20', label: 'Pause' }, { start: '12:15', end: '13:30', label: 'Pause méridienne', restart: true }],
  juries: [], passages: [],
};

const overlapsPause = (start: number, end: number, p: OralPause) => start < timeToMinSafe(p.end) && end > timeToMinSafe(p.start);

/**
 * Heures de passage d'une journée d'EAF (un candidat toutes les `interval` minutes, pauses respectées).
 * Après une pause « avec reprise » (pause méridienne), le premier candidat est accueilli à la fin de la
 * pause : il ne prépare pas pendant la pause. Après une pause courte, il a préparé pendant la pause.
 */
export function eafPassageTimes(cfg: EafOral): string[] {
  const out: string[] = [];
  const passage = Math.max(1, cfg.passage || 0);
  const step = Math.max(passage, cfg.interval || passage);
  const end = timeToMinSafe(cfg.endTime);
  let t = timeToMinSafe(cfg.firstAccueil) + (cfg.accueilBefore || 0) + (cfg.prep || 0);
  let guard = 0;
  while (t + passage <= end && guard++ < 500) {
    const lead = (cfg.accueilBefore || 0) + (cfg.prep || 0);
    const p = (cfg.pauses || []).find(x => overlapsPause(t, t + passage, x) || (x.restart && overlapsPause(t - lead, t, x)));
    if (p) { t = Math.max(t + 1, timeToMinSafe(p.end) + (p.restart ? lead : 0)); continue; }
    out.push(fmtHHMM(t));
    t += step;
  }
  return out;
}

/** Horaires affichés d'un passage d'EAF : accueil, début de préparation, passage, fin. */
export function eafTimes(cfg: EafOral, passage: string) {
  const p = timeToMinSafe(passage);
  const prep = p - (cfg.prep || 0);
  return { accueil: fmtHHMM(prep - (cfg.accueilBefore || 0)), prep: fmtHHMM(prep), passage: fmtHHMM(p), fin: fmtHHMM(p + (cfg.passage || 0)) };
}

/* ------------------------------------------------------------------------------ DNB */

export const DEFAULT_DNB: DnbOral = {
  dates: [],
  creneaux: [
    { start: '08:55', end: '09:55' }, { start: '10:10', end: '11:10' }, { start: '11:10', end: '12:10' },
    { start: '13:30', end: '14:30' }, { start: '14:30', end: '15:30' }, { start: '15:45', end: '16:45' },
  ],
  rooms: [], groupSize: 4, passages: [], juries: {},
};

export const dnbJuryKey = (date: string, creneau: number, room: string) => `${date}|${creneau}|${room}`;

const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
/** « Lundi 18-05-2026 » */
export const dnbDayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d.getTime()) ? iso : `${JOURS[d.getDay()]} ${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
};
/** « 08h55 - 09h55 » */
export const creneauLabel = (c: { start: string; end: string }) => `${c.start.replace(':', 'h')} - ${c.end.replace(':', 'h')}`;

/* ---------------------------------------------------------------------------- Stage */

export const DEFAULT_STAGE: StageOral = {
  candidates: [], dates: [], startTime: '08:30', endTime: '16:30', duration: 20, gap: 5,
  pauses: [{ start: '12:00', end: '13:30', label: 'Pause déjeuner' }], rooms: [], passages: [],
};

/** Créneaux d'une journée d'oral de stage, regroupés en « séries » (blocs sans pause). */
export function stageTimes(cfg: StageOral): { start: string; end: string; serie: number }[] {
  const out: { start: string; end: string; serie: number }[] = [];
  const d = Math.max(1, cfg.duration || 0);
  const end = timeToMinSafe(cfg.endTime);
  let t = timeToMinSafe(cfg.startTime);
  let serie = 0, guard = 0;
  while (t + d <= end && guard++ < 500) {
    const p = (cfg.pauses || []).find(x => overlapsPause(t, t + d, x));
    if (p) { t = Math.max(t + 1, timeToMinSafe(p.end)); serie++; continue; }
    out.push({ start: fmtHHMM(t), end: fmtHHMM(t + d), serie });
    t += d + (cfg.gap || 0);
  }
  return out;
}

/* ------------------------------------------------------------------------- missions */

/** Toutes les missions d'examinateurs des oraux d'une session. */
export function oralDuties(orals?: OralsData, only?: OralKind[]): OralDuty[] {
  const out: OralDuty[] = [];
  const want = (k: OralKind) => !only || only.includes(k);
  const st = orals?.stage;
  if (st && want('stage')) {
    st.passages.forEach(p => p.jury.filter(Boolean).forEach(name => out.push({
      name, kind: 'stage', date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end), room: p.room, label: `${ORAL_LABELS.stage} – salle ${p.room}`,
    })));
  }
  const eaf = orals?.eaf;
  if (eaf && want('eaf')) {
    const juries = new Map(eaf.juries.map(j => [j.id, j]));
    eaf.passages.forEach(p => {
      const j = juries.get(p.juryId);
      if (!j?.examiner) return;
      const start = timeToMinSafe(p.passage);
      out.push({ name: j.examiner, kind: 'eaf', date: p.date, start, end: start + (eaf.passage || 0), room: j.room, label: `${ORAL_LABELS.eaf} – salle ${j.room}` });
    });
  }
  const dnb = orals?.dnb;
  if (dnb && want('dnb')) {
    const used = new Set(dnb.passages.map(p => dnbJuryKey(p.date, p.creneau, p.room)));
    Object.entries(dnb.juries || {}).forEach(([key, names]) => {
      if (!used.has(key)) return;
      const [date, ci, room] = key.split('|');
      const c = dnb.creneaux[Number(ci)];
      if (!c) return;
      names.filter(Boolean).forEach(name => out.push({
        name, kind: 'dnb', date, start: timeToMinSafe(c.start), end: timeToMinSafe(c.end), room, label: `${ORAL_LABELS.dnb} – salle ${room}`,
      }));
    });
  }
  return out;
}

/** Missions d'un examinateur, regroupées par oral, journée et salle (pour les convocations). */
export function groupedDuties(duties: OralDuty[], name: string) {
  const mine = duties.filter(d => sameName(d.name, name));
  const groups = new Map<string, { kind: OralKind; date: string; room: string; start: number; end: number; count: number }>();
  mine.forEach(d => {
    const k = `${d.kind}|${d.date}|${d.room}`;
    const g = groups.get(k);
    if (!g) groups.set(k, { kind: d.kind, date: d.date, room: d.room, start: d.start, end: d.end, count: 1 });
    else { g.start = Math.min(g.start, d.start); g.end = Math.max(g.end, d.end); g.count++; }
  });
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

/** Passages des candidats (EAF et DNB, liés aux élèves de la session). */
export function studentOralPassages(orals: OralsData | undefined, studentId: string): { kind: OralKind; date: string; start: number; end: number; room: string; prepStart?: number; accueil?: number }[] {
  const out: { kind: OralKind; date: string; start: number; end: number; room: string; prepStart?: number; accueil?: number }[] = [];
  const eaf = orals?.eaf;
  if (eaf) {
    eaf.passages.filter(p => p.studentId === studentId).forEach(p => {
      const j = eaf.juries.find(x => x.id === p.juryId);
      const start = timeToMinSafe(p.passage);
      out.push({ kind: 'eaf', date: p.date, start, end: start + (eaf.passage || 0), room: j?.room || '', prepStart: start - (eaf.prep || 0), accueil: start - (eaf.prep || 0) - (eaf.accueilBefore || 0) });
    });
  }
  const dnb = orals?.dnb;
  if (dnb) {
    dnb.passages.filter(p => p.studentId === studentId).forEach(p => {
      const c = dnb.creneaux[p.creneau];
      if (c) out.push({ kind: 'dnb', date: p.date, start: timeToMinSafe(c.start), end: timeToMinSafe(c.end), room: p.room });
    });
  }
  return out;
}
