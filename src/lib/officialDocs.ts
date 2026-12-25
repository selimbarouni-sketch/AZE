/**
 * Documents officiels de l'établissement : convocations des candidats, convocations des
 * surveillants et procès-verbaux de présence (feuilles d'émargement) par salle et par épreuve.
 *
 * Mise en page sobre et soignée : en-tête de l'établissement sur chaque page, titres en
 * caractères à empattement, filets fins, tableaux paginés (l'en-tête des colonnes est répété,
 * aucune liste ne déborde), pied de page avec pagination. Tout provient des données de la base.
 */
import { drawImageFit } from './pdfImage';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DB, Exam, Student } from '../types';
import { contextFromDb, PlanningContext, teacherName } from '../domain/context';
import { candidateWindows, examWindows, fmtMin, isAmenage, isTT, overlaps, roomIndex, seatFor } from '../domain/enrollment';
import { buildNeeds } from '../domain/surveillance';
import { othersOccupancy } from '../domain/distribution';
import { studentSpecialtyFor } from '../domain/disciplines';
import { studentConvocation, teacherConvocation } from '../domain/versions';
import { DEFAULT_STUDENT_INFO, DEFAULT_TEACHER_FOOTER, DEFAULT_TEACHER_INFO, renderRichText } from './utils';

type RGB = [number, number, number];
const INK: RGB = [33, 37, 41];
const NAVY: RGB = [28, 52, 84];
const GREY: RGB = [110, 117, 125];
const RULE: RGB = [196, 200, 205];
const FILL: RGB = [245, 246, 248];
const M = 16; // marge

export const longDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const hhmm = (m: number) => fmtMin(m).replace('h', ' h ');
const plage = (a: number, b: number) => `${hhmm(a)} – ${hhmm(b)}`;
const today = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

interface Ctx { doc: jsPDF; db: DB; w: number; h: number }

function newDoc(db: DB): Ctx {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  return { doc, db, w: doc.internal.pageSize.getWidth(), h: doc.internal.pageSize.getHeight() };
}

/** En-tête de l'établissement, identique sur toutes les pages. */
function header(c: Ctx, title: string, subtitle?: string) {
  const { doc, db, w } = c;
  let x = M;
  // Logo : boîte maximale de 48 × 16 mm, proportions réelles conservées (jamais étiré)
  const logo = drawImageFit(doc, db.config.logo, { x: M, y: 10, w: 48, h: 16 }, 'left');
  if (logo) x = logo.x + logo.w + 5;
  doc.setTextColor(...NAVY);
  doc.setFont('times', 'bold');
  // Nom de l'établissement sur une seule ligne : la taille s'adapte à la largeur disponible
  const name = db.config.schoolName || 'Établissement';
  let size = 12.5;
  doc.setFontSize(size);
  while (size > 8 && doc.getTextWidth(name) > w - x - 72) { size -= 0.5; doc.setFontSize(size); }
  doc.text(name, x, 16);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GREY);
  doc.text([db.config.city, `Année scolaire ${db.config.year}`].filter(Boolean).join(' · '), x, 22);
  doc.text(db.session?.label || db.uiState.activeDataset, w - M, 16, { align: 'right' });
  doc.text(db.config.director?.name ? `${db.config.headTitle || db.config.director.civ || ''} : ${db.config.director.name}`.trim() : '', w - M, 22, { align: 'right' });
  doc.setDrawColor(...NAVY); doc.setLineWidth(0.5); doc.line(M, 28, w - M, 28);
  doc.setLineWidth(0.15); doc.line(M, 29.2, w - M, 29.2);
  doc.setTextColor(...INK);
  doc.setFont('times', 'bold'); doc.setFontSize(17);
  doc.text(title.toUpperCase(), w / 2, 41, { align: 'center', charSpace: 0.6 });
  if (subtitle) {
    doc.setFont('times', 'italic'); doc.setFontSize(11); doc.setTextColor(...GREY);
    doc.text(subtitle, w / 2, 47.5, { align: 'center' });
  }
  doc.setTextColor(...INK);
}

/** Pied de page et pagination, ajoutés une fois le document complet. */
function finish(c: Ctx, filename: string) {
  const { doc, db, w, h } = c;
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(M, h - 13, w - M, h - 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GREY);
    doc.text(`${db.config.schoolName || ''} · édité le ${today()}`, M, h - 8.5);
    doc.text(`Page ${i} / ${n}`, w - M, h - 8.5, { align: 'right' });
  }
  // Nom de fichier sans accents ni espaces : accepté par tous les navigateurs et systèmes
  const safe = filename.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_');
  doc.save(safe);
}

