import React, { useRef, useState } from 'react';
import { DB, Student } from '../../types';
import { Lock, Unlock, Upload, Plus, Trash2, Tag, FileSpreadsheet, Download, Users, Search, Filter } from 'lucide-react';
import { cn, DEFAULT_LABELS, getLevelRank } from '../../lib/utils';
import * as XLSX from 'xlsx';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
  go?: (section: string) => void;
}

export function Students({ db, updateDb, go }: SectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterSpec, setFilterSpec] = useState('ALL');
  const [filterClasse, setFilterClasse] = useState('ALL');
  const isLocked = db.uiState.locked.students;

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: {
          ...prev.uiState.locked,
          students: !isLocked
        }
      }
    }));
  };

  const addStudent = () => {
    const newStudent: Student = {
      id: crypto.randomUUID(),
      nom: "NOUVEAU",
      prenom: "Élève",
      classe: "3A",
      sexe: "M",
      tt: false,
      grades: {}
    };
    updateDb(prev => ({
      ...prev,
      students: [...prev.students, newStudent]
    }));
  };

  const removeStudent = (id: string) => {
    if (!confirm("Supprimer cet élève ?")) return;
    updateDb(prev => ({
      ...prev,
      students: prev.students.filter(s => s.id !== id)
    }));
  };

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

      const newStudents: Student[] = jsonData.map((row: any) => {
        const kNom = findKey(row, ['nom', 'name']);
        const kPrenom = findKey(row, ['prénom', 'prenom', 'firstname']);
        const kClasse = findKey(row, ['classe', 'division', 'groupe']);
        const kSexe = findKey(row, ['sexe', 'gender', 'civilite']);
        const kMef = findKey(row, ['mef', 'module']);
        const kAno = findKey(row, ['anonymat', 'numéro', 'code']);
        const kSpec = findKey(row, ['spécialité', 'speciality', 'option', 'spec']);
        const kRep = findKey(row, ['répétiteur', 'repetiteur', 'prof', 'secrétaire']);

        return {
          id: crypto.randomUUID(),
          nom: String(row[kNom as string] || "").toUpperCase().trim(),
          prenom: String(row[kPrenom as string] || "").trim(),
          classe: String(row[kClasse as string] || "Non Classé").trim(),
          sexe: String(row[kSexe as string] || "M").toUpperCase().startsWith('F') ? 'F' : 'M',
          mef: String(row[kMef as string] || "").trim(),
          anonymat: String(row[kAno as string] || "").trim(),
          specialty: String(row[kSpec as string] || "").trim(),
          profRepetiteur: String(row[kRep as string] || "").trim(),
          tt: false,
          grades: {}
        };
      }).filter(s => s.nom !== "");

      // Jamais de doublon silencieux : les élèves déjà présents (nom, prénom, classe) sont ignorés
      const key = s => `${s.nom}|${s.prenom}|${s.classe}`.toUpperCase();
      const known = new Set(db.students.map(key));
      const fresh = newStudents.filter(s => { const k = key(s); if (known.has(k)) return false; known.add(k); return true; });
      updateDb(prev => ({
        ...prev,
        students: [...prev.students, ...fresh]
      }));
      alert(`${fresh.length} élèves importés.` + (fresh.length < newStudents.length ? `\n${newStudents.length - fresh.length} doublon(s) ignoré(s). Pour mettre à jour des fiches existantes, utilisez Préparer > Import de données.` : ''));
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const toggleTT = (id: string) => {
    updateDb(prev => {
      const students = prev.students.map(s => {
        if (s.id === id) {
          const newTT = !s.tt;
          const labels = s.labels || [];
          const newLabels = newTT 
            ? Array.from(new Set([...labels, 'TTEMPS']))
            : labels.filter(l => l !== 'TTEMPS');
          return { ...s, tt: newTT, labels: newLabels };
        }
        return s;
      });
      return { ...prev, students };
    });
  };

  const updateStudent = (id: string, field: keyof Student, value: any) => {
    updateDb(prev => ({
      ...prev,
      students: prev.students.map(s => s.id === id ? { ...s, [field]: value } : s)
    }));
  };

  // Get unique lists for filters
  const classesList = Array.from(new Set(db.students.map(s => s.classe))).sort();
  const specialtiesList = Array.from(new Set(db.students.flatMap(s => [s.specialty, s.specialty1, s.specialty2]).filter(Boolean))).sort();

  const filteredStudents = db.students.filter(student => {
    const matchesSearch = student.nom.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          student.prenom.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesClasse = filterClasse === 'ALL' || student.classe === filterClasse;
    const matchesSpec = filterSpec === 'ALL' || 
                        student.specialty === filterSpec || 
                        student.specialty1 === filterSpec || 
                        student.specialty2 === filterSpec;
    
    return matchesSearch && matchesClasse && matchesSpec;
  });

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-8">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Users size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Gestion des Élèves</h3>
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
            {isLocked ? "Base verrouillée" : "Édition active"}
          </button>
        </div>

        {!isLocked && (
          <div className="mb-10 p-10 bg-slate-50 rounded-[32px] border-2 border-dashed border-slate-200 text-center space-y-6 group hover:border-indigo-300 transition-colors">
            <div className="flex flex-col items-center gap-4">
              <div className="h-16 w-16 bg-white rounded-full flex items-center justify-center text-indigo-600 shadow-sm border border-slate-100 group-hover:scale-110 transition-transform">
                <Upload size={28} />
              </div>
              <div>
                <p className="text-lg font-bold text-slate-800">Importer des données</p>
                <p className="text-sm text-slate-400 mt-1">Glissez votre fichier Excel ou cliquez pour parcourir</p>
              </div>
            </div>
            
            <div className="flex justify-center gap-4">
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="bg-white text-indigo-700 px-8 py-3 rounded-xl hover:bg-indigo-50 transition-all font-bold border border-indigo-100 shadow-sm"
              >
                Choisir un fichier
              </button>
              <input 
                ref={fileInputRef}
                type="file" 
                className="hidden" 
                accept=".csv, .xlsx, .xls"
                onChange={handleExcelImport}
              />
            </div>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
              Format attendu : .xlsx, .xls ou .csv
            </p>
          </div>
        )}

        <div className="mb-6 flex flex-wrap gap-4 items-end">
          {/* Search Bar */}
          <div className="flex-1 min-w-[300px]">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Rechercher</label>
            <div className="relative group">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 group-focus-within:text-indigo-500 transition-colors">
                <Search size={16} />
              </div>
              <input 
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nom ou prénom..."
                className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-3 pl-11 pr-4 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none transition-all placeholder:text-slate-300"
              />
            </div>
          </div>

          {/* Class Filter */}
          <div className="w-32">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Classe</label>
            <div className="relative">
              <select 
                value={filterClasse}
                onChange={(e) => setFilterClasse(e.target.value)}
                className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-3 px-4 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none appearance-none cursor-pointer transition-all"
              >
                <option value="ALL">TOUTES</option>
                {classesList.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <Filter size={12} />
              </div>
            </div>
          </div>

          {/* Specialty Filter */}
          <div className="w-48">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Spécialité</label>
            <div className="relative">
              <select 
                value={filterSpec}
                onChange={(e) => setFilterSpec(e.target.value)}
                className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-3 px-4 text-sm font-bold focus:ring-2 focus:ring-indigo-500 outline-none appearance-none cursor-pointer transition-all"
              >
                <option value="ALL">TOUTES</option>
                {specialtiesList.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                <Filter size={12} />
              </div>
            </div>
          </div>

          <div className="flex gap-2 ml-auto">
            {!isLocked && (
              <button 
                onClick={addStudent}
                className="flex items-center gap-2 bg-emerald-500 text-white px-6 py-3 rounded-2xl font-bold hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-100 active:scale-95"
              >
                <Plus size={20} />
                Nouveau
              </button>
            )}
          </div>
        </div>

        <div className="mb-6 flex flex-wrap gap-3">
          <button 
            className="flex items-center gap-2 bg-indigo-50 text-indigo-600 px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-100 transition-all text-xs"
            onClick={() => go ? go('data-amenagements') : alert("Les étiquettes se gèrent dans Préparer > Aménagements.")}
            title="Les étiquettes d'aménagement se gèrent dans Préparer > Aménagements"
          >
            <Tag size={14} />
            Étiquettes MEF
          </button>
          {!isLocked && db.students.length > 0 && (
            <button 
              onClick={() => { if(confirm("Vider toute la liste ?")) updateDb(prev => ({...prev, students: []})) }}
              className="flex items-center gap-2 text-slate-400 px-5 py-2.5 rounded-xl font-bold hover:text-rose-600 hover:bg-rose-50 transition-all text-xs ml-auto"
            >
              <Trash2 size={14} />
              Vider la liste
            </button>
          )}
        </div>

        <div className="overflow-hidden border border-slate-100 rounded-[2rem] shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em]">Nom de l'élève</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em]">Prénom</th>
                <th className="py-4 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] w-36">Né(e) le</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] w-24">Classe</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] w-32">Spécialité(s)</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] w-32">Prof Répétiteur</th>
                <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em]">Anonymat</th>
                <th className="py-4 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] text-center w-20">T.Temps</th>
                <th className="py-4 px-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] text-center w-16">PAP</th>
                {!isLocked && <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-[0.15em] text-center w-16">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredStudents.map((student) => (
                <tr key={student.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={student.nom}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'nom', e.target.value.toUpperCase())}
                      className="w-full font-black text-slate-800 bg-transparent border-none outline-none focus:ring-0 uppercase tracking-tight"
                      placeholder="NOM"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={student.prenom}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'prenom', e.target.value)}
                      className="w-full font-medium text-slate-600 bg-transparent border-none outline-none focus:ring-0"
                      placeholder="Prénom"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <input
                      type="date"
                      aria-label="Date de naissance"
                      value={student.dateNaissance || ""}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'dateNaissance', e.target.value || undefined)}
                      className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2 py-1 border-none focus:ring-1 focus:ring-indigo-500"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={student.classe}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'classe', e.target.value)}
                      className="w-full bg-slate-100 text-slate-700 px-3 py-1.5 rounded-xl text-xs font-black text-center border-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      placeholder="3A"
                    />
                  </td>
                  <td className="py-4 px-6">
                    {getLevelRank(student.classe) === 30 ? (
                      <div className="flex flex-col gap-1">
                        <input 
                          type="text" 
                          value={student.specialty1 || ""}
                          disabled={isLocked}
                          onChange={(e) => updateStudent(student.id, 'specialty1', e.target.value.toUpperCase())}
                          className="w-full bg-indigo-50/30 text-indigo-700 px-3 py-1 rounded-lg text-[10px] font-bold border-none focus:ring-2 focus:ring-indigo-500 tracking-tight"
                          placeholder="Spé 1 (Jour 1)"
                        />
                        <input 
                          type="text" 
                          value={student.specialty2 || ""}
                          disabled={isLocked}
                          onChange={(e) => updateStudent(student.id, 'specialty2', e.target.value.toUpperCase())}
                          className="w-full bg-blue-50/30 text-blue-700 px-3 py-1 rounded-lg text-[10px] font-bold border-none focus:ring-2 focus:ring-indigo-500 tracking-tight"
                          placeholder="Spé 2 (Jour 2)"
                        />
                      </div>
                    ) : (
                      <input 
                        type="text" 
                        value={student.specialty || ""}
                        disabled={isLocked}
                        onChange={(e) => updateStudent(student.id, 'specialty', e.target.value)}
                        className="w-full bg-indigo-50/30 text-indigo-700 px-3 py-1.5 rounded-xl text-xs font-bold border-none focus:ring-2 focus:ring-indigo-500 transition-all"
                        placeholder="Spé"
                      />
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={student.profRepetiteur || ""}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'profRepetiteur', e.target.value)}
                      className="w-full bg-amber-50/30 text-amber-700 px-3 py-1.5 rounded-xl text-xs font-bold border-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      placeholder="Répétiteur"
                    />
                  </td>
                  <td className="py-4 px-6">
                    <input 
                      type="text" 
                      value={student.anonymat || ""}
                      disabled={isLocked}
                      placeholder="000"
                      onChange={(e) => updateStudent(student.id, 'anonymat', e.target.value)}
                      className="w-full font-mono font-bold text-indigo-600 bg-indigo-50/30 rounded-lg px-3 py-1 text-sm border-none focus:ring-2 focus:ring-indigo-500 text-center"
                    />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <div className="flex justify-center">
                      <input 
                        type="checkbox" 
                        checked={student.tt}
                        disabled={isLocked}
                        onChange={() => toggleTT(student.id)}
                        className="w-5 h-5 rounded-lg border-2 border-slate-200 text-indigo-600 focus:ring-indigo-500 cursor-pointer transition-all disabled:opacity-50"
                      />
                    </div>
                  </td>
                  <td className="py-4 px-4 text-center">
                    <input
                      type="checkbox"
                      aria-label="PAP"
                      checked={(student.labels || []).includes('PAP')}
                      disabled={isLocked}
                      onChange={(e) => updateStudent(student.id, 'labels', e.target.checked ? [...new Set([...(student.labels || []), 'PAP'])] : (student.labels || []).filter(l => l !== 'PAP'))}
                      className="w-5 h-5 rounded-lg border-2 border-slate-200 text-indigo-600 cursor-pointer disabled:opacity-50"
                    />
                  </td>
                  {!isLocked && (
                    <td className="py-4 px-6 text-center">
                      <button 
                        onClick={() => removeStudent(student.id)}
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
          {db.students.length === 0 && (
            <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
              <div className="p-4 bg-white rounded-full shadow-sm">
                <Users className="text-slate-200" size={48} />
              </div>
              <div>
                <h4 className="font-bold text-slate-400">Aucun élève enregistré</h4>
                <p className="text-xs text-slate-300 uppercase tracking-widest mt-1">Utilisez l'import ou ajoutez-en manuellement</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
