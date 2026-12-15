// Régénère Donnees/pronote-site.json avec l'analyse des emplois du temps du site :
//   npx tsx desktop/tests/outils/scenarios-pronote.ts desktop/tests/ExamenVH.Core.Tests/Donnees/pronote-site.json
// (depuis la racine du dépôt)
import { parseEdtPages, guessTeacher, mergeSlots, PdfPage, PdfTextItem, PdfRect } from '../../../src/domain/pronote';
import { writeFileSync } from 'fs';

let seed = 17;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MAT = ['MATHS', 'FRANCAIS', 'ANGLAIS LV1', 'SVT', 'HIST-GEO', 'PHYSIQUE'];
const names = [
  { nom: 'MARTIN', prenom: 'Anne', full: 'MARTIN Anne' }, { nom: 'MARTIN', prenom: 'Paul', full: 'MARTIN Paul' },
  { nom: 'BEN ALI', prenom: 'Rim', full: 'BEN ALI Rim' }, { nom: 'Lefèvre', prenom: 'Léa', full: 'Lefèvre Léa' }, { nom: 'LEE', prenom: '', full: 'LEE' },
];

/** Page « grille » à la manière de Pronote : heures doublées sur les traits, rectangles colorés, demi-cases Q1/Q2. */
function grille(page: number, titre: string, avecRects: boolean, jours = 5): PdfPage {
  const items: PdfTextItem[] = [{ str: titre, x: 40, y: 30, w: 200, h: 12 }, { str: 'Emploi du temps', x: 300, y: 30, w: 90, h: 12 }];
  const rects: PdfRect[] = [{ x: 0, y: 0, w: 842, h: 595, white: true }];
  const left = 80, colW = 120, top = 70, rowH = 40;
  for (let d = 0; d < jours; d++) items.push({ str: JOURS[d], x: left + d * colW + 40, y: top, w: 36, h: 9 });
  // Rangées : 8h00-8h55, 9h00-9h55, 10h10-11h05, 11h10-12h05, 13h30-14h25, 14h30-15h25, 15h40-16h35
  const rows = [[480, 535], [540, 595], [610, 665], [670, 725], [810, 865], [870, 925], [940, 995]];
  const hh = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
  rows.forEach(([s, e], k) => {
    const y0 = top + 10 + k * rowH;
    if (k === 0) items.push({ str: hh(s), x: 30, y: y0 + 9, w: 25, h: 8 });
    else items.push({ str: hh(s), x: 30, y: y0 + 9, w: 25, h: 8 });
    items.push({ str: hh(e), x: 30, y: y0 + rowH - 1, w: 25, h: 8 });
  });
  for (let d = 0; d < jours; d++) {
    let k = 0;
    while (k < rows.length) {
      if (rnd() < 0.45) { k++; continue; }
      const len = rnd() < 0.3 ? 2 : 1;
      const y = top + 10 + k * rowH, h = len * rowH - 1;
      const x = left + d * colW + 2;
      const mat = MAT[Math.floor(rnd() * MAT.length)];
      const half = rnd() < 0.15;
      if (avecRects) {
        rects.push({ x, y, w: half ? colW / 2 - 3 : colW - 4, h, white: false });
        if (half) rects.push({ x: x + colW / 2, y, w: colW / 2 - 3, h, white: false });
        if (rnd() < 0.1) rects.push({ x, y, w: colW - 4, h, white: true }); // fond blanc ignoré
      }
      items.push({ str: mat, x: x + 4, y: y + 12, w: 50, h: 8 });
      items.push({ str: `${3 + Math.floor(rnd() * 3)}${'AB'[Math.floor(rnd() * 2)]}`, x: x + 4, y: y + 22, w: 20, h: 8 });
      if (len === 2 || rnd() < 0.5) items.push({ str: `Salle ${100 + Math.floor(rnd() * 20)}`, x: x + 4, y: y + 32, w: 40, h: 8 });
      if (half) items.push({ str: 'Q1', x: x + 2, y: y + 6, w: 10, h: 6 });
      k += len;
    }
  }
  // Case vide (fond coloré sans texte) : ignorée
  if (avecRects) rects.push({ x: left + 2, y: top + 10 + 6 * rowH, w: colW - 4, h: rowH - 1, white: false });
  return { page, width: 842, height: 595, items, rects };
}

function liste(page: number, titre: string): PdfPage {
  const items: PdfTextItem[] = [{ str: titre, x: 40, y: 20, w: 200, h: 12 }];
  let y = 50;
  ['Lundi', 'Mardi', 'Jeudi'].forEach(j => {
    items.push({ str: j, x: 40, y, w: 40, h: 9 });
    items.push({ str: '08h00 - 09h00', x: 100, y, w: 60, h: 9 });
    items.push({ str: 'MATHS 4B', x: 180, y, w: 60, h: 9 });
    y += 14;
    items.push({ str: '9:00 à 10h30', x: 100, y, w: 60, h: 9 });
    items.push({ str: 'SVT', x: 180, y, w: 30, h: 9 });
    y += 14;
    items.push({ str: '14h - 16h', x: 100, y, w: 40, h: 9 });
    y += 14;
    items.push({ str: '11h00 - 10h00', x: 100, y, w: 40, h: 9 }); // fin avant début : ignorée
    y += 20;
  });
  items.push({ str: 'Vendredi 13h00 – 15h00 Conseil', x: 40, y, w: 200, h: 9 });
  return { page, width: 595, height: 842, items, rects: [] };
}

const pages: PdfPage[] = [
  grille(1, 'M. MARTIN Paul', true), grille(2, 'Mme BEN ALI Rim', true, 6), grille(3, 'LEFEVRE Léa', false), liste(4, 'Professeur : LEE'),
  { page: 5, width: 595, height: 842, items: [{ str: 'Document scanné', x: 10, y: 10, w: 80, h: 10 }], rects: [] },
  grille(6, 'Inconnu', true),
];
const fmt = (r: any) => ({ page: r.page, teacher: r.teacher ?? null, method: r.method, warnings: r.warnings, slots: r.slots.map((s: any) => `${s.weekday} ${s.start}-${s.end} ${s.label ?? ''}`) });
const out = {
  names,
  pages,
  attendu: parseEdtPages(pages, names).map(fmt),
  seul: [parseEdtPages([pages[4]], names).map(fmt)],
  devine: ['Mme MARTIN Anne', 'martin', 'Cours de BEN ALI', 'M. LEFEVRE LEA', 'Personne', 'LEE Bruce'].map(t => guessTeacher(t, names) ?? null),
  fusion: mergeSlots([{ weekday: 2, start: '10:00', end: '11:00', label: 'A' }, { weekday: 1, start: '09:00', end: '10:00', label: 'B' }, { weekday: 2, start: '11:00', end: '12:00', label: 'C' },
    { weekday: 2, start: '10:30', end: '10:45', label: 'A' }, { weekday: 1, start: '08:00', end: '09:30' }]).map(s => `${s.weekday} ${s.start}-${s.end} ${s.label ?? ''}`),
};
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log(out.attendu.map(r => `p${r.page} ${r.teacher} ${r.method} ${r.slots.length} créneaux ${r.warnings.join('|')}`).join('\n'));
