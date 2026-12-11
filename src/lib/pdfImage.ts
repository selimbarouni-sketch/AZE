/**
 * Insertion d'images (logo, signature) dans les PDF sans déformation : la taille est calculée
 * à partir des dimensions réelles de l'image pour tenir dans une boîte maximale, en conservant
 * ses proportions. Remplace les tailles fixes qui étiraient le logo.
 */

import { markSigned } from './signature';

export interface Box { x: number; y: number; w: number; h: number }
export type Align = 'left' | 'center' | 'right';

/** Format jsPDF déduit de l'en-tête « data: » (PNG par défaut). */
export function imageFormat(dataUrl: string): string {
  const m = /^data:image\/(png|jpe?g|gif|webp|bmp)/i.exec(dataUrl || '');
  if (!m) return 'PNG';
  const f = m[1].toUpperCase();
  return f === 'JPG' ? 'JPEG' : f;
}

/** Dimensions ajustées à la boîte, proportions conservées (jamais agrandi au-delà de la boîte). */
export function fitInBox(imgW: number, imgH: number, maxW: number, maxH: number): { w: number; h: number } {
  if (!(imgW > 0) || !(imgH > 0)) return { w: maxW, h: maxH };
  const ratio = Math.min(maxW / imgW, maxH / imgH);
  return { w: imgW * ratio, h: imgH * ratio };
}

/**
 * Dessine l'image dans la boîte (alignement horizontal au choix, centrée verticalement par défaut).
 * Renvoie la zone réellement occupée, ou null si l'image est illisible.
 */
export function drawImageFit(doc: any, dataUrl: string | undefined, box: Box, align: Align = 'left', valign: 'top' | 'middle' = 'middle'): Box | null {
  if (!dataUrl) return null;
  try {
    const props = doc.getImageProperties(dataUrl);
    const { w, h } = fitInBox(props.width, props.height, box.w, box.h);
    const x = align === 'center' ? box.x + (box.w - w) / 2 : align === 'right' ? box.x + box.w - w : box.x;
    const y = valign === 'middle' ? box.y + (box.h - h) / 2 : box.y;
    doc.addImage(dataUrl, imageFormat(dataUrl), x, y, w, h);
    markSigned(doc, dataUrl);
    return { x, y, w, h };
  } catch {
    return null; // image illisible : ignorée
  }
}

/** Logo de l'établissement centré horizontalement sur la page (boîte maximale w × h). */
export function drawLogoCentered(doc: any, dataUrl: string | undefined, y: number, maxW = 100, maxH = 15): Box | null {
  const pageW = doc.internal.pageSize.getWidth();
  return drawImageFit(doc, dataUrl, { x: (pageW - maxW) / 2, y, w: maxW, h: maxH }, 'center', 'top');
}
