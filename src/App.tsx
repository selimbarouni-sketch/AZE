/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef } from 'react';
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
import { ExamPouches } from './components/sections/ExamPouches';
import { ResultsImport } from './components/sections/ResultsImport';
import { ResultsAnalysis } from './components/sections/ResultsAnalysis';
import { ResultsReleves } from './components/sections/ResultsReleves';
import { ResultsDatavis } from './components/sections/ResultsDatavis';
import { ResultsSimul } from './components/sections/ResultsSimul';
import { OralExams } from './components/sections/OralExams';

import { Dashboard } from './components/pilotage/Dashboard';
import { AdminExpert } from './components/pilotage/AdminExpert';
import { ExamCounts } from './components/pilotage/ExamCounts';
import { Sessions } from './components/pilotage/Sessions';
import { PublicationControl } from './components/pilotage/PublicationControl';
import { History } from './components/pilotage/History';
import { ImportWizard } from './components/pilotage/ImportWizard';
import { SurveillanceEngine } from './components/pilotage/SurveillanceEngine';
import { OralEngine } from './components/pilotage/OralEngine';
import { Incidents } from './components/pilotage/Incidents';
import { Today } from './components/pilotage/Today';
import { LiveExamView } from './components/pilotage/LiveExamView';
import { ExamAgenda } from './components/pilotage/ExamAgenda';
import { ExamsByLevel } from './components/pilotage/ExamsByLevel';
import { OralsHub } from './components/pilotage/OralsHub';
import { Guide } from './components/pilotage/Guide';
import { Accounts } from './components/pilotage/Accounts';
import { ArchivesIA } from './components/pilotage/ArchivesIA';
import { useAuth } from './auth/AuthGate';
import { useCloudSync } from './cloud/useCloudSync';
import { CloudSetupPanel, CloudSyncChip } from './components/layout/CloudSync';

import { DB, ExamDataset } from './types';
import { DEFAULT_LABELS, cn } from './lib/utils';
import { themeOf, themeStyle } from './lib/themes';
import { migrateDb, pickDataset, withAudit, emptyDataset, ROLE_LABELS, can } from './domain/store';
import { Save, FileInput, Menu, X, Home, CalendarDays, MapPinned, FileText, MoreHorizontal, Download } from 'lucide-react';
import { SUBFOLDERS, autoBackup, saveFile } from './lib/examFolder';
import { setSignatureSource } from './lib/signature';
import { ExamFolderBanner } from './components/pilotage/ExamFolderPanel';
import { makeSnapshot, saveSnapshot, listSnapshots, deleteSnapshot } from './lib/snapshots';

const STORAGE_KEY = 'OrgaExamCollege_State_v2'; // Changed key to force clean state if needed, or I can migrate

// Aucune donnée de démonstration : une installation neuve démarre avec une session vide.
// Les épreuves se créent à partir des modèles par examen (Épreuves et horaires).
const createEmptyDataset = (name: string): ExamDataset =>
  emptyDataset({ label: name, year: '', examType: 'MIXTE', status: 'preparation' });

const FIRST_SESSION = 'Examens blancs';

const INITIAL_DB: DB = {
  config: {
    schoolName: "",
    year: "",
    logo: "",
    nbSurv: 2,
    director: { civ: "Le chef d'établissement", name: "" },
    signature: "",
    scienceSubjects: ['SVT', 'PC', 'TECH'],
    city: "",
    examType: "Examens blancs",
    labels: DEFAULT_LABELS
  },
  rooms: [],
  teachers: [],
  datasets: {
    [FIRST_SESSION]: createEmptyDataset(FIRST_SESSION),
  },
  uiState: {
    activeDataset: FIRST_SESSION,
    locked: { teachers: false, rooms: false },
    isAdmin: true
  },
  ...createEmptyDataset(FIRST_SESSION)
};

