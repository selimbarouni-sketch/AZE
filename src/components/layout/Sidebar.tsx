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
  AlertOctagon,
  BookOpen,
  UserCog,
  LogOut,
  Palette,
  CalendarDays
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
  simple?: boolean;
  onToggleSimple?: () => void;
  isUserAdmin?: boolean;
  onLogout?: () => void;
}

export function Sidebar({ activeSection, setActiveSection, examType, year, logo, theme, isAdmin = true, sessionLabel, sessionStatus, currentUser, roleLabel, simple = false, onToggleSimple, isUserAdmin = false, onLogout }: SidebarProps) {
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

      {simple ? (
      <nav className="flex-1 px-4 py-2 space-y-0.5 pb-6" aria-label="Navigation principale">
        <MenuItem id="dashboard" label="Tableau de bord" icon={LayoutDashboard} />
        <MenuItem id="aujourdhui" label="Aujourd'hui" icon={CalendarDays} />
        <Section label="Les étapes" />
        <MenuItem id="sessions" label="1. Session" icon={Layers} />
        {isAdmin && (
          <>
            <MenuItem id="import" label="2. Importer élèves et professeurs" icon={Box} />
            <MenuItem id="data-salles" label="3. Salles" icon={School} />
            <MenuItem id="epreuves" label="4. Épreuves et horaires" icon={Settings} />
            <MenuItem id="organization" label="5. Répartir dans les salles" icon={Puzzle} />
            <MenuItem id="moteur-surveillance" label="6. Surveillances" icon={Calendar} />
            <MenuItem id="oraux" label="7. Oraux (stage, EAF, DNB)" icon={Zap} />
          </>
        )}
        <MenuItem id="convoc-eleves" label="8. Documents" icon={Mail} />
        {['convoc-eleves', 'convoc-profs', 'sec-affichages'].includes(activeSection) && (
          <div className={cn("ml-1 border-l-2", isMidnight ? "border-slate-800" : "border-slate-100")}>
            <SubmenuItem id="convoc-eleves" label="Convocations élèves" />
            <SubmenuItem id="convoc-profs" label="Convocations surveillants" />
            <SubmenuItem id="sec-affichages" label="Documents du secrétariat" />
          </div>
        )}
        <MenuItem id="publication" label="9. Contrôler et publier" icon={ClipboardCheck} />
        <Section label="Aide" />
        <MenuItem id="apparence" label="Apparence (thème)" icon={Palette} />
        <MenuItem id="guide" label="Guide pas à pas" icon={BookOpen} />
        <MenuItem id="comptes" label={isUserAdmin ? 'Comptes utilisateurs' : 'Mon compte'} icon={UserCog} />
      </nav>
      ) : (
      <nav className="flex-1 px-4 py-2 space-y-0.5 pb-10" aria-label="Navigation principale">
        {/* Une entrée par fonction, rangées dans l'ordre du travail. */}
        <Section label="Pilotage" />
        <MenuItem id="dashboard" label="Tableau de bord" icon={LayoutDashboard} />
        <MenuItem id="aujourdhui" label="Aujourd'hui" icon={CalendarDays} />
        <MenuItem id="sessions" label="Sessions d'examen" icon={Layers} />
        <MenuItem id="publication" label="Contrôle & publication" icon={ClipboardCheck} />
        <MenuItem id="historique" label="Versions & journal" icon={HistoryIcon} />

        {isAdmin && (
          <>
            <Section label="1. Préparer" />
            <MenuItem id="config" label="Établissement & documents" icon={Settings} />
            <MenuItem id="epreuves" label="Épreuves et horaires" icon={Calendar} />
            <MenuItem id="import" label="Import élèves & professeurs" icon={Box} />
            <MenuItem id="data-eleves" label="Élèves" icon={GraduationCap} />
            <MenuItem id="data-profs" label="Enseignants" icon={Users} />
            <MenuItem id="data-salles" label="Salles" icon={School} />
            <MenuItem id="data-amenagements" label="Aménagements" icon={Accessibility} />
            <MenuItem id="data-specialties" label="Spécialités de Terminale" icon={FileText} />

            <Section label="2. Planifier" />
            <MenuItem id="organization" label="Répartition dans les salles" icon={Puzzle} />
            <MenuItem id="moteur-surveillance" label="Surveillances : génération" icon={Calendar} />
            <MenuItem id="planning-rooms" label="Surveillances : grille par salle" icon={Calendar} />
            <MenuItem id="planning-profs" label="Surveillances : vue par enseignant" icon={Users} />
            <MenuItem id="oraux" label="Oraux : stage, EAF, DNB" icon={Zap} />
            <MenuItem id="sec-oral-config" label="Ancien module d'oraux" icon={Zap} />
          </>
        )}

        <Section label="3. Documents" />
        <MenuItem id="convoc-eleves" label="Convocations élèves" icon={Mail} />
        <MenuItem id="convoc-profs" label="Convocations surveillants & jurys" icon={Mail} />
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
        <MenuItem id="apparence" label="Apparence (thème)" icon={Palette} />
        <MenuItem id="guide" label="Guide pas à pas" icon={BookOpen} />
        <MenuItem id="comptes" label={isUserAdmin ? 'Comptes utilisateurs' : 'Mon compte'} icon={UserCog} />
      </nav>
      )}

      {onToggleSimple && (
        <div className="px-4 pb-4">
          <button onClick={onToggleSimple} className={cn("w-full text-xs font-bold py-2 rounded-xl border transition-colors", isMidnight ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-slate-200 text-slate-600 hover:bg-slate-50")}>
            {simple ? 'Afficher tous les menus' : 'Revenir au mode simple'}
          </button>
        </div>
      )}
      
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