function label(c: Ctx, text: string, x: number, y: number) {
  c.doc.setFont('helvetica', 'bold'); c.doc.setFontSize(7); c.doc.setTextColor(...GREY);
  c.doc.text(text.toUpperCase(), x, y, { charSpace: 0.4 });
  c.doc.setTextColor(...INK);
}

/** Bloc signature de la direction (image de signature si elle est configurée). */
function directorSignature(c: Ctx, y: number, right = true) {
  const { doc, db, w } = c;
  const x = right ? w - M - 70 : M;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`Fait à ${db.config.city || '…'}, le ${db.config.printDate ? longDate(db.config.printDate).replace(/^\w+ /, '') : today()}`, x, y);
  doc.setFont('helvetica', 'bold');
  doc.text(db.config.headTitle || db.config.director?.civ || 'Le chef d\'établissement', x, y + 6);
  doc.setFont('helvetica', 'normal');
  if (db.config.director?.name) doc.text(db.config.director.name, x, y + 11);
  if (db.config.signatureImage) {
    drawImageFit(doc, db.config.signatureImage, { x, y: y + 13, w: 34, h: 17 }, 'left', 'top');
  }
}

const tableStyle = {
  theme: 'plain' as const,
  styles: { font: 'helvetica', fontSize: 9.5, cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 }, textColor: INK, lineColor: RULE, lineWidth: { bottom: 0.15 } },
  headStyles: { fontStyle: 'bold' as const, fontSize: 8, textColor: NAVY, lineColor: NAVY, lineWidth: { bottom: 0.5 } },
  margin: { left: M, right: M, top: 56, bottom: 20 },
};

/* ------------------------------------------------------------------ convocations élèves */

export function convocationsEleves(db: DB, students: Student[], filename: string) {
  const ctx = contextFromDb(db);
  const c = newDoc(db);
  const info = cleanHtml(db.config.txtConvocInfo || DEFAULT_STUDENT_INFO);
  let first = true;
  [...students].sort((a, b) => a.classe.localeCompare(b.classe, 'fr', { numeric: true }) || a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom)).forEach(s => {
    const lines = studentConvocation(ctx, s);
    if (!lines.length) return;
    if (!first) c.doc.addPage();
    first = false;
    header(c, 'Convocation', db.session?.label || db.uiState.activeDataset);

    // Encadré candidat
    c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
    c.doc.rect(M, 54, c.w - 2 * M, 24, 'FD');
    label(c, 'Candidat(e)', M + 5, 61);
    c.doc.setFont('times', 'bold'); c.doc.setFontSize(15);
    c.doc.text(`${s.nom.toUpperCase()} ${s.prenom}`, M + 5, 69);
    label(c, 'Classe', c.w - M - 60, 61);
    label(c, 'N° candidat', c.w - M - 30, 61);
    c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(11);
    c.doc.text(s.classe, c.w - M - 60, 69);
    c.doc.text(s.ine || s.anonymat || '—', c.w - M - 30, 69);
    if (isTT(s) || isAmenage(s)) {
      c.doc.setFontSize(8.5); c.doc.setTextColor(...GREY);
      c.doc.text(isTT(s) ? 'Temps majoré d\'un tiers : les horaires ci-dessous en tiennent compte.' : 'Aménagements accordés : la salle et les conditions en tiennent compte.', M + 5, 75);
      c.doc.setTextColor(...INK);
    }

    c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(10);
    c.doc.text('Vous êtes convoqué(e) aux épreuves suivantes. Présentez-vous 15 minutes avant le début de chaque épreuve.', M, 88);
    autoTable(c.doc, {
      ...tableStyle, startY: 92,
      head: [['Date', 'Épreuve', 'Horaire', 'Salle']],
      body: lines.map(l => [longDate(l.date), l.epreuve, `${l.debut.replace(':', ' h ')} – ${l.fin.replace(':', ' h ')}`, l.salle]),
      columnStyles: { 0: { cellWidth: 52 }, 2: { cellWidth: 34 }, 3: { cellWidth: 28, fontStyle: 'bold' } },
      didDrawPage: () => header(c, 'Convocation', db.session?.label || db.uiState.activeDataset),
    });
    let y = (c.doc as any).lastAutoTable.finalY + 10;
    if (y > c.h - 95) { c.doc.addPage(); header(c, 'Convocation', db.session?.label); y = 58; }
    label(c, 'Consignes', M, y);
    y = renderRichText(c.doc, info, M, y + 6, c.w - 2 * M, { baseFontSize: 9, baseColor: '#212529' });
    directorSignature(c, Math.max(y + 8, c.h - 62));
  });
  if (first) { alert('Aucun candidat convoqué pour cette sélection.'); return false; }
  finish(c, filename);
  return true;
}

