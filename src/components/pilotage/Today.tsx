import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Search, UserX, AlertOctagon, Users, DoorOpen } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, inputCls, frDate } from './ui';
import { can, withAudit } from '../../domain/store';
import { contextFromDb, teacherName } from '../../domain/context';
import { dayPlan, defaultDay, examDates, studentDay } from '../../domain/dayPlan';
import { fmtMin } from '../../domain/enrollment';
import type { Incident } from '../../types';

const TYPES: Record<Incident['type'], string> = { absence: 'Absence', retard: 'Retard', incident: 'Incident', amenagement: 'Aménagement' };
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Journée d'examen, pensée pour le téléphone : épreuves du jour, salles, candidats et surveillants,
 * recherche d'un candidat, absences et incidents saisis en deux gestes.
 */
export function Today({ db, updateDb, go }: PageProps) {
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const dates = useMemo(() => examDates(ctx), [ctx]);
  const [day, setDay] = useState<string | null>(null);
  const current = day && dates.includes(day) ? day : defaultDay(dates, localToday());
  const plan = useMemo(() => (current ? dayPlan(ctx, current) : []), [ctx, current]);
  const plansByDate = useMemo(() => new Map(dates.map(date => [date, dayPlan(ctx, date)])), [ctx, dates]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState({ type: 'incident' as Incident['type'], who: '', examIdx: '', description: '' });
  const editable = can(db.uiState.currentRole, 'modifier');
  const incidents = (db.incidents || []).filter(i => i.date === current);
  const absent = (sid: string, ei: number) => incidents.some(i => i.type === 'absence' && i.studentId === sid && i.examIdx === ei);
  const absentOn = (sid: string, ei: number, date: string) => (db.incidents || []).some(i => i.date === date && i.type === 'absence' && i.studentId === sid && i.examIdx === ei);

  const record = (inc: Omit<Incident, 'id' | 'createdAt' | 'createdBy' | 'date'>) => {
    const full: Incident = { ...inc, id: newId(), date: current!, createdAt: new Date().toISOString(), createdBy: db.uiState.currentUser || '?' };
    updateDb(prev => withAudit({ ...prev, incidents: [full, ...(prev.incidents || [])] }, `${TYPES[full.type]} enregistré(e)`, full.description));
  };

  const pos = current ? dates.indexOf(current) : -1;
  const matches = q.trim().length >= 2
    ? db.students.filter(s => (s.nom + ' ' + s.prenom + ' ' + s.classe).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12)
    : [];
  const studentAssignments = (studentId: string) => dates.flatMap(date =>
    studentDay(plansByDate.get(date) || [], studentId).map(where => ({ date, ...where }))
  );

  if (!current) {
    return (
      <Page title="Aujourd'hui" subtitle="La journée d'examen sur votre téléphone." icon={CalendarDays}>
        <Card><p className="text-sm text-slate-600">Aucune épreuve n'est encore datée dans cette session.</p>
          {go && <div className="mt-3"><Button variant="secondary" onClick={() => go('epreuves')}>Épreuves et horaires</Button></div>}</Card>
      </Page>
    );
  }

  return (
    <Page title="Aujourd'hui" subtitle={`${db.session?.label || db.uiState.activeDataset} · salles, candidats et surveillants du jour`} icon={CalendarDays}>
      {/* Choix du jour */}
      <div className="flex items-center gap-2">
        <button className="p-2 rounded-xl border border-slate-200 bg-white disabled:opacity-40" aria-label="Jour d'épreuves précédent" disabled={pos <= 0} onClick={() => setDay(dates[pos - 1])}><ChevronLeft size={18} /></button>
        <div className="flex-1 text-center">
          <div className="font-bold text-slate-800 capitalize">{new Date(`${current}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div className="text-xs text-slate-500">{current === localToday() ? 'Aujourd\'hui' : `Jour ${pos + 1} sur ${dates.length}`}</div>
        </div>
        <button className="p-2 rounded-xl border border-slate-200 bg-white disabled:opacity-40" aria-label="Jour d'épreuves suivant" disabled={pos >= dates.length - 1} onClick={() => setDay(dates[pos + 1])}><ChevronRight size={18} /></button>
      </div>

      {/* Recherche d'un candidat */}
      <Card>
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
          <Search size={16} className="text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher un candidat (nom, classe)…" className="flex-1 text-sm outline-none bg-transparent" aria-label="Rechercher un candidat" />
        </label>
        {matches.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {matches.map(s => {
              const where = studentAssignments(s.id);
              return (
                <li key={s.id} className="py-3 text-sm">
                  <div className="font-bold text-slate-900">{s.nom} {s.prenom} <span className="text-slate-500 font-normal">({s.classe})</span>{(s.tt || s.tiersTemps) && <span className="ml-2"><Badge tone="info">Tiers temps</Badge></span>}</div>
                  {where.length === 0 ? <div className="text-slate-500 mt-1">Aucune affectation en salle trouvée dans cette session.</div> : <div className="mt-2 space-y-2">
                    {where.map(w => (
                      <div key={w.date + '-' + w.exam.examIdx + '-' + w.room.room} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                        <div className="font-semibold text-indigo-800">{w.exam.name}</div>
                        <div className="text-slate-600 mt-1">{new Date(w.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-slate-700"><span><strong>Salle {w.room.room}</strong></span><span>{fmtMin(w.room.start)} – {fmtMin(w.room.end)}</span></div>
                        {absentOn(s.id, w.exam.examIdx, w.date) && <div className="mt-1"><Badge tone="warn">Absent signalé</Badge></div>}
                      </div>
                    ))}
                  </div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Épreuves du jour */}
      {plan.map(e => (
        <Card key={e.examIdx} title={<span className="flex flex-col"><span>{e.name}</span><span className="text-sm font-normal text-slate-500">{fmtMin(e.start)} – {fmtMin(e.end)} · {e.candidates} candidat(s)</span></span>}>
          {e.rooms.length === 0 && <p className="text-sm text-amber-700">Pas encore de répartition en salles pour cette épreuve.</p>}
          <ul className="space-y-2">
            {e.rooms.map(r => {
              const id = `${e.examIdx}|${r.room}`;
              const absents = r.students.filter(s => absent(s.id, e.examIdx)).length;
              return (
                <li key={r.room} className="rounded-xl border border-slate-200">
                  <button className="w-full text-left p-3 flex flex-wrap items-center gap-2" onClick={() => setOpen(open === id ? null : id)} aria-expanded={open === id}>
                    <DoorOpen size={16} className="text-indigo-600" />
                    <span className="font-bold">Salle {r.room}</span>
                    <span className="text-sm text-slate-500"><Users size={13} className="inline -mt-0.5" /> {r.students.length}{r.tt ? ` dont ${r.tt} TT` : ''}{absents ? ` · ${absents} absent(s)` : ''}</span>
                    <span className="basis-full flex flex-wrap gap-1 text-xs">
                      {r.surveillants.map(n => <Badge key={n} tone="neutral">{n}</Badge>)}
                      {r.vacant > 0 && <Badge tone="bad">{r.vacant} surveillant(s) manquant(s)</Badge>}
                    </span>
                  </button>
                  {open === id && (
                    <ul className="border-t border-slate-100 divide-y divide-slate-100">
                      {r.students.map(s => (
                        <li key={s.id} className="px-3 py-2 flex items-center gap-2 text-sm">
                          <span className="flex-1">{s.nom} {s.prenom} <span className="text-slate-500">({s.classe})</span>{(s.tt || s.tiersTemps) && <span className="ml-1 text-xs text-sky-700">TT</span>}</span>
                          {absent(s.id, e.examIdx) ? <Badge tone="warn">Absent</Badge> : editable && (
                            <button className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-300 text-amber-800 text-xs font-bold"
                              onClick={() => record({ type: 'absence', studentId: s.id, examIdx: e.examIdx, description: `Absent(e) à ${e.name}, salle ${r.room}` })}>
                              <UserX size={13} />Absent
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {(e.volants.length > 0 || e.vacantVolants > 0) && (
            <div className="mt-3 text-sm"><span className="font-semibold">Volants : </span>{e.volants.join(', ')}{e.vacantVolants > 0 && <span className="ml-2"><Badge tone="warn">{e.vacantVolants} non pourvu(s)</Badge></span>}</div>
          )}
        </Card>
      ))}

      {/* Incidents du jour */}
      <Card title={<span className="flex items-center gap-2"><AlertOctagon size={18} />Absences et incidents du {frDate(current)}</span>}>
        {editable && (
          <div className="grid gap-3 sm:grid-cols-2 mb-4">
            <Field label="Type"><select className={inputCls} value={f.type} onChange={e => setF({ ...f, type: e.target.value as Incident['type'] })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Épreuve"><select className={inputCls} value={f.examIdx} onChange={e => setF({ ...f, examIdx: e.target.value })}><option value="">—</option>{plan.map(e => <option key={e.examIdx} value={e.examIdx}>{e.name}</option>)}</select></Field>
            <Field label="Personne (candidat ou enseignant)">
              <select className={inputCls} value={f.who} onChange={e => setF({ ...f, who: e.target.value })}>
                <option value="">—</option>
                <optgroup label="Candidats">{[...db.students].sort((a, b) => a.nom.localeCompare(b.nom)).map(s => <option key={s.id} value={`s:${s.id}`}>{s.nom} {s.prenom} ({s.classe})</option>)}</optgroup>
                <optgroup label="Enseignants">{db.teachers.map(t => <option key={t.id} value={`t:${teacherName(t)}`}>{teacherName(t)}</option>)}</optgroup>
              </select>
            </Field>
            <Field label="Description"><input className={inputCls} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Button onClick={() => {
              if (!f.who) return alert('Choisissez un candidat ou un enseignant.');
              if (!f.description.trim() && f.type !== 'absence') return alert('Décrivez l\'événement.');
              record({ type: f.type, studentId: f.who.startsWith('s:') ? f.who.slice(2) : undefined, teacherName: f.who.startsWith('t:') ? f.who.slice(2) : undefined, examIdx: f.examIdx === '' ? undefined : Number(f.examIdx), description: f.description.trim() });
              setF({ ...f, who: '', description: '' });
            }}>Enregistrer</Button></div>
          </div>
        )}
        {incidents.length === 0 ? <p className="text-sm text-slate-500">Rien de signalé ce jour.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {incidents.map(i => {
              const s = db.students.find(x => x.id === i.studentId);
              return (
                <li key={i.id} className="py-2">
                  <Badge tone={i.type === 'incident' ? 'bad' : i.type === 'absence' ? 'warn' : 'info'}>{TYPES[i.type]}</Badge>{' '}
                  <strong>{s ? `${s.nom} ${s.prenom} (${s.classe})` : i.teacherName}</strong>
                  {i.examIdx !== undefined && <span className="text-slate-500"> · {db.exams[i.examIdx]?.name}</span>}
                  {i.description && <div className="text-slate-600">{i.description}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}
