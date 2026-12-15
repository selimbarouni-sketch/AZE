/**
 * Vue normalisée d'une session pour les moteurs et les contrôles.
 * Indépendante de l'interface : construite à partir de la base historique (DB).
 */
import { Config, DB, Exam, ExamDataset, OralConfig, OralsData, Room, SessionMeta, Student, Teacher } from '../types';

export interface DatasetView {
  name: string;
  students: Student[];
  exams: Exam[];
  distribution: Record<string, Student[]>;
  /** Répartitions propres à certaines épreuves (épreuve → salle → identifiants). */
  distributionParEpreuve?: Record<string, Record<string, string[]>>;
  planning: Record<string, string>;
  planningLocks: Record<string, boolean>;
  oralConfig?: OralConfig;
  session?: SessionMeta;
  orals?: OralsData;
}

export interface PlanningContext extends DatasetView {
  rooms: Room[];
  teachers: Teacher[];
  config: Config;
  /** Autres sessions : leurs surveillances et oraux rendent les enseignants indisponibles. */
  others: DatasetView[];
}

export const teacherName = (t: Teacher) => `${t.nom} ${t.prenom}`.trim();

export function datasetView(name: string, d: Partial<ExamDataset>): DatasetView {
  return {
    name,
    students: d.students || [],
    exams: d.exams || [],
    distribution: d.distribution || {},
    distributionParEpreuve: d.distributionParEpreuve || {},
    planning: d.planning || {},
    planningLocks: d.planningLocks || {},
    oralConfig: d.oralConfig,
    session: d.session,
    orals: d.orals,
  };
}

export function contextFromDb(db: DB): PlanningContext {
  const active = db.uiState?.activeDataset || db.config.examType;
  const current = datasetView(active, db);
  const others = Object.entries(db.datasets || {})
    .filter(([name]) => name !== active)
    .map(([name, d]) => datasetView(name, d));
  return { ...current, rooms: db.rooms || [], teachers: db.teachers || [], config: db.config, others };
}
