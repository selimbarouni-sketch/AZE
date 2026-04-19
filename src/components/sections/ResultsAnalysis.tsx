import React, { useState, useMemo } from 'react';
import { DB } from '../../types';
import { BarChart as BarChartIcon, TrendingUp, TrendingDown, Users, Calculator, Download, Filter } from 'lucide-react';
import { cn, getNoteHGEMC } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsAnalysis({ db, updateDb }: SectionProps) {
  const [selectedSubject, setSelectedSubject] = useState('fr');

  const stats = useMemo(() => {
    if (db.students.length === 0) return null;

    const subjects = ['fr', 'math', 'hg', 'sci'];
    const results: Record<string, any> = {};

    subjects.forEach(sub => {
      const grades = db.students.map(s => {
        if (sub === 'sci') {
          let sum = 0, count = 0;
          if (s.grades.svt != null) { sum += Number(s.grades.svt); count++; }
          if (s.grades.pc != null) { sum += Number(s.grades.pc); count++; }
          if (s.grades.tech != null) { sum += Number(s.grades.tech); count++; }
          return count > 0 ? sum / count : null;
        }
        if (sub === 'hg') return getNoteHGEMC(s, !!db.config.splitHGEMC);
        return s.grades[sub];
      }).filter(v => v !== null && v !== undefined) as number[];

      if (grades.length > 0) {
        const sum = grades.reduce((a, b) => a + b, 0);
        const avg = sum / grades.length;
        const sorted = [...grades].sort((a, b) => a - b);
        const min = sorted[0];
        const max = sorted[sorted.length - 1];
        const median = sorted.length % 2 === 0 
          ? (sorted[sorted.length/2 - 1] + sorted[sorted.length/2]) / 2
          : sorted[Math.floor(sorted.length/2)];

        results[sub] = { avg, min, max, median, count: grades.length };
      } else {
        results[sub] = { avg: 0, min: 0, max: 0, median: 0, count: 0 };
      }
    });

    return results;
  }, [db.students, db.config.splitHGEMC]);

  if (!stats) {
    return (
      <div className="bg-white p-20 text-center rounded-lg shadow-sm border-2 border-dashed border-gray-200">
        <Users className="mx-auto text-gray-300 mb-4" size={48} />
        <h3 className="text-xl font-bold text-gray-400">Aucune donnée à analyser</h3>
        <p className="text-gray-400 mt-2">Importez des élèves et des notes pour voir les statistiques.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <BarChartIcon size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Analyse Statistique</h3>
        </div>
        <button className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl transition-all text-xs font-black uppercase tracking-widest shadow-lg shadow-indigo-100 active:scale-95">
            <Download size={16} />
            Exporter Rapport
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          { id: 'fr', label: 'Français', icon: TrendingUp, color: 'from-indigo-500 to-indigo-600 text-white shadow-indigo-100' },
          { id: 'math', label: 'Mathématiques', icon: TrendingUp, color: 'from-emerald-500 to-emerald-600 text-white shadow-emerald-100' },
          { id: 'hg', label: 'HG / EMC', icon: TrendingUp, color: 'from-amber-500 to-amber-600 text-white shadow-amber-100' },
          { id: 'sci', label: 'Sciences', icon: TrendingUp, color: 'from-rose-500 to-rose-600 text-white shadow-rose-100' }
        ].map(sub => (
          <div 
            key={sub.id}
            onClick={() => setSelectedSubject(sub.id)}
            className={cn(
              "p-8 rounded-[2rem] bg-gradient-to-br border-none cursor-pointer transition-all hover:scale-[1.03] active:scale-95 shadow-xl",
              sub.color,
              selectedSubject === sub.id ? "ring-8 ring-slate-100 scale-[1.03]" : "opacity-90 hover:opacity-100 grayscale-[30%] hover:grayscale-0"
            )}
          >
            <div className="flex justify-between items-start mb-6">
                <span className="font-black uppercase tracking-[0.15em] text-[10px] opacity-80">{sub.label}</span>
                <sub.icon size={20} className="opacity-40" />
            </div>
            <div className="text-4xl font-black mb-1 flex items-baseline gap-1 tracking-tighter">
                {stats[sub.id].avg.toFixed(2)}
                <span className="text-xs opacity-60">/20</span>
            </div>
            <div className="text-[10px] font-black uppercase tracking-widest opacity-60">Moyenne Générale</div>
            
            <div className="mt-6 grid grid-cols-2 gap-4 border-t pt-6 border-white/10">
                <div>
                    <div className="text-[9px] opacity-40 uppercase font-black tracking-widest mb-1">Minimum</div>
                    <div className="text-sm font-black">{stats[sub.id].min.toFixed(1)}</div>
                </div>
                <div className="text-right">
                    <div className="text-[9px] opacity-40 uppercase font-black tracking-widest mb-1">Maximum</div>
                    <div className="text-sm font-black">{stats[sub.id].max.toFixed(1)}</div>
                </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white p-20 rounded-[3rem] border border-slate-100 shadow-sm min-h-[400px] flex flex-col items-center justify-center text-center">
        <div className="p-6 bg-slate-50 rounded-full shadow-inner mb-6 text-slate-200">
           <Calculator size={48} />
        </div>
        <h4 className="text-slate-800 font-black uppercase tracking-tighter text-lg">Indicateurs de Performance</h4>
        <p className="text-slate-400 text-sm max-w-md mt-2 leading-relaxed">Les outils de distribution par décile, d'écarts-types et de corrélation par classe sont en cours de portage vers la version Sleek.</p>
        <div className="mt-8 flex items-center gap-2 text-indigo-600 font-bold bg-indigo-50 px-6 py-2 rounded-full text-xs uppercase tracking-widest border border-indigo-100">
           <Filter size={14} />
           Détails : {selectedSubject.toUpperCase()}
        </div>
      </div>
    </div>
  );
}
