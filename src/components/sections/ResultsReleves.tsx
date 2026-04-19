import React from 'react';
import { DB } from '../../types';
import { FileText, Printer, FolderOpen } from 'lucide-react';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsReleves({ db }: SectionProps) {
  const generateReleves = () => {
    alert("Génération des relevés de notes PDF en cours... (Simulé)");
  };

  const generatePochettes = () => {
    alert("Génération des pochettes de classe en cours... (Simulé)");
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4 mb-8 pb-6 border-b border-slate-50">
          <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
            <FileText size={28} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Relevés de Notes</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Documents Officiels & Éditions</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 max-w-5xl mx-auto py-10">
          <div className="bg-slate-50/50 p-10 rounded-[3rem] border border-slate-100 flex flex-col items-center text-center space-y-6 hover:shadow-xl hover:shadow-slate-200/40 transition-all hover:-translate-y-1 group">
              <div className="bg-white p-5 rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                  <FolderOpen className="text-slate-400 group-hover:text-amber-500 transition-colors" size={40} />
              </div>
              <div className="space-y-2">
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg">Pochettes Divisionnelles</h4>
                <p className="text-sm text-slate-400 leading-relaxed font-medium">Pour regrouper les relevés par classe lors de la remise aux professeurs principaux.</p>
              </div>
              <button 
                  onClick={generatePochettes}
                  className="w-full bg-slate-800 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-md active:scale-95"
              >
                  Générer Pochettes
              </button>
          </div>
          
          <div className="bg-indigo-50/30 p-10 rounded-[3rem] border border-indigo-100/50 flex flex-col items-center text-center space-y-6 hover:shadow-xl hover:shadow-indigo-200/30 transition-all hover:-translate-y-1 group">
              <div className="bg-white p-5 rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                  <Printer className="text-indigo-600" size={40} />
              </div>
              <div className="space-y-2">
                <h4 className="font-black text-indigo-900 uppercase tracking-tighter text-lg">Relevés de Notes</h4>
                <p className="text-sm text-indigo-700/60 leading-relaxed font-medium">Génération individuelle avec logo, coefficients et graphiques de performance.</p>
              </div>
              <button 
                  onClick={generateReleves}
                  className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
              >
                  Édition Batch PDF
              </button>
          </div>
        </div>
        
        <div className="mt-8 p-6 bg-slate-50 rounded-[2rem] border border-slate-100 flex items-center justify-center gap-4">
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-pulse"></span>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] max-w-2xl text-center leading-relaxed">
              Les moyennes sont pondérées selon les coefficients définis lors du paramétrage.
            </p>
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-pulse"></span>
        </div>
      </div>
    </div>
  );
}
