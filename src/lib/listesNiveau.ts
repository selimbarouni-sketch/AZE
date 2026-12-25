/**
 * Listes d'émargement et étiquettes de table, par niveau (3e, Première, Terminale), dans la mise en forme
 * des modèles de l'établissement :
 *  - émargement : une page par salle et par épreuve, en paysage (en-tête, « SALLE 001 » dans un bandeau,
 *    colonnes N° / Nom et prénom / Classe / Spécialité (ou Épreuve) / Émargement au début / à la fin) ;
 *  - étiquettes : une carte par élève et par épreuve, 2 × 4 par page (date, nom, classe, spécialité).
 * Les candidats sont ceux qui passent l'épreuve dans la salle où ils la composent. Tri : par jour, par
 * spécialité (ou épreuve), puis par nom.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DB, Exam, Student } from '../types';
import { NIVEAU_LABELS, Niveau, distributionFor, levelOf, takesExam } from '../domain/enrollment';
import { studentSpecialtyFor } from '../domain/disciplines';
import { drawImageFit } from './pdfImage';
import { longDate } from './officialDocs';

type RGB = [number, number, number];
const NAVY: RGB = [28, 52, 84];
const INK: RGB = [33, 37, 41];
const GREY: RGB = [110, 117, 125];
const TINT: RGB = [234, 240, 247];

interface Candidature { exam: Exam; room: string; student: Student; subject: string }

/** Libellé de la colonne « spécialité » : la spécialité choisie pour les épreuves de spécialité, sinon l'épreuve. */
const subjectOf = (s: Student, exam: Exam): string =>
  (exam.specialtySlot ? studentSpecialtyFor(s, exam) || '' : exam.name || '').toUpperCase();

const cmpText = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' });
const nomOf = (s: Student) => `${(s.nom || '').toUpperCase()} ${s.prenom || ''}`.trim();

/** Toutes les candidatures du niveau : une par élève et par épreuve, avec la salle où il compose. */
function candidatures(db: DB, niveau: Niveau): Candidature[] {
  const out: Candidature[] = [];
  db.exams.forEach(exam => {
    if (!exam.date) return;
    const dist = distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam);
    Object.entries(dist).forEach(([room, list]) => {
      (list || []).forEach(s => {
        if (levelOf(s.classe) !== niveau || !takesExam(s, exam)) return;
        const subject = subjectOf(s, exam);
        if (exam.specialtySlot && !subject) return; // pas de spécialité renseignée pour cette épreuve
        out.push({ exam, room, student: s, subject });
      });
    });
  });
  return out.sort((a, b) =>
    a.exam.date.localeCompare(b.exam.date)
    || a.exam.name.localeCompare(b.exam.name, 'fr')
    || a.room.localeCompare(b.room, 'fr', { numeric: true })
    || cmpText(a.subject, b.subject)
    || cmpText(nomOf(a.student), nomOf(b.student)));
}

const safeName = (f: string) => f.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_');
const roomTitle = (room: string) => (/^salle/i.test(room) ? room : `Salle ${room}`).toUpperCase();

