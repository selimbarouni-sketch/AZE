/**
 * Plans de salle : une page par salle (paysage A4) — bandeau des logos, titre, épreuves avec leurs horaires
 * dans la salle, puis les tables sur trois rangées (N° de table, nom, classe). Les places viennent des listes
 * d'émargement.
 */
import { jsPDF } from 'jspdf';
import { drawImageFit } from './pdfImage';

type RGB = [number, number, number];
const NAVY: RGB = [28, 52, 84];
const GREY: RGB = [110, 117, 125];
const TINT: RGB = [234, 240, 247];
const LINE: RGB = [150, 160, 172];

/** La salle compte trois rangées de tables. */
const RANGEES = 3;

export interface PlaceSalle { num: number; prenom: string; nom: string; classe: string }

/** Un plan : une salle, les épreuves qui s'y passent (avec horaires) et les places occupées. */
export interface PlanSalle {
  titre: string;
  salle: string;
  epreuves: string[];
  places: PlaceSalle[];
  pied: string;
}

/** Document des plans de salle : une page par plan. `logo` : bandeau des logos de l'établissement (data URL). */
export function planDeSalleDocument(plans: PlanSalle[], logo?: string): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;

  /** Taille de police réduite jusqu'à ce que le texte tienne dans la largeur voulue. */
  const fit = (text: string, maxW: number, size: number, min = 6) => {
    let s = size;
    doc.setFontSize(s);
    while (s > min && doc.getTextWidth(text) > maxW) { s -= 0.5; doc.setFontSize(s); }
    return s;
  };

  plans.forEach((p, k) => {
    if (k > 0) doc.addPage();
    drawImageFit(doc, logo, { x: (W - 110) / 2, y: 6, w: 110, h: 16.5 }, 'center');

    doc.setFont('helvetica', 'bold'); doc.setTextColor(...NAVY);
    doc.setFontSize(14); doc.text(p.titre, W / 2, 31, { align: 'center' });
    doc.setFontSize(22); doc.text(p.salle, W / 2, 42, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...GREY);
    p.epreuves.forEach((t, i) => doc.text(t, W / 2, 49 + i * 5, { align: 'center' }));

    // Bandeau « TABLEAU », puis les trois rangées de tables
    const y0 = 49 + Math.max(p.epreuves.length, 1) * 5 + 3;
    doc.setFillColor(...TINT); doc.roundedRect(W / 2 - 25, y0, 50, 7, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...NAVY);
    doc.text('TABLEAU', W / 2, y0 + 4.6, { align: 'center' });

    const n = p.places.length;
    const gy = y0 + 12;
    const cols = Math.max(1, Math.ceil(n / RANGEES));
    const cellW = Math.min(44, (W - 2 * M) / cols);
    const cellH = Math.min(44, (H - 14 - gy) / RANGEES);
    // Répartition équilibrée (ex. 21 tables : 7 / 7 / 7 ; 19 : 7 / 6 / 6), numérotées rangée après rangée
    const base = Math.floor(n / RANGEES), extra = n % RANGEES;
    let i = 0;
    for (let r = 0; r < RANGEES; r++) {
      const count = base + (r < extra ? 1 : 0);
      const rowX0 = (W - count * cellW) / 2;
      for (let c = 0; c < count; c++, i++) {
        const pl = p.places[i];
        const x = rowX0 + c * cellW;
        const y = gy + r * cellH;
        doc.setDrawColor(...LINE); doc.setLineWidth(0.25);
        doc.roundedRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3, 2, 2, 'S');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...GREY);
        doc.text(`N° ${pl.num}`, x + 4.5, y + 6.5);
        const name = `${pl.prenom} ${pl.nom.toUpperCase()}`;
        doc.setTextColor(...NAVY);
        fit(name, cellW - 10, 11, 7);
        doc.text(name, x + cellW / 2, y + cellH / 2 + 1, { align: 'center' });
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY);
        doc.text(`Classe : ${pl.classe}`, x + cellW / 2, y + cellH - 5, { align: 'center' });
      }
    }

    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(p.pied, M, H - 6);
    doc.text(`${n} candidat(s)`, W - M, H - 6, { align: 'right' });
  });
  return doc;
}
