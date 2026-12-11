import React, { useEffect, useState } from 'react';
import { formatSlots, parseSlots } from '../../domain/imports';
import { Teacher } from '../../types';
import { inputCls } from './ui';

/** Exemple de saisie, identique à la colonne de l'import des professeurs. */
export const UNAV_PLACEHOLDER = 'lundi matin ; 19/05/2026 14:00-17:00';

/**
 * Indisponibilités de surveillance d'un enseignant, saisies comme à l'import
 * (« lundi matin ; mardi 14:00-17:00 ; 19/05/2026 14:00-17:00 »).
 * Enregistrées à la sortie du champ ou avec Entrée ; une saisie illisible n'est pas enregistrée.
 */
export function UnavailabilityInput({ teacher, onSave, disabled }: {
  teacher: Teacher;
  onSave: (patch: Pick<Teacher, 'unavailabilitySlots' | 'weeklyUnavailability'>) => void;
  disabled?: boolean;
}) {
  const saved = formatSlots(teacher);
  const [text, setText] = useState(saved);
  const [error, setError] = useState('');
  useEffect(() => { setText(saved); setError(''); }, [saved]);

  const commit = () => {
    if (text.trim() === saved) { setError(''); return; }
    const { slots, weekly, errors } = parseSlots(text);
    if (errors.length) { setError(errors.join(' · ')); return; }
    setError('');
    // Les motifs déjà saisis sont conservés pour les plages inchangées
    const motif = (u: { date: string; start: string; end: string }) =>
      (teacher.unavailabilitySlots || []).find(o => o.date === u.date && o.start === u.start && o.end === u.end)?.motif;
    const label = (w: { weekday: number; start: string; end: string }) =>
      (teacher.weeklyUnavailability || []).find(o => o.weekday === w.weekday && o.start === w.start && o.end === w.end)?.label;
    onSave({
      unavailabilitySlots: slots.map(u => ({ ...u, ...(motif(u) ? { motif: motif(u) } : {}) })),
      weeklyUnavailability: weekly.map(w => ({ ...w, ...(label(w) ? { label: label(w) } : {}) })),
    });
  };

  return (
    <div>
      <input
        aria-label={`Indisponibilités de ${teacher.prenom} ${teacher.nom}`}
        className={inputCls + ' w-full min-w-[16rem]' + (error ? ' border-rose-400' : '')}
        placeholder={UNAV_PLACEHOLDER}
        value={text}
        disabled={disabled}
        onChange={e => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { setText(saved); setError(''); } }}
      />
      {error && <p role="alert" className="text-[11px] text-rose-700 mt-1">{error} — non enregistré.</p>}
    </div>
  );
}
