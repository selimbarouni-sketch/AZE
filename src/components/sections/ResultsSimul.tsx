import React, { useState, useMemo } from 'react';
import { DB, Student } from '../../types';
import { Zap, Lock, Unlock, Upload, FileSpreadsheet, Search, Download, FileText, CheckCircle2 } from 'lucide-react';
import { cn, getNoteHGEMC } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsSimul({ db, updateDb }: SectionProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const isLocked = db.uiState.locked.simul;

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: {
          ...prev.uiState.locked,
          simul: !isLocked
        }
      }
    }));
  };

  const calculateStudentFinal = (s: Student) => {
    const g = s.grades || {};
    const examType = db.config.examType;
    
    // Official DNB (800 points total: 400 socle + 400 exams)
    if (examType === 'DNB Blanc' || examType === 'DNB') {
        const nFr = Number(g.fr) || 0; // / 100
        const nMath = Number(g.math) || 0; // / 100
        const nOral = Number(g.oral) || 0; // / 100
        const nHG = getNoteHGEMC(s, !!db.config.splitHGEMC) || 0; // / 50
        
        // Sciences is 50 pts
        let sumSc = 0, nbSc = 0;
        if (g.svt != null) { sumSc += Number(g.svt); nbSc++; }
        if (g.pc != null) { sumSc += Number(g.pc); nbSc++; }
        if (g.tech != null) { sumSc += Number(g.tech); nbSc++; }
        const nSciences = nbSc > 0 ? (sumSc / nbSc) : (Number(g.sciences) || 0);

        // Raw points calculation (simulated)
        // Socle estimate from general average (400 pts max)
        const nSocle = (Number(g.genAvg) || 0) * 20; 
        
        // Exam points (400 pts max)
        const nExamPts = nFr + nMath + nHG + nSciences + nOral;
        
        const totalPts = nSocle + nExamPts;
        const grade20 = totalPts / 40;
        return Math.round(grade20 * 100) / 100;
    } 
    
    // Simplified for other exams (mean of available grades)
    const validGrades = Object.values(g).map(Number).filter(n => !isNaN(n));
    const finalGrade = validGrades.length > 0 ? validGrades.reduce((a,b) => a + b, 0) / validGrades.length : 0;
    return Math.round(finalGrade * 100) / 100;
  };

  const getMention = (grade: number) => {
    if (grade >= 16) return { text: "Admis (TB)", color: "text-amber-600 bg-amber-50 border-amber-100", status: 'Admis' };
    if (grade >= 14) return { text: "Admis (B)", color: "text-indigo-600 bg-indigo-50 border-indigo-100", status: 'Admis' };
    if (grade >= 12) return { text: "Admis (AB)", color: "text-blue-600 bg-blue-50 border-blue-100", status: 'Admis' };
    if (grade >= 10) return { text: "Admis", color: "text-green-600 bg-green-50 border-green-100", status: 'Admis' };
    if (grade >= 8) return { text: "Second Groupe", color: "text-orange-500 bg-orange-50 border-orange-100", status: 'Oral possible' };
    return { text: "Refusé", color: "text-red-600 bg-red-50 border-red-100", status: 'Refusé' };
  };

  const filteredStudents = useMemo(() => {
    return db.students.filter(s => 
      s.nom.toLowerCase().includes(searchTerm.toLowerCase()) || 
      s.prenom.toLowerCase().includes(searchTerm.toLowerCase())
    ).sort((a,b) => a.nom.localeCompare(b.nom));
  }, [db.students, searchTerm]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-10 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-50 rounded-2xl text-amber-500">
              <Zap size={24} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800 tracking-tight">Portail de Simulation DNB</h3>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Scénarios & Mentions Légales</p>
            </div>
          </div>
          <button 
            onClick={toggleLock}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95",
              isLocked 
                ? "bg-rose-500 text-white shadow-rose-100" 
                : "bg-indigo-600 text-white shadow-indigo-100"
            )}
          >
            {isLocked ? <Lock size={16} /> : <Unlock size={16} />}
            {isLocked ? "Simulation verrouillée" : "Simulation déverrouillée"}
          </button>
        </div>

        {!isLocked && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
            <div className="p-8 border-2 border-dashed border-slate-100 rounded-[2.5rem] bg-slate-50/30 flex flex-col items-center text-center space-y-4 group hover:border-amber-400 transition-all hover:bg-white hover:shadow-xl hover:shadow-slate-200/50">
              <div className="p-4 bg-white rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                <Upload className="text-amber-500" size={32} />
              </div>
              <div className="space-y-1">
                <div className="font-black text-slate-800 uppercase tracking-tighter text-lg">Notes d'Oral</div>
                <div className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Épreuve d'oral de stage/projet</div>
              </div>
              <input type="file" className="hidden" id="import-oral" />
              <button 
                onClick={() => document.getElementById('import-oral')?.click()}
                className="bg-white text-slate-700 px-6 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-50 transition-all shadow-sm border border-slate-100"
              >
                Importer CSV
              </button>
            </div>
            
            <div className="p-8 border-2 border-dashed border-slate-100 rounded-[2.5rem] bg-slate-50/30 flex flex-col items-center text-center space-y-4 group hover:border-indigo-400 transition-all hover:bg-white hover:shadow-xl hover:shadow-slate-200/50">
              <div className="p-4 bg-white rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                <FileSpreadsheet className="text-indigo-600" size={32} />
              </div>
              <div className="space-y-1">
                <div className="font-black text-slate-800 uppercase tracking-tighter text-lg">Moy. Générales</div>
                <div className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Base de calcul Coeff 0.4</div>
              </div>
               <input type="file" className="hidden" id="import-socle" />
              <button 
                onClick={() => document.getElementById('import-socle')?.click()}
                className="bg-white text-slate-700 px-6 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-50 transition-all shadow-sm border border-slate-100"
              >
                Importer Excel
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="relative flex-grow max-w-md group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors" size={18} />
            <input 
              type="text" 
              placeholder="RECHERCHER UN ÉLÈVE..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-6 py-3.5 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-indigo-500/20 outline-none font-black text-[10px] uppercase tracking-widest placeholder:text-slate-200 transition-all"
            />
          </div>
          
          <div className="flex gap-3">
            <button className="flex items-center gap-2 bg-slate-800 text-white px-6 py-3.5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg shadow-slate-200 active:scale-95">
                <FileText size={16} />
                Fiches PDF
            </button>
            <button className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-3.5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95">
                <Download size={16} />
                Exporter XLS
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-center">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400">
                <th className="py-6 px-8 text-left text-[10px] font-black uppercase tracking-[0.2em] sticky left-0 bg-slate-50/50 z-20 border-b border-slate-100">Candidats</th>
                <th className="py-6 px-6 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">Division</th>
                <th className="py-6 px-6 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">Moy. Épreuves <span className="block text-[8px] opacity-40 font-bold">(60%)</span></th>
                <th className="py-6 px-6 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">Moy. Générale <span className="block text-[8px] opacity-40 font-bold">(40%)</span></th>
                <th className="py-6 px-6 text-[10px] font-black uppercase tracking-widest border-b border-slate-100 bg-indigo-50/50 text-indigo-700">Moy. Finale / 20</th>
                <th className="py-6 px-6 text-[10px] font-black uppercase tracking-widest border-b border-slate-100">Résultat / Mention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredStudents.map((s) => {
                const finalGrade = calculateStudentFinal(s);
                const mention = getMention(finalGrade);
                
                const g = s.grades || {};
                const nFr = Number(g.fr) || 0;
                const nMath = Number(g.math) || 0;
                const nOral = Number(g.oral) || 0;
                const nHG = getNoteHGEMC(s, !!db.config.splitHGEMC) || 0;
                let sumSc = 0, nbSc = 0;
                if (g.svt != null) { sumSc += Number(g.svt); nbSc++; }
                if (g.pc != null) { sumSc += Number(g.pc); nbSc++; }
                if (g.tech != null) { sumSc += Number(g.tech); nbSc++; }
                const nSciences = nbSc > 0 ? (sumSc / nbSc) : 0;
                const avgEpreuves = (nFr + nMath + nHG + nSciences + nOral) / 5;

                return (
                  <tr key={s.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                    <td className="py-5 px-8 text-left sticky left-0 bg-white group-hover:bg-slate-50/50 z-10 transition-colors border-b border-slate-50">
                      <div className="font-black text-slate-800 uppercase tracking-tighter leading-tight text-base">{s.nom}</div>
                      <div className="text-slate-400 text-[10px] font-bold uppercase tracking-widest">{s.prenom}</div>
                    </td>
                    <td className="py-5 px-6 font-black text-slate-400 text-xs">{s.classe}</td>
                    <td className="py-5 px-6 text-slate-300 font-bold text-xs">{avgEpreuves.toFixed(2)}</td>
                    <td className="py-5 px-6 text-indigo-400 font-black text-xs">{Number(g.genAvg || 0).toFixed(2)}</td>
                    <td className="py-5 px-6 bg-indigo-50/20">
                      <div className="text-2xl font-black text-indigo-700 tracking-tighter">{finalGrade.toFixed(2)}</div>
                    </td>
                    <td className="py-5 px-6">
                      <span className={cn(
                        "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest border inline-block shadow-sm",
                        mention.color
                      )}>
                        {mention.text}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredStudents.length === 0 && (
            <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
              <div className="p-4 bg-white rounded-full shadow-sm text-slate-200">
                <Search size={48} />
              </div>
              <h4 className="font-black text-slate-300 uppercase tracking-widest text-xs">Aucun résultat trouvé</h4>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
