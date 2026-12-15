/**
 * Sessions d'examen, migration des données existantes, rôles et journal.
 */
import { AuditEntry, DB, ExamDataset, SessionMeta, SessionStatus, UserRole } from '../types';
import { getLevelRank } from '../lib/utils';
import { normalizeVolantKeys } from './planningKeys';

export const SCHEMA_VERSION = 5;

/** Champs propres à une session (le reste de la base est partagé : salles, enseignants, paramètres). */
export const DATASET_FIELDS = [
  'students', 'distribution', 'planning', 'oralPlanning', 'oralConfig', 'exams', 'corrections', 'locked',
  'specialtyTLE', 'planningLocks', 'distributionLocks', 'session', 'incidents', 'orals', 'distributionParEpreuve',
] as const;

export function pickDataset(db: DB | ExamDataset): ExamDataset {
  const out: any = {};
  DATASET_FIELDS.forEach(f => { if ((db as any)[f] !== undefined) out[f] = (db as any)[f]; });
  return out as ExamDataset;
}

export function emptyDataset(meta: SessionMeta): ExamDataset {
  return {
    students: [], distribution: {}, planning: {}, oralPlanning: {}, exams: [],
    corrections: { settings: {}, lots: {} },
    locked: { students: false, rooms: false, teachers: false, distrib: false, grades: false, simul: false },
    planningLocks: {}, distributionLocks: {}, session: meta, incidents: [],
  };
}

/** Change de session active sans mélanger les données : la session courante est sauvegardée d'abord. */
export function switchDataset(db: DB, key: string): DB {
  const current = db.uiState.activeDataset;
  if (key === current || !db.datasets[key]) return db;
  const datasets = { ...db.datasets, [current]: pickDataset(db) };
  const target = datasets[key];
  const cleared: any = {};
  DATASET_FIELDS.forEach(f => { cleared[f] = undefined; });
  return {
    ...db, ...cleared, ...emptyDataset(target.session || defaultMeta(key, db.config.year)), ...target,
    datasets,
    uiState: { ...db.uiState, activeDataset: key },
  };
}

export function defaultMeta(name: string, year: string, d?: Partial<ExamDataset>): SessionMeta {
  const n = name.toUpperCase();
  const examType: SessionMeta['examType'] = n.includes('DNB') && !n.includes('BAC') ? 'DNB' : n.includes('BAC') && !n.includes('DNB') ? 'BAC' : n.includes('EAF') && !n.includes('BAC') ? 'EAF' : 'MIXTE';
  const dates = (d?.exams || []).map(e => e.date).filter(Boolean).sort();
  return {
    label: name, year: year || '', examType,
    status: 'preparation',
    startDate: dates[0], endDate: dates[dates.length - 1],
  };
}

let idSeq = 0;
export const newExamId = () => `ex_${Date.now().toString(36)}_${(++idSeq).toString(36)}`;

/**
 * Migration non destructive des sauvegardes existantes vers le schéma 2.
 * Toutes les données sont conservées ; seules des informations manquantes sont ajoutées.
 */
