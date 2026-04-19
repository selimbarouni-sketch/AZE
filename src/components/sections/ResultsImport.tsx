import React, { useRef } from 'react';
import { DB, Student } from '../../types';
import { Upload, Download, Trash2, Search, FileSpreadsheet, Lock, Unlock, Database } from 'lucide-react';
import { cn, cleanNumber, getNoteHGEMC } from '../../lib/utils';
import * as XLSX from 'xlsx';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsImport({ db, updateDb }: SectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isLocked = db.uiState.locked.grades;

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: {
          ...prev.uiState.locked,
          grades: !isLocked
        }
      }
    }));
  };

  const handleGlobalExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);

        const findKey = (row: any, keywords: string[]) => {
            return Object.keys(row).find(k => keywords.some(kw => k.toLowerCase().includes(kw)));
        };

        updateDb(prev => {
            const students = [...prev.students];
            let count = 0;

            jsonData.forEach((row: any) => {
                const rawNom = row[findKey(row, ['nom', 'name']) as string];
                const rawPrenom = row[findKey(row, ['prénom', 'prenom']) as string];
                const rawAno = row[findKey(row, ['anonymat', 'numéro', 'code']) as string];

                // Find student by anonymat or name
                const student = students.find(s => 
                    (rawAno && s.anonymat === String(rawAno)) || 
                    (rawNom && s.nom === String(rawNom).toUpperCase() && (!rawPrenom || s.prenom === String(rawPrenom)))
                );

                if (student) {
                    const g = student.grades || {};
                    // Basic subject mapping
                    const fr = cleanNumber(row[findKey(row, ['français', 'francais']) as string]);
                    const ma = cleanNumber(row[findKey(row, ['math', 'maths']) as string]);
                    const hg = cleanNumber(row[findKey(row, ['hg', 'histoire']) as string]);
                    const svt = cleanNumber(row[findKey(row, ['svt']) as string]);
                    const pc = cleanNumber(row[findKey(row, ['pc', 'physique']) as string]);
                    const tech = cleanNumber(row[findKey(row, ['tech', 'techno']) as string]);

                    if (fr !== null) g.fr = fr;
                    if (ma !== null) g.math = ma;
                    if (hg !== null) g.hg = hg;
                    if (svt !== null) g.svt = svt;
                    if (pc !== null) g.pc = pc;
                    if (tech !== null) g.tech = tech;
                    
                    student.grades = g;
                    count++;
                }
            });

            alert(`${count} notes d'élèves mises à jour.`);
            return { ...prev, students };
        });
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const clearAllGrades = () => {
    if (!confirm("Voulez-vous effacer TOUTES les notes de TOUS les élèves ? Cette action est irréversible.")) return;
    updateDb(prev => ({
        ...prev,
        students: prev.students.map(s => ({ ...s, grades: {} }))
    }));
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-10 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Upload size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Import des Résultats</h3>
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
            {isLocked ? "Saisie verrouillée" : "Saisie déverrouillée"}
          </button>
        </div>

        {!isLocked && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 border-2 border-dashed border-slate-100 rounded-[2.5rem] bg-slate-50/30 p-10 flex flex-col items-center text-center space-y-6 group hover:border-indigo-400 transition-all hover:bg-white hover:shadow-xl hover:shadow-slate-200/50">
                <div className="p-5 bg-white rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                    <FileSpreadsheet className="text-indigo-600" size={48} />
                </div>
                <div className="space-y-2">
                    <h4 className="font-black text-slate-800 text-xl tracking-tight uppercase">Importation de Masse</h4>
                    <p className="text-sm text-slate-400 max-w-sm mx-auto font-medium">Glissez votre fichier Excel (.xlsx) contenant les notes. Le mapping se fait sur les intitulés de colonnes.</p>
                </div>
                <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-indigo-600 text-white px-10 py-3.5 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
                >
                    Sélectionner le Classeur
                </button>
                <input 
                    ref={fileInputRef}
                    type="file" 
                    className="hidden" 
                    accept=".csv, .xlsx, .xls"
                    onChange={handleGlobalExcelImport}
                />
            </div>
            
            <div className="bg-slate-50 border border-slate-100 rounded-[2.5rem] p-8 flex flex-col items-center justify-center text-center space-y-6">
                <div className="p-3 bg-white rounded-2xl shadow-sm text-slate-400">
                    <Database size={28} />
                </div>
                <div className="space-y-1">
                    <h4 className="font-black text-slate-800 uppercase tracking-tighter">Administration</h4>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Base de données des notes</p>
                </div>
                <div className="w-full space-y-3 pt-4">
                  <button 
                      onClick={clearAllGrades}
                      className="w-full bg-white text-rose-500 px-4 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-rose-50 border border-rose-100 transition-all"
                  >
                      Effacer les notes
                  </button>
                  <button className="w-full bg-slate-800 text-white px-4 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-sm">
                      Bordereaux Vides
                  </button>
                </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-50 bg-slate-50/50 flex items-center justify-between">
            <h4 className="font-black text-slate-400 uppercase tracking-[0.2em] text-[10px]">Aperçu de la Base ({db.students.length} Élèves)</h4>
            <div className="flex items-center gap-3 bg-white px-4 py-2 rounded-xl border border-slate-100 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all">
                <Search size={14} className="text-slate-300" />
                <input type="text" placeholder="RECHERCHE..." className="bg-transparent border-none outline-none text-[10px] font-black w-48 placeholder:text-slate-200" />
            </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400">
                <th className="py-5 px-6 text-left text-[10px] font-black uppercase tracking-widest bg-white sticky left-0 z-10 border-b border-slate-100">Désignation</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100">Classe</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100 bg-emerald-50/30 text-emerald-600">MOY. G</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100">FR</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100">MATH</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100">HG/EMC</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest border-b border-slate-100">SCI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {db.students.slice(0, 50).map(s => {
                  const g = s.grades || {};
                  const nHG = getNoteHGEMC(s, !!db.config.splitHGEMC);
                  
                  let sc = 0, countSci = 0;
                  if(g.svt != null) { sc += Number(g.svt); countSci++; }
                  if(g.pc != null) { sc += Number(g.pc); countSci++; }
                  if(g.tech != null) { sc += Number(g.tech); countSci++; }
                  const moySci = countSci > 0 ? (sc / countSci).toFixed(1) : '-';

                  const relevantGrades = [g.fr, g.math, nHG, countSci > 0 ? parseFloat(moySci) : null].filter(v => v !== null && v !== undefined);
                  const moyG = relevantGrades.length > 0 ? (relevantGrades.reduce((a,b) => Number(a) + Number(b), 0) / relevantGrades.length).toFixed(2) : '-';

                  return (
                    <tr key={s.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                        <td className="py-4 px-6 font-black text-slate-800 bg-white group-hover:bg-slate-50/50 sticky left-0 z-10 uppercase tracking-tighter transition-colors">
                          {s.nom} <span className="font-bold text-slate-400 capitalize ml-1">{s.prenom}</span>
                        </td>
                        <td className="py-4 px-6 text-center text-slate-400 font-bold">{s.classe}</td>
                        <td className="py-4 px-6 text-center bg-emerald-50/10 font-black text-emerald-600 text-sm tracking-tighter">{moyG}</td>
                        <td className="py-4 px-6 text-center font-bold text-slate-600">{g.fr ?? '-'}</td>
                        <td className="py-4 px-6 text-center font-bold text-slate-600">{g.math ?? '-'}</td>
                        <td className="py-4 px-6 text-center font-bold text-slate-600">{nHG ?? '-'}</td>
                        <td className="py-4 px-6 text-center font-black text-slate-300">{moySci}</td>
                    </tr>
                  );
              })}
            </tbody>
          </table>
          {db.students.length === 0 && (
            <div className="p-20 text-center text-slate-200 flex flex-col items-center gap-3">
              <Database size={48} />
              <p className="font-black uppercase tracking-widest text-xs">Aperçu indisponible</p>
            </div>
          )}
          {db.students.length > 50 && (
            <div className="p-6 bg-slate-50 text-center text-[10px] text-slate-300 font-black uppercase tracking-[0.3em]">
                {db.students.length - 50} ÉLÈVES SUPPLÉMENTAIRES MASQUÉS
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