/* ------------------------------------------------------------- convocations surveillants */

export function convocationsSurveillants(db: DB, filename: string) {
  const ctx = contextFromDb(db);
  const c = newDoc(db);
  const info = cleanHtml(db.config.txtConvocProfsInfo || DEFAULT_TEACHER_INFO);
  const foot = cleanHtml(db.config.txtConvocProfsFooter || DEFAULT_TEACHER_FOOTER);
  let first = true;
  [...db.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b))).forEach(t => {
    const lines = teacherConvocation(ctx, teacherName(t));
    if (!lines.length) return;
    if (!first) c.doc.addPage();
    first = false;
    const title = 'Convocation – service d\'examen';
    header(c, title, db.session?.label || db.uiState.activeDataset);
    c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
    c.doc.rect(M, 54, c.w - 2 * M, 20, 'FD');
    label(c, 'Destinataire', M + 5, 61);
    c.doc.setFont('times', 'bold'); c.doc.setFontSize(14);
    c.doc.text(`${t.civ} ${t.nom.toUpperCase()} ${t.prenom}`, M + 5, 69);
    label(c, 'Discipline', c.w - M - 55, 61);
    c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(10.5);
    c.doc.text(t.matiere || '—', c.w - M - 55, 69);

    const minutes = lines.reduce((a, l) => a + (toMin(l.fin) - toMin(l.debut)), 0);
    c.doc.setFontSize(10);
    c.doc.text(`Vous êtes convoqué(e) pour ${lines.length} mission(s), soit ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} au total.`, M, 84);
    autoTable(c.doc, {
      ...tableStyle, startY: 88,
      head: [['Date', 'Horaire', 'Mission', 'Épreuve']],
      body: lines.map(l => [longDate(l.date), `${l.debut.replace(':', ' h ')} – ${l.fin.replace(':', ' h ')}`, l.salle === 'Volant' ? 'Surveillant volant (couloirs)' : l.epreuve.startsWith('Jury') ? `Examinateur – ${l.epreuve}, salle ${l.salle}` : `Surveillance – ${/^salle/i.test(l.salle) ? l.salle : `salle ${l.salle}`}`, l.epreuve.startsWith('Jury') ? 'Oral' : l.epreuve]),
      columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 32 }, 2: { cellWidth: 50, fontStyle: 'bold' } },
      didDrawPage: () => header(c, title, db.session?.label || db.uiState.activeDataset),
    });
    let y = (c.doc as any).lastAutoTable.finalY + 10;
    if (y > c.h - 100) { c.doc.addPage(); header(c, title, db.session?.label); y = 58; }
    label(c, 'Consignes de surveillance', M, y);
    y = renderRichText(c.doc, info, M, y + 6, c.w - 2 * M, { baseFontSize: 9, baseColor: '#212529' });
    y = renderRichText(c.doc, foot, M, y + 3, c.w - 2 * M, { baseFontSize: 8.5, baseColor: '#6e757d' });
    directorSignature(c, Math.max(y + 6, c.h - 62));
  });
  if (first) { alert('Aucun enseignant n\'a de mission dans cette session.'); return false; }
  finish(c, filename);
  return true;
}

/** Le moteur de texte enrichi ne gère pas les balises de liste englobantes. */
const cleanHtml = (h: string) => h.replace(/<\/?(ul|ol)[^>]*>/gi, '').replace(/\n\s*\n/g, '\n');

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };

/* -------------------------------------------------- procès-verbaux de présence et d'émargement */

export interface PvFilter { examName?: string; classe?: string; date?: string }

/** Surveillants affectés à une salle pendant une épreuve (toutes épreuves partageant la salle). */
function roomSupervisors(ctx: PlanningContext, exam: Exam, room: string): string[] {
  const ws = [...examWindows(exam, 'std'), ...examWindows(exam, 'tt')];
  const names = buildNeeds(ctx, ctx).filter(n => n.room === room && ws.some(w => overlaps(w, n))).map(n => ctx.planning[n.key]).filter(Boolean);
  return [...new Set(names)];
}

