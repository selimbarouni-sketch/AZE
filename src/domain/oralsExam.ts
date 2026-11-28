/**
 * Moteurs des oraux par examen.
 *
 *  - Oral de stage : liste importée (élève + intitulé du stage), créneaux réguliers par salle,
 *    2 jurés par élève choisis selon leurs disponibilités (emploi du temps Pronote, indisponibilités,
 *    surveillances et autres jurys), en équilibrant la charge.
 *  - Oral de français (EAF) : uniquement des professeurs de français ; une salle et un examinateur
 *    par série d'élèves ; un candidat toutes les N minutes (accueil, préparation, passage), pauses.
 *  - Oral du DNB : groupes d'environ 4 élèves par créneau d'une heure et par salle, 2 jurés ;
 *    si le projet est présenté dans une autre langue que le français, un professeur de cette
 *    langue est privilégié parmi les jurés.
 *
 * Tout résultat reste modifiable à la main ; les contrôles signalent les incohérences.
 */
import { DnbOral, EafJury, EafOral, EafPassage, Exam, OralLangue, StageOral, StagePassage, Student, Teacher } from '../types';
import { teacherName } from './context';
import { Busy, availabilityRule, weekdayOf } from './surveillance';
import { candidateWindows, fmtHHMM, levelOf, overlaps, timeToMinSafe } from './enrollment';
import { creneauLabel, dnbJuryKey, eafPassageTimes, sameName, stageTimes } from './oralDuties';
import { isFrenchTeacher, teachesLanguage } from './disciplines';

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const byClassName = <T extends { classe: string; nom: string; prenom: string }>(a: T, b: T) =>
  a.classe.localeCompare(b.classe, 'fr', { numeric: true }) || a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr');

export interface Window { date: string; start: number; end: number }

/** Contexte commun : enseignants et occupations hors de l'oral planifié. */
export interface OralEnv {
  teachers: Teacher[];
  /** Occupations (surveillances, autres oraux, autres sessions), par nom normalisé. */
  busy: Map<string, Busy[]>;
  exams?: Exam[];
}

/** Motif d'indisponibilité d'un enseignant pour une fenêtre, ou null. */
export function jurorConflict(t: Teacher, w: Window, env: OralEnv, useEdt = false): string | null {
  if (t.excludeFromAutoPlanning) return 'Exclu de la planification automatique';
  const a = availabilityRule(t, w);
  if (a) return a;
  const b = (env.busy.get(norm(teacherName(t))) || []).find(x => overlaps(x, w));
  if (b) return `Déjà occupé : ${b.label}`;
  if (useEdt && (t.edt || []).length) {
    const wd = weekdayOf(w.date);
    const c = (t.edt || []).find(e => e.weekday === wd && Math.max(timeToMinSafe(e.start), w.start) < Math.min(timeToMinSafe(e.end), w.end));
    if (c) return `En cours (emploi du temps : ${c.start}-${c.end}${c.label ? ` ${c.label}` : ''})`;
  }
  return null;
}

/** Ajout d'une mission dans une table d'occupations locale. */
function occupy(map: Map<string, Window[]>, name: string, w: Window) {
  const k = norm(name);
  if (!map.has(k)) map.set(k, []);
  map.get(k)!.push(w);
}
const isTaken = (map: Map<string, Window[]>, name: string, w: Window) => (map.get(norm(name)) || []).some(x => overlaps(x, w));

const writtenConflict = (s: Student, w: Window, exams: Exam[] = []) =>
  exams.find(e => candidateWindows(s, e).some(x => overlaps(x, w)));

/* =================================================================== ORAL DE STAGE */

export interface StageResult { passages: StagePassage[]; unplaced: { id: string; reason: string }[]; incomplete: string[]; load: Map<string, number> }

/**
 * Planifie l'oral de stage : candidats dans les créneaux (salles en parallèle), puis jury de
 * 2 enseignants par série (bloc de passages consécutifs dans une salle), le moins chargé possible.
 */
