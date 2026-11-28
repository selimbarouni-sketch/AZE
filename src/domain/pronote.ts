/**
 * Lecture des emplois du temps exportés de Pronote en PDF (une page par enseignant).
 *
 * Le format exact des PDF varie selon la version et les options d'impression. Deux lectures
 * sont tentées, sur le contenu déjà extrait du PDF (textes positionnés et rectangles remplis) :
 *  1. « Grille » : les jours (Lundi … Samedi) en colonnes, les heures (8h00, 9h00…) en lignes ;
 *     chaque cours est un rectangle coloré → jour selon la colonne, horaires selon la position
 *     verticale (interpolée entre les repères horaires). À défaut de rectangles, les textes d'un
 *     même cours sont regroupés et arrondis au quart d'heure.
 *  2. « Liste » : lignes contenant un jour et une plage « 08h00 - 09h00 » (export en liste).
 * Le résultat est toujours présenté pour vérification et modification avant d'être enregistré.
 */
import { WeeklySlot } from '../types';
import { fmtHHMM } from './enrollment';

export interface PdfTextItem { str: string; x: number; y: number; w: number; h: number }
/** Rectangle rempli (coordonnées depuis le haut de la page). */
export interface PdfRect { x: number; y: number; w: number; h: number; white?: boolean }
export interface PdfPage { page: number; width: number; height: number; items: PdfTextItem[]; rects: PdfRect[] }

export interface ParsedEdt {
  page: number;
  teacher?: string;
  slots: WeeklySlot[];
  method: 'grille' | 'liste' | 'aucune';
  warnings: string[];
}

const DAYS: [RegExp, number][] = [
  [/^lun(di|\.)?\b/i, 1], [/^mar(di|\.)?\b/i, 2], [/^mer(credi|\.)?\b/i, 3], [/^jeu(di|\.)?\b/i, 4],
  [/^ven(dredi|\.)?\b/i, 5], [/^sam(edi|\.)?\b/i, 6],
];
const dayOf = (s: string) => DAYS.find(([re]) => re.test(s.trim()))?.[1];
const HOUR = /^(\d{1,2})\s*[h:]\s*(\d{2})?$/i;
const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Fusionne les créneaux qui se chevauchent ou se touchent, par jour. */
export function mergeSlots(slots: WeeklySlot[]): WeeklySlot[] {
  const out: WeeklySlot[] = [];
  [...slots].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)).forEach(s => {
    const last = out[out.length - 1];
    if (last && last.weekday === s.weekday && s.start <= last.end) {
      if (s.end > last.end) last.end = s.end;
      if (s.label && last.label && !last.label.includes(s.label)) last.label = `${last.label} / ${s.label}`;
    } else out.push({ ...s });
  });
  return out;
}

const snap = (m: number, step: number, mode: 'down' | 'up' | 'near') =>
  (mode === 'down' ? Math.floor(m / step) : mode === 'up' ? Math.ceil(m / step) : Math.round(m / step)) * step;

/** Repérage de l'enseignant : nom (et prénom) de la liste trouvés dans le texte de la page. */
export function guessTeacher(text: string, names: { nom: string; prenom: string; full: string }[]): string | undefined {
  const t = ` ${norm(text)} `;
  let best: { full: string; score: number } | undefined;
  names.forEach(n => {
    const nom = norm(n.nom);
    if (!nom || !t.includes(` ${nom} `)) return;
    const score = nom.length + (n.prenom && t.includes(` ${norm(n.prenom)} `) ? 50 : 0);
    if (!best || score > best.score) best = { full: n.full, score };
  });
  return best?.full;
}

