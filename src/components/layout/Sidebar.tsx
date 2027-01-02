import React, { useEffect, useState } from 'react';
import {
  Settings, Users, Puzzle, Calendar, CalendarClock, Mail, Box, BarChart, Zap,
  ChevronDown, ChevronRight, ShieldCheck, LayoutDashboard, Layers,
  ClipboardCheck, History as HistoryIcon, AlertOctagon, BookOpen, UserCog, LogOut, Eye, EyeOff, Radio, Archive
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
  simpleMode?: boolean;
  onToggleSimpleMode?: () => void;
}

export function Sidebar({
  activeSection, setActiveSection, examType, year, logo, theme, isAdmin = true,
  sessionLabel, sessionStatus, currentUser, roleLabel, isUserAdmin = false, onLogout,
  simpleMode = false, onToggleSimpleMode
}: SidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true, prepare: false, organize: false, documents: false, followup: false
  });
  const isMidnight = theme === 'midnight';

  useEffect(() => {
    const group =
      ['dashboard', 'agenda', 'aujourdhui', 'sessions', 'publication', 'historique', 'archives-ia'].includes(activeSection) ? 'overview' :
      activeSection === 'vue-directe' ? (simpleMode ? 'live' : 'overview') :
      ['config', 'epreuves', 'import', 'data-eleves', 'data-profs', 'data-salles', 'data-amenagements', 'data-specialties'].includes(activeSection) ? 'prepare' :
      ['organization', 'moteur-surveillance', 'planning-rooms', 'planning-profs', 'oraux'].includes(activeSection) ? 'organize' :
      ['convoc-eleves', 'convoc-profs', 'exam-pouches', 'sec-affichages', 'sec-orga', 'sec-daily-recap', 'sec-daily-rooms', 'sec-seating-plans', 'sec-matieres', 'sec-lots'].includes(activeSection) ? 'documents' :
      ['incidents', 'res-import', 'res-analyse', 'res-releves', 'res-datavis', 'res-simul'].includes(activeSection) ? 'followup' : '';
    if (group) setOpenGroups(prev => ({ ...prev, [group]: true }));
  }, [activeSection, simpleMode]);

  const toggleGroup = (key: string) => setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));

  const SectionLabel = ({ children }: { children: React.ReactNode }) => (
    <p className="px-3 pt-4 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400">{children}</p>
  );

  const MenuItem = ({ id, label, icon: Icon }: any) => (
    <button
      type="button"
      onClick={() => setActiveSection(id)}
      aria-current={activeSection === id ? 'page' : undefined}
      className={cn(
        "flex items-center w-full gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-all text-left",
        activeSection === id
          ? (isMidnight ? "bg-slate-800 text-indigo-400" : "bg-indigo-50 text-indigo-700")
          : (isMidnight ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50" : "text-slate-600 hover:text-slate-900 hover:bg-slate-50")
      )}
    >
      {Icon && <Icon size={17} className="shrink-0" />}
      <span>{label}</span>
    </button>
  );

  const SubmenuItem = ({ id, label }: { id: string; label: string }) => (
    <button
      type="button"
      onClick={() => setActiveSection(id)}
      aria-current={activeSection === id ? 'page' : undefined}
      className={cn(
        "w-full py-2 px-3 pl-10 text-left text-xs font-medium rounded-lg transition-all",
        activeSection === id
          ? (isMidnight ? "text-indigo-300 bg-slate-800/60" : "text-indigo-700 bg-indigo-50/70")
          : (isMidnight ? "text-slate-400 hover:text-indigo-300 hover:bg-slate-800/30" : "text-slate-500 hover:text-indigo-600 hover:bg-slate-50")
      )}
    >{label}</button>
  );

  const Group = ({ id, label, icon: Icon, children }: any) => (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => toggleGroup(id)}
        aria-expanded={!!openGroups[id]}
        className={cn(
          "flex items-center justify-between w-full px-3 py-3 text-sm font-semibold rounded-xl transition-all",
          openGroups[id]
            ? (isMidnight ? "text-slate-100 bg-slate-900/60" : "text-slate-800 bg-slate-50")
            : (isMidnight ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50" : "text-slate-600 hover:text-slate-900 hover:bg-slate-50")
        )}
      >
        <span className="flex items-center gap-3"><Icon size={18} /><span>{label}</span></span>
        {openGroups[id] ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      </button>
      {openGroups[id] && <div className={cn("ml-2 pl-2 border-l space-y-1", isMidnight ? "border-slate-800" : "border-slate-100")}>{children}</div>}
    </div>
  );

  return (
    <aside className={cn(
      "w-64 border-r flex flex-col shrink-0 overflow-y-auto transition-colors",
      isMidnight ? "bg-slate-950 border-slate-800" : "bg-white border-slate-200"
    )}>
      <div className="p-5 flex items-center gap-3 shrink-0">
        {logo ? (
          <img src={logo} alt="Logo" className="h-10 w-10 object-contain rounded-lg" referrerPolicy="no-referrer" />
        ) : (
          <div className="h-10 w-10 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-black text-sm shadow-lg" aria-hidden="true">GE</div>
        )}
        <div className="flex flex-col min-w-0">
          <span className={cn("text-base font-black tracking-tight leading-tight", isMidnight ? "text-slate-100" : "text-slate-800")}>EXAMCONTROL</span>
          <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold truncate">{sessionLabel || examType} · {year}</span>
          {sessionStatus === 'publie' && <span className="text-[10px] font-bold text-emerald-600">{STATUS_LABELS[sessionStatus]}</span>}
        </div>
      </div>

      <nav className="flex-1 px-3 py-1 space-y-1 pb-8" aria-label="Navigation principale">
        <SectionLabel>Espaces de travail</SectionLabel>
        {onToggleSimpleMode && (
          <button type="button" onClick={onToggleSimpleMode} className={cn(
            "mb-2 flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
            isMidnight ? "border-slate-700 text-slate-300 hover:bg-slate-800" : "border-indigo-100 bg-indigo-50/60 text-indigo-700 hover:bg-indigo-50"
          )}>
            {simpleMode ? <Eye size={15} /> : <EyeOff size={15} />}
            {simpleMode ? 'Afficher Pilotage & Préparation' : 'Masquer Pilotage & Préparation'}
          </button>
        )}
        {!simpleMode && <Group id="overview" label="Vue d’ensemble" icon={LayoutDashboard}>
          <MenuItem id="dashboard" label="Tableau de bord" icon={LayoutDashboard} />
          <MenuItem id="aujourdhui" label="Aujourd’hui" icon={Calendar} />
          <MenuItem id="vue-directe" label="Pilotage en direct" icon={CalendarClock} />
          <MenuItem id="agenda" label="Agenda des examens" icon={CalendarClock} />
          <MenuItem id="sessions" label="Sessions d’examen" icon={Layers} />
          <MenuItem id="publication" label="Contrôle & publication" icon={ClipboardCheck} />
          <MenuItem id="historique" label="Versions & journal" icon={HistoryIcon} />
          <MenuItem id="archives-ia" label="Archives & IA" icon={Archive} />
        </Group>}
        {simpleMode && <Group id="live" label="Suivi de session" icon={Radio}>
          <MenuItem id="vue-directe" label="Vue des épreuves en direct" icon={CalendarClock} />
        </Group>}

        {!simpleMode && isAdmin && (
          <>
            <Group id="prepare" label="Préparer" icon={Settings}>
              <MenuItem id="config" label="Établissement & documents" icon={Settings} />
              <MenuItem id="epreuves" label="Épreuves et horaires" icon={Calendar} />
              <MenuItem id="import" label="Importer élèves & professeurs" icon={Box} />
              <p className="px-3 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Données de l’examen</p>
              <SubmenuItem id="data-eleves" label="Élèves" />
              <SubmenuItem id="data-profs" label="Enseignants" />
              <SubmenuItem id="data-salles" label="Salles" />
              <SubmenuItem id="data-amenagements" label="Aménagements" />
              <SubmenuItem id="data-specialties" label="Spécialités de Terminale" />
            </Group>
            <Group id="organize" label="Organiser" icon={Puzzle}>
              <MenuItem id="organization" label="Répartition dans les salles" icon={Puzzle} />
              <p className="px-3 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Surveillances</p>
              <SubmenuItem id="moteur-surveillance" label="Générer les surveillances" />
              <SubmenuItem id="planning-rooms" label="Vue par salle" />
              <SubmenuItem id="planning-profs" label="Vue par enseignant" />
              <MenuItem id="oraux" label="Oraux : stage, EAF, DNB" icon={Zap} />
            </Group>
          </>
        )}

        <Group id="documents" label="Documents" icon={Mail}>
          <MenuItem id="convoc-eleves" label="Convocations élèves" icon={Mail} />
          <MenuItem id="convoc-profs" label="Convocations surveillants & jurys" icon={Mail} />
          <MenuItem id="exam-pouches" label="Pochettes d’examen" icon={ClipboardCheck} />
          <MenuItem id="sec-affichages" label="Documents du secrétariat" icon={ShieldCheck} />
        </Group>

        <Group id="followup" label="Suivi & résultats" icon={BarChart}>
          <MenuItem id="incidents" label="Absences & incidents" icon={AlertOctagon} />
          <p className="px-3 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Résultats</p>
          <SubmenuItem id="res-import" label="Import des notes" />
          <SubmenuItem id="res-analyse" label="Analyse statistique" />
          <SubmenuItem id="res-releves" label="Relevés" />
          <SubmenuItem id="res-datavis" label="Graphiques" />
          <SubmenuItem id="res-simul" label="Simulation DNB" />
        </Group>

        <SectionLabel>Aide & compte</SectionLabel>
        <MenuItem id="guide" label="Guide pas à pas" icon={BookOpen} />
        <MenuItem id="comptes" label={isUserAdmin ? 'Comptes utilisateurs' : 'Mon compte'} icon={UserCog} />
      </nav>

      <div className={cn("p-4 border-t shrink-0", isMidnight ? "border-slate-800" : "border-slate-100")}>
        <div className="flex items-center gap-3">
          <div className={cn(
            "h-10 w-10 rounded-full border-2 shadow-sm flex items-center justify-center font-bold text-xs shrink-0",
            isMidnight ? "bg-slate-800 border-slate-700 text-slate-400" : "bg-slate-100 border-white text-slate-500"
          )} aria-hidden="true">{(currentUser || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</div>
          <div className="overflow-hidden flex-1 min-w-0">
            <p className={cn("text-sm font-semibold truncate", isMidnight ? "text-slate-100" : "text-slate-800")}>{currentUser || (isAdmin ? "Administrateur" : "Consultation")}</p>
            <p className="text-xs text-slate-400 truncate">{roleLabel || (isAdmin ? "Accès complet" : "Lecture seule")}</p>
          </div>
          {onLogout && (
            <button type="button" onClick={onLogout} title="Se déconnecter" aria-label="Se déconnecter" className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
              <LogOut size={18} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
