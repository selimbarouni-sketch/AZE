import type { DayExam } from '../domain/dayPlan';
import type { Exam } from '../types';

export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export interface AgendaEvent {
  id: string;
  summary: string;
  description: string;
  date: string;
  start: string;
  end: string;
  room?: string;
  kind: 'exam' | 'dictee';
}

const stableId = (value: string) => {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) { h ^= value.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `agenda${(h >>> 0).toString(16).padStart(8, '0')}`;
};

const plusMinutes = (hhmm: string, minutes: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** Événements stables par épreuve/salle, avec un événement distinct pour la dictée. */
export function buildAgendaEvents(exams: Exam[], plan: DayExam[], sessionLabel: string): AgendaEvent[] {
  const out: AgendaEvent[] = [];
  for (const item of plan) {
    const exam = exams[item.examIdx];
    if (!exam) continue;
    const rooms = item.rooms.length ? item.rooms : [{ room: 'À affecter', surveillants: [], students: [], start: item.start, end: item.end }];
    for (const room of rooms) {
      const roomName = room.room;
      const roomTag = roomName === 'À affecter' ? '' : ` · Salle ${roomName}`;
      const surveillants = room.surveillants.length ? room.surveillants.join(', ') : 'À confirmer';
      const id = `${exam.id || item.examIdx}|${roomName}|exam`;
      out.push({
        id: stableId(id), summary: `${exam.name}${roomTag}`,
        description: `Session : ${sessionLabel}\nÉpreuve : ${exam.name}\nSalle : ${roomName}\nCandidats : ${room.students.length || item.candidates}\nSurveillants : ${surveillants}\nGénéré par EXAMCONTROL.`,
        date: exam.date, start: `${String(Math.floor(item.start / 60)).padStart(2, '0')}:${String(item.start % 60).padStart(2, '0')}`,
        end: `${String(Math.floor(item.end / 60)).padStart(2, '0')}:${String(item.end % 60).padStart(2, '0')}`,
        room: roomName, kind: 'exam',
      });
      if (exam.dictee && roomName !== 'À affecter') {
        const after = exam.dictee.apres ?? 70;
        const duration = exam.dictee.minutes ?? 20;
        const start = plusMinutes(exam.time, after);
        out.push({
          id: stableId(`${exam.id || item.examIdx}|${roomName}|dictee`),
          summary: `Dictée – ${exam.name} · Salle ${roomName}`,
          description: `Session : ${sessionLabel}\nDictée intégrée à l'épreuve : ${exam.name}\nSalle : ${roomName}\nSurveillants : ${surveillants}\nRappel spécifique généré par EXAMCONTROL.`,
          date: exam.date, start, end: plusMinutes(start, duration), room: roomName, kind: 'dictee',
        });
      }
    }
  }
  return out;
}

declare global {
  interface Window {
    google?: any;
  }
}

let gisPromise: Promise<void> | null = null;
function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => { gisPromise = null; reject(new Error('Impossible de charger la connexion Google.')); };
    document.head.appendChild(script);
  });
  return gisPromise;
}

export async function requestGoogleAccessToken(clientId: string): Promise<string> {
  if (!clientId.trim()) throw new Error('Renseignez le Client ID OAuth Google dans les paramètres de l’agenda.');
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: GOOGLE_CALENDAR_SCOPE,
      callback: (response: any) => response?.access_token ? resolve(response.access_token) : reject(new Error(response?.error_description || 'Autorisation Google refusée.')),
      error_callback: (error: any) => reject(new Error(error?.message || 'Connexion Google interrompue.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

const api = 'https://www.googleapis.com/calendar/v3';
async function googleRequest(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error?.message || `Google Agenda : erreur HTTP ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

export async function syncGoogleCalendar(token: string, events: AgendaEvent[]) {
  const dates = events.map(e => e.date).sort();
  if (!dates.length) return { created: 0, updated: 0, deleted: 0 };
  const timeMin = `${dates[0]}T00:00:00+01:00`;
  const last = dates[dates.length - 1];
  const [y, m, d] = last.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  const timeMax = `${next}T00:00:00+01:00`;
  const params = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', maxResults: '2500', 'privateExtendedProperty': 'app=EXAMCONTROL' });
  const existing = await googleRequest(token, `/calendars/primary/events?${params.toString()}`);
  const byId = new Map<string, any>((existing.items || []).map((e: any) => [e.id, e]));
  let created = 0, updated = 0, deleted = 0;
  const keep = new Set(events.map(e => e.id));
  for (const event of events) {
    const payload = {
      id: event.id,
      summary: event.summary,
      description: event.description,
      location: event.room ? `Salle ${event.room}` : '',
      start: { dateTime: `${event.date}T${event.start}:00`, timeZone: 'Africa/Tunis' },
      end: { dateTime: `${event.date}T${event.end}:00`, timeZone: 'Africa/Tunis' },
      extendedProperties: { private: { app: 'EXAMCONTROL', examcontrolId: event.id, kind: event.kind } },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: event.kind === 'dictee' ? 5 : 10 }] },
    };
    if (byId.has(event.id)) {
      await googleRequest(token, `/calendars/primary/events/${event.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      updated++;
    } else {
      await googleRequest(token, '/calendars/primary/events', { method: 'POST', body: JSON.stringify(payload) });
      created++;
    }
  }
  for (const old of existing.items || []) {
    if (old.id && !keep.has(old.id)) {
      await googleRequest(token, `/calendars/primary/events/${old.id}`, { method: 'DELETE' });
      deleted++;
    }
  }
  return { created, updated, deleted };
}