function parseGrid(p: PdfPage): { slots: WeeklySlot[]; warnings: string[] } | null {
  const warnings: string[] = [];
  // 1. En-têtes de jours, alignés horizontalement
  const heads = p.items.map(i => ({ i, d: dayOf(i.str) })).filter(x => x.d !== undefined) as { i: PdfTextItem; d: number }[];
  if (heads.length < 2) return null;
  const rows = new Map<number, typeof heads>();
  heads.forEach(h => {
    const k = [...rows.keys()].find(y => Math.abs(y - h.i.y) < 4) ?? h.i.y;
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k)!.push(h);
  });
  const headerRow = [...rows.values()].sort((a, b) => new Set(b.map(x => x.d)).size - new Set(a.map(x => x.d)).size)[0];
  const cols = [...new Map(headerRow.map(h => [h.d, h])).values()].map(h => ({ d: h.d, cx: h.i.x + h.i.w / 2, y: h.i.y })).sort((a, b) => a.cx - b.cx);
  if (cols.length < 2) return null;
  const spacing = (cols[cols.length - 1].cx - cols[0].cx) / (cols.length - 1);
  const bounds = cols.map((c, k) => ({
    d: c.d,
    left: k === 0 ? c.cx - spacing / 2 : (cols[k - 1].cx + c.cx) / 2,
    right: k === cols.length - 1 ? c.cx + spacing / 2 : (c.cx + cols[k + 1].cx) / 2,
  }));
  const headerY = Math.max(...cols.map(c => c.y));
  const gridLeft = bounds[0].left;
  // 2. Repères horaires à gauche de la grille.
  //    Dans Pronote, chaque trait horizontal de la grille porte souvent DEUX heures : la fin du cours
  //    précédent juste au-dessus (« 8h55 ») et le début du suivant juste en dessous (« 9h00 ») ; les
  //    rangées ont toutes la même hauteur quelle que soit leur durée (grille non proportionnelle).
  const labels = p.items
    .filter(i => i.x + i.w <= gridLeft + 2 && i.y > headerY && HOUR.test(i.str.trim()))
    .map(i => { const m = i.str.trim().match(HOUR)!; return { y: i.y, h: i.h || 8, min: Number(m[1]) * 60 + Number(m[2] || 0) }; })
    .sort((a, b) => a.y - b.y);
  if (labels.length < 2) { warnings.push('Repères horaires introuvables à gauche de la grille.'); return null; }
  interface Anchor { y: number; lo: number; hi: number; start: number; end: number }
  const anchors: Anchor[] = [];
  for (let k = 0; k < labels.length; k++) {
    const a = labels[k], b = labels[k + 1];
    if (b && b.y - a.y < 1.6 * a.h) {
      anchors.push({ y: (a.y + b.y - b.h) / 2, lo: a.y - 1, hi: b.y - b.h + 2.5, end: a.min, start: b.min });
      k++;
    } else {
      anchors.push({ y: a.y - a.h / 2, lo: a.y - a.h - 1.5, hi: a.y + 4, end: a.min, start: a.min });
    }
  }
  // Repères croissants pour l'interpolation (une heure isolée hors séquence est ignorée)
  const mono = anchors.filter((x, k, arr) => !arr.slice(0, k).some(y => y.start >= x.start) && !arr.slice(k + 1).some(y => y.end <= x.end));
  const ref = mono.length >= 2 ? mono : anchors;
  const slope = (ref[ref.length - 1].end - ref[0].start) / Math.max(1, ref[ref.length - 1].y - ref[0].y);
  const interp = (y: number) => {
    const k = ref.findIndex(m => m.y > y);
    if (k === 0) return ref[0].start - (ref[0].y - y) * slope;
    if (k < 0) return ref[ref.length - 1].end + (y - ref[ref.length - 1].y) * slope;
    const a = ref[k - 1], b = ref[k];
    return a.start + (y - a.y) * (b.end - a.start) / Math.max(1, b.y - a.y);
  };
  /** Heure d'un trait : début de cours (heure sous le trait) ou fin de cours (heure au-dessus). */
  const timeAt = (y: number, role: 'start' | 'end') => {
    const near = anchors.filter(x => y >= x.lo && y <= x.hi).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    return near ? near[role] : interp(y);
  };
  const toMin = interp;
  const colOf = (cx: number) => bounds.find(b => cx >= b.left && cx < b.right);
  const gridTop = Math.min(...anchors.map(x => x.lo)) - 2;
  const slots: WeeklySlot[] = [];

  // 3 a. Rectangles remplis = cours (les demi-cases « Q1 / Q2 » d'une semaine sur deux comptent aussi)
  const cells = p.rects.filter(r => !r.white && r.y >= gridTop - 1 && r.w > spacing * 0.3 && r.w < spacing * 1.2 && r.h > 3);
  cells.forEach(r => {
    const c = colOf(r.x + r.w / 2);
    if (!c) return;
    const start = snap(timeAt(r.y, 'start'), 5, 'near'), end = snap(timeAt(r.y + r.h, 'end'), 5, 'near');
    if (end - start < 15 || end - start > 6 * 60) return;
    const label = p.items.filter(i => i.x >= r.x - 1 && i.x <= r.x + r.w && i.y >= r.y && i.y <= r.y + r.h + 1 && !/^Q\d$/.test(i.str.trim())).map(i => i.str.trim()).filter(Boolean).slice(0, 3).join(' ');
    if (!label) return; // cases vides de la grille (fond)
    slots.push({ weekday: c.d, start: fmtHHMM(start), end: fmtHHMM(end), label });
  });
  if (slots.length) return { slots: mergeSlots(slots), warnings };

  // 3 b. Sans rectangle : textes regroupés par colonne
  const texts = p.items.filter(i => i.y > headerY + 2 && i.x >= gridLeft && i.str.trim() && !HOUR.test(i.str.trim()) && dayOf(i.str) === undefined);
  const lineH = texts.length ? texts.reduce((a, i) => a + i.h, 0) / texts.length : 8;
  bounds.forEach(b => {
    const col = texts.filter(i => i.x + i.w / 2 >= b.left && i.x + i.w / 2 < b.right).sort((a, c) => a.y - c.y);
    let block: PdfTextItem[] = [];
    const flush = () => {
      if (!block.length) return;
      const start = snap(toMin(block[0].y - block[0].h), 15, 'down');
      const end = Math.max(start + 60, snap(toMin(block[block.length - 1].y + lineH * 0.6), 15, 'up'));
      slots.push({ weekday: b.d, start: fmtHHMM(start), end: fmtHHMM(end), label: block.map(i => i.str.trim()).slice(0, 3).join(' ') });
      block = [];
    };
    col.forEach(i => {
      if (block.length && i.y - block[block.length - 1].y > lineH * 2.2) flush();
      block.push(i);
    });
    flush();
  });
  if (slots.length) warnings.push('Cours repérés par leurs textes (sans cadre) : durées estimées au quart d\'heure, à vérifier.');
  return slots.length ? { slots: mergeSlots(slots), warnings } : null;
}