export function migrateDb(input: DB): { db: DB; notes: string[] } {
  const notes: string[] = [];
  if ((input.schemaVersion || 1) >= SCHEMA_VERSION) return { db: input, notes };
  if ((input.schemaVersion || 1) === 4) return { db: toV5(input, notes), notes };
  if ((input.schemaVersion || 1) === 3) return { db: toV5(toV4(input, notes), notes), notes };
  if ((input.schemaVersion || 1) === 2) return { db: toV5(toV4(toV3(input), notes), notes), notes };
  let db: DB = { ...input, datasets: { ...(input.datasets || {}) } };

  const fixDataset = (name: string, d: ExamDataset): ExamDataset => {
    const exams = (d.exams || []).map(e => (e.id ? e : { ...e, id: newExamId() }));
    const { planning, fixed } = normalizeVolantKeys(d.planning || {});
    if (fixed) notes.push(`${name} : ${fixed} affectation(s) de volants rendues visibles (clés corrigées).`);
    return {
      ...d, exams, planning,
      planningLocks: d.planningLocks || {},
      distributionLocks: d.distributionLocks || {},
      incidents: d.incidents || [],
      session: d.session || defaultMeta(name, db.config?.year, d),
    };
  };

  const active = db.uiState?.activeDataset || db.config?.examType || 'DNB Blanc';
  const flat = fixDataset(active, pickDataset(db));
  db = { ...db, ...flat };
  Object.entries(db.datasets).forEach(([name, d]) => {
    db.datasets[name] = name === active ? flat : fixDataset(name, d);
  });
  db.datasets[active] = flat;

  // Exclusions codées en dur dans l'ancien auto-planning → réglage par enseignant, modifiable
  db.teachers = (db.teachers || []).map(t => {
    const n = `${t.nom} ${t.prenom}`.toUpperCase();
    if ((n.includes('ADDAD') || n.includes('HAJ YEDDER')) && t.excludeFromAutoPlanning === undefined) {
      notes.push(`${t.nom} ${t.prenom} : exclusion de l'auto-planning conservée (désormais réglable dans Équipe).`);
      return { ...t, excludeFromAutoPlanning: true };
    }
    return t;
  });

  db.config = { ...db.config, nbVolants: db.config.nbVolants ?? 2, ruleNoOwnSubject: db.config.ruleNoOwnSubject ?? true, minBreakBetweenSurv: db.config.minBreakBetweenSurv ?? 0 };
  db.audit = db.audit || [];
  db.uiState = { ...db.uiState, activeDataset: active, currentRole: db.uiState?.currentRole || 'admin', currentUser: db.uiState?.currentUser || 'Administrateur' };
  db.schemaVersion = 2;
  if (notes.length === 0) notes.push('Données mises à jour vers le nouveau format (aucune perte).');
  return { db: toV5(toV4(toV3(db), notes), notes), notes };
}

/** Données de l'ancien « jeu de test » (fictives) : reconnues à leurs identifiants réservés. */
const DEMO_SESSION_KEYS = ['Examens blancs – janvier 2027', 'Rattrapage DNB – janvier 2027'];
const isDemoId = (id: unknown, prefix: string) => typeof id === 'string' && id.startsWith(prefix);

export interface TestDataReport {
  /** Sessions entièrement composées de données de test. */
  sessions: string[];
  /** Élèves de test mêlés à des sessions réelles (nombre par session). */
  students: Record<string, number>;
  teachers: number;
  rooms: number;
  total: number;
}

const isDemoStudent = (s: { id: unknown }) => isDemoId(s.id, 'demo-');

/** Repère les données de l'ancien jeu de test (identifiants réservés « demo-… », sessions du jeu de test). */
export function findTestData(db: DB): TestDataReport {
  const datasets = { ...(db.datasets || {}), ...(db.uiState?.activeDataset ? { [db.uiState.activeDataset]: pickDataset(db) } : {}) };
  const sessions: string[] = [];
  const students: Record<string, number> = {};
  Object.entries(datasets).forEach(([k, d]) => {
    const list = d.students || [];
    const demo = list.filter(isDemoStudent).length;
    if ((list.length > 0 && demo === list.length) || (DEMO_SESSION_KEYS.includes(k) && demo > 0)) sessions.push(k);
    else if (demo) students[k] = demo;
  });
  const teachers = (db.teachers || []).filter(t => isDemoId(t.id, 'demo-p-')).length;
  const rooms = (db.rooms || []).filter(r => isDemoId(r.id, 'demo-r-')).length;
  return { sessions, students, teachers, rooms, total: sessions.length + Object.values(students).reduce((a, n) => a + n, 0) + teachers + rooms };
}

/** Retire un élève de test de toutes les structures d'une session (liste, répartition, oraux). */
function stripDemoStudents(d: ExamDataset): ExamDataset {
  const keep = (id: string) => !isDemoId(id, 'demo-');
  const distribution = Object.fromEntries(Object.entries(d.distribution || {}).map(([r, l]) => [r, (l || []).filter(s => keep(s.id))]));
  const orals = d.orals ? {
    ...d.orals,
    eaf: d.orals.eaf ? { ...d.orals.eaf, passages: d.orals.eaf.passages.filter(p => keep(p.studentId)) } : undefined,
    dnb: d.orals.dnb ? { ...d.orals.dnb, passages: d.orals.dnb.passages.filter(p => keep(p.studentId)) } : undefined,
  } : d.orals;
  return { ...d, students: (d.students || []).filter(s => keep(s.id)), distribution, orals };
}

