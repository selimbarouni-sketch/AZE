/**
 * Documents générés à partir des données de la base : PDF (en-tête, pied de page,
 * pagination) et exports Excel. Aucun texte d'organisation n'est codé en dur.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { saveFile } from './examFolder';
import { DB } from '../types';
import { computeFingerprints } from '../domain/versions';
import { contextFromDb } from '../domain/context';
import { withAudit } from '../domain/store';
import { drawImageFit } from './pdfImage';

export function pdfTable(db: DB, title: string, head: string[], body: (string | number)[][], opts: { landscape?: boolean; subtitle?: string; filename: string; groups?: { title: string; body: (string | number)[][] }[]; highlight?: (row: (string | number)[]) => boolean }) {
  const doc = new jsPDF({ orientation: opts.landscape ? 'landscape' : 'portrait', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const sessionLabel = db.session?.label || db.uiState.activeDataset;
  const header = () => {
    // Logo dans une boîte de 40 × 14 mm, proportions conservées ; le texte se place à sa droite
    const logo = drawImageFit(doc, db.config.logo, { x: 14, y: 8, w: 40, h: 14 }, 'left');
    const tx = logo ? logo.x + logo.w + 4 : 14;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
    doc.text(db.config.schoolName || 'Établissement', tx, 14);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(`${sessionLabel} – ${db.config.year}`, tx, 19);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
    doc.text(title, w - 14, 14, { align: 'right' });
    if (opts.subtitle) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(opts.subtitle, w - 14, 19, { align: 'right' }); }
  };
  const sections = opts.groups || [{ title: '', body }];
  let first = true;
  sections.forEach(sec => {
    if (!first) doc.addPage();
    first = false;
    autoTable(doc, {
      head: [head],
      body: sec.body,
      startY: sec.title ? 34 : 28,
      margin: { top: 28, bottom: 18 },
      styles: { fontSize: 8.5, cellPadding: 1.8 },
      headStyles: { fillColor: [55, 65, 81] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didParseCell: (data: any) => {
        // Lignes mises en évidence (ex. « Pause » dans les plannings d'oral)
        if (data.section === 'body' && opts.highlight && opts.highlight(sec.body[data.row.index] || [])) {
          data.cell.styles.fillColor = [229, 231, 235];
          data.cell.styles.fontStyle = 'italic';
        }
      },
      didDrawPage: () => {
        header();
        if (sec.title) { doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(sec.title, 14, 30); }
      },
    });
  });
  const total = doc.getNumberOfPages();
  const stamp = new Date().toLocaleString('fr-FR');
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const h = doc.internal.pageSize.getHeight();
    doc.text(`Généré le ${stamp} – document ${db.session?.status === 'publie' ? 'officiel publié' : 'de travail'}`, 14, h - 8);
    doc.text(`Page ${i} / ${total}`, w - 14, h - 8, { align: 'right' });
  }
  doc.save(opts.filename);
}

export function exportXlsx(filename: string, sheets: { name: string; rows: (string | number | boolean | null | undefined)[][] }[]) {
  const wb = XLSX.utils.book_new();
  sheets.forEach(s => {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = (s.rows[0] || []).map((_, i) => ({ wch: Math.min(40, Math.max(10, ...s.rows.slice(0, 200).map(r => String(r[i] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  void saveFile(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
}

export type DocKind = 'convocations-eleves' | 'convocations-surveillants';

/** Enregistre la génération d'un lot de convocations (date + empreintes) pour détecter l'obsolescence. */
export function markGenerated(kind: DocKind, ids?: string[]) {
  return (prev: DB): DB => {
    const fp = computeFingerprints(contextFromDb(prev));
    const session = prev.session || { label: prev.uiState.activeDataset, year: prev.config.year, examType: 'MIXTE' as const, status: 'preparation' as const };
    const before = session.generatedFingerprints || { students: {}, teachers: {} };
    const field = kind === 'convocations-eleves' ? 'students' : 'teachers';
    // Seules les convocations réellement incluses dans le document sont marquées à jour
    const merged = ids ? { ...before[field] } : {};
    (ids || Object.keys(fp[field])).forEach(id => {
      if (fp[field][id]) merged[id] = fp[field][id]; else delete merged[id];
    });
    const generatedFingerprints = { ...before, [field]: merged };
    return withAudit({
      ...prev,
      session: { ...session, documentsGeneratedAt: { ...(session.documentsGeneratedAt || {}), [kind]: new Date().toISOString() }, generatedFingerprints },
    }, 'Génération de documents', kind === 'convocations-eleves' ? 'Convocations des candidats' : 'Convocations des surveillants');
  };
}
