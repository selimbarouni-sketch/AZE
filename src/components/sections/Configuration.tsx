import React from 'react';
import { DB, Exam } from '../../types';
import { Settings, Save, Clock, Scissors, Plus, Trash2, Download, CheckCircle, Upload, Users } from 'lucide-react';
import { cn } from '../../lib/utils';
import ReactQuill from 'react-quill-new';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Configuration({ db, updateDb }: SectionProps) {
  const quillModules = {
    toolbar: [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'color': [] }, { 'background': [] }],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      [{ 'align': [] }],
      ['clean']
    ],
  };

  const handleConfigChange = (field: string, value: any) => {
    const templated = ['Examen Blanc (DNB/BAC/EAF)', 'DNB Blanc', 'BAC Blanc', 'EAF Blanc'];
    if (field === 'examType' && templated.includes(value) && db.exams.length > 0 &&
        !confirm(`Le type « ${value} » remplace la liste des épreuves de la session par un modèle. Les surveillances déjà saisies (liées aux épreuves) deviendront incohérentes.\n\nOK : remplacer les épreuves\nAnnuler : ne rien changer`)) {
      return;
    }
    updateDb(prev => {
      let nextDb = {
        ...prev,
        config: {
          ...prev.config,
          [field]: value
        }
      };

      // Auto-populate exams based on evaluation type
      if (field === 'examType') {
        if (value === 'Examen Blanc (DNB/BAC/EAF)') {
            nextDb.exams = [
              // DNB
              { name: "Français (Grammaire)", date: "2026-05-11", time: "08:30", timeTT: "08:30", durStd: 90, durTT: 120, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Français (Rédaction)", date: "2026-05-11", time: "11:00", timeTT: "11:00", durStd: 90, durTT: 120, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Mathématiques", date: "2026-05-11", time: "14:30", timeTT: "14:30", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Hist-Géo / EMC", date: "2026-05-12", time: "08:30", timeTT: "08:30", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Sciences", date: "2026-05-12", time: "11:00", timeTT: "11:00", durStd: 60, durTT: 80, slots: { std: [], tt: [] }, category: 'DNB' },
              // BAC
              { name: "Spécialité 1", date: "2026-05-11", time: "08:00", timeTT: "08:00", durStd: 210, durTT: 280, slots: { std: [], tt: [] }, category: 'BAC' },
              { name: "Spécialité 2", date: "2026-05-12", time: "08:00", timeTT: "08:00", durStd: 210, durTT: 280, slots: { std: [], tt: [] }, category: 'BAC' },
              { name: "Philosophie", date: "2026-05-23", time: "08:00", timeTT: "08:00", durStd: 240, durTT: 320, slots: { std: [], tt: [] }, category: 'BAC', forcedRoom: "Salle Polyvalente", excludeFromAutoPlanning: true },
              // EAF
              { name: "Français écrit", date: "2026-05-11", time: "08:00", timeTT: "08:00", durStd: 240, durTT: 320, slots: { std: [], tt: [] }, category: 'EAF' },
              { name: "Mathématiques", date: "2026-05-12", time: "14:00", timeTT: "14:00", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'EAF' }
            ];
        } else if (value === 'DNB Blanc') {
            nextDb.exams = [
              { name: "Français (Grammaire)", date: "2026-05-11", time: "08:30", timeTT: "08:30", durStd: 90, durTT: 120, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Français (Rédaction)", date: "2026-05-11", time: "11:00", timeTT: "11:00", durStd: 90, durTT: 120, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Mathématiques", date: "2026-05-11", time: "14:30", timeTT: "14:30", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Hist-Géo / EMC", date: "2026-05-12", time: "08:30", timeTT: "08:30", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'DNB' },
              { name: "Sciences", date: "2026-05-12", time: "11:00", timeTT: "11:00", durStd: 60, durTT: 80, slots: { std: [], tt: [] }, category: 'DNB' }
            ];
        } else if (value === 'BAC Blanc') {
            nextDb.exams = [
              { name: "Spécialité 1", date: "2026-05-11", time: "08:00", timeTT: "08:00", durStd: 210, durTT: 280, slots: { std: [], tt: [] }, category: 'BAC' },
              { name: "Spécialité 2", date: "2026-05-12", time: "08:00", timeTT: "08:00", durStd: 210, durTT: 280, slots: { std: [], tt: [] }, category: 'BAC' }
            ];
        } else if (value === 'EAF Blanc') {
            nextDb.exams = [
              { name: "Français écrit", date: "2026-05-11", time: "08:00", timeTT: "08:00", durStd: 240, durTT: 320, slots: { std: [], tt: [] }, category: 'EAF' },
              { name: "Mathématiques", date: "2026-05-12", time: "14:00", timeTT: "14:00", durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: 'EAF' }
            ];
        }
      }
      return nextDb;
    });
  };

  const handleDirectorChange = (field: string, value: string) => {
    updateDb(prev => ({
      ...prev,
      config: {
        ...prev.config,
        director: {
          ...prev.config.director,
          [field]: value
        }
      }
    }));
  };

  const handleExamChange = (idx: number, field: keyof Exam, value: any) => {
    updateDb(prev => {
      const newExams = [...prev.exams];
      newExams[idx] = { ...newExams[idx], [field]: value };
      return { ...prev, exams: newExams };
    });
  };

  const addExam = () => {
    updateDb(prev => ({
      ...prev,
      exams: [
        ...prev.exams,
        { 
          name: "Nouvelle Épreuve", 
          date: new Date().toISOString().split('T')[0], 
          time: "09:00", 
          timeTT: "09:00", 
          durStd: 60, 
          durTT: 80, 
          slots: { std: [], tt: [] },
          category: 'Autre'
        }
      ]
    }));
  };

  const applySpecialtyDurations = (dur: number) => {
    updateDb(prev => ({
        ...prev,
        exams: prev.exams.map(e => {
            if (e.category === 'BAC' && (e.specialty || e.name.toLowerCase().includes('spécialité') || e.name.toLowerCase().includes('philosophie'))) {
                return { ...e, durStd: dur, durTT: Math.round(dur * 1.333) };
            }
            return e;
        })
    }));
  };

  const removeExam = (idx: number) => {
    if (!confirm("Supprimer cette épreuve ?")) return;
    updateDb(prev => ({
      ...prev,
      exams: prev.exams.filter((_, i) => i !== idx)
    }));
  };  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Plus className="text-emerald-600" size={24} />
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Installation Rapide</h3>
          </div>
          <button 
            onClick={() => {
              if(!confirm("Cela va ajouter des élèves et professeurs de test. Continuer ?")) return;
              updateDb(prev => ({
                ...prev,
                students: [
                  ...prev.students,
                  { id: 't1', nom: 'DUBOIS', prenom: 'Lucas', classe: 'Terminale A', sexe: 'M', tt: false, specialty1: 'Mathématiques', specialty2: 'NSI', specialty: 'Mathématiques', grades: {} },
                  { id: 't2', nom: 'MARTIN', prenom: 'Emma', classe: 'Terminale A', sexe: 'F', tt: true, specialty1: 'Mathématiques', specialty2: 'SVT', specialty: 'Mathématiques', grades: {} },
                  { id: 't3', nom: 'LEFEBVRE', prenom: 'Hugo', classe: 'Terminale B', sexe: 'M', tt: false, specialty1: 'HGGSP', specialty2: 'SES', specialty: 'HGGSP', grades: {} },
                  { id: 't4', nom: 'MOREAU', prenom: 'Léa', classe: 'Terminale B', sexe: 'F', tt: false, specialty1: 'HLP', specialty2: 'LLCE', specialty: 'HLP', grades: {} },
                  { id: 't5', nom: 'PETIT', prenom: 'Arthur', classe: 'Terminale C', sexe: 'M', tt: false, specialty1: 'PC', specialty2: 'Mathématiques', specialty: 'PC', grades: {} },
                  { id: 's1', nom: 'GARCIA', prenom: 'Chloé', classe: '1ère 1', sexe: 'F', tt: false, grades: {} },
                  { id: 's2', nom: 'ROUX', prenom: 'Nathan', classe: '1ère 1', sexe: 'M', tt: false, grades: {} },
                  { id: 's3', nom: 'VINCENT', prenom: 'Zoe', classe: '1ère 2', sexe: 'F', tt: true, grades: {} },
                  { id: 's4', nom: 'FOURNIER', prenom: 'Louis', classe: '1ère 2', sexe: 'M', tt: false, grades: {} },
                  { id: 's5', nom: 'DURAND', prenom: 'Jade', classe: '1ère 3', sexe: 'F', tt: false, grades: {} },
                  { id: 's6', nom: 'MULLER', prenom: 'Enzo', classe: '1ère 3', sexe: 'M', tt: false, grades: {} },
                  { id: 'f1', nom: 'LAMBERT', prenom: 'Manon', classe: '2nde 1', sexe: 'F', tt: false, grades: {} },
                  { id: 'f2', nom: 'BERNARD', prenom: 'Axel', classe: '2nde 1', sexe: 'M', tt: false, grades: {} },
                  { id: 'f3', nom: 'THOMAS', prenom: 'Sarah', classe: '2nde 2', sexe: 'F', tt: false, grades: {} },
                  { id: 'f4', nom: 'BONNET', prenom: 'Tom', classe: '2nde 2', sexe: 'M', tt: true, grades: {} },
                  { id: 'f5', nom: 'MICHEL', prenom: 'Louna', classe: '2nde 3', sexe: 'F', tt: false, grades: {} },
                  { id: 'f6', nom: 'RICHARD', prenom: 'Rayan', classe: '2nde 3', sexe: 'M', tt: false, grades: {} },
                  { id: 'f7', nom: 'HENRY', prenom: 'Inès', classe: '2nde 4', sexe: 'F', tt: false, grades: {} },
                  { id: 'f8', nom: 'BOUTIN', prenom: 'Marius', classe: '2nde 4', sexe: 'M', tt: false, grades: {} },
                  { id: 'f9', nom: 'FONTAINE', prenom: 'Alice', classe: '2nde 5', sexe: 'F', tt: false, grades: {} }
                ],
                teachers: [
                  ...prev.teachers,
                  { id: 'p1', nom: 'BAROUNI', prenom: 'Selim', civ: 'M.', matiere: 'Mathématiques', availability: 'full', availabilitySlots: [] },
                  { id: 'p2', nom: 'ZIDANE', prenom: 'Zinedine', civ: 'M.', matiere: 'EPS', availability: 'full', availabilitySlots: [] },
                  { id: 'p3', nom: 'CURIE', prenom: 'Marie', civ: 'Mme', matiere: 'PC', availability: 'full', availabilitySlots: [] },
                  { id: 'p4', nom: 'MOLIERE', prenom: 'Jean-Baptiste', civ: 'M.', matiere: 'Français', availability: 'full', availabilitySlots: [] },
                  { id: 'p5', nom: 'NAPOLEON', prenom: 'Bonaparte', civ: 'M.', matiere: 'Histoire-Géo', availability: 'full', availabilitySlots: [] },
                  { id: 'p6', nom: 'DA VINCI', prenom: 'Leonardo', civ: 'M.', matiere: 'Arts Plastiques', availability: 'full', availabilitySlots: [] },
                  { id: 'p7', nom: 'LOVELACE', prenom: 'Ada', civ: 'Mme', matiere: 'NSI', availability: 'full', availabilitySlots: [] },
                  { id: 'p8', nom: 'VOLTAIRE', prenom: 'François', civ: 'M.', matiere: 'Philosophie', availability: 'full', availabilitySlots: [] },
                  { id: 'p9', nom: 'PASTEUR', prenom: 'Louis', civ: 'M.', matiere: 'SVT', availability: 'full', availabilitySlots: [] },
                  { id: 'p10', nom: 'HUGO', prenom: 'Victor', civ: 'M.', matiere: 'Français', availability: 'full', availabilitySlots: [] }
                ]
              }));
              alert("20 élèves et 10 professeurs de test ajoutés avec succès !");
            }}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100"
          >
            <Users size={16} />
            Générer données de test (Élèves & Profs)
          </button>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3 mb-6">
          <Settings className="text-indigo-600" size={24} />
          <h3 className="text-xl font-bold text-slate-800 tracking-tight">Paramètres Établissement</h3>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-6 gap-6">
          <div className="md:col-span-1">
             <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Logo</label>
             <div className="flex flex-col gap-3">
               <div className="h-20 w-20 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden">
                 {db.config.logo ? (
                   <img src={db.config.logo} alt="Logo" className="w-full h-full object-contain" />
                 ) : (
                   <div className="text-slate-300 text-xs text-center p-2 font-bold uppercase tracking-tighter">Logo</div>
                 )}
               </div>
               <input 
                 type="file" 
                 accept="image/*"
                 onChange={(e) => {
                   const file = e.target.files?.[0];
                   if (file) {
                     const reader = new FileReader();
                     reader.onload = (ev) => handleConfigChange('logo', ev.target?.result as string);
                     reader.readAsDataURL(file);
                   }
                 }}
                 className="text-[10px] text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-[10px] file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer w-24"
               />
             </div>
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Accès</label>
            <button 
              onClick={() => updateDb(prev => ({ ...prev, uiState: { ...prev.uiState, isAdmin: !prev.uiState.isAdmin } }))}
              className={cn(
                "w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                db.uiState.isAdmin 
                  ? "bg-rose-600 text-white shadow-lg shadow-rose-100" 
                  : "bg-emerald-600 text-white shadow-lg shadow-emerald-100"
              )}
            >
              {db.uiState.isAdmin ? "Mode Admin" : "Mode Consultation"}
            </button>
            <p className="text-[9px] text-slate-400 mt-2 font-bold uppercase text-center tracking-tighter">
              {db.uiState.isAdmin ? "Modification autorisée" : "Lecture seule active"}
            </p>
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Établissement</label>
            <input 
              type="text" 
              value={db.config.schoolName}
              onChange={(e) => handleConfigChange('schoolName', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Ville</label>
            <input 
              type="text" 
              value={db.config.city}
              onChange={(e) => handleConfigChange('city', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Date d'impression</label>
            <input 
              type="text" 
              value={db.config.printDate || ""}
              onChange={(e) => handleConfigChange('printDate', e.target.value)}
              placeholder="Ex: 27 avril 2026"
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Session</label>
            <input 
              type="text" 
              value={db.config.year}
              onChange={(e) => handleConfigChange('year', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Évaluation</label>
            <select 
              value={db.config.examType}
              onChange={(e) => handleConfigChange('examType', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
            >
              <option value="Examen Blanc (DNB/BAC/EAF)">Examen Blanc (Groupé)</option>
              <option value="DNB Blanc">DNB Blanc</option>
              <option value="BAC Blanc">BAC Blanc</option>
              <option value="EAF Blanc">EAF Blanc</option>
              <option value="Devoir Commun">Devoir Commun</option>
              <option value="CUSTOM">✏️ Personnalisé...</option>
            </select>
            {db.config.examType === 'CUSTOM' && (
              <input 
                type="text" 
                placeholder="Intitulé personnalisé"
                value={db.config.customExamName || ""}
                onChange={(e) => handleConfigChange('customExamName', e.target.value)}
                className="mt-3 w-full bg-slate-50 border-2 border-dashed border-indigo-200 rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            )}
          </div>
        </div>

        <div className="mt-8 pt-8 border-t border-slate-100">
           <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-4">Thème Visuel</label>
           <div className="flex flex-wrap gap-4">
              {[
                { id: 'slate', color: 'bg-slate-600', name: 'Gris Industriel' },
                { id: 'midnight', color: 'bg-slate-950', name: 'Mode Nuit' },
                { id: 'sepia', color: 'bg-[#e5d5b1]', name: 'Repose-yeux' }
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => handleConfigChange('theme', t.id)}
                  className={cn(
                    "flex items-center gap-3 px-6 py-3 rounded-2xl border-2 transition-all shadow-sm",
                    db.config.theme === t.id || (!db.config.theme && t.id === 'slate')
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-slate-50 bg-white hover:border-slate-200"
                  )}
                >
                  <div className={cn("h-5 w-5 rounded-full border border-slate-200 shadow-inner", t.color)}></div>
                  <span className="text-xs font-black tracking-widest uppercase">{t.name}</span>
                </button>
              ))}
           </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <h3 className="text-xl font-bold text-slate-800 mb-6 tracking-tight">Direction & Signature</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div className="grid grid-cols-2 gap-3">
              {[
                'Le Principal',
                'La Principale',
                'Le Proviseur',
                'La Proviseure',
                "Le Chef d'Établissement",
                "La Cheffe d'Établissement"
              ].map(civ => (
              <button
                key={civ}
                onClick={() => {
                  handleDirectorChange('civ', civ);
                  handleConfigChange('headTitle', civ);
                }}
                className={cn(
                  "p-3 rounded-xl text-center transition-all text-[10px] font-black uppercase tracking-widest border-2",
                  db.config.director.civ === civ 
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm" 
                    : "border-slate-50 bg-slate-50 text-slate-500 hover:bg-slate-100"
                )}
              >
                {civ}
              </button>
            ))}
          </div>
          <div className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Libellé du Visa (ex: VISA DU CHEF D'ÉTABLISSEMENT)</label>
              <div className="flex gap-3">
                <input 
                  type="text" 
                  value={db.config.visaLabel || `VISA DE/DU ${db.config.director.civ.toUpperCase()}`}
                  onChange={(e) => handleConfigChange('visaLabel', e.target.value)}
                  placeholder="VISA DU CHEF D'ÉTABLISSEMENT"
                  className="flex-1 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-inner"
                />
                <button 
                  onClick={() => handleConfigChange('hideVisa', !db.config.hideVisa)}
                  className={cn(
                    "px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all",
                    db.config.hideVisa ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"
                  )}
                >
                  {db.config.hideVisa ? "Masqué" : "Affiché"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Nom du Chef d'établissement</label>
              <input 
                type="text" 
                value={db.config.director.name}
                onChange={(e) => handleDirectorChange('name', e.target.value)}
                placeholder="Ex: MAILLART"
                className="w-full bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-inner"
              />
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Signature (Image)</label>
              <div className="flex items-center gap-4">
                <div className="h-16 w-32 bg-slate-50 rounded-xl border border-dashed border-slate-200 flex items-center justify-center overflow-hidden">
                  {db.config.signatureImage ? (
                    <img src={db.config.signatureImage} alt="Signature" className="h-full object-contain" />
                  ) : (
                    <span className="text-[10px] text-slate-300">Pas d'image</span>
                  )}
                </div>
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (ev) => handleConfigChange('signatureImage', ev.target?.result as string);
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="text-[10px] text-slate-400"
                />
              </div>
            </div>

            <div className="p-4 bg-indigo-900 rounded-2xl text-white shadow-lg overflow-hidden relative group">
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Settings size={64} />
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] opacity-60 mb-2">Aperçu Signature</p>
              <p className="text-xl italic font-serif leading-tight">
                {db.config.director.civ}<br />
                {db.config.director.name || "(Nom non défini)"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <h3 className="text-xl font-bold text-slate-800 mb-6 tracking-tight">Personnalisation des Documents</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Section ÉLÈVES */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest text-indigo-600">Convocations ÉLÈVES</label>
              <div className="flex gap-2">
                <select 
                  value={db.config.convocInfoFormat?.fontName || "helvetica"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontName: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="helvetica">Sans-serif</option>
                  <option value="times">Serif</option>
                  <option value="courier">Monospace</option>
                </select>
                <input 
                  type="number"
                  value={db.config.convocInfoFormat?.fontSize || 10}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontSize: parseInt(e.target.value) })}
                  className="w-12 text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold text-center outline-none"
                  min="6" max="30"
                />
                <input 
                  type="color"
                  value={db.config.convocInfoFormat?.fontColor || "#000000"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontColor: e.target.value })}
                  className="w-6 h-6 bg-transparent border-none rounded cursor-pointer overflow-hidden"
                />
                <select 
                  value={db.config.convocInfoFormat?.align || "left"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, align: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="left">Gauche</option>
                  <option value="center">Centre</option>
                  <option value="right">Droite</option>
                  <option value="justify">Justifié</option>
                </select>
              </div>
            </div>
            <ReactQuill 
              theme="snow"
              value={db.config.txtConvocInfo || ""}
              onChange={(val) => handleConfigChange('txtConvocInfo', val)}
              modules={quillModules}
              className="bg-slate-50 rounded-xl overflow-hidden"
              style={{
                fontFamily: (db.config.convocInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocInfoFormat?.fontSize || 14}px`,
                textAlign: (db.config.convocInfoFormat?.align || 'left') as any
              }}
              placeholder="Consignes figurant sur les convocations élèves..."
            />
          </div>

          {/* Section SURVEILLANTS */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest text-indigo-600">Convocations SURVEILLANTS</label>
              <div className="flex gap-2">
                <select 
                  value={db.config.convocProfsInfoFormat?.fontName || "helvetica"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontName: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="helvetica">Sans-serif</option>
                  <option value="times">Serif</option>
                  <option value="courier">Monospace</option>
                </select>
                <input 
                  type="number"
                  value={db.config.convocProfsInfoFormat?.fontSize || 10}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontSize: parseInt(e.target.value) })}
                  className="w-12 text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold text-center outline-none"
                  min="6" max="30"
                />
                <input 
                  type="color"
                  value={db.config.convocProfsInfoFormat?.fontColor || "#000000"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontColor: e.target.value })}
                  className="w-6 h-6 bg-transparent border-none rounded cursor-pointer overflow-hidden"
                />
                <select 
                  value={db.config.convocProfsInfoFormat?.align || "left"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, align: e.target.value as any })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="left">Gauche</option>
                  <option value="center">Centre</option>
                  <option value="right">Droite</option>
                  <option value="justify">Justifié</option>
                </select>
              </div>
            </div>
            <ReactQuill 
              theme="snow"
              value={db.config.txtConvocProfsInfo || ""}
              onChange={(val) => handleConfigChange('txtConvocProfsInfo', val)}
              modules={quillModules}
              className="bg-slate-50 rounded-xl overflow-hidden"
              style={{
                fontFamily: (db.config.convocProfsInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocProfsInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocProfsInfoFormat?.fontSize || 14}px`,
                textAlign: (db.config.convocProfsInfoFormat?.align || 'left') as any
              }}
              placeholder="Consignes figurant sur les convocations surveillants..."
            />
          </div>
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">Contenu "Pochette d'Organisation"</label>
            <textarea 
              value={db.config.txtPochetteOrga || ""}
              onChange={(e) => handleConfigChange('txtPochetteOrga', e.target.value)}
              placeholder="Instructions pour la pochette d'organisation..."
              className="w-full h-32 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">Contenu "Pochettes Matières"</label>
            <textarea 
              value={db.config.txtPochetteMatieres || ""}
              onChange={(e) => handleConfigChange('txtPochetteMatieres', e.target.value)}
              placeholder="Instructions pour les pochettes par matière..."
              className="w-full h-32 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
          <div className="flex items-center gap-3">
            <Clock className="text-indigo-600" size={24} />
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Horaires des Épreuves</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <button 
              onClick={() => {
                updateDb(prev => ({
                  ...prev,
                  exams: prev.exams.map(e => {
                    const name = (e.name || "").toLowerCase();
                    const spec = (e.specialty || "").toLowerCase();
                    if (name.includes('svt') || spec.includes('svt') || name.includes('pc') || spec.includes('pc') || name.includes('nsi') || spec.includes('nsi')) {
                      return { ...e, durStd: 210, durTT: 280 };
                    }
                    if (name.includes('math') || spec.includes('math') || name.includes('philo') || spec.includes('philo') || name.includes('hggsp') || spec.includes('hggsp')) {
                      return { 
                        ...e, 
                        durStd: 240, 
                        durTT: 320,
                        ...( (name.includes('philo') || spec.includes('philo')) ? { forcedRoom: "Salle Polyvalente", date: "2026-05-23" } : {})
                      };
                    }
                    return e;
                  })
                }));
              }}
              className="flex items-center gap-2 bg-rose-50 text-rose-700 px-4 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-rose-100 transition-all border border-rose-200 shadow-sm"
            >
              Appliquer Règles Durée SP
            </button>
            <button 
              onClick={() => applySpecialtyDurations(210)}
              className="flex items-center gap-2 bg-amber-50 text-amber-700 px-4 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-100 transition-all border border-amber-200 shadow-sm"
            >
              Mode Spé 3h30
            </button>
            <button 
              onClick={() => applySpecialtyDurations(240)}
              className="flex items-center gap-2 bg-emerald-50 text-emerald-700 px-4 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-emerald-100 transition-all border border-emerald-200 shadow-sm"
            >
              Mode Spé 4h
            </button>
            <button 
              onClick={() => {
                updateDb(prev => ({
                  ...prev,
                  exams: [
                    ...prev.exams,
                    { 
                      name: "Oral EAF", 
                      date: new Date().toISOString().split('T')[0], 
                      time: "08:30", 
                      timeTT: "08:30", 
                      durStd: 480, 
                      durTT: 480, 
                      slots: { std: [], tt: [] },
                      category: 'EAF'
                    }
                  ]
                }));
              }}
              className="flex items-center gap-2 bg-indigo-50 text-indigo-700 px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-100 transition-all border border-indigo-200 shadow-sm"
            >
              <Plus size={18} />
              Session Oral EAF
            </button>
            <button 
              onClick={() => {
                updateDb(prev => ({
                  ...prev,
                  exams: [
                    ...prev.exams,
                    { 
                      name: "Grand Oral", 
                      date: new Date().toISOString().split('T')[0], 
                      time: "08:30", 
                      timeTT: "08:30", 
                      durStd: 480, 
                      durTT: 480, 
                      slots: { std: [], tt: [] },
                      category: 'BAC'
                    }
                  ]
                }));
              }}
              className="flex items-center gap-2 bg-emerald-50 text-emerald-700 px-5 py-2.5 rounded-xl font-bold hover:bg-emerald-100 transition-all border border-emerald-200 shadow-sm"
            >
              <Plus size={18} />
              Session Grand Oral
            </button>
            <button 
              onClick={addExam}
              className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95"
            >
              <Plus size={18} />
              Ajouter une épreuve
            </button>
          </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest">Épreuve / Spécialité</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Type</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest">Date</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Salle Spé.</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest">Std</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest">TT</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Durée</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Auto-Plan</th>
                <th className="pb-4 px-4 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {db.exams.map((exam, i) => (
                <tr key={i} className="group hover:bg-slate-50/50 transition-colors">
                  <td className="py-4 px-4">
                    <input 
                      type="text" 
                      value={exam.name}
                      onChange={(e) => handleExamChange(i, 'name', e.target.value)}
                      className="w-full font-bold text-slate-700 border-none bg-transparent focus:ring-0 outline-none mb-1"
                      placeholder="Nom de l'épreuve"
                    />
                    <input 
                      type="text" 
                      value={exam.specialty || ""}
                      onChange={(e) => handleExamChange(i, 'specialty', e.target.value)}
                      className="w-full text-[10px] text-indigo-500 font-bold border-none bg-transparent focus:ring-0 outline-none uppercase tracking-widest"
                      placeholder="Spécialité (ex: HGGSP)"
                    />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <select 
                      value={exam.category || "Autre"}
                      onChange={(e) => handleExamChange(i, 'category', e.target.value)}
                      className="text-[10px] bg-white border border-slate-200 rounded px-1 py-1 font-bold outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="DNB">DNB</option>
                      <option value="BAC">BAC</option>
                      <option value="EAF">EAF</option>
                      <option value="Autre">Autre</option>
                    </select>
                  </td>
                  <td className="py-4 px-4">
                    <input 
                      type="date" 
                      value={exam.date}
                      onChange={(e) => handleExamChange(i, 'date', e.target.value)}
                      className="bg-slate-50 border-none rounded-lg px-2 py-1 text-xs focus:ring-2 focus:ring-indigo-500 w-28"
                    />
                  </td>
                  <td className="py-4 px-4 text-center">
                    <div className="flex flex-col gap-1 items-center">
                      <input 
                        type="text" 
                        value={exam.forcedRoom || ""}
                        onChange={(e) => handleExamChange(i, 'forcedRoom', e.target.value)}
                        placeholder="Toutes"
                        className="w-20 bg-amber-50 text-amber-700 border-none rounded-lg p-1 text-[10px] text-center font-bold focus:ring-2 focus:ring-amber-500"
                      />
                      <select 
                        onChange={(e) => {
                          if (e.target.value) handleExamChange(i, 'forcedRoom', e.target.value);
                        }}
                        className="w-20 bg-white border border-slate-100 rounded text-[9px] font-bold p-1 outline-none text-slate-400"
                      >
                         <option value="">Salle Spé...</option>
                         {db.rooms.map(r => (
                           <option key={r.id} value={r.nom}>{r.nom}</option>
                         ))}
                      </select>
                    </div>
                  </td>
                  <td className="py-4 px-4">
                    <input 
                      type="time" 
                      value={exam.time}
                      onChange={(e) => handleExamChange(i, 'time', e.target.value)}
                      className="bg-slate-50 border-none rounded-lg px-2 py-1 text-xs focus:ring-2 focus:ring-indigo-500"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <input 
                      type="time" 
                      value={exam.timeTT}
                      onChange={(e) => handleExamChange(i, 'timeTT', e.target.value)}
                      className="bg-indigo-50 text-indigo-700 border-none rounded-lg px-2 py-1 text-xs focus:ring-2 focus:ring-indigo-500"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <div className="flex items-center justify-center gap-2">
                      <input 
                        type="number" 
                        value={exam.durStd}
                        onChange={(e) => handleExamChange(i, 'durStd', parseInt(e.target.value) || 0)}
                        className="w-14 bg-slate-50 border-none rounded-lg p-1 text-xs text-center focus:ring-2 focus:ring-indigo-500"
                      />
                      <span className="text-slate-300 text-[10px]">/</span>
                      <input 
                        type="number" 
                        value={exam.durTT}
                        onChange={(e) => handleExamChange(i, 'durTT', parseInt(e.target.value) || 0)}
                        className="w-14 bg-indigo-50 border-none rounded-lg p-1 text-xs text-center text-indigo-700 font-bold focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </td>
                  <td className="py-4 px-4 text-center">
                    <div className="flex items-center justify-center">
                      <input 
                        type="checkbox"
                        checked={!exam.excludeFromAutoPlanning}
                        onChange={(e) => handleExamChange(i, 'excludeFromAutoPlanning', !e.target.checked)}
                        className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                      />
                    </div>
                  </td>
                  <td className="py-4 px-4 text-center">
                    <button 
                      onClick={() => removeExam(i)}
                      className="text-slate-300 hover:text-red-500 transition-colors p-2"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3 mb-6">
          <Download className="text-indigo-600" size={24} />
          <h3 className="text-xl font-bold text-slate-800 tracking-tight">Mode Hors Ligne & Export</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="p-6 bg-slate-50 rounded-[2rem] border border-slate-100">
             <p className="text-xs font-black text-slate-400 uppercase tracking-[0.2em] mb-3">Fonctionnement</p>
             <p className="text-sm text-slate-600 leading-relaxed">
               Gestion Examen BAROUNI est une application <strong>100% locale</strong>. Toutes vos données sont stockées de manière sécurisée dans la mémoire de votre navigateur (LocalStorage). 
               Aucune donnée ne quitte votre ordinateur.
             </p>
             <div className="mt-4 flex items-center gap-2 text-emerald-600 font-bold text-xs uppercase tracking-widest">
                <CheckCircle size={14} />
                Prêt pour le travail sans connexion
             </div>
          </div>
          <div className="space-y-4">
             <p className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Travailler 100% Hors Ligne</p>
             <p className="text-sm text-slate-500">
               Pour installer l'application sur un ordinateur sans internet, suivez le guide ci-dessous.
             </p>
             
             <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100 mb-4">
                <h4 className="text-xs font-bold text-amber-800 uppercase mb-2 flex items-center gap-2">
                   <Clock size={14} /> Guide d'installation rapide
                </h4>
                <ol className="text-[11px] text-amber-900 space-y-1 list-decimal ml-4">
                   <li>Installez <b>Node.js</b> (LTS) depuis nodejs.org</li>
                   <li>Exportez ce projet en <b>ZIP</b> (Menu Settings en haut)</li>
                   <li>Extrayez le ZIP et ouvrez un terminal dans le dossier</li>
                   <li>Lancez <code>npm install</code> puis <code>npm run dev</code></li>
                </ol>
             </div>

             <button 
                onClick={() => {
                  const d = new Date();
                  const filename = `Gestion_Examen_BAROUNI_Backup_${d.toISOString().slice(0,10)}.json`;
                  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = filename;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white py-3 px-6 rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
             >
                <Save size={18} />
                Exporter ma base de données (.json)
             </button>
             <button 
                onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = 'application/json';
                  input.onchange = (e: any) => {
                    const file = e.target.files[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        try {
                          const data = JSON.parse(ev.target?.result as string);
                          if (confirm("Attention : cela va écraser vos données actuelles. Continuer ?")) {
                            updateDb(() => data);
                            alert("Base de données restaurée avec succès !");
                          }
                        } catch(err) { alert("Erreur lors de la lecture du fichier."); }
                      };
                      reader.readAsText(file);
                    }
                  };
                  input.click();
                }}
                className="w-full flex items-center justify-center gap-2 bg-white text-indigo-600 border border-indigo-200 py-3 px-6 rounded-2xl font-bold hover:bg-indigo-50 transition-all font-mono text-[10px]"
             >
                <Upload size={14} />
                Restaurer une sauvegarde (.json)
             </button>
          </div>
        </div>
      </div>
    </div>
  );
}