/**
 * Supprime les données de test : sessions de test, élèves de test mêlés aux vraies sessions,
 * enseignants et salles de test. Les vraies données ne sont jamais touchées.
 */
export function removeTestData(input: DB): { db: DB; report: TestDataReport } {
  const report = findTestData(input);
  if (!report.total) return { db: input, report };
  const active = input.uiState.activeDataset;
  const datasets: Record<string, ExamDataset> = { ...input.datasets, [active]: pickDataset(input) };
  report.sessions.forEach(k => { delete datasets[k]; });
  Object.keys(report.students).forEach(k => { datasets[k] = stripDemoStudents(datasets[k]); });
  let db: DB = {
    ...input, datasets,
    teachers: (input.teachers || []).filter(t => !isDemoId(t.id, 'demo-p-')),
    rooms: (input.rooms || []).filter(r => !isDemoId(r.id, 'demo-r-')),
    config: /JEU DE TEST/i.test(input.config?.schoolName || '') ? { ...input.config, schoolName: '' } : input.config,
  };
  const cleared: any = {};
  DATASET_FIELDS.forEach(f => { cleared[f] = undefined; });
  let key = datasets[active] ? active : Object.keys(datasets)[0];
  if (!key) {
    key = 'Session 1';
    datasets[key] = emptyDataset({ label: key, year: db.config?.year || '', examType: 'MIXTE', status: 'preparation' });
  }
  db = { ...db, ...cleared, ...emptyDataset(datasets[key].session || defaultMeta(key, db.config?.year)), ...datasets[key], datasets, uiState: { ...db.uiState, activeDataset: key } };
  return { db, report };
}

/**
 * Repartir de zéro : supprime toutes les sessions, élèves, enseignants et salles.
 * Les paramètres de l'établissement (nom, logo, signature, textes) et les comptes sont conservés.
 */
export function resetAllData(input: DB): DB {
  const key = 'Session 1';
  const ds = emptyDataset({ label: key, year: input.config?.year || '', examType: 'MIXTE', status: 'preparation' });
  const cleared: any = {};
  DATASET_FIELDS.forEach(f => { cleared[f] = undefined; });
  return { ...input, ...cleared, ...ds, teachers: [], rooms: [], datasets: { [key]: ds }, uiState: { ...input.uiState, activeDataset: key } };
}

/**
 * Schéma 5 : oraux par examen (stage, EAF, DNB) et retrait des données de l'ancien jeu de test.
 * Seules les données fictives du jeu de test sont retirées (identifiants « demo-… ») ;
 * une copie de la version précédente est conservée par l'application avant la mise à jour.
 */
function toV5(input: DB, notes: string[]): DB {
  if (!input.uiState?.activeDataset) return { ...input, schemaVersion: 5 };
  const { db, report } = removeTestData(input);
  if (report.total) {
    const nStud = Object.values(report.students).reduce((a, n) => a + n, 0);
    notes.push(`Données fictives de l'ancien jeu de test retirées (${[report.sessions.length && `${report.sessions.length} session(s)`, nStud && `${nStud} élève(s)`, report.teachers && `${report.teachers} enseignant(s)`, report.rooms && `${report.rooms} salle(s)`].filter(Boolean).join(', ')}).`);
  }
  return { ...db, schemaVersion: 5 };
}

/**
 * Suppression définitive d'une session et de toutes ses données (élèves, épreuves, répartition,
 * surveillances, oraux, incidents). Salles et enseignants, communs à toutes les sessions, sont conservés.
 * Si la session supprimée est la session active, une autre session est ouverte (ou une session vide créée).
 */
export function deleteDataset(db: DB, key: string): DB {
  const active = db.uiState.activeDataset;
  const datasets = { ...db.datasets, [active]: pickDataset(db) };
  if (!datasets[key]) return db;
  delete datasets[key];
  if (key !== active) return { ...db, datasets };
  const cleared: any = {};
  DATASET_FIELDS.forEach(f => { cleared[f] = undefined; });
  let nextKey = Object.keys(datasets)[0];
  if (!nextKey) {
    nextKey = 'Nouvelle session';
    datasets[nextKey] = emptyDataset({ label: nextKey, year: db.config.year || '', examType: 'MIXTE', status: 'preparation' });
  }
  const target = datasets[nextKey];
  return {
    ...db, ...cleared, ...emptyDataset(target.session || defaultMeta(nextKey, db.config.year)), ...target,
    datasets,
    uiState: { ...db.uiState, activeDataset: nextKey },
  };
}

