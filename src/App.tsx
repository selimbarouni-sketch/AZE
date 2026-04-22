/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import * as React from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Configuration } from './components/sections/Configuration';
import { Students } from './components/sections/Students';
import { Rooms } from './components/sections/Rooms';
import { Teachers } from './components/sections/Teachers';
import { SpecialArrangements } from './components/sections/SpecialArrangements';
import { SpecialtyTLE } from './components/sections/SpecialtyTLE';
import { Organization } from './components/sections/Organization';
import { PlanningRooms } from './components/sections/PlanningRooms';
import { PlanningProfs } from './components/sections/PlanningProfs';
import { ExportEDT } from './components/sections/ExportEDT';
import { ConvocStudents } from './components/sections/ConvocStudents';
import { ConvocTeachers } from './components/sections/ConvocTeachers';
import { Corrections } from './components/sections/Corrections';
import { SecretariatAffichages } from './components/sections/SecretariatAffichages';
import { ResultsImport } from './components/sections/ResultsImport';
import { ResultsAnalysis } from './components/sections/ResultsAnalysis';
import { ResultsReleves } from './components/sections/ResultsReleves';
import { ResultsDatavis } from './components/sections/ResultsDatavis';
import { ResultsSimul } from './components/sections/ResultsSimul';
import { OralExams } from './components/sections/OralExams';
import {
  SecretariatOrga,
  SecretariatDailyRecap,
  SecretariatDailyRooms,
  SecretariatSeatingPlans,
  SecretariatMatieres,
  SecretariatLots
} from './components/sections/PlaceholderSections';

import { DB, Config, Student, Room, Teacher, CorrectorSetting, SubjectCorrections, Lot, Exam, ExamDataset } from './types';
import { DEFAULT_LABELS, cn } from './lib/utils';
import { Save, FileInput } from 'lucide-react';

const STORAGE_KEY = 'OrgaExamCollege_State_v2'; // Changed key to force clean state if needed, or I can migrate

const INITIAL_EXAMS: Exam[] = [
  { name: "Français (Grammaire)", date: "2026-04-16", time: "09:00", timeTT: "09:00", durStd: 90, durTT: 120, slots: { std: [], tt: [] } },
  { name: "Français (Rédaction)", date: "2026-04-16", time: "11:00", timeTT: "11:00", durStd: 90, durTT: 120, slots: { std: [], tt: [] } },
  { name: "Mathématiques", date: "2026-04-16", time: "14:30", timeTT: "14:30", durStd: 120, durTT: 160, slots: { std: [], tt: [] } },
  { name: "Hist-Géo / EMC", date: "2026-04-17", time: "09:00", timeTT: "09:00", durStd: 120, durTT: 160, slots: { std: [], tt: [] } },
  { name: "Sciences", date: "2026-04-17", time: "13:30", timeTT: "13:30", durStd: 60, durTT: 80, slots: { std: [], tt: [] } }
];

const createEmptyDataset = (examType: string): ExamDataset => ({
  students: [],
  distribution: {},
  planning: {},
  oralPlanning: {},
  exams: INITIAL_EXAMS,
  corrections: { settings: {}, lots: {} },
  locked: { students: false, rooms: false, teachers: false, distrib: false, grades: false, simul: false }
});

const INITIAL_DB: DB = {
  config: {
    schoolName: "",
    year: "2026",
    logo: "",
    nbSurv: 1,
    director: { civ: "Le chef d'établissement", name: "" },
    signature: "",
    scienceSubjects: ['SVT', 'PC', 'TECH'],
    city: "",
    examType: "DNB Blanc",
    labels: DEFAULT_LABELS
  },
  rooms: [],
  teachers: [],
  datasets: {
    "DNB Blanc": createEmptyDataset("DNB Blanc"),
    "BAC Blanc": createEmptyDataset("BAC Blanc"),
    "EAF Blanc": createEmptyDataset("EAF Blanc")
  },
  uiState: {
    activeDataset: "DNB Blanc",
    locked: { teachers: false, rooms: false },
    isAdmin: true
  },
  ...createEmptyDataset("DNB Blanc")
};

