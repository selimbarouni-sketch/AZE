import React from 'react';
import { Printer } from 'lucide-react';
import { DB } from '../../types';
import { convocationsOralStageEleves, convocationsOralStageJures } from '../../lib/officialDocs';

/** Convocations individuelles de l'oral de stage : élèves de 3e et professeurs jurés. */
export function StageConvocButtons({ db, who = 'both' }: { db: DB; who?: 'eleves' | 'jures' | 'both' }) {
  const n = db.orals?.stage?.passages.length || 0;
  if (!n) return null;
  const btn = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50';
  return (
    <div className="no-print p-4 rounded-2xl border border-slate-200 bg-white flex flex-wrap gap-3 items-center">
      <span className="text-sm font-semibold text-slate-700 flex-1 min-w-[12rem]">Oral de stage (3e) : {n} passage(s) planifié(s)</span>
      {who !== 'jures' && <button className={btn} onClick={() => convocationsOralStageEleves(db, `Convocations_oral_stage_eleves_${db.uiState.activeDataset}.pdf`)}><Printer size={16} />Convocations élèves</button>}
      {who !== 'eleves' && <button className={btn} onClick={() => convocationsOralStageJures(db, `Convocations_oral_stage_jures_${db.uiState.activeDataset}.pdf`)}><Printer size={16} />Convocations des jurés</button>}
    </div>
  );
}
