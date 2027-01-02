import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays, ChevronLeft, ChevronRight, Clock3, DoorOpen,
  Radio, Search, Users, UserRound, AlertTriangle, RefreshCw
} from 'lucide-react';
import type { PageProps } from './ui';
import { Page, Card, Badge, Stat } from './ui';
import { contextFromDb } from '../../domain/context';
import { dayPlan, defaultDay, examDates } from '../../domain/dayPlan';
import { fmtMin } from '../../domain/enrollment';

type Props = PageProps & { syncPhase?: string };

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
});

const syncPresentation = (phase?: string) => {
  if (phase === 'a-jour') return { label: 'Synchronisé', tone: 'good' as const };
  if (phase === 'synchronisation') return { label: 'Synchronisation…', tone: 'info' as const };
  if (phase === 'hors-ligne') return { label: 'Hors ligne · données locales', tone: 'warn' as const };
  if (phase === 'erreur') return { label: 'Erreur de synchronisation', tone: 'bad' as const };
  if (phase === 'local') return { label: 'Mode local', tone: 'neutral' as const };
  return { label: 'Connexion en attente', tone: 'neutral' as const };
};

/**
 * Vue de pilotage en direct : sélection d'une date puis d'une épreuve,
 * avec les salles, surveillants et candidats issus de la répartition active.
 * Les changements reçus par la synchronisation Firestore mettent cette vue à jour.
 */
