import React, { useState, useMemo } from 'react';
import { DB, Teacher, Exam } from '../../types';
import { Users, LayoutGrid, CheckCircle, Clock } from 'lucide-react';
import { cn, toMin, getComputedSlots } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function PlanningProfs({ db, updateDb }: SectionProps) {
  const [viewMode, setViewMode] = useState<'synthesis' | 'planning'>('synthesis');

  const teachersWorkload = useMemo(() => {
    const workload: Record<string, { assigned: number }> = {};
    
    // Initialize
    db.teachers.forEach(t => {
      workload[`${t.nom} ${t.prenom}`] = { assigned: 0 };
    });

    const datasetsToSearch = (db as any).datasets ? Object.values((db as any).datasets) : [{ planning: db.planning, exams: db.exams }];

    datasetsToSearch.forEach((dataset: any) => {
      // Calculate assigned hours from planning
      Object.entries(dataset.planning || {}).forEach(([key, teacherName]) => {
        if (!teacherName) return;
        
        const [examIdx, roomName, type, slotIdx] = key.split('_');
        const exam = dataset.exams?.[parseInt(examIdx)];
        if (!exam) return;

        const slots = getComputedSlots(exam, type as 'std' | 'tt');
        const slot = slots[parseInt(slotIdx)];
        
        if (slot) {
          const duration = toMin(slot.end) - toMin(slot.start);
          const tName = teacherName as string;
          if (workload[tName]) {
            workload[tName].assigned += duration;
          }
        }
      });
    });

    return workload;
  }, [db.teachers, db.planning, db.exams, (db as any).datasets]);

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = Math.round(mins % 60);
    if (h === 0 && m === 0) return "-";
    return `${h}h${m.toString().padStart(2, '0')}`;
  };

  const sortedTeachers = [...db.teachers].sort((a,b) => a.nom.localeCompare(b.nom));

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Users size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Gestion des Surveillance</h3>
          </div>
          
          <div className="flex items-center bg-slate-50 p-1.5 rounded-2xl border border-slate-100 shadow-inner">
            <button 
              onClick={() => setViewMode('synthesis')}
              className={cn(
                "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                viewMode === 'synthesis' ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
              )}
            >
              📊 Synthèse
            </button>
            <button 
              onClick={() => setViewMode('planning')}
              className={cn(
                "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                viewMode === 'planning' ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
              )}
            >
              📅 Planning
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'synthesis' ? (
        <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
          <div className="mb-8 p-6 bg-indigo-900 rounded-[2rem] text-white flex items-start gap-4 shadow-xl shadow-indigo-100">
             <div className="p-2 bg-white/10 rounded-xl">
               <Clock size={20} className="text-indigo-300" />
             </div>
             <div>
               <p className="font-bold text-sm">Récapitulatif des Charges de Surveillance</p>
               <p className="text-xs text-indigo-200 mt-1">Ce tableau présente le cumul des heures de surveillance affectées à chaque personnel. Les surveillances sont calculées sur la base des créneaux de chaque épreuve.</p>
             </div>
          </div>

          <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left">
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Enseignant</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Discipline</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Temps Total</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Status HSE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedTeachers.map((t) => {
                  const fullName = `${t.nom} ${t.prenom}`;
                  const stats = teachersWorkload[fullName] || { assigned: 0 };
                  
                  return (
                    <tr key={t.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                      <td className="py-4 px-6">
                        <div className="font-black text-slate-800 uppercase tracking-tighter">{t.nom}</div>
                        <div className="text-slate-400 text-[10px] font-bold">{t.prenom}</div>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className="bg-slate-100 text-slate-500 px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-tight">
                          {t.matiere}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <div className={cn(
                          "font-mono font-black text-lg",
                          stats.assigned > 0 ? "text-indigo-600" : "text-slate-200"
                        )}>
                          {formatDuration(stats.assigned)}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-center">
                        {t.noHSE ? (
                          <span className="text-rose-500 font-black text-[10px] uppercase tracking-widest bg-rose-50 px-3 py-1 rounded-xl border border-rose-100">Refus HSE</span>
                        ) : (
                          <span className="text-emerald-500 font-black text-[10px] uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-100">Volontaire</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sortedTeachers.length === 0 && (
              <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
                <div className="p-4 bg-white rounded-full shadow-sm">
                  <Users className="text-slate-200" size={48} />
                </div>
                <h4 className="font-bold text-slate-400 uppercase tracking-widest text-[10px]">Aucune donnée disponible</h4>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white p-20 text-center rounded-[3rem] border border-dashed border-slate-200 flex flex-col items-center gap-3">
           <div className="p-4 bg-slate-50 rounded-full text-slate-200 shadow-inner">
              <Clock size={48} />
           </div>
           <h4 className="font-black text-slate-400 uppercase tracking-widest text-xs">Vue Planning Matricielle</h4>
           <p className="text-slate-300 text-[10px] uppercase tracking-[0.2em]">En cours de déploiement</p>
        </div>
      )}
    </div>
  );
}