export function proceVerbaux(db: DB, filter: PvFilter, filename: string) {
  const ctx = contextFromDb(db);
  const idx = roomIndex(db.distribution, db.distributionParEpreuve);
  const c = newDoc(db);
  const roomByName = new Map(db.rooms.map(r => [r.nom, r]));
  // Candidats d'autres sessions composant dans les mêmes salles (une occurrence par candidat et par épreuve)
  const others = othersOccupancy(ctx.others);
  let count = 0;

  db.exams.forEach(exam => {
    if (filter.examName && exam.name !== filter.examName) return;
    if (filter.date && exam.date !== filter.date) return;
    const byRoom = new Map<string, Student[]>();
    db.students.forEach(s => {
      if (filter.classe && s.classe !== filter.classe) return;
      if (!candidateWindows(s, exam).length) return;
      const room = seatFor(s.id, exam, idx);
      if (!room) return;
      if (!byRoom.has(room)) byRoom.set(room, []);
      byRoom.get(room)!.push(s);
    });
    [...byRoom.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true })).forEach(([room, list]) => {
      if (count > 0) c.doc.addPage();
      count++;
      const title = 'Procès-verbal de présence';
      const sub = `${exam.name} — ${longDate(exam.date)}`;
      header(c, title, sub);
      const ws = list.flatMap(s => candidateWindows(s, exam));
      const start = Math.min(...ws.map(w => w.start)), end = Math.max(...ws.map(w => w.end));
      const stdEnd = Math.max(...list.filter(s => !isTT(s)).flatMap(s => candidateWindows(s, exam)).map(w => w.end), 0);
      const r = roomByName.get(room);
      // Informations de la salle
      const cols = [['Salle', room], ['Horaire', stdEnd && stdEnd !== end ? `${plage(start, stdEnd)} (tiers-temps : ${hhmm(end)})` : plage(start, end)], ['Capacité', r ? `${r.capacite} places` : '—'], ['Inscrits', String(list.length)]];
      c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
      c.doc.rect(M, 53, c.w - 2 * M, 15, 'FD');
      const colW = (c.w - 2 * M) / 4;
      cols.forEach(([k, v], i) => {
        label(c, k, M + 4 + i * colW, 58.5);
        c.doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); c.doc.setFontSize(i === 1 ? 8.8 : 10.5);
        c.doc.text(v, M + 4 + i * colW, 64.5, { maxWidth: colW - 6 });
      });

      const shared = (others.get(room) || []).filter(o => o.date === exam.date && o.start < end && start < o.end);
      if (shared.length) {
        const bySession = new Map<string, number>();
        shared.forEach(o => bySession.set(o.session || '?', (bySession.get(o.session || '?') || 0) + 1));
        c.doc.setFont('helvetica', 'italic'); c.doc.setFontSize(8.5); c.doc.setTextColor(...GREY);
        c.doc.text(`Salle partagée au même moment avec : ${[...bySession.entries()].map(([k, n]) => `${k} (${n} candidat(s), liste séparée)`).join(' ; ')}.`, M, 72);
        c.doc.setTextColor(...INK);
      }
      const rows = [...list].sort((a, b) => a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom))
        .map((s, i) => [String(i + 1), s.nom.toUpperCase(), s.prenom, s.classe, isTT(s) ? 'Tiers-temps' : isAmenage(s) ? 'Aménagé' : '', '', '']);
      autoTable(c.doc, {
        ...tableStyle, startY: shared.length ? 76 : 73,
        margin: { ...tableStyle.margin, top: 56 },
        head: [['N°', 'Nom', 'Prénom', 'Classe', 'Aménag.', 'Absent', 'Signature du candidat']],
        body: rows,
        styles: { ...tableStyle.styles, minCellHeight: 7.6, valign: 'middle' },
        columnStyles: { 0: { cellWidth: 9, halign: 'right', textColor: GREY }, 1: { cellWidth: 38, fontStyle: 'bold' }, 2: { cellWidth: 30 }, 3: { cellWidth: 17 }, 4: { cellWidth: 21, fontSize: 8 }, 5: { cellWidth: 14 }, 6: { cellWidth: 'auto' } },
        didDrawCell: d => {
          if (d.section === 'body' && d.column.index === 5) {
            c.doc.setDrawColor(...GREY); c.doc.setLineWidth(0.25);
            c.doc.rect(d.cell.x + d.cell.width / 2 - 1.8, d.cell.y + d.cell.height / 2 - 1.8, 3.6, 3.6);
          }
        },
        didDrawPage: () => header(c, title, sub),
      });

      // Bilan, surveillants, observations, visa : 92 mm nécessaires, sinon nouvelle page
      let y = (c.doc as any).lastAutoTable.finalY + 8;
      if (y > c.h - 110) { c.doc.addPage(); header(c, title, sub); y = 58; }
      c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(10);
      const bilan = [['Inscrits', String(list.length)], ['Présents', ''], ['Absents', ''], ['Copies remises', '']];
      bilan.forEach(([k, v], i) => {
        const x = M + i * colW;
        label(c, k, x, y);
        c.doc.setDrawColor(...RULE); c.doc.line(x, y + 7, x + colW - 8, y + 7);
        if (v) { c.doc.setFont('helvetica', 'bold'); c.doc.setFontSize(11); c.doc.text(v, x, y + 5.5); c.doc.setFont('helvetica', 'normal'); }
      });
      y += 15;

      const surv = roomSupervisors(ctx, exam, room);
      const nbMin = Math.max(ctx.config.minSurvParSalle ?? 2, r?.nbSurv || ctx.config.nbSurv || 2, surv.length);
      autoTable(c.doc, {
        ...tableStyle, startY: y,
        head: [['Surveillant(e)', 'Heure d\'arrivée', 'Heure de départ', 'Signature']],
        body: Array.from({ length: nbMin }, (_, i) => [surv[i] || '', '', '', '']),
        styles: { ...tableStyle.styles, minCellHeight: 10, valign: 'middle' },
        columnStyles: { 0: { cellWidth: 62, fontStyle: 'bold' }, 1: { cellWidth: 30 }, 2: { cellWidth: 30 } },
        didDrawPage: () => header(c, title, sub),
      });
      y = (c.doc as any).lastAutoTable.finalY + 7;

      // Observations et visa de la direction côte à côte
      const boxW = (c.w - 2 * M - 6) / 2;
      c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
      c.doc.rect(M, y, boxW, 40); c.doc.rect(M + boxW + 6, y, boxW, 40);
      label(c, 'Observations, incidents, départs anticipés', M + 3, y + 5);
      label(c, 'Visa de la direction', M + boxW + 9, y + 5);
      c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(9);
      c.doc.text(`${db.config.headTitle || db.config.director?.civ || 'Le chef d\'établissement'}${db.config.director?.name ? ` – ${db.config.director.name}` : ''}`, M + boxW + 9, y + 11);
      c.doc.setTextColor(...GREY); c.doc.setFontSize(8);
      c.doc.text('Date et signature', M + boxW + 9, y + 36);
      c.doc.setTextColor(...INK);
      if (db.config.signatureImage) {
        drawImageFit(c.doc, db.config.signatureImage, { x: M + boxW + 9, y: y + 14, w: 30, h: 15 }, 'left', 'top');
      }
    });
  });
  if (!count) { alert('Aucun candidat n\'est affecté à une salle pour cette sélection. Faites d\'abord la répartition.'); return false; }
  finish(c, filename);
  return true;
}


