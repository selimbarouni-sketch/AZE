import React, { useState } from 'react';
import { 
  Settings, 
  Users, 
  School, 
  GraduationCap, 
  Accessibility, 
  Puzzle, 
  Calendar, 
  ArrowRight, 
  Mail, 
  Briefcase, 
  Box, 
  BarChart, 
  Zap,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  FileText
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface SidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  examType: string;
  year: string;
  logo?: string;
}

export function Sidebar({ activeSection, setActiveSection, examType, year, logo }: SidebarProps) {
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({
    data: false,
    planning: false,
    convoc: false,
    sec: false,
    results: false,
    oral: false
  });

  const toggleSubmenu = (menu: string) => {
    setOpenSubmenus(prev => ({
      ...prev,
      [menu]: !prev[menu]
    }));
  };

  const MenuItem = ({ id, label, icon: Icon, onClick }: any) => (
    <button
      onClick={onClick || (() => setActiveSection(id))}
      className={cn(
        "flex items-center w-full px-4 py-3 text-sm font-medium rounded-xl transition-all",
        activeSection === id 
          ? "bg-indigo-50 text-indigo-700 shadow-sm" 
          : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
      )}
    >
      <div className="flex items-center gap-3">
        {Icon && <Icon size={18} />}
        <span>{label}</span>
      </div>
    </button>
  );

  const SubmenuItem = ({ id, label, onClick }: any) => (
    <button
      onClick={onClick || (() => setActiveSection(id))}
      className={cn(
        "w-full py-2 px-5 pl-11 text-left text-xs font-medium rounded-lg transition-all",
        activeSection === id ? "text-indigo-600 bg-indigo-50/50" : "text-slate-400 hover:text-indigo-500 hover:bg-slate-50/50"
      )}
    >
      {label}
    </button>
  );

  const SubmenuHeader = ({ label, icon: Icon, menuKey }: any) => {
    const isAnyChildActive = false; // logic simplified for brevity
    return (
      <div className="space-y-1">
        <button
          onClick={() => toggleSubmenu(menuKey)}
          className={cn(
            "flex items-center justify-between w-full px-4 py-3 text-sm font-medium rounded-xl transition-all",
            openSubmenus[menuKey] ? "text-slate-800" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center gap-3">
            {Icon && <Icon size={18} />}
            <span>{label}</span>
          </div>
          {openSubmenus[menuKey] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      </div>
    );
  };

  return (
    <aside className="w-64 border-r border-slate-200 bg-white flex flex-col shrink-0 overflow-y-auto">
      <div className="p-6 flex items-center gap-3 shrink-0">
        {logo ? (
          <img src={logo} alt="Logo" className="h-10 w-10 object-contain rounded-lg" referrerPolicy="no-referrer" />
        ) : (
          <div className="h-10 w-10 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-lg italic shadow-indigo-200 shadow-lg">B</div>
        )}
        <div className="flex flex-col">
          <span className="text-lg font-black tracking-tight text-slate-800 leading-tight">BAR_EXAMEN</span>
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{examType} {year}</span>
        </div>
      </div>

      <nav className="flex-1 px-4 py-2 space-y-1 pb-10">
        <MenuItem id="config" label="Configuration" icon={Settings} />
        
        <div className="py-2">
          <SubmenuHeader label="Données" icon={Box} menuKey="data" />
          {openSubmenus.data && (
            <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
              <SubmenuItem id="data-eleves" label="Personnes" />
              <SubmenuItem id="data-salles" label="Salles" />
              <SubmenuItem id="data-profs" label="Équipe" />
              <SubmenuItem id="data-amenagements" label="Aménagements" />
            </div>
          )}
        </div>

        <MenuItem id="organization" label="Répartition" icon={Puzzle} />

        <div className="py-2">
          <SubmenuHeader label="Planning" icon={Calendar} menuKey="planning" />
          {openSubmenus.planning && (
            <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
              <SubmenuItem id="planning-rooms" label="Par Salles" />
              <SubmenuItem id="planning-profs" label="Par Profs" />
            </div>
          )}
        </div>

        <div className="py-2">
          <SubmenuHeader label="Convocations" icon={Mail} menuKey="convoc" />
          {openSubmenus.convoc && (
            <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
              <SubmenuItem id="convoc-eleves" label="Élèves" />
              <SubmenuItem id="convoc-profs" label="Professeurs" />
            </div>
          )}
        </div>

        {(examType.includes('DNB') || examType.includes('BAC') || examType.includes('EAF')) && (
          <div className="py-2">
            <SubmenuHeader label="Secrétariat" icon={ShieldCheck} menuKey="sec" />
            {openSubmenus.sec && (
              <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
                <SubmenuItem id="sec-orga" label="Pochettes Orga" />
                <SubmenuItem id="sec-affichages" label="Affichages" />
                <SubmenuItem id="sec-matieres" label="Pochettes Matières" />
                <SubmenuItem id="sec-lots" label="Lots de copie" />
              </div>
            )}
          </div>
        )}

        {/* <MenuItem id="corr-repartition" label="Corrections" icon={Briefcase} /> */}

        <div className="py-2">
          <SubmenuHeader label="Résultats" icon={BarChart} menuKey="results" />
          {openSubmenus.results && (
            <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
              <SubmenuItem id="res-import" label="Import Notes" />
              <SubmenuItem id="res-analyse" label="Analyse Stats" />
              <SubmenuItem id="res-releves" label="Relevés" />
              <SubmenuItem id="res-datavis" label="DataVis" />
              <SubmenuItem id="res-simul" label="Simulation" />
            </div>
          )}
        </div>

        <div className="py-2">
          <SubmenuHeader label="Épreuve Orale" icon={Zap} menuKey="oral" />
          {openSubmenus.oral && (
            <div className="mt-1 space-y-1 ml-1 border-l-2 border-slate-100">
              <SubmenuItem id="sec-oral-config" label="Configuration" />
              <SubmenuItem id="sec-oral-eleves" label="Élèves" />
              <SubmenuItem id="sec-oral-jurys" label="Jurys" />
            </div>
          )}
        </div>
      </nav>
      
      <div className="p-6 border-t border-slate-100">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-slate-100 border-2 border-white shadow-sm flex items-center justify-center text-slate-400 font-bold text-xs">AD</div>
          <div className="overflow-hidden">
            <p className="text-sm font-semibold truncate text-slate-800">Admin</p>
            <p className="text-xs text-slate-400">College Premium</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
