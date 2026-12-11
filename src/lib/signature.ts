/**
 * Signature du chef d'établissement apposée sur chaque PDF généré.
 *
 * Les documents qui ont déjà leur propre bloc de signature (convocations, procès-verbaux…)
 * sont repérés (`markSigned`) et ne sont pas signés deux fois. Les autres reçoivent, à
 * l'enregistrement, un bloc « titre / nom / signature » en bas à droite de la dernière page.
 */
import { drawImageFit } from './pdfImage';

export interface SignatureSource { image?: string; title?: string; name?: string; enabled: boolean }

let source: SignatureSource = { enabled: false };
export const setSignatureSource = (s: SignatureSource) => { source = s; };
export const getSignatureSource = () => source;

/** Appelé quand un document dessine lui-même l'image de signature. */
export function markSigned(doc: any, dataUrl?: string) {
  if (dataUrl && source.image && dataUrl === source.image) doc.__signed = true;
}

/** Documents sur lesquels un bloc ajouté gênerait la mise en page (planches d'étiquettes, plans de salle). */
const SKIP = /etiquette|plans?_de_salle|lots_copies/i;

/** Ajoute le bloc de signature sur la dernière page si le document n'en a pas. Rend vrai si ajouté. */
export function stampSignature(doc: any, filename = ''): boolean {
  if (!source.enabled || !source.image || doc.__signed || SKIP.test(filename.normalize('NFD').replace(/[̀-ͯ]/g, ''))) return false;
  const n = doc.getNumberOfPages();
  doc.setPage(n);
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const blockH = 30;
  const top = h - 14 - blockH;
  // Tableau qui descend trop bas sur la dernière page : signature sur une page à part
  const last = doc.lastAutoTable;
  if (last && (last.pageNumber ?? last.pageCount ?? n) >= n && last.finalY > top - 2) doc.addPage();
  const x = w - 14 - 62;
  const prevSize = doc.getFontSize();
  const prevColor = doc.getTextColor();
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.text(source.title || 'Le chef d\'établissement', x, top + 3);
  doc.setFont('helvetica', 'normal');
  if (source.name) doc.text(source.name, x, top + 7.5);
  drawImageFit(doc, source.image, { x, y: top + 9, w: 44, h: 19 }, 'left', 'top');
  doc.setFontSize(prevSize);
  doc.setTextColor(prevColor);
  doc.__signed = true;
  return true;
}
