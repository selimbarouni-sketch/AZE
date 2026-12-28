export interface Director {
  civ: string;
  name: string;
}

export interface Label {
  id: string;
  code: string;
  name: string;
  color: string;
}

export interface Config {
  schoolName: string;
  year: string;
  logo: string;
  nbSurv: number;
  director: Director;
  signature: string;
  signatureImage?: string;
  /** Apposer la signature du chef d'établissement sur chaque document généré (vrai par défaut). */
  signAllDocs?: boolean;
  scienceSubjects: string[];
  city: string;
  examType: string;
  customExamName?: string;
  splitHGEMC?: boolean;
  labels?: Label[];
  visaLabel?: string;
  hideVisa?: boolean;
  txtPochetteActions?: string;
  txtPochetteProfs?: string;
  txtPochetteEleves?: string;
  txtPochetteOrga?: string;
  txtPochetteMatieres?: string;
  txtConvocInfo?: string;
  txtConvocProfsInfo?: string;
  txtConvocProfsFooter?: string;
  convocInfoFormat?: {
    fontSize?: number;
    fontName?: string;
    fontColor?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
  };
  convocProfsInfoFormat?: {
    fontSize?: number;
    fontName?: string;
    fontColor?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
  };
  convocProfsFooterFormat?: {
    fontSize?: number;
    fontName?: string;
    fontColor?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
  };
  /** Thème de l'interface (src/lib/themes.ts) ; les anciennes valeurs sont reprises automatiquement. */
  theme?: 'classique' | 'tricolore' | 'djerba' | 'emeraude' | 'sable' | 'nuit' | 'contraste'
    | 'azure' | 'organic' | 'nordic' | 'soft' | 'slate' | 'midnight' | 'menthe' | 'neige' | 'olive' | 'sepia';
  /** Couleur d'accent (#rrggbb) ; vide = couleur du thème. */
  accent?: string;
  headTitle?: "Le Principal" | "La Principale" | "Le Proviseur" | "La Proviseure" | "Le Chef d'Établissement" | "La Cheffe d'Établissement";
  printDate?: string;
  nbVolants?: number;
  /** Pause minimale (min) entre deux surveillances d'un même enseignant. */
  minBreakBetweenSurv?: number;
  /** Équilibrer les heures de surveillance en salle au prorata des heures d'enseignement (Teacher.teachingHours). */
  balanceByTeachingHours?: boolean;
  /** Interdire de surveiller une épreuve de sa propre discipline (règle historique). */
  ruleNoOwnSubject?: boolean;
  /** À partir de ce nombre d'élèves à aménagements (PAP, tiers-temps…) dans un niveau, ils composent en salle séparée. */
  papSeuilSalle?: number;
  /** Répartition des élèves : une seule classe par salle (hors salle séparée des aménagements). */
  classesSeparees?: boolean;
  /** Nombre minimal de surveillants par salle (règle de l'établissement). */
  minSurvParSalle?: number;
  /** Seuil d'alerte non bloquant au-delà du nombre de surveillants par salle (2 par défaut). */
  maxSurvParSalle?: number;
}

export interface Slot {
  start: string;
  end: string;
  originalIdx?: number;
  label?: string;
}

export interface Exam {
  name: string;
  date: string;
  time: string;
  timeTT: string;
  durStd: number;
  durTT: number;
  slots: {
    std: Slot[];
    tt: Slot[];
  };
  specialty?: string;
  category?: 'DNB' | 'BAC' | 'EAF' | 'BLANC' | 'Autre';
  forcedRoom?: string;
  excludeFromAutoPlanning?: boolean;
  /** Identifiant stable (attribué par la migration). */
  id?: string;
  /** Discipline de l'épreuve, utilisée par la règle « pas de surveillance dans sa propre discipline ». */
  discipline?: string;
  /**
   * Épreuve « Spécialité 1 » ou « Spécialité 2 » du bac : chaque candidat compose dans SA
   * spécialité n° 1 ou n° 2 (la discipline réelle dépend donc de l'élève).
   */
  specialtySlot?: 1 | 2;
  /**
   * Classes qui passent l'épreuve (ex. ["2A", "2B"]). Si renseigné, remplace la règle
   * automatique par niveau : seules ces classes composent. Indispensable pour les examens blancs.
   */
  classes?: string[];
  /**
   * Dictée (DNB, français) : surveillée par un professeur de français par salle qui passe l'épreuve.
   * `apres` : minutes après le début de l'épreuve (70 par défaut, soit 1h10) ; `minutes` : durée (20 par défaut).
   * La dictée se termine avant la rédaction.
   */
  dictee?: { apres?: number; minutes?: number };
}