function parseList(p: PdfPage): WeeklySlot[] {
  // Lignes : textes de même ordonnée
  const lines: PdfTextItem[][] = [];
  [...p.items].sort((a, b) => a.y - b.y || a.x - b.x).forEach(i => {
    const l = lines.find(x => Math.abs(x[0].y - i.y) < 3);
    if (l) l.push(i); else lines.push([i]);
  });
  const slots: WeeklySlot[] = [];
  let day: number | undefined;
  lines.forEach(l => {
    const text = l.sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
    const d = text.split(/\s+/).map(dayOf).find(x => x !== undefined);
    if (d !== undefined) day = d;
    const t = text.match(/(\d{1,2})\s*[h:]\s*(\d{2})?\s*(?:-|–|à|a)\s*(\d{1,2})\s*[h:]\s*(\d{2})?/i);
    if (!t || day === undefined) return;
    const start = Number(t[1]) * 60 + Number(t[2] || 0), end = Number(t[3]) * 60 + Number(t[4] || 0);
    if (end <= start) return;
    const label = text.replace(t[0], '').replace(/^(lundi|mardi|mercredi|jeudi|vendredi|samedi)\S*\s*/i, '').trim().slice(0, 60);
    slots.push({ weekday: day, start: fmtHHMM(start), end: fmtHHMM(end), label });
  });
  return mergeSlots(slots);
}

/** Analyse les pages d'un PDF Pronote : une page = un emploi du temps (enseignant repéré par son nom). */
export function parseEdtPages(pages: PdfPage[], names: { nom: string; prenom: string; full: string }[]): ParsedEdt[] {
  return pages.map(p => {
    const teacher = guessTeacher(p.items.map(i => i.str).join(' '), names);
    const grid = parseGrid(p);
    if (grid && grid.slots.length) return { page: p.page, teacher, slots: grid.slots, method: 'grille' as const, warnings: grid.warnings };
    const list = parseList(p);
    if (list.length) return { page: p.page, teacher, slots: list, method: 'liste' as const, warnings: [] };
    return { page: p.page, teacher, slots: [], method: 'aucune' as const, warnings: ['Aucun cours reconnu sur cette page (PDF scanné ou format non reconnu) : saisissez les créneaux à la main.'] };
  }).filter(r => r.slots.length || r.teacher || pages.length === 1);
}