/** Document des listes d'émargement d'un niveau : une page par salle et par épreuve (null si aucun candidat). */
export function buildEmargements(db: DB, niveau: Niveau): jsPDF | null {
  const all = candidatures(db, niveau);
  if (!all.length) return null;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const M = 15;
  const school = db.config.schoolName || 'Établissement';
  const specHeader = niveau === 'Tle' ? 'SPÉCIALITÉ' : 'ÉPREUVE';

  // Une page par (épreuve, salle)
  const groups = new Map<string, Candidature[]>();
  all.forEach(c => {
    const k = `${c.exam.id || c.exam.name}\u0000${c.exam.date}\u0000${c.room}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(c);
  });

  // Au-delà de MAX_LIGNES, la salle continue sur une page suivante (même en-tête, numérotation suivie) ;
  // la hauteur des lignes s'adapte pour laisser la place du visa au-dessus du pied de page.
  const MAX_LIGNES = 22;
  const pages = [...groups.values()].flatMap(all => Array.from({ length: Math.ceil(all.length / MAX_LIGNES) },
    (_, p) => ({ list: all.slice(p * MAX_LIGNES, (p + 1) * MAX_LIGNES), first: p * MAX_LIGNES, total: all.length })));

  pages.forEach(({ list, first, total }, i) => {
    if (i > 0) doc.addPage();
    const { exam, room } = list[0];
    // En-tête : logo à gauche, établissement et année à droite
    drawImageFit(doc, db.config.logo, { x: M, y: 8, w: 40, h: 14 }, 'left');
    doc.setTextColor(...NAVY); doc.setFont('times', 'bold'); doc.setFontSize(13);
    doc.text(school, W - M, 14, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
    doc.text(`Année scolaire ${db.config.year || ''}`.trim(), W - M, 20, { align: 'right' });
    doc.setDrawColor(...NAVY); doc.setLineWidth(0.4); doc.line(M, 25, W - M, 25);
    // Titre, date de l'épreuve, bandeau de salle
    doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text('LISTE D’ÉMARGEMENT DES CANDIDATS', W / 2, 36, { align: 'center' });
    doc.setFontSize(11);
    doc.text(longDate(exam.date).toUpperCase(), W / 2, 43, { align: 'center' });
    doc.setFillColor(...TINT); doc.setDrawColor(...NAVY); doc.setLineWidth(0.3);
    doc.roundedRect(M, 48, W - 2 * M, 11, 2, 2, 'FD');
    doc.setFontSize(13);
    doc.text(roomTitle(room), W / 2, 55, { align: 'center' });

    const rows = list.map((c, n) => [String(first + n + 1), nomOf(c.student), c.student.classe || '', c.subject, '', '']);
    autoTable(doc, {
      startY: 63,
      margin: { left: M, right: M, bottom: 36 },
      head: [['N°', 'NOM ET PRÉNOM', 'CLASSE', specHeader, 'ÉMARGEMENT AU DÉBUT', 'ÉMARGEMENT À LA FIN']],
      body: rows,
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 0.6, textColor: INK, lineColor: [190, 200, 210], lineWidth: 0.2, minCellHeight: Math.min(5.8, 102 / list.length), valign: 'middle' },
      headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5, halign: 'center', minCellHeight: 7 },
      alternateRowStyles: { fillColor: [247, 249, 252] },
      columnStyles: { 0: { halign: 'center', cellWidth: 12 }, 1: { cellWidth: 80 }, 2: { halign: 'center', cellWidth: 22 }, 3: { cellWidth: 62 }, 4: { cellWidth: 45 }, 5: { cellWidth: 45 } },
    });
    // Visa du chef d'établissement
    const endY = (doc as any).lastAutoTable?.finalY ?? 63;
    const sy = endY + 5;
    doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(db.config.headTitle || 'Le Chef d’Établissement', W - M, sy, { align: 'right' });
    if (db.config.director?.name) { doc.setFont('helvetica', 'bold'); doc.text(db.config.director.name, W - M, sy + 4.5, { align: 'right' }); }
    drawImageFit(doc, db.config.signatureImage, { x: W - M - 30, y: sy + 5.5, w: 30, h: 11 }, 'right', 'top');
    // Pied de page
    doc.setDrawColor(196, 200, 205); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GREY);
    doc.text([school, `Examens blancs ${NIVEAU_LABELS[niveau]}`, db.session?.label].filter(Boolean).join(' · '), M, H - 8);
    doc.text(`${roomTitle(room)} · ${total} candidat(s)`, W - M, H - 8, { align: 'right' });
  });

  return doc;
}

export function exportEmargements(db: DB, niveau: Niveau, filename: string): number {
  const doc = buildEmargements(db, niveau);
  if (!doc) return 0;
  doc.save(safeName(filename));
  return doc.getNumberOfPages();
}

/** Une étiquette de table : date de l'épreuve, candidat, classe, épreuve (ou spécialité). */
export interface EtiquetteLigne { date: string; prenom: string; nom: string; classe: string; epreuve: string; salle?: string }

/** Document des étiquettes de table : une carte par ligne, 8 par page (2 × 4), cartes en pointillés. */
export function etiquettesDocument(lignes: EtiquetteLigne[], logo?: string): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const M = 10, GAP = 4;
  const cardW = (W - 2 * M - GAP) / 2, cardH = 66;

  /** Taille de police réduite jusqu'à ce que le texte tienne dans la largeur voulue. */
  const fit = (text: string, maxW: number, size: number, min = 6) => {
    let s = size;
    doc.setFontSize(s);
    while (s > min && doc.getTextWidth(text) > maxW) { s -= 0.5; doc.setFontSize(s); }
    return s;
  };

  lignes.forEach((l, k) => {
    const pos = k % 8;
    if (k > 0 && pos === 0) doc.addPage();
    const x = M + (pos % 2) * (cardW + GAP);
    const y = M + Math.floor(pos / 2) * (cardH + GAP);
    // Carte en pointillés
    doc.setDrawColor(150, 160, 172); doc.setLineWidth(0.25); doc.setLineDashPattern([1.6, 1.4], 0);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'S');
    doc.setLineDashPattern([], 0);
    const cx = x + cardW / 2;
    // Logo (s'il est configuré), date de l'épreuve, nom, classe, épreuve ou spécialité
    drawImageFit(doc, logo, { x: cx - 37, y: y + 3, w: 74, h: 11 }, 'center');
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...GREY);
    fit(l.date.toUpperCase(), cardW - 10, 7.5);
    doc.text(l.date.toUpperCase(), cx, y + 19, { align: 'center' });
    const name = `${l.prenom} ${l.nom.toUpperCase()}`.trim();
    doc.setTextColor(...NAVY);
    fit(name, cardW - 10, 15, 8);
    doc.text(name, cx, y + 30, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...GREY);
    doc.text(`CLASSE : ${l.classe || '—'}` + (l.salle ? `   ·   SALLE ${l.salle}` : ''), cx, y + 37, { align: 'center' });
    doc.setFillColor(...TINT);
    doc.roundedRect(x + 8, y + 42, cardW - 16, 13, 2, 2, 'F');
    doc.setTextColor(...NAVY);
    const subject = l.epreuve.toUpperCase();
    fit(subject, cardW - 22, 9.5, 6);
    doc.text(subject, cx, y + 50, { align: 'center' });
  });

  return doc;
}

/** Étiquettes de table d'un niveau, triées par date, épreuve puis nom. */
export function buildEtiquettes(db: DB, niveau: Niveau): { doc: jsPDF; count: number } | null {
  const items = candidatures(db, niveau).sort((a, b) =>
    a.exam.date.localeCompare(b.exam.date) || cmpText(a.subject, b.subject) || cmpText(nomOf(a.student), nomOf(b.student)));
  if (!items.length) return null;
  const lignes: EtiquetteLigne[] = items.map(c => ({
    date: longDate(c.exam.date), prenom: c.student.prenom || '', nom: c.student.nom || '',
    classe: c.student.classe || '', epreuve: c.subject || c.exam.name, salle: c.room,
  }));
  return { doc: etiquettesDocument(lignes, db.config.logo), count: items.length };
}


export function exportEtiquettes(db: DB, niveau: Niveau, filename: string): number {
  const built = buildEtiquettes(db, niveau);
  if (!built) return 0;
  built.doc.save(safeName(filename));
  return built.count;
}
