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
  { id: "_l12", code: "PAP", color: "#5b6b7f", name: "PAP / PPS" },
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
  // Le niveau est d'abord lu en tête du nom de classe (« 1G3 » est une 1ère, pas une 3e)
  if (/^(t\b|t[a-z]?\d|tle|term)/.test(c) || c.includes('terminale')) return 30;
  if (c.includes('premi')) return 20;
  if (c.includes('seconde') || c.includes('2nde')) return 15;
  // Niveaux écrits en toutes lettres (« Troisième A » ne doit pas être lu comme une Terminale)
  if (/troisi|^3[eè]me|^3i[eè]me/.test(c)) return 10;
  if (/quatri/.test(c)) return 8;
  if (/cinqui/.test(c)) return 6;
  if (/sixi/.test(c)) return 4;
  const lead = c.match(/^(\d)/);
  if (lead) {
    const ranks: Record<string, number> = { '3': 10, '1': 20, '2': 15, '4': 8, '5': 6, '6': 4 };
    if (ranks[lead[1]] !== undefined) return ranks[lead[1]];
  }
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

export const DEFAULT_TEACHER_INFO = `
  <p><strong>INSTRUCTIONS GÉNÉRALES POUR LES SURVEILLANTS</strong></p>
  <ul>
    <li>Se présenter au secrétariat <strong>15 minutes avant</strong> le début des épreuves.</li>
    <li>Récupérer la pochette de salle contenant les sujets, les listes d'émargement et les copies.</li>
    <li>Vérifier l'identité des candidats à l'entrée de la salle.</li>
    <li>Faire émarger les candidats et vérifier le nombre de copies à la fin.</li>
  </ul>
  <p><em>Rappel : Le port du téléphone portable est strictement interdit pour les surveillants et les candidats dans les salles d'examen.</em></p>
`;

export const DEFAULT_TEACHER_FOOTER = `
  <p>En cas d'empêchement de dernière minute, merci de contacter le secrétariat de direction au 01.02.03.04.05 dans les plus brefs délais.</p>
  <p>Nous vous remercions pour votre collaboration au bon déroulement de ces épreuves.</p>
`;

export const DEFAULT_STUDENT_INFO = `<ul>
<li>Attention : Les aménagements accordés pour cet examen ne préjugent pas de la décision finale qui sera rendue par les services du Rectorat pour l'examen officiel.</li>
<li>Présence obligatoire 15 minutes avant le début des épreuves.</li>
<li>Pièce d'identité ou carnet de correspondance obligatoire.</li>
<li>Sacs et téléphones portables éteints à déposer à l'entrée.</li>
<li>Toute tentative de fraude sera sanctionnée.</li>
<li>Le silence est exigé dès l'entrée en salle d'examen.</li>
<li>La calculatrice est autorisée sauf mention contraire sur le sujet.</li>
<li>Sortie autorisée après 1h d'épreuve et jusqu'à 30 minutes avant la fin de l'examen.</li>
</ul>`;

/**
 * A very simple HTML to jsPDF renderer that supports basic formatting.
 * Handles: <b>, <i>, <strong>, <em>, <span style="color:...">, <br>, <p>, <ul>, <ol>, <li>
 */
