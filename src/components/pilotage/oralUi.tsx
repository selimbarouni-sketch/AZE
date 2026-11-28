/** Petits éditeurs partagés par les écrans d'oraux (dates, pauses, salles, jurés possibles). */
import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button, inputCls, frDate } from './ui';
import { OralPause, Room, Teacher } from '../../types';
import { teacherName } from '../../domain/context';

export function DatesEditor({ dates, onChange, disabled }: { dates: string[]; onChange: (d: string[]) => void; disabled?: boolean }) {
  const [d, setD] = useState('');
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {[...dates].sort().map(x => (
          <span key={x} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-sm">
            {frDate(x)}
            {!disabled && <button aria-label={`Retirer le ${x}`} onClick={() => onChange(dates.filter(y => y !== x))}><X size={14} /></button>}
          </span>
        ))}
        {dates.length === 0 && <span className="text-sm text-slate-500">Aucune date.</span>}
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <input type="date" aria-label="Date à ajouter" className={inputCls + ' max-w-[12rem]'} value={d} onChange={e => setD(e.target.value)} />
          <Button variant="secondary" onClick={() => { if (d && !dates.includes(d)) onChange([...dates, d].sort()); setD(''); }}><Plus size={14} />Ajouter</Button>
        </div>
      )}
    </div>
  );
}

export function PausesEditor({ pauses, onChange, disabled, showRestart }: { pauses: OralPause[]; onChange: (p: OralPause[]) => void; disabled?: boolean; showRestart?: boolean }) {
  const set = (i: number, patch: Partial<OralPause>) => onChange(pauses.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-2">
      {pauses.map((p, i) => (
        <div key={i} className="flex flex-wrap gap-2 items-center">
          <input aria-label="Libellé de la pause" className={inputCls + ' max-w-[12rem]'} value={p.label || ''} placeholder="Pause" disabled={disabled} onChange={e => set(i, { label: e.target.value })} />
          <span className="text-sm">de</span>
          <input type="time" aria-label="Début de la pause" className={inputCls + ' max-w-[8rem]'} value={p.start} disabled={disabled} onChange={e => set(i, { start: e.target.value })} />
          <span className="text-sm">à</span>
          <input type="time" aria-label="Fin de la pause" className={inputCls + ' max-w-[8rem]'} value={p.end} disabled={disabled} onChange={e => set(i, { end: e.target.value })} />
          {showRestart && <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Le premier candidat après la pause est accueilli à la fin de la pause et ne prépare pas pendant la pause"><input type="checkbox" disabled={disabled} checked={!!p.restart} onChange={e => set(i, { restart: e.target.checked })} />reprise avec accueil</label>}
          {!disabled && <Button variant="ghost" onClick={() => onChange(pauses.filter((_, k) => k !== i))}><X size={14} /></Button>}
        </div>
      ))}
      {!disabled && <Button variant="secondary" onClick={() => onChange([...pauses, { start: '10:00', end: '10:15', label: 'Pause' }])}><Plus size={14} />Ajouter une pause</Button>}
    </div>
  );
}

export function RoomsEditor({ rooms, all, onChange, disabled }: { rooms: string[]; all: Room[]; onChange: (r: string[]) => void; disabled?: boolean }) {
  const [free, setFree] = useState('');
  const names = [...new Set([...all.map(r => r.nom), ...rooms])].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 max-h-40 overflow-y-auto">
        {names.map(n => (
          <label key={n} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" disabled={disabled} checked={rooms.includes(n)} onChange={e => onChange(e.target.checked ? [...rooms, n] : rooms.filter(x => x !== n))} />{n}
          </label>
        ))}
        {names.length === 0 && <span className="text-sm text-slate-500">Aucune salle : créez-les dans le menu Salles ou saisissez un nom ci-dessous.</span>}
      </div>
      {!disabled && (
        <div className="flex gap-2">
          <input aria-label="Autre salle" className={inputCls + ' max-w-[12rem]'} placeholder="Autre salle (ex. 005)" value={free} onChange={e => setFree(e.target.value)} />
          <Button variant="secondary" onClick={() => { const v = free.trim(); if (v && !rooms.includes(v)) onChange([...rooms, v]); setFree(''); }}><Plus size={14} />Ajouter</Button>
        </div>
      )}
    </div>
  );
}

/** Choix des enseignants pouvant être jurés (aucun coché = tous). */
export function JurorsPool({ selected, teachers, onChange, disabled, filter }: { selected: string[]; teachers: Teacher[]; onChange: (s: string[]) => void; disabled?: boolean; filter?: (t: Teacher) => boolean }) {
  const [open, setOpen] = useState(false);
  const list = [...teachers].filter(t => !filter || filter(t)).sort((a, b) => teacherName(a).localeCompare(teacherName(b)));
  return (
    <div className="space-y-2">
      <div className="text-sm text-slate-700">{selected.length ? `${selected.length} enseignant(s) retenu(s)` : 'Tous les enseignants (hors exclus de la planification automatique)'} <Button variant="ghost" onClick={() => setOpen(o => !o)}>{open ? 'Masquer' : 'Choisir…'}</Button></div>
      {open && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 max-h-60 overflow-y-auto border border-slate-100 rounded-xl p-3">
          {list.map(t => {
            const n = teacherName(t);
            return (
              <label key={String(t.id)} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" disabled={disabled} checked={selected.includes(n)} onChange={e => onChange(e.target.checked ? [...selected, n] : selected.filter(x => x !== n))} />
                {n} <span className="text-xs text-slate-500">{t.matiere}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TeacherSelect({ value, teachers, onChange, disabled, filter, label, warn }: { value: string; teachers: Teacher[]; onChange: (v: string) => void; disabled?: boolean; filter?: (t: Teacher) => boolean; label: string; warn?: string | null }) {
  const list = [...teachers].filter(t => !filter || filter(t)).sort((a, b) => teacherName(a).localeCompare(teacherName(b)));
  const known = !value || list.some(t => teacherName(t) === value);
  return (
    <div>
      <select aria-label={label} title={warn || ''} disabled={disabled} value={value} onChange={e => onChange(e.target.value)}
        className={inputCls + (warn ? ' border-rose-400 bg-rose-50 text-rose-800' : '')}>
        <option value="">— à désigner —</option>
        {!known && <option value={value}>{value} (hors liste)</option>}
        {list.map(t => <option key={String(t.id)} value={teacherName(t)}>{teacherName(t)} – {t.matiere}</option>)}
      </select>
      {warn && <div className="text-[11px] text-rose-700 mt-0.5">{warn}</div>}
    </div>
  );
}
