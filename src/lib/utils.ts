import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { Label, Student } from "../types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_LABELS: Label[] = [
  { id: "_l1", code: "TTEMPS", color: "#8e44ad", name: "Tiers-Temps" },
  { id: "_l2", code: "DNBPRO", color: "#88f10f", name: "DNB Pro" },
  { id: "_l3", code: "SEGPA", color: "#0f31f1", name: "SEGPA" },
  { id: "_l4", code: "ULIS", color: "#e6f10f", name: "ULIS" },
  { id: "_l5", code: "ORDI", color: "#e67e22", name: "Ordinateur" },
  { id: "_l6", code: "LECT", color: "#27ae60", name: "Assistant Lecteur" },
  { id: "_l7", code: "AESH", color: "#c0392b", name: "Présence AESH" },
  { id: "_l8", code: "DICT", color: "#f1c40f", name: "Dictée Aménagée" },
  { id: "_l9", code: "SCRIPT", color: "#16a085", name: "Scripteur" },
  { id: "_l10", code: "SORT", color: "#95a5a6", name: "Sortie 1ère Heure" },
  { id: "_l11", code: "TPSDECOMP", color: "#2c3e50", name: "Temps Décompté" },
];

export function cleanNumber(val: any): number | null {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "number") return val;
  let vStr = val.toString().replace(",", ".").trim();
  let num = parseFloat(vStr);
  return isNaN(num) ? null : num;
}

export function addMinutes(time: string, mins: number): string {
  if (!time) return "??:??";
  const [h, m] = time.split(":").map(Number);
  const date = new Date();
  date.setHours(h, m + mins);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function timeToMin(tStr: string): number {
  if (!tStr) return 0;
  const [h, m] = tStr.split(":").map(Number);
  return h * 60 + m;
}

export const toMin = timeToMin;

export function getMinutesDiff(start: string, end: string): number {
  return timeToMin(end) - timeToMin(start);
}

export function getNoteHGEMC(student: Student, splitHGEMC: boolean = false): number | null {
  if (!student.grades) return null;
  const g = student.grades;

  if (splitHGEMC) {
    const hg = cleanNumber(g.hg);
    const emc = cleanNumber(g.emc);
    if (hg === null && emc === null) return null;
    return ((hg || 0) * 1.5 + (emc || 0) * 0.5) / 2;
  }
  return cleanNumber(g.hg);
}

export function getLevelRank(classe: string): number {
  const c = (classe || "").toLowerCase().trim();
  if (c.includes('3')) return 10; // 3ème
  if (c.includes('1')) return 20; // 1ère
  if (c.startsWith('t') || c.includes('term') || c.includes('tle')) return 30; // Terminale
  if (c.includes('2')) return 15; // 2nde
  if (c.includes('4')) return 8;  // 4ème
  if (c.includes('5')) return 6;  // 5ème
  if (c.includes('6')) return 4;  // 6ème
  return 100; // Autre
}

export function getComputedSlots(exam: any, type: 'std' | 'tt', durationOverride?: number): any[] {
  if (exam.slots && exam.slots[type] && exam.slots[type].length > 0) {
    return exam.slots[type].map((s: any, i: number) => ({ ...s, originalIdx: i }));
  }
  const startTime = (type === 'tt' && exam.timeTT) ? exam.timeTT : exam.time;
  const duration = durationOverride !== undefined ? durationOverride : (type === 'tt' ? exam.durTT : exam.durStd);
  const startMin = timeToMin(startTime);
  const endMin = startMin + parseInt(duration as any);
  const endH = Math.floor(endMin / 60) % 24;
  const endM = endMin % 60;
  const endTime = `${endH.toString().padStart(2, '0')}:${endM.toString().padStart(2, '0')}`;
  return [{ start: startTime, end: endTime, originalIdx: 0 }];
}

export const DEFAULT_TEACHER_INFO = `Les surveillants sont priés de se présenter au secrétariat 15 minutes avant le début des épreuves pour récupérer les pochettes de salle et les listes d'émargement.

NOTE : Votre présence est obligatoire pendant les jours 07-08/05 même si vous n'êtes pas convoqués en surveillance.`;

export const DEFAULT_STUDENT_INFO = `- Attention : Les aménagements accordés pour cet examen ne préjugent pas de la décision finale qui sera rendue par les services du Rectorat pour l'examen officiel.
- Présence obligatoire 15 minutes avant le début des épreuves.
- Pièce d'identité ou carnet de correspondance obligatoire.
- Sacs et téléphones portables éteints à déposer à l'entrée.
- Toute tentative de fraude sera sanctionnée.
- Le silence est exigé dès l'entrée en salle d'examen.
- La calculatrice est autorisée sauf mention contraire sur le sujet.
- Sortie autorisée après 1h d'épreuve et jusqu'à 30 minutes avant la fin de l'examen.`;

/**
 * Shuffles an array deterministically based on a seed.
 * Useful for changing room plans every session.
 */
export function shuffleArray<T>(array: T[], seed: string): T[] {
    const shuffled = [...array];
    const seedNum = seed.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    
    // Simple LCG-like pseudo-random generator
    let currentSeed = seedNum;
    const random = () => {
        currentSeed = (currentSeed * 1103515245 + 12345) % 2147483648;
        return currentSeed / 2147483648;
    };

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}