/* ------------------------------------------------ listes d'émargement regroupées par journée et par salle */

export function listesEmargementParSalle(db: DB, filename: string) {
  const idx = roomIndex(db.distribution, db.distributionParEpreuve);
  type Ligne = { student: Student; specialty: string; exam: Exam };
  const groups = new Map<string, { date: string; room: string; rows: Ligne[] }>();
  const missing: string[] = [];
  const seen = new Set<string>();

  // La salle provient exclusivement de l'affectation enregistrée pour l'épreuve.
  db.exams.forEach(exam => {
    db.students.forEach(student => {
      if (!candidateWindows(student, exam).length) return;
      const room = seatFor(student.id, exam, idx);
      if (!room) {
        missing.push(`${student.nom} ${student.prenom} — ${exam.name} — ${longDate(exam.date)}`);
        return;
      }
      const duplicateKey = `${exam.id || exam.name + exam.date}::${student.id}::${room}`;
      if (seen.has(duplicateKey)) return;
      seen.add(duplicateKey);
      const key = `${exam.date}::${room}`;
      if (!groups.has(key)) groups.set(key, { date: exam.date, room, rows: [] });
      groups.get(key)!.rows.push({
        student,
        exam,
        specialty: studentSpecialtyFor(student, exam) || exam.specialty || exam.discipline || exam.name,
      });
    });
  });

  if (missing.length) {
    alert(`Génération annulée : ${missing.length} candidat(s) inscrit(s) n'ont pas d'affectation de salle enregistrée.\n\n${missing.slice(0, 12).join('\n')}${missing.length > 12 ? '\n…' : ''}\n\nCorrigez la répartition dans l'application avant de générer le PDF.`);
    return false;
  }
  if (!groups.size) {
    alert("Aucun candidat affecté à une salle pour les épreuves de cette session.");
    return false;
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const margin = 13;
  const navy: RGB = [28, 52, 84];
  const pale: RGB = [235, 241, 248];
  const grey: RGB = [105, 113, 122];
  const ordered = [...groups.values()].sort((a, b) =>
    a.date.localeCompare(b.date) || a.room.localeCompare(b.room, 'fr', { numeric: true })
  );

  ordered.forEach((group, pageIndex) => {
    if (pageIndex) doc.addPage();
    drawImageFit(doc, db.config.logo, { x: margin, y: 8, w: 38, h: 15 }, 'left');
    doc.setTextColor(...navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(db.config.schoolName || 'LFI Victor Hugo – Djerba', w - margin, 14, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...grey);
    doc.text(`Année scolaire ${db.config.year}`, w - margin, 20, { align: 'right' });

    doc.setTextColor(...navy);
    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    doc.text("LISTE D'ÉMARGEMENT DES CANDIDATS", w / 2, 37, { align: 'center' });
    doc.setFont('times', 'bold');
    doc.setFontSize(12);
    doc.text(longDate(group.date).toLocaleUpperCase(), w / 2, 45, { align: 'center' });
    doc.setFontSize(16);
    doc.text(`SALLE ${group.room}`, w / 2, 56, { align: 'center' });

    const rows = [...group.rows].sort((a, b) =>
      a.student.nom.localeCompare(b.student.nom, 'fr', { sensitivity: 'base' }) ||
      a.student.prenom.localeCompare(b.student.prenom, 'fr', { sensitivity: 'base' }) ||
      a.specialty.localeCompare(b.specialty, 'fr')
    );
    autoTable(doc, {
      startY: 64,
      margin: { left: margin, right: margin, bottom: 29 },
      head: [['N°', 'NOM ET PRÉNOM', 'CLASSE', 'SPÉCIALITÉ', 'ÉMARGEMENT AU DÉBUT', 'ÉMARGEMENT À LA FIN']],
      body: rows.map((r, i) => [
        String(i + 1),
        `${r.student.nom.toUpperCase()} ${r.student.prenom}`,
        r.student.classe,
        r.specialty,
        '',
        '',
      ]),
      theme: 'grid',
      headStyles: { fillColor: navy, textColor: 255, fontStyle: 'bold', halign: 'center', fontSize: 8 },
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 3, textColor: [35, 39, 43], lineColor: [190, 199, 209], lineWidth: 0.15, minCellHeight: 8, valign: 'middle' },
      alternateRowStyles: { fillColor: pale },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 62, fontStyle: 'bold' },
        2: { cellWidth: 22, halign: 'center' },
        3: { cellWidth: 43 },
        4: { cellWidth: 'auto' },
        5: { cellWidth: 'auto' },
      },
      didDrawPage: () => {
        doc.setTextColor(...grey);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.text(`LFI Victor Hugo · ${db.session?.label || db.config.examType}`, margin, h - 8);
        doc.text(`SALLE ${group.room} · ${rows.length} candidat(s) · Page ${doc.getNumberOfPages()}/${ordered.length}`, w - margin, h - 8, { align: 'right' });
      },
    });

    const finalY = (doc as any).lastAutoTable.finalY;
    const signatureY = Math.max(finalY + 8, h - 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...navy);
    doc.text(db.config.headTitle || 'Le Chef d’Établissement', w - margin - 48, signatureY, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(db.config.director?.name || 'M. SOULARD', w - margin - 48, signatureY + 5, { align: 'center' });
  });

  const safe = filename.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_');
  doc.save(safe);
  return true;
}

