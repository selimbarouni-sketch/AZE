/**
 * Modèles d'épreuves par examen (pré-remplis, entièrement modifiables ensuite).
 *
 *  - Terminale (bac)  : Philosophie (le samedi), Spécialité 1, Spécialité 2 — chaque élève
 *    compose dans SES spécialités (durée selon la spécialité : 3 h 30 ou 4 h).
 *  - Première (EAF)   : Français le matin, Mathématiques l'après-midi.
 *  - 3e (DNB)         : jour 1 – Français partie 1 (dont la dictée) 08h30-10h00, Français partie 2
 *                       10h15-11h45, Mathématiques 14h00 ; jour 2 – Histoire-géographie-EMC
 *                       08h30-10h30, Sciences 10h45-11h45 (tiers-temps décalés pour ne pas chevaucher).
 */
import { Exam } from '../types';
import { newExamId } from './store';

export type ExamCategory = 'BAC' | 'EAF' | 'DNB';

export const CATEGORY_LABELS: Record<ExamCategory, string> = {
  BAC: 'Terminale – baccalauréat',
  EAF: 'Première – EAF',
  DNB: '3e – DNB',
};

/** Date ISO décalée de n jours. */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Samedi de la semaine (lundi → dimanche) qui contient la date. */
export function saturdayOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  const dow = d.getDay(); // 0 = dimanche
  const toSat = dow === 0 ? -1 : 6 - dow;
  return addDays(iso, toSat);
}

const tt = (min: number) => Math.round(min * 4 / 3);

function ex(category: ExamCategory, name: string, date: string, time: string, durStd: number, extra: Partial<Exam> = {}): Exam {
  return {
    id: newExamId(), name, date, time, timeTT: time, durStd, durTT: tt(durStd),
    slots: { std: [], tt: [] }, category, ...extra,
  };
}

/** Épreuves du modèle, à partir du premier jour d'épreuves. */
export function examTemplate(category: ExamCategory, firstDay: string): Exam[] {
  const d2 = addDays(firstDay, 1);
  if (category === 'BAC') {
    return [
      ex('BAC', 'Spécialité 1', firstDay, '08:00', 240, { specialtySlot: 1 }),
      ex('BAC', 'Spécialité 2', d2, '08:00', 240, { specialtySlot: 2 }),
      ex('BAC', 'Philosophie', saturdayOf(firstDay), '08:00', 240, { discipline: 'Philosophie' }),
    ];
  }
  if (category === 'EAF') {
    return [
      ex('EAF', 'Français', firstDay, '08:00', 240, { discipline: 'Français' }),
      ex('EAF', 'Mathématiques', firstDay, '14:00', 120, { discipline: 'Mathématiques' }),
    ];
  }
  return [
    // Horaires de l'établissement ; les tiers-temps commencent la partie suivante après la fin de leur épreuve
    ex('DNB', 'Français – partie 1 (dont dictée)', firstDay, '08:30', 90, { discipline: 'Français', durTT: 120 }),
    ex('DNB', 'Français – partie 2', firstDay, '10:15', 90, { discipline: 'Français', durTT: 120, timeTT: '10:45' }),
    ex('DNB', 'Mathématiques', firstDay, '14:00', 120, { discipline: 'Mathématiques' }),
    ex('DNB', 'Histoire-géographie-EMC', d2, '08:30', 120, { discipline: 'Histoire-géographie' }),
    ex('DNB', 'Sciences', d2, '10:45', 60, { discipline: 'Sciences', timeTT: '11:20' }),
  ];
}

const isDay = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(`${d}T12:00:00`).getTime());

/** Date proposée pour une nouvelle épreuve : un jour d'examen de la session, jamais la date du jour quand la session en a
 *  un. Dans l'ordre : dernière épreuve de l'onglet, dernière épreuve de la session, début de la session, aujourd'hui. */
export function newExamDate(tabDates: string[], sessionDates: string[], sessionStart: string | undefined, today: Date): string {
  const inTab = tabDates.filter(isDay);
  if (inTab.length) return inTab[inTab.length - 1];
  const all = sessionDates.filter(isDay).sort();
  if (all.length) return all[all.length - 1];
  if (isDay(sessionStart)) return sessionStart!;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
}
