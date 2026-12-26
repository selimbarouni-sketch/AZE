import { describe, expect, it } from 'vitest';
import type { Exam } from '../src/types';
import type { DayExam } from '../src/domain/dayPlan';
import { buildAgendaEvents } from '../src/lib/googleCalendar';

describe('agenda des examens', () => {
  const exam = {
    id: 'francais-dnb',
    name: 'Français',
    date: '2027-01-11',
    time: '08:00',
    timeTT: '08:00',
    durStd: 120,
    durTT: 160,
    slots: { std: [], tt: [] },
    dictee: { apres: 70, minutes: 20 },
  } as Exam;

  const plan = [{
    examIdx: 0,
    name: 'Français',
    start: 480,
    end: 600,
    candidates: 24,
    rooms: [{
      room: '001',
      students: [{ id: 'eleve-1' }] as any,
      tt: 0,
      surveillants: ['Mme Martin', 'M. Ali'],
      vacant: 0,
      start: 480,
      end: 600,
    }],
    volants: [],
    vacantVolants: 0,
  }] as DayExam[];

  it('crée un événement par salle et un événement distinct pour la dictée', () => {
    const events = buildAgendaEvents([exam], plan, 'Brevet blanc');
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ summary: 'Français · Salle 001', start: '08:00', end: '10:00', kind: 'exam' });
    expect(events[0].description).toContain('Mme Martin, M. Ali');
    expect(events[1]).toMatchObject({ summary: 'Dictée – Français · Salle 001', start: '09:10', end: '09:30', kind: 'dictee' });
  });

  it('conserve des identifiants stables pour éviter les doublons Google', () => {
    const first = buildAgendaEvents([exam], plan, 'Brevet blanc');
    const second = buildAgendaEvents([exam], plan, 'Brevet blanc');
    expect(first.map(e => e.id)).toEqual(second.map(e => e.id));
    expect(first.every(e => /^[a-v0-9]+$/.test(e.id))).toBe(true);
    const nextSession = buildAgendaEvents([exam], plan, 'Brevet blanc', 'Brevet blanc|2028');
    expect(nextSession[0].id).not.toBe(first[0].id);
  });
});