/* ------------------------------------------------------------- oral de stage (3e) */

const stageOf = (db: DB) => db.orals?.stage;
const sameTeacher = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** Convocations individuelles des élèves à l'oral de stage (une page par élève). */
/* ------------------------------------------------------------------ listes d'affichage */

export interface DisplayFilter { date?: string; examName?: string; room?: string }

/**
 * Listes d'affichage des portes : une page par jour, par épreuve et par salle, avec seulement
 * les candidats qui composent dans cette salle pour cette épreuve (horaire de chacun, spécialité,
 * tiers-temps). Les jours sont regroupés dans l'ordre, puis les épreuves par heure de début.
 */
export function listesAffichage(db: DB, filter: DisplayFilter, filename: string) {
  const idx = roomIndex(db.distribution, db.distributionParEpreuve);
  const c = newDoc(db);
  let count = 0;
  const exams = [...db.exams]
    .filter(e => e.date && (!filter.date || e.date === filter.date) && (!filter.examName || e.name === filter.examName))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || a.name.localeCompare(b.name));

  exams.forEach(exam => {
    const byRoom = new Map<string, Student[]>();
    db.students.forEach(s => {
      if (!candidateWindows(s, exam).length) return;
      const room = seatFor(s.id, exam, idx);
      if (!room || (filter.room && room !== filter.room)) return;
      if (!byRoom.has(room)) byRoom.set(room, []);
      byRoom.get(room)!.push(s);
    });
    [...byRoom.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr', { numeric: true })).forEach(([room, list]) => {
      if (count > 0) c.doc.addPage();
      count++;
      const title = 'Liste d\'affichage';
      const sub = `${longDate(exam.date)} — ${exam.name}`;
      header(c, title, sub);
      const ws = list.flatMap(s => candidateWindows(s, exam));
      const start = Math.min(...ws.map(w => w.start)), end = Math.max(...ws.map(w => w.end));
      const withSpe = list.some(s => studentSpecialtyFor(s, exam));

      // Bandeau : salle en grand, épreuve, jour, horaire, effectif
      c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
      c.doc.rect(M, 53, c.w - 2 * M, 26, 'FD');
      label(c, 'Salle', M + 5, 59);
      c.doc.setFont('times', 'bold'); c.doc.setFontSize(26); c.doc.setTextColor(...NAVY);
      c.doc.text(room, M + 5, 72);
      c.doc.setTextColor(...INK);
      const x2 = M + 62;
      label(c, 'Épreuve', x2, 59);
      c.doc.setFont('helvetica', 'bold'); c.doc.setFontSize(12);
      c.doc.text(exam.name, x2, 65, { maxWidth: c.w - M - x2 - 38 });
      c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(10);
      c.doc.text(`${longDate(exam.date)} · ${plage(start, end)}`, x2, 73);
      label(c, 'Candidats', c.w - M - 30, 59);
      c.doc.setFont('helvetica', 'bold'); c.doc.setFontSize(18);
      c.doc.text(String(list.length), c.w - M - 30, 70);

      const rows = [...list].sort((a, b) => a.nom.localeCompare(b.nom) || a.prenom.localeCompare(b.prenom)).map((s, i) => {
        const w = candidateWindows(s, exam);
        const h = w.length ? plage(Math.min(...w.map(x => x.start)), Math.max(...w.map(x => x.end))) : '';
        return [String(i + 1), s.nom.toUpperCase(), s.prenom, s.classe, ...(withSpe ? [(studentSpecialtyFor(s, exam) || '').toUpperCase()] : []), h, isTT(s) ? 'Tiers-temps' : isAmenage(s) ? 'Aménagé' : ''];
      });
      autoTable(c.doc, {
        ...tableStyle, startY: 85,
        margin: { ...tableStyle.margin, top: 56 },
        head: [['N°', 'Nom', 'Prénom', 'Classe', ...(withSpe ? ['Spécialité'] : []), 'Horaire', 'Aménag.']],
        body: rows,
        styles: { ...tableStyle.styles, minCellHeight: 7, valign: 'middle' },
        columnStyles: withSpe
          ? { 0: { cellWidth: 9, halign: 'right', textColor: GREY }, 1: { cellWidth: 36, fontStyle: 'bold' }, 2: { cellWidth: 28 }, 3: { cellWidth: 20 }, 4: { cellWidth: 26 }, 5: { cellWidth: 34 }, 6: { cellWidth: 'auto', fontSize: 8 } }
          : { 0: { cellWidth: 9, halign: 'right', textColor: GREY }, 1: { cellWidth: 44, fontStyle: 'bold' }, 2: { cellWidth: 34 }, 3: { cellWidth: 24 }, 4: { cellWidth: 36 }, 5: { cellWidth: 'auto', fontSize: 8 } },
        didDrawPage: () => header(c, title, sub),
      });
      let y = (c.doc as any).lastAutoTable.finalY + 12;
      if (y > c.h - 50) { c.doc.addPage(); header(c, title, sub); y = 60; }
      directorSignature(c, Math.max(y, c.h - 62));
    });
  });
  if (!count) { alert('Aucun candidat placé pour cette sélection : faites d\'abord la répartition dans les salles.'); return false; }
  finish(c, filename);
  return true;
}

