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
  scienceSubjects: string[];
  city: string;
  examType: string;
  customExamName?: string;
  splitHGEMC?: boolean;
  labels?: Label[];
  txtPochetteActions?: string;
  txtPochetteProfs?: string;
  txtPochetteEleves?: string;
  txtConvocInfo?: string;
  txtConvocProfsInfo?: string;
  theme?: 'indigo' | 'rose' | 'emerald' | 'amber' | 'slate' | 'violet';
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
}

export interface Room {
  id: number | string;
  nom: string;
  capacite: number;
  isTT: boolean;
  isAmen: boolean;
  nbSurv?: number;
  isSpecial?: boolean;
}

export interface Teacher {
  id: number | string;
  civ: string;
  nom: string;
  prenom: string;
  matiere: string;
  noHSE?: boolean;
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

export interface DB {
  config: Config;
  students: Student[];
  rooms: Room[];
  teachers: Teacher[];
  distribution: Record<string, Student[]>;
  planning: Record<string, string>;
  oralPlanning?: Record<string, { studentId: string; time: string; room: string; jury: string[] }>;
  exams: Exam[];
  uiState: {
    locked: Record<string, boolean>;
  };
  corrections: {
    settings: Record<string, SubjectCorrections>;
    lots: Record<string, Lot[]>;
  };
  classStats?: Record<string, Record<string, number>>;
}