/** Schéma 4 : deux surveillants par salle au minimum, seuil de salle séparée pour les aménagements. */
function toV4(input: DB, notes: string[]): DB {
  const c = input.config || ({} as DB['config']);
  if ((c.nbSurv || 1) < 2) notes.push('Règle de l\'établissement appliquée : 2 surveillants par salle (au lieu de ' + (c.nbSurv || 1) + ').');
  const rooms = (input.rooms || []).map(r => (r.nbSurv !== undefined && r.nbSurv < 2 && !r.isSpecial ? { ...r, nbSurv: 2 } : r));
  return {
    ...input, rooms,
    config: { ...c, nbSurv: Math.max(2, c.nbSurv || 1), minSurvParSalle: c.minSurvParSalle ?? 2, papSeuilSalle: c.papSeuilSalle ?? 4 },
    schemaVersion: 4,
  };
}

/** Schéma 3 : plus de statut « brouillon » par défaut, les sessions démarrent « en préparation ». */
function toV3(input: DB): DB {
  const fix = (d: ExamDataset): ExamDataset => (d.session?.status === 'brouillon' ? { ...d, session: { ...d.session, status: 'preparation' } } : d);
  const datasets = Object.fromEntries(Object.entries(input.datasets || {}).map(([k, d]) => [k, fix(d)]));
  return { ...fix(input as DB & ExamDataset) as DB, datasets, schemaVersion: 3 };
}

export const STATUS_LABELS: Record<SessionStatus, string> = {
  brouillon: 'Brouillon', preparation: 'En préparation', valide: 'Validé', publie: 'Publié', termine: 'Terminé', archive: 'Archivé',
};

const TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  brouillon: ['preparation'],
  preparation: ['valide'],
  valide: ['preparation', 'publie'],
  publie: ['preparation', 'termine'],
  termine: ['archive', 'publie'],
  archive: ['termine'],
};

export const canTransition = (from: SessionStatus, to: SessionStatus) => TRANSITIONS[from].includes(to);
export const nextStatuses = (from: SessionStatus) => TRANSITIONS[from];

/** Une session publiée ou au-delà ne doit plus être modifiée sans confirmation explicite. */
export const isFrozen = (s?: SessionMeta) => !!s && ['publie', 'termine', 'archive'].includes(s.status);
export const isReadOnly = (s?: SessionMeta) => s?.status === 'archive';

export type Action = 'consulter' | 'modifier' | 'generer' | 'publier' | 'deroger' | 'parametres';

const PERMISSIONS: Record<UserRole, Action[]> = {
  admin: ['consulter', 'modifier', 'generer', 'publier', 'deroger', 'parametres'],
  direction: ['consulter', 'modifier', 'generer', 'publier', 'deroger'],
  secretariat: ['consulter', 'modifier', 'generer'],
  consultation: ['consulter'],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur', direction: 'Direction', secretariat: 'Secrétariat', consultation: 'Consultation',
};

export const can = (role: UserRole | undefined, action: Action) => PERMISSIONS[role || 'consultation'].includes(action);

export function withAudit(db: DB, action: string, details?: string): DB {
  const entry: AuditEntry = {
    at: new Date().toISOString(),
    by: db.uiState.currentUser || 'Inconnu',
    role: db.uiState.currentRole || 'admin',
    dataset: db.uiState.activeDataset,
    action, details,
  };
  return { ...db, audit: [entry, ...(db.audit || [])].slice(0, 3000) };
}

/** Statistiques d'une session pour le tableau de bord. */
export function levelsOf(d: ExamDataset) {
  const levels = new Map<number, number>();
  d.students.forEach(s => levels.set(getLevelRank(s.classe), (levels.get(getLevelRank(s.classe)) || 0) + 1));
  return levels;
}
