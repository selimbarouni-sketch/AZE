import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CalendarClock, CalendarDays, CheckCircle2, CloudUpload, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { Page, Card, Badge, Button, Field, inputCls, Stat, frDate } from './ui';
import type { PageProps } from './ui';
import { contextFromDb } from '../../domain/context';
import { dayPlan, examDates } from '../../domain/dayPlan';
import { buildAgendaEvents, requestGoogleAccessToken, syncGoogleCalendar } from '../../lib/googleCalendar';

const CLIENT_ID_KEY = 'EXAMCONTROL_GOOGLE_CLIENT_ID';
const ALERT_KEY = 'EXAMCONTROL_AGENDA_ALERTS';
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const sound = (frequency = 880) => {
  try {
    const Audio = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Audio();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.55);
    oscillator.connect(gain); gain.connect(ctx.destination);
    oscillator.start(); oscillator.stop(ctx.currentTime + 0.56);
    oscillator.onended = () => void ctx.close();
  } catch { /* Son indisponible : notification visuelle maintenue. */ }
};

export function ExamAgenda({ db }: PageProps) {
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const dates = useMemo(() => examDates(ctx), [ctx]);
  const [date, setDate] = useState(() => dates.find(d => d === localToday()) || dates.find(d => d > localToday()) || dates[dates.length - 1] || localToday());
  const [followToday, setFollowToday] = useState(true);
  const [roomFilter, setRoomFilter] = useState('all');
  const [examFilter, setExamFilter] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('');
  const [clientId, setClientId] = useState(() => localStorage.getItem(CLIENT_ID_KEY) || '');
  const [alerts, setAlerts] = useState(() => {
    try { return JSON.parse(localStorage.getItem(ALERT_KEY) || '{"enabled":false,"lead":10,"notification":true}') as { enabled: boolean; lead: number; notification: boolean }; }
    catch { return { enabled: false, lead: 10, notification: true }; }
  });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const fired = useRef<Set<string>>(new Set());
  const sessionIdentity = `${ctx.name}|${db.session?.year || db.config.year || ''}`;
  const allEvents = useMemo(() => dates.flatMap(d => buildAgendaEvents(ctx.exams, dayPlan(ctx, d), ctx.name, sessionIdentity)), [ctx, dates, sessionIdentity]);
  const dayEvents = useMemo(() => allEvents.filter(e => e.date === date), [allEvents, date]);
  const filtered = useMemo(() => dayEvents.filter(e =>
    (roomFilter === 'all' || e.room === roomFilter) &&
    (examFilter === 'all' || e.summary.toLowerCase().includes(examFilter.toLowerCase())) &&
    (!teacherFilter || e.description.toLowerCase().includes(teacherFilter.toLowerCase()))
  ), [dayEvents, roomFilter, examFilter, teacherFilter]);
  const rooms = [...new Set(dayEvents.map(e => e.room).filter(Boolean))].sort((a, b) => a!.localeCompare(b!, 'fr', { numeric: true }));

  useEffect(() => {
    if (followToday) setDate(dates.find(d => d === localToday()) || dates.find(d => d > localToday()) || dates[dates.length - 1] || localToday());
  }, [dates, followToday]);

  useEffect(() => { localStorage.setItem(CLIENT_ID_KEY, clientId); }, [clientId]);
  useEffect(() => { localStorage.setItem(ALERT_KEY, JSON.stringify(alerts)); }, [alerts]);

  useEffect(() => {
    if (!alerts.enabled) return;
    const tick = () => {
      const now = new Date();
      const today = localToday();
      const todayEvents = allEvents.filter(e => e.date === today);
      const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      for (const event of todayEvents) {
        const checkpoints = [
          { at: (() => { const [h,m] = event.start.split(':').map(Number); const t = h*60+m-alerts.lead; return `${String(Math.floor(t/60)).padStart(2,'0')}:${String((t%60+60)%60).padStart(2,'0')}`; })(), key: 'reminder', title: event.kind === 'dictee' ? 'Dictée bientôt' : 'Épreuve bientôt', frequency: 660 },
          { at: event.start, key: 'start', title: event.kind === 'dictee' ? 'Début de la dictée' : 'Début de l’épreuve', frequency: 880 },
          { at: event.end, key: 'end', title: event.kind === 'dictee' ? 'Fin de la dictée' : 'Fin de l’épreuve', frequency: 520 },
        ];
        for (const point of checkpoints) {
          const key = `${event.id}:${point.key}:${today}`;
          if (current === point.at && !fired.current.has(key)) {
            fired.current.add(key);
            const soundKey = `sound:${point.key}:${point.at}:${today}`;
            if (!fired.current.has(soundKey)) { fired.current.add(soundKey); sound(point.frequency); }
            if (alerts.notification && 'Notification' in window && Notification.permission === 'granted') new Notification(point.title, { body: `${event.summary} · ${event.room ? 'Salle ' + event.room : ''}` });
          }
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, [alerts, allEvents]);

  const enableAlerts = async () => {
    if (alerts.notification && 'Notification' in window && Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') setMessage('Notifications système non autorisées. Les alertes sonores resteront actives tant que cette page est ouverte.');
    }
    sound(880);
    setAlerts(a => ({ ...a, enabled: true }));
    setMessage('Alertes activées sur cet appareil. Gardez EXAMCONTROL ouvert pour les signaux sonores.');
  };

  useEffect(() => {
    if (!googleToken) return;
    let cancelled = false;
    setBusy(true);
    syncGoogleCalendar(googleToken, allEvents, sessionIdentity).then(result => {
      if (cancelled) return;
      setLastSync(new Date().toLocaleString('fr-FR'));
      setMessage(`Synchronisation automatique terminée : ${result.created} créé(s), ${result.updated} mis à jour, ${result.deleted} retiré(s).`);
    }).catch(error => {
      if (!cancelled) setMessage(error instanceof Error ? error.message : 'Échec de la synchronisation Google Agenda.');
    }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [googleToken, allEvents, sessionIdentity]);

  const syncCalendar = async () => {
    setBusy(true); setMessage('Connexion à Google Agenda…');
    try {
      const token = await requestGoogleAccessToken(clientId);
      setGoogleToken(token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Échec de la connexion Google Agenda.');
      setBusy(false);
    }
  };

  const todayCount = dayEvents.filter(e => e.kind === 'exam').length;
  const dictationCount = dayEvents.filter(e => e.kind === 'dictee').length;

  return (
    <Page title="Agenda des examens" subtitle={`${ctx.name} · fuseau horaire Africa/Tunis · ${dates.length} jour(s) planifié(s)`} icon={CalendarClock}>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Événements ce jour" value={dayEvents.length} hint="Épreuves et dictées" />
        <Stat label="Épreuves" value={todayCount} />
        <Stat label="Rappels dictée" value={dictationCount} />
        <Stat label="Date sélectionnée" value={frDate(date)} />
      </div>

      <Card title="Vue de la journée" actions={<Button variant="secondary" onClick={() => { setFollowToday(true); setDate(dates.find(d => d === localToday()) || dates.find(d => d > localToday()) || localToday()); }}><CalendarDays size={15}/>Aujourd'hui</Button>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Date"><input type="date" className={inputCls} value={date} onChange={e => { setFollowToday(false); setDate(e.target.value); }} /></Field>
          <Field label="Salle"><select className={inputCls} value={roomFilter} onChange={e => setRoomFilter(e.target.value)}><option value="all">Toutes les salles</option>{rooms.map(r => <option key={r} value={r!}>{r}</option>)}</select></Field>
          <Field label="Épreuve"><select className={inputCls} value={examFilter} onChange={e => setExamFilter(e.target.value)}><option value="all">Toutes les épreuves</option>{[...new Set(dayEvents.map(e => e.summary))].map(e => <option key={e} value={e}>{e}</option>)}</select></Field>
          <Field label="Surveillant"><input className={inputCls} value={teacherFilter} onChange={e => setTeacherFilter(e.target.value)} placeholder="Nom du surveillant" /></Field>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          {dates.map(d => <button key={d} onClick={() => { setFollowToday(false); setDate(d); }} className={`rounded-xl border px-3 py-2 text-xs font-bold ${date === d ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}`}>{new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}</button>)}
        </div>
      </Card>

      <div className="space-y-3">
        {filtered.length === 0 ? <Card><p className="text-sm text-slate-500">Aucun événement pour cette date et ces filtres.</p></Card> : filtered.map(event => (
          <Card key={event.id} title={<span className="flex flex-wrap items-center gap-2">{event.summary}{event.kind === 'dictee' && <Badge tone="warn">Dictée</Badge>}</span>}>
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <span className="font-bold text-indigo-700">{event.start} – {event.end}</span>
              {event.room && <span>Salle {event.room}</span>}
              <span>{event.description.split('\n').find(x => x.startsWith('Candidats :'))?.replace('Candidats : ', '') || ''} candidat(s)</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">{event.description.split('\n').find(x => x.startsWith('Surveillants :')) || 'Surveillants : À confirmer'}</p>
          </Card>
        ))}
      </div>

      <Card title="Synchronisation Google Agenda">
        <p className="text-sm text-slate-600 mb-3">EXAMCONTROL crée un événement par épreuve et par salle, avec les surveillants dans la description. Les dictées sont ajoutées comme événements distincts. Après la connexion, les modifications sont synchronisées automatiquement tant que la page reste ouverte et que le jeton Google est valide. Les événements gérés par EXAMCONTROL sont mis à jour ou supprimés, sans toucher aux événements personnels.</p>
        <Field label="Client ID OAuth Google" hint="À créer dans Google Cloud Console : activer Google Calendar API, créer un ID client OAuth de type application Web et autoriser le domaine examenvh.vercel.app.">
          <input className={inputCls} value={clientId} onChange={e => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
        </Field>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button onClick={syncCalendar} disabled={busy || !clientId.trim()}><CloudUpload size={16}/>{busy ? 'Synchronisation…' : 'Connecter Google et synchroniser'}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => setMessage('La synchronisation utilise uniquement les événements EXAMCONTROL. Les événements personnels ne sont pas modifiés.')}><RefreshCw size={16}/>Détails</Button>
        </div>
        {lastSync && <p className="text-xs text-emerald-700 mt-2"><CheckCircle2 size={14} className="inline mr-1"/>Dernière synchronisation : {lastSync}</p>}
        {message && <p role="status" className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm text-slate-700">{message}</p>}
      </Card>

      <Card title="Alertes sonores et rappels">
        <p className="text-sm text-slate-600 mb-3">Les alertes de début, de fin et le rappel avant épreuve sont déclenchés sur cet appareil. La dictée reçoit son propre signal au début et à la fin.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rappel avant l'épreuve"><select className={inputCls} value={alerts.lead} onChange={e => setAlerts(a => ({ ...a, lead: Number(e.target.value) }))}><option value={5}>5 minutes</option><option value={10}>10 minutes</option><option value={15}>15 minutes</option><option value={30}>30 minutes</option></select></Field>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={alerts.notification} onChange={e => setAlerts(a => ({ ...a, notification: e.target.checked }))}/> Notifications système</label>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button onClick={enableAlerts}><BellRing size={16}/>Activer les alertes</Button>
          <Button variant="secondary" onClick={() => { sound(880); setMessage('Test sonore effectué.'); }}><Volume2 size={16}/>Tester le son</Button>
          <Button variant="ghost" onClick={() => setAlerts(a => ({ ...a, enabled: false }))}><VolumeX size={16}/>Désactiver</Button>
        </div>
        <p className="text-xs text-amber-700 mt-3">Important : le navigateur doit rester ouvert et les alertes activées. Le son ne peut pas être garanti lorsque l'application est fermée ou suspendue par le téléphone. Pour des notifications fiables application fermée, il faudra ajouter un service push avec configuration Firebase.</p>
      </Card>
    </Page>
  );
}
