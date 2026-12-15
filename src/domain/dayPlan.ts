/**
 * Journée d'examen (écran « Aujourd'hui », pensé pour le téléphone) : épreuves du jour,
 * salles, candidats, surveillants et volants, à partir des données déjà calculées
 * (répartition et surveillances de la session).
 */
import type { Student } from '../types';
import type { PlanningContext } from './context';
import { buildNeeds, type Need } from './surveillance';
import { isTT, roomIndex, seatFor, takesExam, timeToMinSafe } from './enrollment';

export interface DayRoom { room: string; students: Student[]; tt: number; surveillants: string[]; vacant: number; start: number; end: number }
export interface DayExam { examIdx: number; name: string; start: number; end: number; rooms: DayRoom[]; volants: string[]; vacantVolants: number; candidates: number }

export const examDates = (ctx: Pick<PlanningContext, 'exams'>): string[] =>
  [...new Set((ctx.exams || []).map(e => e.date).filter(Boolean))].sort();

/** Jour affiché par défaut : aujourd'hui s'il y a des épreuves, sinon la prochaine date, sinon la dernière. */
export function defaultDay(dates: string[], today: string): string | null {
  if (!dates.length) return null;
  return dates.includes(today) ? today : dates.find(d => d > today) || dates[dates.length - 1];
}

export function dayPlan(ctx: PlanningContext, date: string, needs: Need[] = buildNeeds(ctx, ctx)): DayExam[] {
  const idx = roomIndex(ctx.distribution, ctx.distributionParEpreuve);
  const out = new Map<number, DayExam>();
  (ctx.exams || []).forEach((e, i) => {
    if (e.date !== date) return;
    const start = timeToMinSafe(e.time);
    const candidates = (ctx.students || []).filter(s => takesExam(s, e)).length;
    out.set(i, { examIdx: i, name: e.name, start, end: start + (e.durStd || 0), rooms: [], volants: [], vacantVolants: 0, candidates });
  });
  for (const n of needs) {
    if (n.date !== date) continue;
    const name = (ctx.planning || {})[n.key] || '';
    for (const ei of n.examIdxs || [n.examIdx]) {
      const ex = out.get(ei);
      if (!ex) continue;
      ex.start = Math.min(ex.start, n.start);
      ex.end = Math.max(ex.end, n.end);
      if (n.volant) {
        if (name) { if (!ex.volants.includes(name)) ex.volants.push(name); } else ex.vacantVolants++;
        continue;
      }
      const roomName = n.room || '?';
      let r = ex.rooms.find(x => x.room === roomName);
      if (!r) {
        const exam = ctx.exams[ei];
        const students = (ctx.students || []).filter(s => takesExam(s, exam) && seatFor(s.id, exam, idx) === roomName)
          .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
        r = { room: roomName, students, tt: students.filter(isTT).length, surveillants: [], vacant: 0, start: n.start, end: n.end };
        ex.rooms.push(r);
      }
      r.start = Math.min(r.start, n.start);
      r.end = Math.max(r.end, n.end);
      // Un poste qui couvre des épreuves simultanées dans la même salle figure sous chacune d'elles
      if (name) { if (!r.surveillants.includes(name)) r.surveillants.push(name); } else r.vacant++;
    }
  }
  const list = [...out.values()];
  list.forEach(e => e.rooms.sort((a, b) => a.room.localeCompare(b.room, 'fr', { numeric: true })));
  return list.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name, 'fr'));
}

/** Où passe ce candidat aujourd'hui (recherche rapide sur téléphone). */
export function studentDay(plan: DayExam[], studentId: string): { exam: DayExam; room: DayRoom }[] {
  const out: { exam: DayExam; room: DayRoom }[] = [];
  plan.forEach(e => e.rooms.forEach(r => { if (r.students.some(s => s.id === studentId)) out.push({ exam: e, room: r }); }));
  return out;
}