export function convocationsOralStageEleves(db: DB, filename: string, ids?: string[]) {
  const st = stageOf(db);
  const c = newDoc(db);
  let first = true;
  const title = 'Convocation – oral de stage';
  const passages = [...(st?.passages || [])].filter(p => !ids || ids.includes(p.candidateId));
  const cands = new Map((st?.candidates || []).map(x => [x.id, x]));
  passages
    .map(p => ({ p, s: cands.get(p.candidateId) }))
    .filter((x): x is { p: typeof x.p; s: NonNullable<typeof x.s> } => !!x.s)
    .sort((a, b) => a.s.classe.localeCompare(b.s.classe, 'fr', { numeric: true }) || a.s.nom.localeCompare(b.s.nom) || a.s.prenom.localeCompare(b.s.prenom))
    .forEach(({ p, s }) => {
      if (!first) c.doc.addPage();
      first = false;
      header(c, title, db.session?.label || db.uiState.activeDataset);
      c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
      c.doc.rect(M, 54, c.w - 2 * M, 24, 'FD');
      label(c, 'Élève', M + 5, 61);
      c.doc.setFont('times', 'bold'); c.doc.setFontSize(15);
      c.doc.text(`${s.nom.toUpperCase()} ${s.prenom}`, M + 5, 69);
      label(c, 'Classe', c.w - M - 40, 61);
      c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(11);
      c.doc.text(s.classe || '—', c.w - M - 40, 69);
      c.doc.setFontSize(10);
      c.doc.text('Vous êtes convoqué(e) à l\'oral de présentation de votre stage d\'observation.', M, 88);
      c.doc.text('Présentez-vous devant la salle 10 minutes avant l\'heure de passage, muni(e) de votre rapport de stage.', M, 94);
      autoTable(c.doc, {
        ...tableStyle, startY: 100,
        head: [['Date', 'Heure de passage', 'Salle', 'Stage']],
        body: [[longDate(p.date), `${p.start.replace(':', ' h ')} – ${p.end.replace(':', ' h ')}`, p.room, s.intitule || '—']],
        columnStyles: { 0: { cellWidth: 50 }, 1: { cellWidth: 36 }, 2: { cellWidth: 20, fontStyle: 'bold' } },
      });
      directorSignature(c, Math.max((c.doc as any).lastAutoTable.finalY + 20, c.h - 62));
    });
  if (first) { alert('Aucun élève n\'a de passage à l\'oral de stage.'); return false; }
  finish(c, filename);
  return true;
}