export function LiveExamView({ db, syncPhase, go }: Props) {
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const dates = useMemo(() => examDates(ctx), [ctx]);
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const currentDate = chosenDate && dates.includes(chosenDate)
    ? chosenDate
    : defaultDay(dates, localToday());
  const exams = useMemo(() => currentDate ? dayPlan(ctx, currentDate) : [], [ctx, currentDate]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [studentQuery, setStudentQuery] = useState('');
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const selected = exams.find(e => String(e.examIdx) === selectedKey) || null;
  const sync = syncPresentation(syncPhase);
  const dateIndex = currentDate ? dates.indexOf(currentDate) : -1;
  const isCurrentDay = currentDate === localToday();
  const nowMinutes = clock.getHours() * 60 + clock.getMinutes();
  const phaseOf = (exam: (typeof exams)[number]) => {
    if (!isCurrentDay) return 'programmee' as const;
    if (nowMinutes < exam.start) return 'a-venir' as const;
    if (nowMinutes < exam.end) return 'en-cours' as const;
    return 'terminee' as const;
  };
  const phaseCounts = exams.reduce((acc, exam) => {
    acc[phaseOf(exam)]++;
    return acc;
  }, { 'programmee': 0, 'a-venir': 0, 'en-cours': 0, 'terminee': 0 });
  const teacherAbsences = (db.incidents || []).filter(item => item.date === currentDate && item.type === 'absence' && !!item.teacherName);
  const liveAlerts = [
    ...exams.flatMap(exam => {
      const count = exam.rooms.reduce((sum, room) => sum + room.vacant, 0) + exam.vacantVolants;
      return count ? [{ id: `vacant-${exam.examIdx}`, title: exam.name, detail: `${count} poste(s) de surveillance non pourvu(s)`, tone: 'warn' as const }] : [];
    }),
    ...teacherAbsences.map(item => ({ id: item.id, title: item.teacherName || 'Enseignant', detail: item.description || 'Absence signalée', tone: 'bad' as const }))
  ];

  const teacherCount = selected
    ? new Set(selected.rooms.flatMap(room => room.surveillants)).size + selected.volants.length
    : 0;
  const roomStudentIds = selected
    ? new Set(selected.rooms.flatMap(room => room.students.map(student => student.id)))
    : new Set<string>();
  const assignedCandidates = roomStudentIds.size;
  const unassignedCandidates = selected ? Math.max(0, selected.candidates - assignedCandidates) : 0;
  const missingPosts = selected
    ? selected.rooms.reduce((sum, room) => sum + room.vacant, 0) + selected.vacantVolants
    : 0;

  const normalizedQuery = studentQuery.trim().toLocaleLowerCase('fr');
  const filteredRooms = selected ? selected.rooms.map(room => ({
    ...room,
    visibleStudents: room.students.filter(student =>
      !normalizedQuery || `${student.nom} ${student.prenom} ${student.classe}`.toLocaleLowerCase('fr').includes(normalizedQuery)
    )
  })).filter(room => !normalizedQuery || room.visibleStudents.length > 0) : [];

  if (!currentDate) {
    return (
      <Page title="Pilotage en direct" subtitle="Vue opérationnelle de la session : activité, alertes, salles, surveillants et candidats." icon={Radio}>
        <Card>
          <p className="text-sm text-slate-600">Aucune épreuve datée dans cette session.</p>
        </Card>
      </Page>
    );
  }

  return (
    <Page
      title="Pilotage en direct"
      subtitle={`${db.session?.label || db.uiState.activeDataset} · ${dateLabel(currentDate)}`}
      icon={Radio}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black tracking-wider text-emerald-700"
            title="Pilotage de la session"
          >
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            LIVE
          </span>
          <Badge tone={sync.tone}>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {sync.label}
            </span>
          </Badge>
        </div>
      }
    >
      <Card>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Jour précédent"
            disabled={dateIndex <= 0}
            onClick={() => { setChosenDate(dates[dateIndex - 1]); setSelectedKey(null); }}
            className="rounded-xl border border-slate-200 p-2 disabled:opacity-30"
          ><ChevronLeft size={18} /></button>
          <div className="min-w-0 flex-1 text-center">
            <div className="font-bold capitalize text-slate-800">{dateLabel(currentDate)}</div>
            <div className="text-xs text-slate-500">Jour {dateIndex + 1} sur {dates.length}</div>
          </div>
          <button
            type="button"
            aria-label="Jour suivant"
            disabled={dateIndex >= dates.length - 1}
            onClick={() => { setChosenDate(dates[dateIndex + 1]); setSelectedKey(null); }}
            className="rounded-xl border border-slate-200 p-2 disabled:opacity-30"
          ><ChevronRight size={18} /></button>
        </div>
      </Card>

      <Card title="Situation de la session" actions={<span className="text-xs font-semibold text-slate-500 tabular-nums">{clock.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · actualisation automatique</span>}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="En cours" value={phaseCounts['en-cours']} tone={phaseCounts['en-cours'] ? 'good' : 'neutral'} />
          <Stat label="À venir" value={isCurrentDay ? phaseCounts['a-venir'] : exams.length} />
          <Stat label="Terminées" value={isCurrentDay ? phaseCounts['terminee'] : 0} />
          <Stat label="Alertes actives" value={liveAlerts.length} tone={liveAlerts.length ? 'warn' : 'good'} />
        </div>
        <div className="mt-4 grid gap-2">
          {exams.map(exam => {
            const phase = phaseOf(exam);
            const phaseLabel = phase === 'en-cours' ? 'En cours' : phase === 'terminee' ? 'Terminée' : phase === 'a-venir' ? 'À venir' : 'Programmée';
            const tone = phase === 'en-cours' ? 'good' : phase === 'terminee' ? 'neutral' : 'info';
            return (
              <button type="button" key={exam.examIdx} onClick={() => { setSelectedKey(String(exam.examIdx)); setStudentQuery(''); }}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-left hover:border-indigo-300 hover:bg-slate-50">
                <span className="min-w-0 flex-1 font-semibold text-sm text-slate-800">{exam.name}</span>
                <span className="text-xs tabular-nums text-slate-500">{fmtMin(exam.start)} – {fmtMin(exam.end)}</span>
                <Badge tone={tone}>{phaseLabel}</Badge>
              </button>
            );
          })}
          {!exams.length && <p className="text-sm text-slate-500">Aucune épreuve prévue pour cette date.</p>}
        </div>
      </Card>

      {liveAlerts.length > 0 && (
        <Card title="Alertes nécessitant une attention">
          <ul className="space-y-2">
            {liveAlerts.map(alert => (
              <li key={alert.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-100 bg-amber-50/50 px-3 py-2 text-sm">
                <AlertTriangle size={16} className={alert.tone === 'bad' ? 'text-rose-600' : 'text-amber-600'} />
                <strong>{alert.title}</strong><span className="text-slate-600">— {alert.detail}</span>
                <button type="button" onClick={() => go?.('moteur-surveillance')}
                  className="ml-auto inline-flex items-center rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                  Trouver un remplaçant
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Les alertes sont calculées à partir des affectations et des incidents enregistrés ; elles ne remplacent pas le pointage réel sur place.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat label="Épreuves du jour" value={exams.length} hint="Épreuves programmées" />
        <Stat label="Candidats" value={exams.reduce((n, exam) => n + exam.candidates, 0)} hint="Inscriptions aux épreuves" />
        <Stat label="Salles mobilisées" value={exams.reduce((n, exam) => n + exam.rooms.length, 0)} hint="Selon les surveillances affectées" />
        <Stat label="Postes à pourvoir" value={exams.reduce((n, exam) => n + exam.rooms.reduce((s, room) => s + room.vacant, 0) + exam.vacantVolants, 0)} hint="Surveillances non attribuées" tone={exams.some(exam => exam.rooms.some(room => room.vacant > 0) || exam.vacantVolants > 0) ? 'warn' : 'good'} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.7fr)] gap-4 items-start">
        <Card title="Sélectionner une épreuve">
          {exams.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune épreuve ce jour-là.</p>
          ) : (
            <div className="space-y-2">
              {exams.map(exam => {
                const active = selectedKey === String(exam.examIdx);
                const vacant = exam.rooms.reduce((n, room) => n + room.vacant, 0) + exam.vacantVolants;
                return (
                  <button
                    type="button"
                    key={exam.examIdx}
                    onClick={() => { setSelectedKey(String(exam.examIdx)); setStudentQuery(''); }}
                    aria-pressed={active}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${active ? 'border-indigo-400 bg-indigo-50 ring-1 ring-indigo-200' : 'border-slate-200 hover:border-indigo-200 hover:bg-slate-50'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-slate-800">{exam.name}</span>
                      {vacant > 0 && <Badge tone="warn">{vacant} poste(s) vacant(s)</Badge>}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span><Clock3 size={13} className="inline -mt-0.5" /> {fmtMin(exam.start)} – {fmtMin(exam.end)}</span>
                      <span><Users size={13} className="inline -mt-0.5" /> {exam.candidates} candidat(s)</span>
                      <span><DoorOpen size={13} className="inline -mt-0.5" /> {exam.rooms.length} salle(s)</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <div className="space-y-4 min-w-0">
          {!selected ? (
            <Card>
              <div className="py-8 text-center">
                <CalendarDays size={32} className="mx-auto text-slate-300" />
                <p className="mt-3 font-semibold text-slate-700">Choisis une épreuve</p>
                <p className="mt-1 text-sm text-slate-500">Les salles, les surveillants et les élèves affectés apparaîtront ici.</p>
              </div>
            </Card>
          ) : (
            <>
              <Card title={<div><div className="text-lg">{selected.name}</div><div className="text-xs font-normal text-slate-500 mt-1">{dateLabel(currentDate)} · {fmtMin(selected.start)} – {fmtMin(selected.end)}</div></div>}>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Stat label="Candidats" value={selected.candidates} />
                  <Stat label="Salles" value={selected.rooms.length} />
                  <Stat label="Surveillants" value={teacherCount} />
                  <Stat label="Non affectés" value={unassignedCandidates} tone={unassignedCandidates ? 'warn' : 'good'} />
                </div>
                {missingPosts > 0 && <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"><AlertTriangle size={16} className="inline mr-2" />{missingPosts} poste(s) de surveillance restent à attribuer.</div>}
                {selected.rooms.length === 0 ? (
                  <p className="mt-4 text-sm text-amber-700">Aucune salle de surveillance n'est encore affectée à cette épreuve.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                      <Search size={16} className="text-slate-400" />
                      <input value={studentQuery} onChange={event => setStudentQuery(event.target.value)} placeholder="Filtrer les élèves de cette épreuve…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
                    </label>
                    {filteredRooms.map(room => (
                      <section key={room.room} className="overflow-hidden rounded-xl border border-slate-200">
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-3">
                          <div className="flex items-center gap-2">
                            <DoorOpen size={17} className="text-indigo-600" />
                            <strong className="text-slate-800">Salle {room.room}</strong>
                            <Badge tone="neutral">{room.students.length} élève(s)</Badge>
                            {room.tt > 0 && <Badge tone="info">{room.tt} tiers temps</Badge>}
                          </div>
                          <span className="text-xs text-slate-500">{fmtMin(room.start)} – {fmtMin(room.end)}</span>
                        </div>
                        <div className="border-t border-slate-100 px-3 py-3">
                          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500"><UserRound size={14} /> Surveillants</div>
                          {room.surveillants.length ? (
                            <div className="flex flex-wrap gap-2">
                              {room.surveillants.map(name => <Badge key={name} tone="neutral">{name}</Badge>)}
                            </div>
                          ) : <p className="text-sm text-amber-700">Aucun surveillant affecté.</p>}
                          {room.vacant > 0 && <p className="mt-2 text-xs font-semibold text-rose-600">{room.vacant} poste(s) non pourvu(s)</p>}
                        </div>
                        <div className="border-t border-slate-100 px-3 py-3">
                          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500"><Users size={14} /> Élèves affectés</div>
                          {room.visibleStudents.length ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
                              {room.visibleStudents.map(student => (
                                <div key={student.id} className="flex min-w-0 items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm">
                                  <span className="min-w-0 truncate font-medium text-slate-700">{student.nom} {student.prenom}</span>
                                  <span className="shrink-0 text-xs text-slate-500">{student.classe}{(student.tt || student.tiersTemps) ? ' · TT' : ''}</span>
                                </div>
                              ))}
                            </div>
                          ) : <p className="text-sm text-slate-500">Aucun élève ne correspond à cette recherche.</p>}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
                {(selected.volants.length > 0 || selected.vacantVolants > 0) && (
                  <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                    <div className="font-bold text-sm text-indigo-900">Surveillants volants</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {selected.volants.map(name => <Badge key={name} tone="info">{name}</Badge>)}
                      {selected.vacantVolants > 0 && <Badge tone="warn">{selected.vacantVolants} poste(s) vacant(s)</Badge>}
                    </div>
                  </div>
                )}
              </Card>
              <div className="flex items-center gap-2 text-xs text-slate-500"><RefreshCw size={13} /> Cette vue se met à jour lorsque la session reçoit une nouvelle synchronisation.</div>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}