export interface Student {
  id: string;
  nom: string;
  prenom: string;
  classe: string;
  sexe: string;
  mef?: string;
  anonymat?: string;
  tt: boolean;
  labels?: string[];
  grades: Record<string, number | null | undefined>;
  annualGrades?: Record<string, number | null | undefined>;
  tiersTemps?: boolean; // Some places use this instead/as well as tt
  specialty?: string;
  specialty1?: string;
  specialty2?: string;
  /** Choix retenus pour l'affectation aux épreuves des jours 1 et 2. */
  specialtyChoice1?: string;
  specialtyChoice2?: string;
  /** Spécialités suivies au CNED (valeurs de specialty1 / specialty2) : le candidat ne passe pas cette épreuve en salle. */
  cnedSpecialties?: string[];
  specialtyChoice?: Record<string, string>; // Maps date string or exam index to specialty name
  profRepetiteur?: string;
  /** Identifiant établissement (INE…) conservé tel quel à l'import. */
  ine?: string;
  /** Inscriptions explicites (identifiants d'épreuves). Si défini, remplace les règles automatiques. */
  epreuves?: string[];
  /** Épreuves dont le candidat est dispensé. */
  dispenses?: string[];
  /** Date de naissance (AAAA-MM-JJ). */
  dateNaissance?: string;
  /** Langue de présentation de l'oral du DNB (français par défaut). */
  oralLangue?: OralLangue;
}

export type OralLangue = 'français' | 'arabe' | 'anglais' | 'allemand' | 'espagnol';

/** Créneau hebdomadaire (0 = dimanche, 1 = lundi … 6 = samedi). */
export interface WeeklySlot { weekday: number; start: string; end: string; label?: string }

export interface Room {
  id: number | string;
  nom: string;
  capacite: number;
  isTT: boolean;
  isAmen: boolean;
  nbSurv?: number;
  isSpecial?: boolean;
  layoutCols?: number;
  accessible?: boolean;
  contraintes?: string;
  /** Niveaux autorisés dans la salle (choix de l'établissement). Vide = tous. */
  niveaux?: ('3e' | '2nde' | '1re' | 'Tle')[];
}

export interface Teacher {
  id: number | string;
  civ: string;
  nom: string;
  prenom: string;
  matiere: string;
  noHSE?: boolean;
  availability?: 'full' | 'morning' | 'afternoon';
  availabilitySlots?: { date: string; start: string; end: string }[];
  unavailabilitySlots?: { date: string; start: string; end: string; motif?: string }[];
  maxSurveillances?: number;
  /** Heures d'enseignement hebdomadaires (option d'équilibre des surveillances au prorata). */
  teachingHours?: number;
  classes?: string[];
  fonctions?: string;
  excludeFromAutoPlanning?: boolean;
  email?: string;
  /** Indisponibilités récurrentes (« lundi matin », « mercredi »…), valables pour toutes les dates. */
  weeklyUnavailability?: WeeklySlot[];
  /** Emploi du temps hebdomadaire (cours), importé des PDF Pronote : sert aux jurys d'oral de stage. */
  edt?: WeeklySlot[];
}

export interface CorrectorSetting {
  id: number | string;
  classes: string[];
  allowOwn: boolean;
  quota: number;
}

export interface SubjectCorrections {
  mode: 'auto' | 'manual_quota' | 'one_to_one' | 'manual_assisted';
  teachers: CorrectorSetting[];
  manualMap: Record<string, number | string>;
}

export interface Lot {
  id: number | string;
  name: string;
  copies: Student[];
}

export interface Jury {
  id: string;
  name: string;
  room: string;
  specialty?: string;
  teachers: string[]; // Names of teachers
  slots: { date: string; start: string; end: string; studentId?: string }[];
}

export interface OralConfig {
  type: 'DNB' | 'Français' | 'Grand Oral';
  dates: string[];
  startTime: string;
  endTime: string;
  durationPrep: number; // in minutes
  durationPassage: number; // in minutes
  breakTime?: number; // in minutes
  juries: Jury[];
}

