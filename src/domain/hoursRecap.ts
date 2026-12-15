// Récapitulatif des heures de surveillance (Moteur de surveillance), identique à l'application Windows
// (RapportsSurveillance.Recap). L'équilibre porte sur les heures en salle seulement : les volants sont affichés à part
// et ne comptent ni dans la moyenne, ni dans l'écart-type. Avec l'option « au prorata des heures d'enseignement »
// (config.balanceByTeachingHours), la cible de chacun est proportionnelle à ses heures de cours.
import { PlanningContext, teacherName } from './context';
import {
  Need, SurveillanceReport, TeacherReport, availabilityRule, buildNeeds, disciplineConflict, externalBusy, loadFactors,
  needDisciplines, teachingHoursOf,
} from './surveillance';
import { overlaps, roomIndex } from './enrollment';
import { Teacher } from '../types';

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export interface HoursRecapRow {
  report: TeacherReport;
  discipline: string;
  /** Enseignant mobilisable (non exclu de la planification automatique). */
  active: boolean;
  teachingHours: number | null;
  /** Cible d'heures en salle (minutes) : la moyenne, ou la part au prorata des heures d'enseignement. */
  target: number;
  /** Heures en salle − cible (minutes). */
  gap: number;
  remark: string;
}

export interface HoursRecap {
  rows: HoursRecapRow[];
  mean: number;
  /** Écart-type des heures en salle autour de la cible. */
  stdev: number;
  active: number;
  prorata: boolean;
  period: string;
  minMinutes: number;
  maxMinutes: number;
}

const dayOf = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') && !isNaN(new Date(`${iso}T12:00:00`).getTime()) ? iso : null);
const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', opts);

/** Période des épreuves de la session (« Épreuves du samedi 12 au mardi 15 décembre 2026 ») : le récapitulatif se
 *  rapporte aux jours d'examen, pas au jour où il est imprimé. */
export function examPeriod(ctx: Pick<PlanningContext, 'exams'>): string {
  const days = [...new Set(ctx.exams.map(e => dayOf(e.date)).filter((d): d is string => !!d))].sort();
  if (!days.length) return '';
  const full: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
  if (days.length === 1) return `Épreuves du ${fmt(days[0], full)}`;
  const a = days[0], b = days[days.length - 1];
  const start = a.slice(0, 4) !== b.slice(0, 4) ? fmt(a, full)
    : a.slice(0, 7) !== b.slice(0, 7) ? fmt(a, { weekday: 'long', day: 'numeric', month: 'long' })
    : fmt(a, { weekday: 'long', day: 'numeric' });
  return `Épreuves du ${start} au ${fmt(b, full)} (${days.length} jours)`;
}

/** Pourquoi un enseignant n'a aucune surveillance : la règle qui l'écarte de tous les postes ou, s'il pouvait en prendre,
 *  le rappel que « Générer / Auto-Planning » ne déplace jamais les affectations déjà faites. */
export function noDutyReason(ctx: PlanningContext, t: Teacher, needs: Need[] = buildNeeds(ctx, ctx)): string {
  if (t.excludeFromAutoPlanning) return 'Exclu de la planification automatique';
  if (t.maxSurveillances === 0) return 'Maximum fixé à 0 surveillance';
  const auto = needs.filter(n => !n.manual);
  if (!auto.length) return 'Aucun poste en planification automatique';
  const busy = externalBusy(ctx).get(norm(teacherName(t))) || [];
  const seats = roomIndex(ctx.distribution);
  const reasons: Record<string, number> = {};
  let possible = 0;
  auto.forEach(n => {
    const ext = busy.find(b => overlaps(b, n));
    const r = availabilityRule(t, n) || (ext ? `Déjà occupé : ${ext.label}` : null) || disciplineConflict(t, needDisciplines(ctx, n, seats));
    if (r) reasons[r] = (reasons[r] || 0) + 1; else possible++;
  });
  if (possible) return `Disponible pour ${possible} poste(s) : lancez « Équilibrer » (« Générer » ne déplace pas les affectations existantes)`;
  return Object.entries(reasons).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([r]) => r).join(' · ');
}

export function hoursRecap(ctx: PlanningContext, report: SurveillanceReport): HoursRecap {
  const byName = new Map<string, Teacher>();
  ctx.teachers.forEach(t => { if (!byName.has(teacherName(t))) byName.set(teacherName(t), t); });
  const isActive = (r: TeacherReport) => { const t = byName.get(r.name); return !!t && !t.excludeFromAutoPlanning; };
  const actives = report.perTeacher.filter(isActive);
  const total = actives.reduce((a, r) => a + r.minutes, 0);
  const mean = actives.length ? total / actives.length : 0;
  const f = loadFactors(ctx);
  const prorata = f.mean > 0;
  const parts = new Map(actives.map(r => [r.name, 1 / f.of(norm(r.name))]));
  const sum = [...parts.values()].reduce((a, b) => a + b, 0);
  const target = (r: TeacherReport) => (!prorata ? mean : sum > 0 && parts.has(r.name) ? total * parts.get(r.name)! / sum : 0);
  const stdev = actives.length ? Math.sqrt(actives.reduce((a, r) => a + (r.minutes - target(r)) ** 2, 0) / actives.length) : 0;
  const needs = buildNeeds(ctx, ctx);
  const rows = report.perTeacher.map((r): HoursRecapRow => {
    const t = byName.get(r.name);
    const active = isActive(r);
    const tg = active ? target(r) : 0;
    const remark = !t ? 'Absent de la liste des enseignants'
      : !active ? 'Exclu de la planification automatique'
      : r.count === 0 ? noDutyReason(ctx, t, needs) : '';
    return { report: r, discipline: t?.matiere || '', active, teachingHours: t ? teachingHoursOf(t) : null, target: tg, gap: active ? r.minutes - tg : 0, remark };
  }).sort((a, b) => (a.active === b.active ? 0 : a.active ? -1 : 1) || b.report.minutes - a.report.minutes || a.report.name.localeCompare(b.report.name));
  const mins = actives.map(r => r.minutes);
  return {
    rows, mean, stdev, active: actives.length, prorata, period: examPeriod(ctx),
    minMinutes: mins.length ? Math.min(...mins) : 0, maxMinutes: mins.length ? Math.max(...mins) : 0,
  };
}