/** Convocations individuelles des professeurs jurés de l'oral de stage (une page par juré). */
export function convocationsOralStageJures(db: DB, filename: string) {
  const st = stageOf(db);
  const c = newDoc(db);
  const cands = new Map((st?.candidates || []).map(x => [x.id, x]));
  const title = 'Convocation – jury de l\'oral de stage';
  let first = true;
  [...db.teachers].sort((a, b) => teacherName(a).localeCompare(teacherName(b))).forEach(t => {
    const name = teacherName(t);
    const mine = (st?.passages || []).filter(p => p.jury.some(j => j && sameTeacher(j, name)))
      .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
    if (!mine.length) return;
    if (!first) c.doc.addPage();
    first = false;
    header(c, title, db.session?.label || db.uiState.activeDataset);
    c.doc.setFillColor(...FILL); c.doc.setDrawColor(...RULE); c.doc.setLineWidth(0.2);
    c.doc.rect(M, 54, c.w - 2 * M, 20, 'FD');
    label(c, 'Destinataire', M + 5, 61);
    c.doc.setFont('times', 'bold'); c.doc.setFontSize(14);
    c.doc.text(`${t.civ} ${t.nom.toUpperCase()} ${t.prenom}`, M + 5, 69);
    label(c, 'Discipline', c.w - M - 55, 61);
    c.doc.setFont('helvetica', 'normal'); c.doc.setFontSize(10.5);
    c.doc.text(t.matiere || '—', c.w - M - 55, 69);
    const minutes = mine.reduce((a, p) => a + toMin(p.end) - toMin(p.start), 0);
    const days = [...new Set(mine.map(p => p.date))];
    c.doc.setFontSize(10);
    c.doc.text(`Vous êtes convoqué(e) comme juré(e) de l'oral de stage des élèves de 3e : ${mine.length} passage(s), ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}.`, M, 84);
    c.doc.text(`Présence ${days.length > 1 ? 'les' : 'le'} ${days.map(d => longDate(d).replace(/^\w/, x => x.toLowerCase())).join(', ')}, 10 minutes avant le premier passage.`, M, 90);
    autoTable(c.doc, {
      ...tableStyle, startY: 96,
      head: [['Date', 'Horaire', 'Salle', 'Élève', 'Classe', 'Stage', 'Autre juré']],
      body: mine.map(p => {
        const s = cands.get(p.candidateId);
        return [longDate(p.date), `${p.start} – ${p.end}`, p.room, s ? `${s.nom} ${s.prenom}` : '—', s?.classe || '', s?.intitule || '', p.jury.filter(j => j && !sameTeacher(j, name)).join(', ') || '—'];
      }),
      styles: { ...tableStyle.styles, fontSize: 8.5 },
      columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 22 }, 2: { cellWidth: 14, fontStyle: 'bold' } },
      didDrawPage: () => header(c, title, db.session?.label || db.uiState.activeDataset),
    });
    directorSignature(c, Math.max((c.doc as any).lastAutoTable.finalY + 14, c.h - 62));
  });
  if (first) { alert('Aucun juré n\'est affecté à l\'oral de stage.'); return false; }
  finish(c, filename);
  return true;
}
