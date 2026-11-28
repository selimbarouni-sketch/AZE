/**
 * Extraction du contenu d'un PDF dans le navigateur (pdf.js, chargé à la demande) :
 * textes positionnés et rectangles remplis de chaque page, en coordonnées depuis le haut.
 * L'analyse de ce contenu (emplois du temps Pronote) est faite dans src/domain/pronote.ts.
 */
import type { PdfPage, PdfRect, PdfTextItem } from '../domain/pronote';

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export async function readPdfPages(file: File): Promise<PdfPage[]> {
  const pdfjs: any = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const OPS = pdfjs.OPS;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const H = vp.height;
    const content = await page.getTextContent();
    const items: PdfTextItem[] = content.items
      .filter((i: any) => typeof i.str === 'string' && i.str.trim())
      .map((i: any) => {
        const [, , , d, e, f] = i.transform as number[];
        const h = Math.abs(d) || i.height || 8;
        return { str: i.str, x: e, y: H - f, w: i.width || 0, h };
      });

    // Rectangles remplis (cases colorées des cours)
    const rects: PdfRect[] = [];
    try {
      const ops = await page.getOperatorList();
      let ctm: M = [1, 0, 0, 1, 0, 0];
      const stack: M[] = [];
      let fillWhite = false;
      let pending: { x: number; y: number; w: number; h: number }[] = [];
      for (let k = 0; k < ops.fnArray.length; k++) {
        const fn = ops.fnArray[k];
        const args = ops.argsArray[k];
        if (fn === OPS.save) stack.push(ctm);
        else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (fn === OPS.transform) ctm = mul(ctm, args as M);
        else if (fn === OPS.setFillRGBColor) {
          const [r, g, b] = (args as number[]).map(v => (v <= 1 ? v * 255 : v));
          fillWhite = r > 245 && g > 245 && b > 245;
        } else if (fn === OPS.setFillGray) fillWhite = (args[0] as number) > 0.96;
        else if (fn === OPS.constructPath) {
          pending = [];
          const [opList, coords] = args as [number[], number[]];
          let j = 0;
          let pts: [number, number][] = [];
          const close = () => {
            if (pts.length >= 3) {
              const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
              pending.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
            }
            pts = [];
          };
          for (const op of opList) {
            if (op === OPS.rectangle) {
              const [x, y, w, h] = coords.slice(j, j + 4); j += 4;
              const corners = [apply(ctm, x, y), apply(ctm, x + w, y + h)];
              pending.push({ x: Math.min(corners[0][0], corners[1][0]), y: Math.min(corners[0][1], corners[1][1]), w: Math.abs(corners[1][0] - corners[0][0]), h: Math.abs(corners[1][1] - corners[0][1]) });
            } else if (op === OPS.moveTo) { close(); pts.push(apply(ctm, coords[j], coords[j + 1])); j += 2; }
            else if (op === OPS.lineTo) { pts.push(apply(ctm, coords[j], coords[j + 1])); j += 2; }
            else if (op === OPS.curveTo) j += 6;
            else if (op === OPS.curveTo2 || op === OPS.curveTo3) j += 4;
            else if (op === OPS.closePath) close();
          }
          close();
        } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke) {
          pending.forEach(r => rects.push({ x: r.x, y: H - (r.y + r.h), w: r.w, h: r.h, white: fillWhite }));
          pending = [];
        } else if (fn === OPS.endPath || fn === OPS.stroke || fn === OPS.closeStroke) pending = [];
      }
    } catch { /* rectangles indisponibles : lecture par les textes */ }
    pages.push({ page: n, width: vp.width, height: H, items, rects });
  }
  return pages;
}