export default function App() {
  const { user, logout, auth } = useAuth();
  // Le rôle effectif vient toujours du compte connecté, jamais des données chargées.
  const userRef = useRef(user);
  userRef.current = user;
  const withUser = (d: DB): DB => ({
    ...d,
    uiState: { ...d.uiState, currentUser: userRef.current.nom, currentRole: userRef.current.role, isAdmin: userRef.current.role !== 'consultation' },
  });
  const [migrationNotes, setMigrationNotes] = useState<string[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [db, setDb] = useState<DB>(() => {
    const loaded = loadInitialDb();
    const { db: migrated, notes } = migrateDb(loaded);
    // Bandeau et copie de sécurité seulement s'il existait des données enregistrées
    const hadSavedData = (() => { try { return !!localStorage.getItem(STORAGE_KEY); } catch { return false; } })();
    if (hadSavedData && notes.length && loaded.schemaVersion !== migrated.schemaVersion) {
      // Copie de sécurité de la version précédente avant toute écriture au nouveau format
      try { localStorage.setItem(`${STORAGE_KEY}_backup_v${loaded.schemaVersion || 1}`, JSON.stringify(loaded)); } catch { /* quota */ }
      setTimeout(() => setMigrationNotes(notes), 0);
    }
    return migrated;
  });

  function loadInitialDb(): DB {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        // Basic check to see if it's the old format
        if (!parsed.datasets) {
             console.log("Migrating old DB format...");
             const activeType = parsed.config.examType || "DNB Blanc";
             const migrated: DB = { ...INITIAL_DB, ...parsed, datasets: {} };
             migrated.datasets[activeType] = {
                 students: parsed.students || [],
                 distribution: parsed.distribution || {},
                 planning: parsed.planning || {},
                 oralPlanning: parsed.oralPlanning || {},
                 exams: parsed.exams || [],
                 corrections: parsed.corrections || { settings: {}, lots: {} },
                 locked: parsed.uiState?.locked || INITIAL_DB.datasets[FIRST_SESSION].locked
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
  }

  // Synchronisation en ligne (application Windows, site, téléphone) quand un compte en ligne est utilisé
  const sync = useCloudSync(auth, user, db, setDb);

  // Archive cloud automatique après une période de stabilité, pour éviter une écriture à chaque frappe.
  const cloudArchivePayload = JSON.stringify(db);
  const lastCloudArchiveRef = useRef('');
  useEffect(() => {
    if (auth.mode !== 'firebase' || !auth.callFunction || cloudArchivePayload.length > 4_000_000) return;
    if (lastCloudArchiveRef.current === cloudArchivePayload) return;
    const timer = window.setTimeout(() => {
      void auth.callFunction!('examensArchiverSession', {
        sessionId: dbRef.current.uiState.activeDataset || 'session',
        label: 'Sauvegarde automatique',
        snapshot: cloudArchivePayload,
        schemaVersion: 1
      }).then(() => { lastCloudArchiveRef.current = cloudArchivePayload; })
        .catch(error => console.warn('Sauvegarde cloud automatique indisponible', error));
    }, 120000);
    return () => window.clearTimeout(timer);
  }, [auth, cloudArchivePayload]);


  // Sur téléphone, l'application s'ouvre sur la journée d'examen
  const [activeSection, setActiveSectionRaw] = useState('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const setActiveSection = (id: string) => { setActiveSectionRaw(id); setMenuOpen(false); };
  // Raccourci discret du mode expert : accès réel réservé au rôle admin.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'e' && user.role === 'admin') {
        event.preventDefault();
        setActiveSectionRaw('admin-expert');
      }
      if (event.key === 'Escape' && activeSection === 'admin-expert') setActiveSectionRaw('dashboard');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user.role, activeSection]);



  // Sauvegarde automatique dans le sous-dossier historique « sauvegardes ».
  useEffect(() => {
    const timer = window.setTimeout(() => { void autoBackup(db); }, 15000);
    return () => window.clearTimeout(timer);
  }, [db]);
  const dbRef = useRef(db);
  dbRef.current = db;
  const lastAutoSnapshotRef = useRef('');
  const activeSnapshotPayload = JSON.stringify({ dataset: db.uiState.activeDataset, data: pickDataset(db) });
  useEffect(() => {
    if (lastAutoSnapshotRef.current === activeSnapshotPayload) return;
    const payload = JSON.parse(activeSnapshotPayload) as { dataset: string; data: ExamDataset };
    const timer = window.setTimeout(async () => {
      try {
        const current = dbRef.current;
        await saveSnapshot(makeSnapshot(payload.dataset, current.uiState.currentUser || 'Système', 'Sauvegarde automatique', payload.data));
        const snapshots = await listSnapshots(payload.dataset);
        const automatic = snapshots.filter(item => item.label === 'Sauvegarde automatique');
        for (const old of automatic.slice(30)) await deleteSnapshot(old.id);
        lastAutoSnapshotRef.current = activeSnapshotPayload;
      } catch (error) {
        console.warn('Sauvegarde automatique de version indisponible', error);
      }
    }, 60000);
    return () => window.clearTimeout(timer);
  }, [activeSnapshotPayload]);

  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden') void autoBackup(dbRef.current); };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  // Signature intégrée dans tous les PDF officiels, sans afficher le nom dans l'en-tête.
  useEffect(() => {
    const c = db.config;
    setSignatureSource({ image: c.signatureImage || undefined, title: 'Visa du chef d\'établissement', name: undefined, enabled: c.signAllDocs !== false && !!c.signatureImage });
  }, [db.config.signatureImage]);

  // Auto-save to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      setStorageError(null);
    } catch (e) {
      setStorageError("La sauvegarde automatique a échoué (espace du navigateur saturé). Exportez le projet (.json) immédiatement.");
    }
  }, [db]);

  const updateDb = useCallback((updater: (prev: DB) => DB) => {
    setDb(prev => {
      const updated = updater(prev);
      // Préférence d'affichage du poste : conservée même quand on charge d'autres données
      const next = withUser(updated.uiState?.simpleMode === undefined ? { ...updated, uiState: { ...updated.uiState, simpleMode: prev.uiState.simpleMode } } : updated);
      const currentActiveKey = next.uiState.activeDataset || next.config.examType || 'DNB Blanc';
      
      // Ensure dataset exists
      const datasets = { ...next.datasets };
      if (!datasets[currentActiveKey]) {
          datasets[currentActiveKey] = createEmptyDataset(currentActiveKey);
      }

      // Synchronise la session active avec la vue à plat (tous les champs de session, oraux compris)
      datasets[currentActiveKey] = pickDataset(next);

      return {
        ...next,
        datasets,
        uiState: {
            ...next.uiState,
            activeDataset: currentActiveKey
        }
      };
    });
  }, []);

  useEffect(() => {
    setDb(prev => withAudit(withUser(prev), 'Connexion', `${user.email} (${ROLE_LABELS[user.role]})`));
  }, [user.uid, user.role]);

  // Installation sur le poste (application installable) et état de la connexion
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true)
  );
  const isIosDevice = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  useEffect(() => {
    const onInstalled = () => setIsInstalled(true);
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);
  const install = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice.catch(() => null);
      if (choice?.outcome === 'accepted') setIsInstalled(true);
      setInstallPrompt(null);
      return;
    }
    if (isIosDevice) {
      alert("Pour installer EXAMCONTROL sur iPhone/iPad :\n1. Ouvrez cette page dans Safari.\n2. Touchez le bouton Partager.\n3. Choisissez « Sur l’écran d’accueil », puis Ajouter.");
      return;
    }
    alert("Pour installer EXAMCONTROL : ouvrez le menu de votre navigateur puis choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».");
  };

  const handleToggleSimpleMode = () => {
    const enteringSimpleMode = !db.uiState.simpleMode;
    updateDb(prev => ({ ...prev, uiState: { ...prev.uiState, simpleMode: enteringSimpleMode } }));
    if (enteringSimpleMode && ['dashboard', 'aujourdhui', 'agenda', 'sessions', 'publication', 'historique'].includes(activeSection)) {
      setActiveSection('vue-directe');
    }
  };

  const handleLogout = () => {
    setDb(prev => withAudit(prev, 'Déconnexion', user.email));
    setTimeout(logout, 0);
  };

  const handleGlobalSave = () => {
    const d = new Date();
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const filename = `${dateStr} - Sauvegarde Gestion des examens.json`;
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    void saveFile(blob, filename, SUBFOLDERS.sauvegardes).then(path => {
      if (path) alert(`Projet enregistré dans le dossier choisi : ${path}`);
    });
  };

  const handleLoadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || typeof parsed !== 'object' || !parsed.config || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.teachers)) {
          alert("Ce fichier n'est pas une sauvegarde valide de l'application.");
          return;
        }
        if (!confirm("Charger ce projet remplacera les données affichées. Pensez à sauvegarder le projet actuel avant. Continuer ?")) return;
        const { db: migrated, notes } = migrateDb({ ...INITIAL_DB, ...parsed, datasets: parsed.datasets || INITIAL_DB.datasets });
        updateDb(() => withAudit(migrated, 'Restauration d\'une sauvegarde', file.name));
        alert("Projet chargé avec succès !" + (notes.length ? "\n\n" + notes.join("\n") : ""));
      } catch (err) {
        alert("Erreur lors de la lecture du fichier de sauvegarde.");
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const theme = themeOf(db.config.theme);

  const renderContent = () => {
    switch (activeSection) {
      case 'dashboard': return <Dashboard db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'admin-expert': return user.role === 'admin' ? <AdminExpert db={db} go={setActiveSection} /> : <Dashboard db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'effectifs-epreuves': return user.role === 'admin' ? <ExamCounts db={db} /> : <Dashboard db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'aujourdhui': return <Today db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'vue-directe': return <LiveExamView db={db} updateDb={updateDb} syncPhase={sync.enabled ? sync.status.phase : 'local'} />;
      case 'agenda': return <ExamAgenda db={db} updateDb={updateDb} />;
      case 'sessions': return <Sessions db={db} updateDb={updateDb} />;
      case 'publication': return <PublicationControl db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'historique': return <History db={db} updateDb={updateDb} />;
      case 'archives-ia': return <ArchivesIA db={db} updateDb={updateDb} auth={auth} autoBackup={false} />;
      case 'import': return <ImportWizard db={db} updateDb={updateDb} />;
      case 'moteur-surveillance': return <SurveillanceEngine db={db} updateDb={updateDb} />;
      case 'moteur-oraux': return <OralEngine db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'incidents': return <Incidents db={db} updateDb={updateDb} />;
      case 'epreuves': return <ExamsByLevel db={db} updateDb={updateDb} />;
      case 'oraux': return <OralsHub db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'guide': return <Guide db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'comptes': return <Accounts db={db} updateDb={updateDb} />;
      case 'config': return <Configuration db={db} updateDb={updateDb} />;
      case 'apparence': return <Configuration db={db} updateDb={updateDb} focus="apparence" />;
      case 'data-eleves': return <Students db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'data-salles': return <Rooms db={db} updateDb={updateDb} />;
      case 'data-profs': return <Teachers db={db} updateDb={updateDb} />;
      case 'data-amenagements': return <SpecialArrangements db={db} updateDb={updateDb} />;
      case 'data-specialties': return <SpecialtyTLE db={db} updateDb={updateDb} />;
      case 'organization': return <Organization db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'planning-rooms': return <PlanningRooms db={db} updateDb={updateDb} />;
      case 'planning-profs': return <PlanningProfs db={db} updateDb={updateDb} />;
      case 'convoc-eleves': return <ConvocStudents db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'convoc-profs': return <ConvocTeachers db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'exam-pouches': return <ExamPouches db={db} />;
      case 'sec-orga': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-daily-recap': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-daily-rooms': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-seating-plans': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-affichages': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-matieres': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'sec-lots': return <SecretariatAffichages db={db} updateDb={updateDb} />;
      case 'res-import': return <ResultsImport db={db} updateDb={updateDb} />;
      case 'res-analyse': return <ResultsAnalysis db={db} updateDb={updateDb} />;
      case 'res-releves': return <ResultsReleves db={db} updateDb={updateDb} />;
      case 'res-datavis': return <ResultsDatavis db={db} updateDb={updateDb} />;
      case 'res-simul': return <ResultsSimul db={db} updateDb={updateDb} />;
      case 'sec-oral-config': return <OralExams db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'sec-oral-eleves': return <OralExams db={db} updateDb={updateDb} go={setActiveSection} />;
      case 'sec-oral-jurys': return <OralExams db={db} updateDb={updateDb} go={setActiveSection} />;
      default: return <Dashboard db={db} updateDb={updateDb} go={setActiveSection} />;
    }
  };

  return (
    <div
      className={cn('flex h-screen overflow-hidden font-sans app-theme', `theme-${theme.id}`, theme.dark && 'is-dark', theme.sideDark && 'side-dark')}
      style={themeStyle(db.config.theme, db.config.accent)}
    >
 {menuOpen && <div className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <div className={cn("fixed inset-y-0 left-0 z-40 transition-transform lg:static lg:translate-x-0 flex", menuOpen ? "translate-x-0" : "-translate-x-full")}>
      <Sidebar 
        sessionLabel={db.session?.label || db.uiState.activeDataset}
        sessionStatus={db.session?.status}
        currentUser={user.nom}
        roleLabel={ROLE_LABELS[user.role]}
        isUserAdmin={user.role === 'admin'}
        onLogout={handleLogout}
        activeSection={activeSection} 
        setActiveSection={setActiveSection} 
        examType={db.config.examType} 
        year={db.config.year}
        logo={db.config.logo}
        theme={theme.sideDark ? 'midnight' : 'light'}
        isAdmin={user.role !== 'consultation'}
        simpleMode={!!db.uiState.simpleMode}
        onToggleSimpleMode={handleToggleSimpleMode}
      />
      </div>

      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-white no-print">
          <button onClick={() => setMenuOpen(o => !o)} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Menu">
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <span className="font-bold text-sm truncate flex-1">{db.session?.label || db.uiState.activeDataset}</span>
          {!isInstalled && (
            <button type="button" onClick={install} className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-bold text-indigo-800" aria-label="Installer EXAMCONTROL sur le téléphone">
              <Download size={15} /> Installer
            </button>
          )}
          <CloudSyncChip sync={sync} compact />
        </div>
        {sync.enabled && <div className="hidden lg:flex justify-end px-8 pt-3 -mb-2 no-print"><CloudSyncChip sync={sync} /></div>}
        {/* Scrollable Content Container */}
        <div className="flex-1 min-h-0 p-3 sm:p-4 md:p-8 pb-24 lg:pb-8 overflow-y-auto mobile-content">
          {!online && (
            <div role="status" className="mb-4 p-3 rounded border border-slate-300 bg-white text-slate-700 text-sm no-print">
              Hors ligne : l'application fonctionne normalement et vos données restent enregistrées sur ce poste.{sync.enabled && ' Elles seront envoyées au serveur au retour de la connexion.'}
            </div>
          )}
          {storageError && (
            <div role="alert" className="mb-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold">{storageError}</div>
          )}
          {migrationNotes.length > 0 && (
            <div className="mb-4 p-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-sm no-print">
              <div className="flex justify-between gap-4">
                <strong>Vos données ont été mises à jour vers le nouveau format. Une copie de l'ancienne version est conservée dans le navigateur.</strong>
                <button onClick={() => setMigrationNotes([])} aria-label="Fermer"><X size={16} /></button>
              </div>
              <ul className="list-disc ml-5 mt-2">{migrationNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </div>
          )}
          <ExamFolderBanner />
          {renderContent()}
          
          {/* Footer actions for saving/loading projects */}
          <div className="mt-12 pt-8 border-t border-slate-200 no-print">
            <div className="mb-4 grid gap-4 xl:grid-cols-2 items-start">{user.role === 'admin' && <CloudSetupPanel />}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
              <button 
                onClick={handleGlobalSave}
                className={cn(
                  "flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold transition-all shadow-sm",
                  "bg-indigo-600 text-white hover:bg-indigo-700"
                )}
              >
                <Save size={18} />
                Sauvegarder Projet
              </button>
              
              {installPrompt && (
                <button onClick={install} className="flex items-center justify-center gap-2 py-3 px-4 bg-white border border-indigo-300 rounded-xl text-indigo-700 font-bold hover:bg-indigo-50 transition-colors">
                  Installer l'application sur ce poste
                </button>
              )}
              {can(user.role, 'modifier') && <div className="relative">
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
              </div>}
            </div>
          </div>
        </div>
        <nav className="mobile-bottom-nav lg:hidden no-print" aria-label="Navigation rapide">
          <button type="button" onClick={() => setActiveSection('dashboard')} className={cn('mobile-nav-item', activeSection === 'dashboard' && 'is-active')} aria-current={activeSection === 'dashboard' ? 'page' : undefined}>
            <Home size={20} /><span>Accueil</span>
          </button>
          <button type="button" onClick={() => setActiveSection('sessions')} className={cn('mobile-nav-item', activeSection === 'sessions' && 'is-active')} aria-current={activeSection === 'sessions' ? 'page' : undefined}>
            <CalendarDays size={20} /><span>Sessions</span>
          </button>
          <button type="button" onClick={() => setActiveSection('organization')} className={cn('mobile-nav-item', activeSection === 'organization' && 'is-active')} aria-current={activeSection === 'organization' ? 'page' : undefined}>
            <MapPinned size={20} /><span>Répartition</span>
          </button>
          <button type="button" onClick={() => setActiveSection('sec-affichages')} className={cn('mobile-nav-item', activeSection === 'sec-affichages' && 'is-active')} aria-current={activeSection === 'sec-affichages' ? 'page' : undefined}>
            <FileText size={20} /><span>Documents</span>
          </button>
          <button type="button" onClick={() => setMenuOpen(true)} className="mobile-nav-item" aria-label="Ouvrir tous les modules">
            <MoreHorizontal size={20} /><span>Plus</span>
          </button>
        </nav>
      </main>
    </div>
  );
}