export function scheduleStage(cfg: StageOral, env: OralEnv, keepExisting = false): StageResult {
  const times = stageTimes(cfg);
  const rooms = cfg.rooms.filter(Boolean);
  const passages: StagePassage[] = [];
  const unplaced: StageResult['unplaced'] = [];
  const incomplete: string[] = [];
  const ids = new Set(cfg.candidates.map(c => c.id));
  const kept = keepExisting ? cfg.passages.filter(p => ids.has(p.candidateId)) : [];
  const cellKey = (date: string, start: string, room: string) => `${date}|${start}|${room}`;
  const usedCells = new Set(kept.map(p => cellKey(p.date, p.start, p.room)));
  const placed = new Set(kept.map(p => p.candidateId));
  passages.push(...kept.map(p => ({ ...p, jury: [...p.jury] })));

  if (!rooms.length || !cfg.dates.length || !times.length) {
    cfg.candidates.filter(c => !placed.has(c.id)).forEach(c => unplaced.push({ id: c.id, reason: 'Aucune date, salle ou créneau défini.' }));
    return { passages, unplaced, incomplete, load: new Map() };
  }
  // 1. Candidats : créneaux dans l'ordre chronologique, toutes les salles en parallèle
  const cells: { date: string; start: string; end: string; serie: number; room: string }[] = [];
  [...cfg.dates].sort().forEach(date => times.forEach(t => rooms.forEach(room => cells.push({ date, ...t, room }))));
  const free = cells.filter(c => !usedCells.has(cellKey(c.date, c.start, c.room)));
  [...cfg.candidates].sort(byClassName).forEach(c => {
    if (placed.has(c.id)) return;
    const cell = free.shift();
    if (!cell) { unplaced.push({ id: c.id, reason: 'Plus aucun créneau libre : ajoutez une date, une salle ou élargissez les horaires.' }); return; }
    passages.push({ candidateId: c.id, date: cell.date, start: cell.start, end: cell.end, room: cell.room, jury: [] });
  });

  // 2. Jurys par série
  const pool = env.teachers.filter(t => !t.excludeFromAutoPlanning && (!(cfg.jurors || []).length || (cfg.jurors || []).some(n => sameName(n, teacherName(t)))));
  const load = new Map<string, number>();
  const taken = new Map<string, Window[]>();
  const minutes = (p: StagePassage) => timeToMinSafe(p.end) - timeToMinSafe(p.start);
  // Jurés conservés (passages gardés avec leur jury)
  passages.filter(p => p.jury.length).forEach(p => p.jury.forEach(n => {
    occupy(taken, n, { date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end) });
    load.set(norm(n), (load.get(norm(n)) || 0) + minutes(p));
  }));
  const serieOf = new Map(times.map(t => [t.start, t.serie]));
  const series = new Map<string, StagePassage[]>();
  passages.filter(p => !p.jury.length).forEach(p => {
    const k = `${p.date}|${p.room}|${serieOf.get(p.start) ?? p.start}`;
    if (!series.has(k)) series.set(k, []);
    series.get(k)!.push(p);
  });
  const orderedSeries = [...series.values()].map(l => l.sort((a, b) => a.start.localeCompare(b.start)))
    .sort((a, b) => a[0].date.localeCompare(b[0].date) || a[0].start.localeCompare(b[0].start) || a[0].room.localeCompare(b[0].room));

  const freeFor = (t: Teacher, list: StagePassage[]) => list.every(p => {
    const w = { date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end) };
    return !jurorConflict(t, w, env, true) && !isTaken(taken, teacherName(t), w);
  });
  const pickTwo = (list: StagePassage[]) => pool
    .filter(t => freeFor(t, list))
    .sort((a, b) => (load.get(norm(teacherName(a))) || 0) - (load.get(norm(teacherName(b))) || 0) || teacherName(a).localeCompare(teacherName(b)))
    .slice(0, 2);
  const assign = (list: StagePassage[], jury: Teacher[]) => list.forEach(p => {
    p.jury = jury.map(teacherName);
    p.jury.forEach(n => {
      occupy(taken, n, { date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end) });
      load.set(norm(n), (load.get(norm(n)) || 0) + minutes(p));
    });
  });

  orderedSeries.forEach(list => {
    const jury = pickTwo(list);
    if (jury.length === 2) { assign(list, jury); return; }
    // Personne n'est libre pour toute la série : jury choisi passage par passage
    list.forEach(p => {
      const j = pickTwo([p]);
      assign([p], j);
      if (j.length < 2) incomplete.push(`${p.date} ${p.start} salle ${p.room} : ${j.length} juré(s) disponible(s) sur 2`);
    });
  });

  // 3. Équilibrage : un juré très chargé cède sa série à un collègue disponible moins chargé
  const mean = () => { const v = pool.map(t => load.get(norm(teacherName(t))) || 0); return v.reduce((a, b) => a + b, 0) / Math.max(1, v.length); };
  for (let pass = 0; pass < 10; pass++) {
    let improved = false;
    const m = mean();
    for (const list of orderedSeries) {
      const dur = list.reduce((a, p) => a + minutes(p), 0);
      for (let i = 0; i < list[0].jury.length; i++) {
        const from = list[0].jury[i];
        if (!list.every(p => p.jury[i] === from)) continue;
        const lf = load.get(norm(from)) || 0;
        if (lf <= m) continue;
        // Libère temporairement la série pour tester les remplaçants
        list.forEach(p => { const k = norm(from); taken.set(k, (taken.get(k) || []).filter(w => !(w.date === p.date && w.start === timeToMinSafe(p.start)))); });
        const other = list[0].jury.filter((_, j) => j !== i);
        const cand = pool
          .filter(t => !other.some(o => sameName(o, teacherName(t))) && !sameName(teacherName(t), from) && freeFor(t, list))
          .map(t => ({ t, l: load.get(norm(teacherName(t))) || 0 }))
          .filter(x => x.l + dur < lf)
          .sort((a, b) => a.l - b.l)[0];
        const to = cand ? teacherName(cand.t) : from;
        list.forEach(p => {
          p.jury[i] = to;
          occupy(taken, to, { date: p.date, start: timeToMinSafe(p.start), end: timeToMinSafe(p.end) });
        });
        if (cand) {
          load.set(norm(from), lf - dur);
          load.set(norm(to), (load.get(norm(to)) || 0) + dur);
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  passages.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.room.localeCompare(b.room, 'fr', { numeric: true }));
  return { passages, unplaced, incomplete, load };
}

/* ====================================================================== ORAL EAF */

export const eafCandidates = (students: Student[]) => students.filter(s => levelOf(s.classe) === '1re');

/** Choisit des examinateurs de français disponibles sur les dates (les moins occupés d'abord). */
export function suggestEafJuries(cfg: EafOral, env: OralEnv, count: number, rooms: string[]): { juries: EafJury[]; warnings: string[] } {
  const warnings: string[] = [];
  const french = env.teachers.filter(t => isFrenchTeacher(t) && !t.excludeFromAutoPlanning);
  const dayWindow = (date: string) => ({ date, start: timeToMinSafe(cfg.firstAccueil), end: timeToMinSafe(cfg.endTime) });
  const scored = french.map(t => {
    const conflicts = cfg.dates.filter(d => jurorConflict(t, dayWindow(d), env)).length;
    const busyMin = (env.busy.get(norm(teacherName(t))) || []).reduce((a, b) => a + (b.end - b.start), 0);
    return { t, conflicts, busyMin };
  }).sort((a, b) => a.conflicts - b.conflicts || a.busyMin - b.busyMin || teacherName(a.t).localeCompare(teacherName(b.t)));
  if (french.length === 0) warnings.push('Aucun professeur de français (discipline « Lettres » ou « Français ») dans la liste des enseignants.');
  else if (french.length < count) warnings.push(`Seulement ${french.length} professeur(s) de français pour ${count} jury(s) demandé(s).`);
  const juries: EafJury[] = Array.from({ length: Math.min(count, Math.max(french.length, 0)) }, (_, i) => {
    const s = scored[i];
    if (s.conflicts) warnings.push(`${teacherName(s.t)} n'est pas disponible sur toute la plage horaire de ${s.conflicts} date(s) : vérifiez.`);
    return { id: `eaf-${Date.now().toString(36)}-${i}`, room: rooms[i] || '', examiner: teacherName(s.t), dates: [...cfg.dates] };
  });
  return { juries, warnings };
}

export interface EafResult { passages: EafPassage[]; unplaced: { id: string; reason: string }[]; warnings: string[] }

/**
 * Répartit les candidats de Première entre les jurys : chaque jury reçoit une série d'élèves
 * consécutifs (classe puis ordre alphabétique), en parts équilibrées. Un candidat n'est pas
 * interrogé par son propre professeur (si ses classes sont renseignées) ni pendant un écrit.
 */
export function scheduleEaf(cfg: EafOral, students: Student[], env: OralEnv, keepExisting = false): EafResult {
  const warnings: string[] = [];
  const times = eafPassageTimes(cfg);
  const juries = cfg.juries.filter(j => j.examiner && j.dates.length);
  const teachersByName = new Map(env.teachers.map(t => [norm(teacherName(t)), t]));
  cfg.juries.forEach(j => {
    const t = teachersByName.get(norm(j.examiner));
    if (j.examiner && t && !isFrenchTeacher(t)) warnings.push(`${j.examiner} (${t.matiere}) n'est pas professeur de français : seul un professeur de français peut examiner l'EAF.`);
    if (!j.examiner) warnings.push(`Jury de la salle ${j.room || '?'} sans examinateur.`);
  });
  const candidates = [...eafCandidates(students)].sort(byClassName);
  const ids = new Set(candidates.map(s => s.id));
  const passages: EafPassage[] = keepExisting ? cfg.passages.filter(p => ids.has(p.studentId) && juries.some(j => j.id === p.juryId)) : [];
  const done = new Set(passages.map(p => p.studentId));
  const taken = new Set(passages.map(p => `${p.juryId}|${p.date}|${p.passage}`));

  // Créneaux libres de chaque jury, dans l'ordre chronologique
  const slotsOf = new Map(juries.map(j => [j.id, [...j.dates].sort().flatMap(date => times.map(passage => ({ date, passage }))).filter(s => !taken.has(`${j.id}|${s.date}|${s.passage}`))]));
  const examiner = (j: EafJury) => teachersByName.get(norm(j.examiner));
  const ownTeacher = (j: EafJury, s: Student) => !!examiner(j)?.classes?.some(c => norm(c) === norm(s.classe));
  const span = (date: string, passage: string): Window => {
    const p = timeToMinSafe(passage);
    return { date, start: p - (cfg.prep || 0) - (cfg.accueilBefore || 0), end: p + (cfg.passage || 0) };
  };
  const examinerFree = (j: EafJury, date: string, passage: string) => {
    const t = examiner(j);
    const p = timeToMinSafe(passage);
    return !t || !jurorConflict(t, { date, start: p, end: p + (cfg.passage || 0) }, env);
  };

  const todo = candidates.filter(s => !done.has(s.id));
  const totalFree = juries.reduce((a, j) => a + (slotsOf.get(j.id)?.length || 0), 0);
  const quota = juries.length ? Math.ceil(todo.length / juries.length) : 0;
  const count = new Map(juries.map(j => [j.id, 0]));
  const unplaced: EafResult['unplaced'] = [];
  const tryJury = (s: Student, j: EafJury, strict: boolean) => {
    if (strict && (count.get(j.id) || 0) >= quota) return false;
    if (ownTeacher(j, s)) return false;
    const list = slotsOf.get(j.id) || [];
    const i = list.findIndex(sl => !writtenConflict(s, span(sl.date, sl.passage), env.exams) && examinerFree(j, sl.date, sl.passage));
    if (i < 0) return false;
    const sl = list.splice(i, 1)[0];
    passages.push({ studentId: s.id, juryId: j.id, date: sl.date, passage: sl.passage });
    count.set(j.id, (count.get(j.id) || 0) + 1);
    return true;
  };
  let ji = 0;
  const pending: Student[] = [];
  todo.forEach(s => {
    // Série : on reste sur le jury courant tant que son quota n'est pas atteint
    while (ji < juries.length && (count.get(juries[ji].id) || 0) >= quota) ji++;
    if (ji < juries.length && tryJury(s, juries[ji], true)) return;
    pending.push(s);
  });
  pending.forEach(s => {
    const ok = juries.some(j => tryJury(s, j, false));
    if (!ok) {
      const own = juries.length > 0 && juries.every(j => ownTeacher(j, s));
      unplaced.push({ id: s.id, reason: !juries.length ? 'Aucun jury complet (salle, examinateur de français, dates).' : own ? 'Tous les examinateurs enseignent dans sa classe.' : totalFree < todo.length ? 'Plus aucun créneau libre : ajoutez un jury ou une date.' : 'Conflit avec un écrit ou indisponibilité de l\'examinateur sur les créneaux restants.' });
    }
  });
  passages.sort((a, b) => a.juryId.localeCompare(b.juryId) || a.date.localeCompare(b.date) || a.passage.localeCompare(b.passage));
  return { passages, unplaced, warnings };
}

/* ====================================================================== ORAL DNB */

export const dnbCandidates = (students: Student[]) => students.filter(s => levelOf(s.classe) === '3e');
export const langueOf = (s: Student): OralLangue => s.oralLangue || 'français';

export interface DnbResult { passages: DnbOral['passages']; juries: Record<string, string[]>; unplaced: { id: string; reason: string }[]; warnings: string[] }

/**
 * Groupes d'environ `groupSize` élèves par créneau et par salle (les élèves présentant dans une
 * même langue étrangère sont regroupés), puis 2 jurés par groupe : un professeur de la langue si
 * besoin, charge équilibrée, et le même jury d'un créneau à l'autre dans une salle quand c'est possible.
 */
export function scheduleDnb(cfg: DnbOral, students: Student[], env: OralEnv, opts: { keepPassages?: boolean; keepJuries?: boolean } = {}): DnbResult {
  const warnings: string[] = [];
  const unplaced: DnbResult['unplaced'] = [];
  const candidates = dnbCandidates(students);
  const ids = new Set(candidates.map(s => s.id));
  const passages = opts.keepPassages ? cfg.passages.filter(p => ids.has(p.studentId)) : [];
  const done = new Set(passages.map(p => p.studentId));
  const size = Math.max(1, cfg.groupSize || 4);
  const rooms = cfg.rooms.filter(Boolean);
  const cells: { date: string; creneau: number; room: string }[] = [];
  [...cfg.dates].sort().forEach(date => cfg.creneaux.forEach((_, ci) => rooms.forEach(room => cells.push({ date, creneau: ci, room }))));
  const fill = new Map<string, number>();
  passages.forEach(p => { const k = dnbJuryKey(p.date, p.creneau, p.room); fill.set(k, (fill.get(k) || 0) + 1); });
  const window = (date: string, ci: number): Window => ({ date, start: timeToMinSafe(cfg.creneaux[ci]?.start), end: timeToMinSafe(cfg.creneaux[ci]?.end) });

  // Langues étrangères d'abord (regroupées), puis classe et ordre alphabétique
  const todo = candidates.filter(s => !done.has(s.id)).sort((a, b) => {
    const la = langueOf(a), lb = langueOf(b);
    return Number(la === 'français') - Number(lb === 'français') || la.localeCompare(lb) || byClassName(a, b);
  });
  // Nombre de groupes nécessaires : on répartit équitablement (≈ groupSize par groupe)
  const groupsNeeded = Math.ceil(todo.length / size);
  const target = groupsNeeded ? Math.ceil(todo.length / groupsNeeded) : size;
  let cursor = 0;
  todo.forEach(s => {
    let placed = false;
    for (let i = cursor; i < cells.length; i++) {
      const c = cells[i];
      const k = dnbJuryKey(c.date, c.creneau, c.room);
      const n = fill.get(k) || 0;
      if (n >= Math.min(size, target)) { if (i === cursor) cursor++; continue; }
      if (writtenConflict(s, window(c.date, c.creneau), env.exams)) continue;
      // Une langue étrangère par groupe autant que possible
      const mates = passages.filter(p => dnbJuryKey(p.date, p.creneau, p.room) === k).map(p => students.find(x => x.id === p.studentId)!).filter(Boolean);
      const l = langueOf(s);
      if (mates.length && mates.some(m => langueOf(m) !== l && langueOf(m) !== 'français') && l !== 'français') continue;
      if (mates.length && l !== 'français' && mates.every(m => langueOf(m) === 'français')) continue;
      passages.push({ studentId: s.id, date: c.date, creneau: c.creneau, room: c.room });
      fill.set(k, n + 1);
      placed = true;
      break;
    }
    if (!placed) unplaced.push({ id: s.id, reason: cells.length ? 'Plus de place dans les créneaux (ajoutez une date, une salle ou un créneau) ou conflit avec un écrit.' : 'Aucune date, salle ou créneau défini.' });
  });

  // Jurys
  const juries: Record<string, string[]> = {};
  const usedKeys = [...new Set(passages.map(p => dnbJuryKey(p.date, p.creneau, p.room)))].sort((a, b) => {
    const [da, ca, ra] = a.split('|'), [db, cb, rb] = b.split('|');
    return da.localeCompare(db) || Number(ca) - Number(cb) || ra.localeCompare(rb, 'fr', { numeric: true });
  });
  const pool = env.teachers.filter(t => !t.excludeFromAutoPlanning && (!(cfg.jurors || []).length || (cfg.jurors || []).some(n => sameName(n, teacherName(t)))));
  const load = new Map<string, number>();
  const taken = new Map<string, Window[]>();
  const keep = (k: string) => opts.keepJuries && (cfg.juries[k] || []).filter(Boolean).length > 0;
  usedKeys.filter(keep).forEach(k => {
    const [date, ci] = k.split('|');
    juries[k] = [...cfg.juries[k]];
    juries[k].forEach(n => { occupy(taken, n, window(date, Number(ci))); load.set(norm(n), (load.get(norm(n)) || 0) + 60); });
  });
  const langsOf = (k: string) => [...new Set(passages.filter(p => dnbJuryKey(p.date, p.creneau, p.room) === k).map(p => langueOf(students.find(x => x.id === p.studentId)!)))].filter(l => l !== 'français');
  // Dans un même créneau, les groupes présentant en langue étrangère choisissent leurs jurés en premier
  const todoKeys = usedKeys.filter(k => !keep(k)).sort((a, b) => {
    const [da, ca] = a.split('|'), [db, cb] = b.split('|');
    return da.localeCompare(db) || Number(ca) - Number(cb) || langsOf(b).length - langsOf(a).length;
  });
  const juried = new Set<string>();
  todoKeys.forEach(k => {
    const [date, cis, room] = k.split('|');
    const ci = Number(cis);
    const w = window(date, ci);
    const dur = w.end - w.start;
    const langs = langsOf(k);
    // Langues encore attendues par les autres groupes du même créneau : leurs professeurs sont réservés si possible
    const reserved = new Set(todoKeys.filter(x => x !== k && !juried.has(x) && x.startsWith(`${date}|${cis}|`)).flatMap(langsOf));
    const free = pool.filter(t => !jurorConflict(t, w, env) && !isTaken(taken, teacherName(t), w));
    const prev = juries[dnbJuryKey(date, ci - 1, room)] || [];
    const l = (t: Teacher) => load.get(norm(teacherName(t))) || 0;
    const score = (t: Teacher) => l(t) - (prev.some(n => sameName(n, teacherName(t))) ? 90 : 0)
      + ([...reserved].some(lang => teachesLanguage(t, lang)) ? 100000 : 0);
    const chosen: Teacher[] = [];
    langs.forEach(lang => {
      if (chosen.length >= 2 || chosen.some(t => teachesLanguage(t, lang))) return;
      const best = free.filter(t => !chosen.includes(t) && teachesLanguage(t, lang)).sort((a, b) => score(a) - score(b))[0];
      if (best) chosen.push(best);
      else warnings.push(`${creneauLabel(cfg.creneaux[ci])} le ${date}, salle ${room} : aucun professeur d'${lang} disponible pour le jury.`);
    });
    free.filter(t => !chosen.includes(t)).sort((a, b) => score(a) - score(b) || teacherName(a).localeCompare(teacherName(b)))
      .slice(0, 2 - chosen.length).forEach(t => chosen.push(t));
    juries[k] = chosen.map(teacherName);
    chosen.forEach(t => { occupy(taken, teacherName(t), w); load.set(norm(teacherName(t)), l(t) + dur); });
    if (chosen.length < 2) warnings.push(`${creneauLabel(cfg.creneaux[ci])} le ${date}, salle ${room} : ${chosen.length} juré(s) disponible(s) sur 2.`);
    juried.add(k);
  });
  passages.sort((a, b) => a.date.localeCompare(b.date) || a.creneau - b.creneau || a.room.localeCompare(b.room, 'fr', { numeric: true }));
  return { passages, juries, unplaced, warnings };
}

export { fmtHHMM };