export default function App() {
  const [db, setDb] = useState<DB>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Basic check to see if it's the old format
        if (!parsed.datasets) {
             console.log("Migrating old DB format...");
             const migrated: DB = { ...INITIAL_DB, ...parsed, datasets: { ...INITIAL_DB.datasets } };
             const activeType = parsed.config.examType || "DNB Blanc";
             migrated.datasets[activeType] = {
                 students: parsed.students || [],
                 distribution: parsed.distribution || {},
                 planning: parsed.planning || {},
                 oralPlanning: parsed.oralPlanning || {},
                 exams: parsed.exams || INITIAL_EXAMS,
                 corrections: parsed.corrections || { settings: {}, lots: {} },
                 locked: parsed.uiState?.locked || INITIAL_DB.datasets["DNB Blanc"].locked
             };
             migrated.uiState.activeDataset = activeType;
             return migrated;
        }
        return parsed;
      } catch (e) {
        console.error("Error loading saved state", e);
      }
    }
    return INITIAL_DB;
  });

  const [activeSection, setActiveSection] = useState('config');
  const [lastUnsavedTime, setLastUnsavedTime] = useState<number | null>(null);

  // Auto-save to localStorage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }, [db]);

  const updateDb = useCallback((updater: (prev: DB) => DB) => {
    setDb(prev => {
      const next = updater(prev);
      const currentActiveKey = next.uiState.activeDataset || next.config.examType || 'DNB Blanc';
      
      // Ensure dataset exists
      const datasets = { ...next.datasets };
      if (!datasets[currentActiveKey]) {
          datasets[currentActiveKey] = createEmptyDataset(currentActiveKey);
      }

      // Sync active dataset with the properties we just updated in 'next' (which is the flat view)
      const datasetProps: ExamDataset = {
        students: next.students,
        distribution: next.distribution,
        planning: next.planning,
        oralPlanning: next.oralPlanning,
        exams: next.exams,
        corrections: next.corrections,
        locked: next.locked
      };

      datasets[currentActiveKey] = datasetProps;

      return {
        ...next,
        datasets,
        uiState: {
            ...next.uiState,
            activeDataset: currentActiveKey
        }
      };
    });
    if (lastUnsavedTime === null) setLastUnsavedTime(Date.now());
  }, [lastUnsavedTime]);

  const handleGlobalSave = () => {
    const d = new Date();
    const dateStr = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
    const filename = `${dateStr} - Sauvegarde Orga Exam College.json`;
    
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    setLastUnsavedTime(null);
  };

  const handleLoadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        // Basic validation could be added here
        updateDb(() => parsed);
        alert("Projet chargé avec succès !");
      } catch (err) {
        alert("Erreur lors de la lecture du fichier de sauvegarde.");
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const renderContent = () => {
    switch (activeSection) {
      case 'config': return <Configuration db={db} updateDb={updateDb} />;
      case 'data-eleves': return <Students db={db} updateDb={updateDb} />;
      case 'data-salles': return <Rooms db={db} updateDb={updateDb} />;
      case 'data-profs': return <Teachers db={db} updateDb={updateDb} />;
      case 'data-amenagements': return <SpecialArrangements db={db} updateDb={updateDb} />;
      case 'data-specialties': return <SpecialtyTLE db={db} updateDb={updateDb} />;
      case 'organization': return <Organization db={db} updateDb={updateDb} />;
      case 'planning-rooms': return <PlanningRooms db={db} updateDb={updateDb} />;
      case 'planning-profs': return <PlanningProfs db={db} updateDb={updateDb} />;
      case 'convoc-eleves': return <ConvocStudents db={db} updateDb={updateDb} />;
      case 'convoc-profs': return <ConvocTeachers db={db} updateDb={updateDb} />;
      case 'sec-orga': return <SecretariatOrga db={db} updateDb={updateDb} />;
      case 'sec-daily-recap': return <SecretariatDailyRecap db={db} updateDb={updateDb} />;
      case 'sec-daily-rooms': return <SecretariatDailyRooms db={db} updateDb={updateDb} />;
      case 'sec-seating-plans': return <SecretariatSeatingPlans db={db} updateDb={updateDb} />;
      case 'sec-affichages': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-matieres': return <SecretariatMatieres db={db} updateDb={updateDb} />;
      case 'sec-lots': return <SecretariatLots db={db} updateDb={updateDb} />;
      case 'res-import': return <ResultsImport db={db} updateDb={updateDb} />;
      case 'res-analyse': return <ResultsAnalysis db={db} updateDb={updateDb} />;
      case 'res-releves': return <ResultsReleves db={db} updateDb={updateDb} />;
      case 'res-datavis': return <ResultsDatavis db={db} updateDb={updateDb} />;
      case 'res-simul': return <ResultsSimul db={db} updateDb={updateDb} />;
      case 'sec-oral-config': return <OralExams db={db} updateDb={updateDb} />;
      case 'sec-oral-eleves': return <OralExams db={db} updateDb={updateDb} />;
      case 'sec-oral-jurys': return <OralExams db={db} updateDb={updateDb} />;
      default: return <Configuration db={db} updateDb={updateDb} />;
    }
  };

  return (
    <div className={cn(
      "flex h-screen overflow-hidden font-sans",
      db.config.theme === 'soft' ? "bg-emerald-50 text-emerald-950 theme-soft" :
      db.config.theme === 'nordic' ? "bg-white text-slate-900 theme-nordic" :
      db.config.theme === 'organic' ? "bg-[#f5f5f0] text-[#3f3f37] theme-organic" :
      db.config.theme === 'slate' ? "bg-slate-50 text-slate-900" :
      db.config.theme === 'azure' ? "bg-sky-50 text-sky-950 theme-azure" :
      db.config.theme === 'midnight' ? "bg-slate-950 text-white theme-midnight" :
      db.config.theme === 'sepia' ? "bg-[#f4ecd8] text-[#433422] theme-sepia" :
      db.config.theme === 'menthe' ? "bg-[#f0f9f6] text-[#064e3b]" :
      db.config.theme === 'neige' ? "bg-[#f8fafc] text-[#0f172a]" :
      db.config.theme === 'olive' ? "bg-[#fdfbf7] text-[#3f6212]" :
      "bg-slate-50 text-slate-900"
    )}>
      <Sidebar 
        activeSection={activeSection} 
        setActiveSection={setActiveSection} 
        examType={db.config.examType} 
        year={db.config.year}
        logo={db.config.logo}
        theme={db.config.theme}
        isAdmin={db.uiState.isAdmin}
      />
      
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Scrollable Content Container */}
        <div className="flex-1 p-8 overflow-y-auto">
          {renderContent()}
          
          {/* Footer actions for saving/loading projects */}
          <div className="mt-12 pt-8 border-t border-slate-200">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
              <button 
                onClick={handleGlobalSave}
                className={cn(
                  "flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold transition-all shadow-sm",
                  lastUnsavedTime && (Date.now() - lastUnsavedTime > 300000)
                    ? "bg-red-500 text-white animate-pulse"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                )}
              >
                <Save size={18} />
                Sauvegarder Projet
              </button>
              
              <div className="relative">
                <label htmlFor="load-project" className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-white border border-slate-200 rounded-xl text-slate-600 font-bold hover:bg-slate-50 cursor-pointer transition-colors shadow-sm">
                  <FileInput size={16} />
                  Charger Projet (.json)
                </label>
                <input 
                  id="load-project" 
                  type="file" 
                  className="hidden" 
                  accept=".json,.data" 
                  onChange={handleLoadFile}
                />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
