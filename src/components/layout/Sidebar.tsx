import React, { useState } from 'react';
import { 
  Settings,
  Users,
  Puzzle,
  Calendar,
  CalendarClock,
  Mail,
  Box,
  BarChart,
  Zap,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  LayoutDashboard,
  Layers,
  ClipboardCheck,
  History as HistoryIcon,
  AlertOctagon,
  BookOpen,
  UserCog,
  LogOut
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
  currentUser?: string;
  roleLabel?: string;
  isUserAdmin?: boolean;
  onLogout?: () => void;
}

export function Sidebar({ activeSection, setActiveSection, examType, year, logo, theme, isAdmin = true, sessionLabel, sessionStatus, currentUser, roleLabel, isUserAdmin = false, onLogout }: SidebarProps) {
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({
    data: false,
    planning: false,
    results: false
  });

  const isMidnight = theme === 'midnight';

  const toggleSubmenu = (menu: string) => {
    setOpenSubmenus(prev => ({
      ...prev,
      [menu]: !prev[menu]
    }));
  };

  const Section = ({ label }: { label: string }) => (
    <p className="px-4 pt-4 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">{label}</p>
  );

  const MenuItem = ({ id, label, icon: Icon, onClick }: any) => (
    <button
      onClick={onClick || (() => setActiveSection(id))}
      className={cn(
        "flex items-center w-full px-4 py-2 text-sm font-medium rounded-xl transition-all text-left",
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
          <div className="h-10 w-10 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-black text-sm shadow-indigo-200 shadow-lg" aria-hidden="true">GE</div>
        )}
        <div className="flex flex-col">
          <span className={cn(
              "text-base font-black tracking-tight leading-tight",
              isMidnight ? "text-slate-100" : "text-slate-800"
          )}>Gestion des examens</span>
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">{sessionLabel || examType} · {year}</span>
          {sessionStatus === 'publie' && <span className="text-[10px] font-bold text-emerald-600">{STATUS_LABELS[sessionStatus]}</span>}
        </div>
      </div>

      <nav className="flex-1 px-4 py-2 space-y-0.5 pb-10" aria-label="Navigation principale">
        {/* Une entrée par fonction, rangées dans l'ordre du travail. */}
        <Section label="Pilotage" />
        <MenuItem id="dashboard" label="Tableau de bord" icon={LayoutDashboard} />
        <MenuItem id="agenda" label="Agenda des examens" icon={CalendarClock} />
        <MenuItem id="aujourdhui" label="Aujourd’hui" icon={Calendar} />
        <MenuItem id="sessions" label="Sessions d'examen" icon={Layers} />
        <MenuItem id="publication" label="Contrôle & publication" icon={ClipboardCheck} />
        <MenuItem id="historique" label="Versions & journal" icon={HistoryIcon} />

        {isAdmin && (
          <>
            <Section label="1. Préparer" />
            <MenuItem id="config" label="Établissement & documents" icon={Settings} />
            <MenuItem id="epreuves" label="Épreuves et horaires" icon={Calendar} />
            <MenuItem id="import" label="Import élèves & professeurs" icon={Box} />
            <div>
              <SubmenuHeader label="Données de l’examen" icon={Users} menuKey="data" />
              {openSubmenus.data && (
                <div className={cn("mt-1 space-y-1 ml-1 border-l-2", isMidnight ? "border-slate-800" : "border-slate-100")}>
                  <SubmenuItem id="data-eleves" label="Élèves" />
                  <SubmenuItem id="data-profs" label="Enseignants" />
                  <SubmenuItem id="data-salles" label="Salles" />
                  <SubmenuItem id="data-amenagements" label="Aménagements" />
                  <SubmenuItem id="data-specialties" label="Spécialités de Terminale" />
                </div>
              )}
            </div>

            <Section label="2. Planifier" />
            <MenuItem id="organization" label="Répartition dans les salles" icon={Puzzle} />
            <div>
              <SubmenuHeader label="Surveillances" icon={Calendar} menuKey="planning" />
              {openSubmenus.planning && (
                <div className={cn("mt-1 space-y-1 ml-1 border-l-2", isMidnight ? "border-slate-800" : "border-slate-100")}>
                  <SubmenuItem id="moteur-surveillance" label="Générer les surveillances" />
                  <SubmenuItem id="planning-rooms" label="Vue par salle" />
                  <SubmenuItem id="planning-profs" label="Vue par enseignant" />
                </div>
              )}
            </div>
            <MenuItem id="oraux" label="Oraux : stage, EAF, DNB" icon={Zap} />
          </>
        )}

        <Section label="3. Documents" />
        <MenuItem id="convoc-eleves" label="Convocations élèves" icon={Mail} />
        <MenuItem id="convoc-profs" label="Convocations surveillants & jurys" icon={Mail} />
        <MenuItem id="exam-pouches" label="Pochettes d’examen" icon={ClipboardCheck} />
        <MenuItem id="sec-affichages" label="Documents du secrétariat" icon={ShieldCheck} />

        <Section label="4. Suivi" />
        <MenuItem id="incidents" label="Absences & incidents" icon={AlertOctagon} />
        <div>
          <SubmenuHeader label="Résultats" icon={BarChart} menuKey="results" />
          {openSubmenus.results && (
            <div className={cn("mt-1 space-y-1 ml-1 border-l-2", isMidnight ? "border-slate-800" : "border-slate-100")}>
              <SubmenuItem id="res-import" label="Import des notes" />
              <SubmenuItem id="res-analyse" label="Analyse statistique" />
              <SubmenuItem id="res-releves" label="Relevés" />
              <SubmenuItem id="res-datavis" label="Graphiques" />
              <SubmenuItem id="res-simul" label="Simulation DNB" />
            </div>
          )}
        </div>

        <Section label="Aide" />
        <MenuItem id="guide" label="Guide pas à pas" icon={BookOpen} />
        <MenuItem id="comptes" label={isUserAdmin ? 'Comptes utilisateurs' : 'Mon compte'} icon={UserCog} />
      </nav>

      <div className={cn(
          "p-6 border-t",
          isMidnight ? "border-slate-800" : "border-slate-100"
      )}>
        <div className="flex items-center gap-3">
          <div className={cn(
              "h-10 w-10 rounded-full border-2 shadow-sm flex items-center justify-center font-bold text-xs",
              isMidnight ? "bg-slate-800 border-slate-700 text-slate-400" : "bg-slate-100 border-white text-slate-400"
          )} aria-hidden="true">{(currentUser || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</div>
          <div className="overflow-hidden flex-1">
            <p className={cn(
                "text-sm font-semibold truncate",
                isMidnight ? "text-slate-100" : "text-slate-800"
            )}>{currentUser || (isAdmin ? "Administrateur" : "Consultation")}</p>
            <p className="text-xs text-slate-400">{roleLabel || (isAdmin ? "Accès complet" : "Lecture seule")}</p>
          </div>
          {onLogout && (
            <button onClick={onLogout} title="Se déconnecter" aria-label="Se déconnecter" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
              <LogOut size={18} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