export interface ExamDataset {
  students: Student[];
  distribution: Record<string, Student[]>;
  planning: Record<string, string>;
  oralPlanning?: Record<string, { studentId: string; time: string; room: string; jury: string[] }>;
  oralConfig?: OralConfig;
  exams: Exam[];
  corrections: {
    settings: Record<string, SubjectCorrections>;
    lots: Record<string, Lot[]>;
  };
  locked: Record<string, boolean>;
  specialtyTLE?: Record<string, string[]>;
  /** Affectations de surveillance verrouillées (clé de planning). */
  planningLocks?: Record<string, boolean>;
  /** Candidats dont la salle est verrouillée. */
  distributionLocks?: Record<string, boolean>;
  /**
   * Salle différente selon l'épreuve : identifiant d'épreuve → salle → identifiants des élèves.
   * Une épreuve présente ici a sa propre répartition (prioritaire sur la salle habituelle et la salle imposée).
   */
  distributionParEpreuve?: Record<string, Record<string, string[]>>;
  session?: SessionMeta;
  incidents?: Incident[];
  /** Oraux organisés par examen : stage, EAF (français), DNB. */
  orals?: OralsData;
}

/* ------------------------------------------------------------------ oraux par examen */

export interface OralPause {
  start: string; end: string; label?: string;
  /** Reprise avec accueil : le premier candidat après la pause est accueilli à la fin de la pause (pas de préparation pendant la pause). */
  restart?: boolean;
}

/** Candidat de l'oral de stage (liste importée, indépendante des inscriptions aux écrits). */
export interface StageCandidate { id: string; nom: string; prenom: string; classe: string; intitule: string; dateNaissance?: string }

export interface StagePassage {
  candidateId: string;
  date: string;
  start: string;
  end: string;
  room: string;
  jury: string[]; // 2 noms d'enseignants
}

export interface StageOral {
  candidates: StageCandidate[];
  dates: string[];
  startTime: string;
  endTime: string;
  /** Durée d'un passage (min), pause entre deux passages (min). */
  duration: number;
  gap: number;
  pauses: OralPause[];
  rooms: string[];
  /** Enseignants pouvant être jurés (vide = tous). */
  jurors?: string[];
  passages: StagePassage[];
}

export interface EafJury { id: string; room: string; examiner: string; dates: string[] }

export interface EafPassage { studentId: string; juryId: string; date: string; passage: string }

export interface EafOral {
  dates: string[];
  /** Heure d'accueil du premier candidat de la journée. */
  firstAccueil: string;
  endTime: string;
  /** Accueil → début de préparation (min). */
  accueilBefore: number;
  prep: number;
  passage: number;
  /** Un candidat toutes les N minutes. */
  interval: number;
  pauses: OralPause[];
  juries: EafJury[];
  passages: EafPassage[];
}

export interface DnbCreneau { start: string; end: string }

export interface DnbPassage { studentId: string; date: string; creneau: number; room: string }

export interface DnbOral {
  dates: string[];
  creneaux: DnbCreneau[];
  rooms: string[];
  groupSize: number;
  passages: DnbPassage[];
  /** Jury de chaque salle et créneau : clé `${date}|${creneau}|${salle}`. */
  juries: Record<string, string[]>;
  jurors?: string[];
}

export interface OralsData { stage?: StageOral; eaf?: EafOral; dnb?: DnbOral }

export type SessionStatus = 'brouillon' | 'preparation' | 'valide' | 'publie' | 'termine' | 'archive';

export interface SessionMeta {
  label: string;
  year: string;
  examType: 'DNB' | 'BAC' | 'EAF' | 'MIXTE';
  status: SessionStatus;
  startDate?: string;
  endDate?: string;
  /** Empreintes des convocations au moment de la publication. */
  publishedFingerprints?: { students: Record<string, string>; teachers: Record<string, string> };
  publishedAt?: string;
  publishedBy?: string;
  derogations?: { checkId: string; justification: string; by: string; at: string }[];
  documentsGeneratedAt?: Record<string, string>;
  /** Empreintes des convocations lors de leur dernière génération. */
  generatedFingerprints?: { students: Record<string, string>; teachers: Record<string, string> };
}

export interface Incident {
  id: string;
  date: string;
  type: 'absence' | 'retard' | 'incident' | 'amenagement';
  studentId?: string;
  teacherName?: string;
  examIdx?: number;
  description: string;
  createdAt: string;
  createdBy: string;
}

export type UserRole = 'admin' | 'direction' | 'secretariat' | 'consultation';

export interface AuditEntry {
  at: string;
  by: string;
  role: UserRole;
  dataset: string;
  action: string;
  details?: string;
}

export interface DB extends ExamDataset {
  config: Config;
  rooms: Room[];
  teachers: Teacher[];
  datasets: Record<string, ExamDataset>;
  uiState: {
    activeDataset: string;
    locked: Record<string, boolean>; // Global locks if needed
    isAdmin: boolean;
    currentUser?: string;
    currentRole?: UserRole;
    /** Menu réduit aux étapes principales (par défaut). */
    simpleMode?: boolean;
  };
  audit?: AuditEntry[];
  schemaVersion?: number;
}
