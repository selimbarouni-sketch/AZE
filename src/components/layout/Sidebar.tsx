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
  FileText,
  LayoutDashboard,
  Layers,
  ClipboardCheck,
  History as HistoryIcon,
  AlertOctagon
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { STATUS_LABELS } from '../../domain/store';
import type { SessionStatus } from '../../types';

interface SidebarProps {
  activeSection: string;
  setActiveSection: (section: string) => void;
  examType: string;
  year: string;
  logo?: string;
  theme?: string;
  isAdmin?: boolean;
  sessionLabel?: string;
  sessionStatus?: SessionStatus;
}

export function Sidebar({ activeSection, setActiveSection, examType, year, logo, theme, isAdmin = true, sessionLabel, sessionStatus }: SidebarProps) {
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({
    data: false,
    planning: false,
    convoc: false,
    sec: false,
    results: false,
    oral: false
  });

  const isMidnight = theme === 'midnight';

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
          ? (isMidnight ? "bg-slate-800 text-indigo-400 shadow-sm" : "bg-indigo-50 text-indigo-700 shadow-sm")
          : (isMidnight ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50")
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
        activeSection === id 
          ? (isMidnight ? "text-indigo-400 bg-slate-800/50" : "text-indigo-600 bg-indigo-50/50") 
          : (isMidnight ? "text-slate-500 hover:text-indigo-400 hover:bg-slate-800/30" : "text-slate-400 hover:text-indigo-500 hover:bg-slate-50/50")
      )}
    >
      {label}
    </button>
  );

  const SubmenuHeader = ({ label, icon: Icon, menuKey }: any) => {
    return (
      <div className="space-y-1">
        <button
          onClick={() => toggleSubmenu(menuKey)}
          className={cn(
            "flex items-center justify-between w-full px-4 py-3 text-sm font-medium rounded-xl transition-all",
            openSubmenus[menuKey] 
              ? (isMidnight ? "text-slate-200" : "text-slate-800") 
              : (isMidnight ? "text-slate-500 hover:text-slate-300 hover:bg-slate-800/50" : "text-slate-500 hover:text-slate-700 hover:bg-slate-50")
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
    <aside className={cn(
        "w-64 border-r flex flex-col shrink-0 overflow-y-auto transition-colors",
        isMidnight ? "bg-slate-950 border-slate-800" : "bg-white border-slate-200"
    )}>
      <div className="p-6 flex items-center gap-3 shrink-0">
        {logo ? (
          <img src={logo} alt="Logo" className="h-10 w-10 object-contain rounded-lg" referrerPolicy="no-referrer" />
        ) : (
          <div className="h-10 w-10 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-lg italic shadow-indigo-200 shadow-lg">B</div>
        )}
        <div className="flex flex-col">
          <span className={cn(
              "text-lg font-black tracking-tight leading-tight",
              isMidnight ? "text-slate-100" : "text-slate-800"
          )}>G.E. BAROUNI</span>
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{sessionLabel || examType} {year}</span>
          {sessionStatus && <span className="text-[10px] font-bold text-indigo-500">{STATUS_LABELS[sessionStatus]}</span>}
        </div>
      </div>

      <nav className="flex-1 px-4 py-2 space-y-1 pb-10" aria-label="Navigation principale">
        <p className="px-4 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Pilotage</p>
        <MenuItem id="dashboard" label="Tableau de bord" icon={LayoutDashboard} />
        <MenuItem id="sessions" label="Sessions d'examen" icon={Layers} />
        <MenuItem id="publication" label="Contrôle & publication" icon={ClipboardCheck} />
        <MenuItem id="historique" label="Versions & journal" icon={HistoryIcon} />
        <p className="px-4 pt-4 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">Organisation</p>
        <MenuItem id="config" label="Configuration" icon={Settings} />
        
        {isAdmin && (
          <>
            <div className="py-2">
              <SubmenuHeader label="Données" icon={Box} menuKey="data" />
              {openSubmenus.data && (
                <div className={cn(
                    "mt-1 space-y-1 ml-1 border-l-2",
                    isMidnight ? "border-slate-800" : "border-slate-100"
                )}>
                  <SubmenuItem id="import" label="Assistant d'import" />
                  <SubmenuItem id="data-eleves" label="Personnes" />
                  <SubmenuItem id="data-salles" label="Salles" />
                  <SubmenuItem id="data-profs" label="Équipe" />
                  <SubmenuItem id="data-amenagements" label="Aménagements" />
                  <SubmenuItem id="data-specialties" label="Spécialités Tle" />
                </div>
              )}
            </div>

            <MenuItem id="organization" label="Répartition" icon={Puzzle} />

            <div className="py-2">
              <SubmenuHeader label="Planning" icon={Calendar} menuKey="planning" />
              {openSubmenus.planning && (
                <div className={cn(
                    "mt-1 space-y-1 ml-1 border-l-2",
                    isMidnight ? "border-slate-800" : "border-slate-100"
                )}>
                  <SubmenuItem id="moteur-surveillance" label="Moteur de surveillance" />
                  <SubmenuItem id="planning-rooms" label="Par Salles" />
                  <SubmenuItem id="planning-profs" label="Par Profs" />
                </div>
              )}
            </div>
          </>
        )}

        <div className="py-2">
          <SubmenuHeader label="Convocations" icon={Mail} menuKey="convoc" />
          {openSubmenus.convoc && (
            <div className={cn(
                "mt-1 space-y-1 ml-1 border-l-2",
                isMidnight ? "border-slate-800" : "border-slate-100"
            )}>
              <SubmenuItem id="convoc-eleves" label="Élèves" />
              <SubmenuItem id="convoc-profs" label="Professeurs" />
            </div>
          )}
        </div>

        {(examType.includes('DNB') || examType.includes('BAC') || examType.includes('EAF')) && (
          <MenuItem id="sec-affichages" label="Secrétariat" icon={ShieldCheck} />
        )}

        <MenuItem id="incidents" label="Absences & incidents" icon={AlertOctagon} />

        {/* <MenuItem id="corr-repartition" label="Corrections" icon={Briefcase} /> */}

        <div className="py-2">
          <SubmenuHeader label="Résultats" icon={BarChart} menuKey="results" />
          {openSubmenus.results && (
            <div className={cn(
                "mt-1 space-y-1 ml-1 border-l-2",
                isMidnight ? "border-slate-800" : "border-slate-100"
            )}>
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
            <div className={cn(
                "mt-1 space-y-1 ml-1 border-l-2",
                isMidnight ? "border-slate-800" : "border-slate-100"
            )}>
              <SubmenuItem id="moteur-oraux" label="Planification automatique" />
              <SubmenuItem id="sec-oral-config" label="Configuration" />
              <SubmenuItem id="sec-oral-eleves" label="Élèves" />
              <SubmenuItem id="sec-oral-jurys" label="Jurys" />
            </div>
          )}
        </div>
      </nav>
      
      <div className={cn(
          "p-6 border-t",
          isMidnight ? "border-slate-800" : "border-slate-100"
      )}>
        <div className="flex items-center gap-3">
          <div className={cn(
              "h-10 w-10 rounded-full border-2 shadow-sm flex items-center justify-center font-bold text-xs",
              isMidnight ? "bg-slate-800 border-slate-700 text-slate-400" : "bg-slate-100 border-white text-slate-400"
          )}>AD</div>
          <div className="overflow-hidden">
            <p className={cn(
                "text-sm font-semibold truncate",
                isMidnight ? "text-slate-100" : "text-slate-800"
            )}>{isAdmin ? "Administrateur" : "Consultation"}</p>
            <p className="text-xs text-slate-400">{isAdmin ? "Accès Complet" : "Lecture Seule"}</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
