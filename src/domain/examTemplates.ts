/**
 * Modèles d'épreuves par examen (pré-remplis, entièrement modifiables ensuite).
 *
 *  - Terminale (bac)  : Philosophie (le samedi), Spécialité 1, Spécialité 2 — chaque élève
 *    compose dans SES spécialités (durée selon la spécialité : 3 h 30 ou 4 h).
 *  - Première (EAF)   : Français le matin, Mathématiques l'après-midi.
 *  - 3e (DNB)         : jour 1 – Français partie 1 (dont la dictée), Français partie 2,
 *                       Mathématiques l'après-midi ; jour 2 – Histoire-géographie-EMC, Sciences.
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
    ex('DNB', 'Français – partie 1 (dont dictée)', firstDay, '09:00', 90, { discipline: 'Français', durTT: 120 }),
    ex('DNB', 'Français – partie 2', firstDay, '11:15', 90, { discipline: 'Français', durTT: 120 }),
    ex('DNB', 'Mathématiques', firstDay, '14:30', 120, { discipline: 'Mathématiques' }),
    ex('DNB', 'Histoire-géographie-EMC', d2, '09:00', 120, { discipline: 'Histoire-géographie' }),
    ex('DNB', 'Sciences', d2, '14:00', 60, { discipline: 'Sciences' }),
  ];
}
