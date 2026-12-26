import React, { useState } from 'react';
import { DB, Student, Label } from '../../types';
import { Accessibility, Search, Tag, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SpecialArrangements({ db, updateDb }: SectionProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [arrangementFilter, setArrangementFilter] = useState("ALL");
  const [presenceFilter, setPresenceFilter] = useState("ALL");
  const [newLabelCode, setNewLabelCode] = useState("");
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState("#3498db");

  const addLabel = () => {
    if (!newLabelCode) return;
    const label: Label = {
      id: crypto.randomUUID(),
      code: newLabelCode.toUpperCase(),
      name: newLabelName,
      color: newLabelColor
    };
    updateDb(prev => ({
      ...prev,
      config: {
        ...prev.config,
        labels: [...(prev.config.labels || []), label]
      }
    }));
    setNewLabelCode("");
    setNewLabelName("");
  };

  const removeLabel = (code: string) => {
    if (code === 'TTEMPS') return alert("Impossible de supprimer le label système TTEMPS");
    if (!confirm("Supprimer ce label ?")) return;
    updateDb(prev => ({
      ...prev,
      config: {
        ...prev.config,
        labels: (prev.config.labels || []).filter(l => l.code !== code)
      },
      students: prev.students.map(s => ({
        ...s,
        labels: (s.labels || []).filter(l => l !== code)
      }))
    }));
  };

  const toggleStudentLabel = (studentId: string, labelCode: string) => {
    updateDb(prev => ({
      ...prev,
      students: prev.students.map(s => {
        if (s.id === studentId) {
          const currentLabels = s.labels || [];
          const hasLabel = currentLabels.includes(labelCode);
          let newLabels = hasLabel 
            ? currentLabels.filter(l => l !== labelCode)
            : [...currentLabels, labelCode];
          
          let tt = s.tt;
          if (labelCode === 'TTEMPS') tt = !hasLabel;

          return { ...s, labels: newLabels, tt };
        }
        return s;
      })
    }));
  };

  const filteredStudents = db.students.filter(s => {
    const matchesSearch = s.nom.toLowerCase().includes(searchTerm.toLowerCase()) || s.prenom.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesClass = classFilter === "ALL" || s.classe === classFilter;
    const labels = s.labels || [];
    const matchesArrangement = arrangementFilter === "ALL" || (arrangementFilter === "NONE" ? labels.length === 0 : labels.includes(arrangementFilter));
    const matchesPresence = presenceFilter === "ALL" || (presenceFilter === "TT" ? !!s.tt || labels.includes("TTEMPS") : presenceFilter === "PAP" ? labels.includes("PAP") : presenceFilter === "AMENAGE" ? labels.length > 0 : labels.length === 0);
    return matchesSearch && matchesClass && matchesArrangement && matchesPresence;
  }).sort((a,b) => a.nom.localeCompare(b.nom));
  return (
    <div className="flex flex-col lg:flex-row gap-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      {/* Sidebar: Labels and Filter */}
      <div className="lg:w-96 shrink-0 space-y-8">
        <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-6 flex items-center gap-2">
            <Search size={14} className="text-indigo-400" />
            Secteurs MEF
          </h4>
          <div className="max-h-60 overflow-y-auto space-y-1 pr-2 custom-scrollbar">
            {[...new Set(db.students.map(s => s.mef).filter(Boolean))].sort().map(mef => (
              <label key={mef} className="flex items-center gap-3 p-3 hover:bg-slate-50 rounded-2xl cursor-pointer transition-all group">
                <div className="relative flex items-center justify-center">
                  <input type="checkbox" defaultChecked className="peer h-5 w-5 appearance-none border-2 border-slate-200 rounded-lg checked:bg-indigo-600 checked:border-indigo-600 transition-all cursor-pointer" />
                  <CheckCircle2 size={12} className="absolute text-white scale-0 peer-checked:scale-100 transition-transform pointer-events-none" />
                </div>
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest group-hover:text-indigo-600 transition-colors truncate">{mef}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
          <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-6 flex items-center gap-2">
            <Tag size={14} className="text-rose-400" />
            Codification Aménagements
          </h4>
          
          <div className="space-y-4 mb-8">
            <div className="flex gap-2">
              <input 
                type="text" 
                placeholder="TAG"
                value={newLabelCode}
                onChange={(e) => setNewLabelCode(e.target.value)}
                className="w-24 px-4 py-3 bg-slate-50 border-none rounded-xl text-[10px] font-black uppercase tracking-widest focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all placeholder:text-slate-200"
              />
              <input 
                type="text" 
                placeholder="Intitulé complet..."
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                className="flex-grow px-4 py-3 bg-slate-50 border-none rounded-xl text-[10px] font-black uppercase tracking-widest focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all placeholder:text-slate-200"
              />
            </div>
            <div className="flex gap-2">
              <input 
                type="color" 
                value={newLabelColor}
                onChange={(e) => setNewLabelColor(e.target.value)}
                className="w-14 h-12 p-1.5 bg-slate-50 border-none rounded-xl cursor-pointer"
              />
              <button 
                onClick={addLabel}
                className="flex-grow bg-indigo-600 text-white rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
              >
                Créer l'étiquette
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {(db.config.labels || []).map(label => (
              <div key={label.id} className="group flex items-center justify-between p-4 bg-slate-50 hover:bg-white rounded-2xl border border-slate-100 hover:shadow-lg hover:shadow-slate-200/50 transition-all">
                <div className="flex items-center gap-3 truncate">
                  <div className="w-2 h-8 rounded-full shrink-0" style={{ backgroundColor: label.color }}></div>
                  <div className="truncate">
                    <div className="text-[10px] font-black text-slate-800 uppercase tracking-widest">{label.code}</div>
                    <div className="text-[8px] font-bold text-slate-400 uppercase tracking-widest truncate max-w-[140px]">{label.name}</div>
                  </div>
                </div>
                <button onClick={() => removeLabel(label.code)} className="text-slate-200 hover:text-rose-500 p-2 transition-colors">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main: Students Table */}
      <div className="flex-grow bg-white rounded-[3rem] shadow-sm border border-slate-100 flex flex-col overflow-hidden">
        <div className="p-8 border-b border-slate-50">
          <div className="relative group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors" size={18} />
            <input 
              type="text" 
              placeholder="RECHERCHER UN ÉLÈVE..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-6 py-4 bg-slate-50 border-none rounded-2xl focus:ring-2 focus:ring-indigo-500/20 outline-none text-[10px] font-black uppercase tracking-widest placeholder:text-slate-200 transition-all"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
            <select aria-label="Filtrer par classe" value={classFilter} onChange={e => setClassFilter(e.target.value)} className="w-full min-w-0 px-3 py-3 bg-white border border-slate-200 rounded-xl text-sm font-semibold">
              <option value="ALL">Toutes les classes</option>
              {[...new Set(db.students.map(s => s.classe).filter(Boolean))].sort().map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Filtrer par aménagement" value={arrangementFilter} onChange={e => setArrangementFilter(e.target.value)} className="w-full min-w-0 px-3 py-3 bg-white border border-slate-200 rounded-xl text-sm font-semibold">
              <option value="ALL">Tous les aménagements</option>
              {(db.config.labels || []).map(l => <option key={l.id} value={l.code}>{l.code} — {l.name}</option>)}
              <option value="NONE">Sans aménagement</option>
            </select>
            <select aria-label="Filtrer par profil" value={presenceFilter} onChange={e => setPresenceFilter(e.target.value)} className="w-full min-w-0 px-3 py-3 bg-white border border-slate-200 rounded-xl text-sm font-semibold">
              <option value="ALL">Tous les profils</option>
              <option value="TT">Tiers-temps</option>
              <option value="PAP">PAP</option>
              <option value="AMENAGE">Avec aménagement</option>
              <option value="NONE">Sans aménagement</option>
            </select>
          </div>
          <p className="mt-3 text-xs font-semibold text-slate-500">{filteredStudents.length} élève(s) affiché(s) sur {db.students.length}</p>
        </div>

        <div className="flex-grow overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50/80 backdrop-blur-sm z-10">
              <tr>
                <th className="py-5 px-8 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Candidat</th>
                <th className="py-5 px-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400 w-24">Div.</th>
                <th className="py-5 px-8 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 font-black">Plan d'Accompagnement (PPS, PAI, PAP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredStudents.map(student => (
                <tr key={student.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                  <td className="py-5 px-8">
                    <div className="font-black text-slate-800 uppercase tracking-tighter text-base leading-tight">{student.nom}</div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{student.prenom}</div>
                  </td>
                  <td className="py-5 px-6 text-center">
                    <span className="text-[10px] font-black text-slate-400 bg-slate-50 px-2 py-1 rounded-lg group-hover:bg-white">{student.classe}</span>
                  </td>
                  <td className="py-5 px-8">
                    <div className="flex flex-wrap gap-2">
                      {(db.config.labels || []).map(label => {
                        const isActive = (student.labels || []).includes(label.code);
                        return (
                          <button
                            key={label.id}
                            onClick={() => toggleStudentLabel(student.id, label.code)}
                            title={label.name}
                            className={cn(
                              "text-[8px] font-black uppercase tracking-widest px-4 py-2 rounded-xl border-2 transition-all active:scale-95 shadow-sm",
                              isActive 
                                ? "text-white shadow-lg" 
                                : "bg-white text-slate-300 border-slate-50 hover:border-slate-100 hover:text-slate-400"
                            )}
                            style={{ 
                              backgroundColor: isActive ? label.color : undefined,
                              borderColor: isActive ? label.color : undefined,
                              boxShadow: isActive ? `0 10px 15px -3px ${label.color}40` : undefined
                            }}
                          >
                            {label.code}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredStudents.length === 0 && (
            <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
              <div className="p-6 bg-white rounded-full shadow-sm text-slate-200">
                <Search size={48} />
              </div>
              <h4 className="font-black text-slate-300 uppercase tracking-widest text-xs">Aucune correspondance</h4>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
