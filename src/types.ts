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
  theme?: 'azure' | 'organic' | 'nordic' | 'soft' | 'slate' | 'midnight' | 'menthe' | 'neige' | 'olive' | 'sepia';
  headTitle?: "Le Principal" | "La Principale" | "Le Proviseur" | "La Proviseure" | "Le Chef d'Établissement" | "La Cheffe d'Établissement";
  printDate?: string;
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
  category?: 'DNB' | 'BAC' | 'EAF' | 'Autre';
  forcedRoom?: string;
  excludeFromAutoPlanning?: boolean;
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
  specialtyChoice?: Record<string, string>; // Maps date string or exam index to specialty name
  profRepetiteur?: string;
}

export interface Room {
  id: number | string;
  nom: string;
  capacite: number;
  isTT: boolean;
  isAmen: boolean;
  nbSurv?: number;
  isSpecial?: boolean;
  layoutCols?: number;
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
  };
}
