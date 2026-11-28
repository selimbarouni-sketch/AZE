import React, { useMemo } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { DB } from '../../types';
import { contextFromDb } from '../../domain/context';
import { runChecks } from '../../domain/checks';

/**
 * Vérification avant impression des convocations : rappelle les problèmes bloquants
 * (hors génération des documents elle-même) détectés par le contrôle complet.
 */
export function PreflightBanner({ db, go }: { db: DB; go?: (s: string) => void }) {
  const groups = useMemo(() => runChecks(contextFromDb(db), db.session), [db]);
  const blocking = groups.filter(g => g.id !== 'documents' && g.severity === 'bloquant' && g.issues.length && !g.derogation);
  const warnings = groups.filter(g => g.severity === 'avertissement' && g.issues.length).reduce((a, g) => a + g.issues.length, 0);
  const n = blocking.reduce((a, g) => a + g.issues.length, 0);
  return (
    <div role="status" className={`no-print p-4 rounded-2xl border flex flex-wrap gap-3 items-center ${n ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
      {n ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}
      <div className="flex-1 min-w-[16rem] text-sm">
        <strong>Contrôle avant impression : </strong>
        {n ? `${n} problème(s) bloquant(s) – ${blocking.map(g => g.label).slice(0, 3).join(' ; ')}${blocking.length > 3 ? '…' : ''}. Corrigez-les avant d'imprimer les convocations.` : `aucun problème bloquant${warnings ? ` (${warnings} avertissement(s) à vérifier)` : ''}.`}
      </div>
      {go && <button className="px-4 py-2 rounded-xl text-sm font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50" onClick={() => go('publication')}>Voir le contrôle complet</button>}
    </div>
  );
}
