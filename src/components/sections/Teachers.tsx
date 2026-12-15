import React, { useRef, useState } from 'react';
import { DB, Teacher } from '../../types';
import { GraduationCap, Lock, Unlock, Plus, Trash2, Edit2, AlertCircle, Upload, FileSpreadsheet, Clock, X, Calendar } from 'lucide-react';
import { cn } from '../../lib/utils';
import { UnavailabilityInput } from '../pilotage/UnavailabilityInput';
import * as XLSX from 'xlsx';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Teachers({ db, updateDb }: SectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isLocked = db.uiState.locked.teachers;
  const [editingAvail, setEditingAvail] = useState<string | null>(null);

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const data = new Uint8Array(event.target?.result as ArrayBuffer);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonData = XLSX.utils.sheet_to_json(firstSheet);

      // « Prénom » contient « nom » : la colonne Nom ne doit jamais être une colonne Prénom
      const findKey = (row: any, keywords: string[]) => {
        const isFirstName = (k: string) => /pr[ée]nom|first/i.test(k);
        const wantsLastName = keywords.includes('nom');
        return Object.keys(row).find(k => keywords.some(kw => k.toLowerCase().includes(kw)) && !(wantsLastName && isFirstName(k)));
      };

       const newTeachers: Teacher[] = jsonData.map((row: any) => {
        const kCiv = findKey(row, ['civ', 'genre', 'titre', 'civilite']);
        const kNom = findKey(row, ['nom', 'name', 'last']);
        const kPrenom = findKey(row, ['prénom', 'prenom', 'first']);
        const kMat = findKey(row, ['matiere', 'discipline', 'subject']);

        return {
          id: crypto.randomUUID(),
          civ: (String(row[kCiv as string] || "M.").startsWith('F') || String(row[kCiv as string]).toLowerCase().includes('mme')) ? 'Mme' : 'M.',
          nom: String(row[kNom as string] || "").toUpperCase().trim(),
          prenom: String(row[kPrenom as string] || "").trim(),
          matiere: String(row[kMat as string] || "Divers").trim(),
          noHSE: false,
          availability: 'full' as 'full' | 'morning' | 'afternoon',
          availabilitySlots: []
        };
      }).filter(t => t.nom !== "");

      const key = t => `${t.nom}|${t.prenom}`.toUpperCase();
      const known = new Set(db.teachers.map(key));
      const fresh = newTeachers.filter(t => { const k = key(t); if (known.has(k)) return false; known.add(k); return true; });
      updateDb(prev => ({
        ...prev,
        teachers: [...prev.teachers, ...fresh]
      }));
      alert(`${fresh.length} professeurs importés.` + (fresh.length < newTeachers.length ? `\n${newTeachers.length - fresh.length} doublon(s) ignoré(s).` : ''));
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: {
          ...prev.uiState.locked,
          teachers: !isLocked
        }
      }
    }));
  };

  const addTeacher = () => {
    const newTeacher: Teacher = {
      id: crypto.randomUUID(),
      civ: "M.",
      nom: "NOUVEAU",
      prenom: "Enseignant",
      matiere: "Divers",
      noHSE: false,
      availability: 'full',
      availabilitySlots: []
    };
    updateDb(prev => ({
      ...prev,
      teachers: [...prev.teachers, newTeacher]
    }));
  };

  const removeTeacher = (id: number | string) => {
    if (!confirm("Supprimer cet enseignant ?")) return;
    updateDb(prev => ({
      ...prev,
      teachers: prev.teachers.filter(t => t.id !== id)
    }));
  };

  const updateTeacher = (id: number | string, field: keyof Teacher, value: any) => {
    updateDb(prev => ({
      ...prev,
      teachers: prev.teachers.map(t => t.id === id ? { ...t, [field]: value } : t)
    }));
  };

  const addAvailSlot = (teacherId: string | number) => {
      const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
      const defaultDate = dates[0] || new Date().toISOString().split('T')[0];
      
      updateDb(prev => ({
          ...prev,
          teachers: prev.teachers.map(t => t.id === teacherId ? {
              ...t,
              availabilitySlots: [...(t.availabilitySlots || []), { date: defaultDate, start: '08:00', end: '18:00' }]
          } : t)
      }));
  };

  const removeAvailSlot = (teacherId: string | number, index: number) => {
      updateDb(prev => ({
          ...prev,
          teachers: prev.teachers.map(t => t.id === teacherId ? {
              ...t,
              availabilitySlots: (t.availabilitySlots || []).filter((_, i) => i !== index)
          } : t)
      }));
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <GraduationCap size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Equipe Pédagogique</h3>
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
            {isLocked ? "Equipe figée" : "Mode édition"}
          </button>
        </div>

        <div className="mb-6 flex flex-wrap gap-3">
          {!isLocked && (
            <>
              <div className="flex items-center bg-emerald-50 rounded-2xl p-1 border border-emerald-100 shadow-sm">
                <button 
                  onClick={addTeacher}
                  className="flex items-center gap-2 bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-emerald-600 transition-all active:scale-95 shadow-sm"
                >
                  <Plus size={18} />
                  Nouvel enseignant
                </button>
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 text-emerald-600 px-5 py-2.5 rounded-xl font-bold hover:bg-emerald-100 transition-all active:scale-95"
                >
                  <Upload size={18} />
                  Importer (XLSX)
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  accept=".xlsx,.xls,.csv" 
                  onChange={handleExcelImport}
                />
              </div>

              <button 
                onClick={() => { if(confirm("Vider toute l'équipe ?")) updateDb(prev => ({...prev, teachers: []})) }}
                className="flex items-center gap-2 text-slate-400 px-5 py-2.5 rounded-xl font-bold hover:text-rose-600 hover:bg-rose-50 transition-all ml-auto"
              >
                <Trash2 size={18} />
                Réinitialiser
              </button>
            </>
          )}
        </div>

        <div className="overflow-hidden border border-slate-100 rounded-[2rem] shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest w-24">Grade</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nom</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Prénom</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center w-32">Refus HSE</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Dispo. (Plages Horaires)</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Discipline</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest w-28" title="Heures de cours par semaine : utilisées par l'option « équilibrer au prorata des heures d'enseignement » du moteur de surveillance">H. enseignement</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Indisponibilités de surveillance</th>
                {!isLocked && <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center w-16">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {db.teachers.sort((a,b) => a.nom.localeCompare(b.nom)).map((teacher) => (
                <tr key={teacher.id} className={cn(
                  "group hover:bg-slate-50/50 transition-all duration-200", 
                  teacher.noHSE && "bg-slate-50/30 opacity-70"
                )}>
                  <td className="py-4 px-6">
                    <select
                      value={teacher.civ}
                      disabled={isLocked}
                      onChange={(e) => updateTeacher(teacher.id, 'civ', e.target.value)}
                      className="w-full bg-slate-100 text-slate-500 font-bold rounded-lg px-2 py-1 text-xs appearance-none cursor-pointer border-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="M.">M.</option>
                      <option value="Mme">Mme</option>
                    </select>
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={teacher.nom}
                      disabled={isLocked}
                      onChange={(e) => updateTeacher(teacher.id, 'nom', e.target.value.toUpperCase())}
                      className="w-full font-black text-slate-800 bg-transparent border-none outline-none focus:ring-0 uppercase tracking-tight"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={teacher.prenom}
                      disabled={isLocked}
                      onChange={(e) => updateTeacher(teacher.id, 'prenom', e.target.value)}
                      className="w-full font-medium text-slate-600 bg-transparent border-none outline-none focus:ring-0"
                    />
                  </td>
                  <td className="py-4 px-6 text-center">
                    <div className="flex justify-center">
                      <input 
                        type="checkbox" 
                        checked={!!teacher.noHSE}
                        disabled={isLocked}
                        onChange={(e) => updateTeacher(teacher.id, 'noHSE', e.target.checked)}
                        className="w-5 h-5 rounded-lg border-2 border-slate-200 text-rose-500 focus:ring-rose-500 cursor-pointer transition-all"
                      />
                    </div>
                  </td>
                  <td className="py-4 px-6">
                      <div className="flex flex-col gap-1.5">
                          {(teacher.availabilitySlots || []).map((slot, sIdx) => (
                              <div key={sIdx} className="flex items-center gap-1 bg-slate-100 p-1.5 rounded-xl text-[10px] font-bold">
                                  <Calendar size={10} className="text-indigo-400" />
                                  <select 
                                      value={slot.date}
                                      disabled={isLocked}
                                      onChange={(e) => {
                                          const newSlots = [...(teacher.availabilitySlots || [])];
                                          newSlots[sIdx].date = e.target.value;
                                          updateTeacher(teacher.id, 'availabilitySlots', newSlots);
                                      }}
                                      className="bg-transparent border-none p-0 text-[10px] font-black focus:ring-0 cursor-pointer"
                                  >
                                      {Array.from(new Set(db.exams.map(e => e.date))).sort().map(d => (
                                          <option key={d} value={d}>{new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</option>
                                      ))}
                                  </select>
                                  <span className="text-slate-300">|</span>
                                  <Clock size={10} className="text-indigo-400 ml-1" />
                                  <input 
                                      type="time" 
                                      value={slot.start}
                                      disabled={isLocked}
                                      onChange={(e) => {
                                          const newSlots = [...(teacher.availabilitySlots || [])];
                                          newSlots[sIdx].start = e.target.value;
                                          updateTeacher(teacher.id, 'availabilitySlots', newSlots);
                                      }}
                                      className="bg-transparent border-none p-0 text-[10px] w-12 font-mono" 
                                  />
                                  <span>-</span>
                                  <input 
                                      type="time" 
                                      value={slot.end}
                                      disabled={isLocked}
                                      onChange={(e) => {
                                          const newSlots = [...(teacher.availabilitySlots || [])];
                                          newSlots[sIdx].end = e.target.value;
                                          updateTeacher(teacher.id, 'availabilitySlots', newSlots);
                                      }}
                                      className="bg-transparent border-none p-0 text-[10px] w-12 font-mono" 
                                  />
                                  {!isLocked && (
                                      <button onClick={() => removeAvailSlot(teacher.id, sIdx)} className="ml-1 text-slate-300 hover:text-rose-500">
                                          <X size={12} />
                                      </button>
                                  )}
                              </div>
                          ))}
                          {!isLocked && (
                              <button 
                                onClick={() => addAvailSlot(teacher.id)}
                                className="flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-black text-[10px] uppercase tracking-widest pl-1 mt-1 transition-colors"
                              >
                                  <Plus size={14} className="bg-indigo-50 rounded-md p-0.5" />
                                  Ajouter une plage
                              </button>
                          )}
                          {(teacher.availabilitySlots || []).length === 0 && (
                              <div className="text-[10px] text-slate-400 italic">Libre par défaut</div>
                          )}
                      </div>
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={teacher.matiere}
                      disabled={isLocked}
                      onChange={(e) => updateTeacher(teacher.id, 'matiere', e.target.value)}
                      className="bg-indigo-50 text-indigo-700 px-3 py-1 rounded-xl text-xs font-black border-none focus:ring-2 focus:ring-indigo-500 transition-all text-center min-w-[100px]"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <input
                      type="number" min={0} max={60} step={0.5}
                      aria-label={`Heures d'enseignement ${teacher.nom} ${teacher.prenom}`}
                      placeholder="–"
                      value={teacher.teachingHours ?? ''}
                      disabled={isLocked}
                      onChange={(e) => {
                        const v = e.target.value === '' ? undefined : Number(e.target.value);
                        updateTeacher(teacher.id, 'teachingHours', v !== undefined && Number.isFinite(v) && v > 0 ? Math.min(60, v) : undefined);
                      }}
                      className="w-20 bg-slate-50 text-slate-700 px-2 py-1 rounded-lg text-xs font-bold border border-slate-200 focus:ring-2 focus:ring-indigo-500 text-center"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <UnavailabilityInput teacher={teacher} disabled={isLocked}
                      onSave={patch => updateDb(prev => ({ ...prev, teachers: prev.teachers.map(t => t.id === teacher.id ? { ...t, ...patch } : t) }))} />
                  </td>
                  {!isLocked && (
                    <td className="py-4 px-6 text-center">
                      <button 
                        onClick={() => removeTeacher(teacher.id)}
                        className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-rose-500 p-2 transition-all"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {db.teachers.length === 0 && (
            <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
              <div className="p-4 bg-white rounded-full shadow-sm">
                <GraduationCap className="text-slate-200" size={48} />
              </div>
              <div>
                <h4 className="font-bold text-slate-400">Aucun enseignant répertorié</h4>
                <p className="text-xs text-slate-300 uppercase tracking-widest mt-1">L'équipe pourra être importée prochainement</p>
              </div>
            </div>
          )}
        </div>
        
        <div className="mt-8 p-6 bg-slate-50 rounded-2xl border border-slate-100 flex items-start gap-4">
          <div className="p-2 bg-white rounded-xl shadow-sm text-indigo-600">
            <AlertCircle size={20} />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">Gestion des Disponibilités</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">Définissez précisément les plages horaires de présence par jour d'examen. Si aucune plage n'est définie, le professeur est considéré comme disponible <span className="font-bold text-indigo-600 text-[10px] uppercase tracking-widest">sur toute la session</span>.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