export function renderRichText(
  doc: any, 
  html: string, 
  x: number, 
  y: number, 
  maxWidth: number, 
  options: {
    baseFontSize?: number;
    baseFontName?: string;
    baseColor?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
  } = {}
) {
  const baseSize = options.baseFontSize || 10;
  const baseFont = options.baseFontName || "helvetica";
  const baseColor = options.baseColor || "#000000";
  const align = options.align || "left";

  let currentY = y;
  
  // Clean HTML a bit
  let cleanHtml = (html || "")
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<p[^>]*>/gi, '')
    .replace(/<\/li>/gi, '</li>\n') // Ensure newline after list items
    .replace(/<\/div>/gi, '\n')
    .replace(/<div[^>]*>/gi, '')
    .trim();

  // Split into lines by \n (from <p> and <br>)
  const lines = cleanHtml.split('\n');

  lines.forEach(line => {
    if (!line.trim() && line === '') {
      currentY += baseSize * 0.4;
      return;
    }

    // Handle list items
    let prefix = "";
    let indent = 0;
    if (line.includes('<li>')) {
      prefix = "• ";
      indent = 5;
      line = line.replace(/<li[^>]*>/gi, '').replace(/<\/li>/gi, '');
    }

    // Parsing tokens for styling
    // We'll use a regex to find tags
    line = line
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&apos;/gi, "'")
      .replace(/&egrave;/gi, "è")
      .replace(/&eacute;/gi, "é")
      .replace(/&agrave;/gi, "à")
      .replace(/&icirc;/gi, "î")
      .replace(/&ocirc;/gi, "ô")
      .replace(/&ucirc;/gi, "û")
      .replace(/&deg;/gi, "°");

    const tokens: { text: string; bold: boolean; italic: boolean; color: string }[] = [];
    let state = { bold: false, italic: false, color: baseColor };
    
    let lastIdx = 0;
    const tagRegex = /<(b|strong|i|em|span|li|\/b|\/strong|\/i|\/em|\/span|\/li)([^>]*)>/gi;
    let match;

    while ((match = tagRegex.exec(line)) !== null) {
      const textSeg = line.substring(lastIdx, match.index);
      if (textSeg) {
        tokens.push({ text: textSeg, ...state });
      }

      const tagName = match[1].toLowerCase();
      const attribs = match[2];
      const isClosing = tagName.startsWith('/');

      if (tagName === 'b' || tagName === 'strong') state.bold = !isClosing;
      if (tagName === 'i' || tagName === 'em') state.italic = !isClosing;
      if (tagName === 'span') {
        if (!isClosing) {
          const colorMatch = attribs.match(/color:\s*([^;"]+)/i);
          if (colorMatch) state.color = colorMatch[1].trim();
        } else {
          state.color = baseColor;
        }
      }
      lastIdx = tagRegex.lastIndex;
    }
    const finalSeg = line.substring(lastIdx);
    if (finalSeg) {
      tokens.push({ text: finalSeg, ...state });
    }

    // Now render these tokens with wrapping
    // This is the hard part: manual wrapping with mixed styles
    // For simplicity, we'll render line by line if there are no mixed styles,
    // or just use a simpler approach: render everything in the line with the first style it finds
    // OR just use jsPDF's splitTextToSize on the plain text and apply styles to the whole line
    // BUT the user wants rich text.
    
    // Better simple approach for PDF:
    // If a line is "rich", we render it token by token until it exceeds maxWidth
    let currentX = x + indent;
    if (prefix) {
      doc.setFont(baseFont, "normal");
      doc.setFontSize(baseSize);
      doc.setTextColor(baseColor);
      doc.text(prefix, x + 2, currentY);
    }

    // Handle alignment by calculating total width first (simplified to left align for rich text inside PDF if it's too complex)
    // We'll stick to left alignment for rich text segments for now to ensure reliability.
    
    tokens.forEach(token => {
      const style = (token.bold && token.italic) ? "bolditalic" : token.bold ? "bold" : token.italic ? "italic" : "normal";
      doc.setFont(baseFont, style);
      doc.setFontSize(baseSize);
      
      // Convert color names like "red", "blue" to hex if needed, 
      // but jsPDF setTextColor accepts strings for shared hex or names mostly.
      let color = token.color;
      if (color === 'red') color = '#ef4444';
      if (color === 'blue') color = '#3b82f6';
      if (color === 'green') color = '#22c55e';
      if (color === 'black') color = '#000000';
      
      try {
        if (color.startsWith('#')) doc.setTextColor(color);
        else doc.setTextColor(0);
      } catch(e) { doc.setTextColor(0); }

      // Manual wrapping for tokens
      const words = token.text.split(' ');
      words.forEach((word, wordIdx) => {
        const spacing = wordIdx === words.length - 1 ? "" : " ";
        const wordWidth = doc.getTextWidth(word + spacing);
        
        if (currentX + wordWidth > x + maxWidth) {
          currentY += baseSize * 0.5;
          currentX = x + indent;
        }
        
        doc.text(word + spacing, currentX, currentY);
        currentX += wordWidth;
      });
    });

    currentY += baseSize * 0.6; // Line spacing
  });

  return currentY;
}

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
