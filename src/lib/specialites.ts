/**
 * Épreuves de spécialité de Terminale : émargement, effectifs par épreuve et spécialité (tirage des
 * sujets) et récapitulatif salle × spécialité. Une seule source de données pour les trois documents,
 * pour que leurs totaux concordent toujours.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DB, Exam, Student } from '../types';
import { distributionFor, isCned, isTT, levelOf, takesExam } from '../domain/enrollment';
import { studentSpecialtyFor } from '../domain/disciplines';
import { longDate } from './officialDocs';

export const NON_PLACE = 'Non placé';
export interface SpeRow { exam: Exam; room: string; student: Student; subject: string }

const label = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const cmp = (a: string, b: string) => a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
const nomOf = (s: Student) => `${(s.nom || '').toUpperCase()} ${s.prenom || ''}`.trim();

export function speExams(db: DB): Exam[] {
  return db.exams
    .filter(e => e.date && (e.specialtySlot || ((e.category || '').toUpperCase() === 'BAC' && db.students.some(s => s.specialtyChoice?.[e.name]))))
    .sort((a, b) => cmp(a.date, b.date) || cmp(a.time || '', b.time || ''));
}

/** Une ligne par élève et par épreuve de spécialité passée en salle ; les élèves sans salle restent comptés. */
export function speRows(db: DB): SpeRow[] {
  const out: SpeRow[] = [];
  speExams(db).forEach(exam => {
    const rooms = new Map<string, string>();
    Object.entries(distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam))
      .forEach(([room, list]) => (list || []).forEach(s => rooms.set(s.id, room)));
    db.students.forEach(student => {
      if (levelOf(student.classe) !== 'Tle' || !takesExam(student, exam)) return;
      const spec = studentSpecialtyFor(student, exam);
      if (!spec || isCned(spec) || (student.cnedSpecialties || []).includes(spec)) return;
      out.push({ exam, room: rooms.get(student.id) || NON_PLACE, student, subject: label(spec) });
    });
  });
  return out;
}

const group = <T,>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  list.forEach(x => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); });
  return m;
};
const examKey = (e: Exam) => e.id || `${e.name}|${e.date}`;

/** Effectifs d'une épreuve : une ligne par spécialité (le nombre de sujets à imprimer). */
export function speCounts(rows: SpeRow[]) {
  return [...group(rows, r => examKey(r.exam)).values()].map(list => ({
    exam: list[0].exam,
    total: list.length,
    subjects: [...group(list, r => r.subject).entries()]
      .map(([subject, l]) => ({ subject, total: l.length, tt: l.filter(r => isTT(r.student)).length }))
      .sort((a, b) => cmp(a.subject, b.subject)),
  }));
}

/** Tableau croisé salle × spécialité d'une épreuve. */
export function speRoomRecap(rows: SpeRow[]) {
  return [...group(rows, r => examKey(r.exam)).values()].map(list => {
    const subjects = [...new Set(list.map(r => r.subject))].sort(cmp);
    const line = (name: string, l: SpeRow[]) => [name, ...subjects.map(s => String(l.filter(r => r.subject === s).length || '')), String(l.length)];
    return {
      exam: list[0].exam,
      head: ['Salle', ...subjects, 'Total'],
      body: [...group(list, r => r.room).entries()].sort(([a], [b]) => cmp(a, b)).map(([room, l]) => line(room, l)),
      foot: line('TOTAL', list),
    };
  });
}

function header(doc: jsPDF, db: DB, title: string, sub: string) {
  const w = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(`${db.config.schoolName || ''} · ${db.config.year || ''}`, w / 2, 12, { align: 'center' });
  doc.setFontSize(15); doc.text(title, w / 2, 21, { align: 'center' });
  doc.setFontSize(11); doc.text(sub, w / 2, 28, { align: 'center' });
}

const examTitle = (e: Exam) => `${e.name} · ${longDate(e.date)}${e.time ? ` · ${e.time}` : ''}`;
const STYLE = { theme: 'grid' as const, headStyles: { fillColor: [28, 52, 84] as [number, number, number] }, styles: { fontSize: 10, valign: 'middle' as const } };

/** Une page par épreuve et par salle, élèves regroupés par spécialité puis par nom. */
/** Une page par journée, numéro de spécialité et salle, conforme au modèle fourni. */
export function buildSpeEmargement(db: DB): jsPDF | null {
  const rows = speRows(db).filter(r => r.room !== NON_PLACE);
  if (!rows.length) return null;
  const slotOf = (e: Exam): 1 | 2 => e.specialtySlot === 2 || e.name.toLocaleLowerCase('fr').includes('2') ? 2 : 1;
  const pages = [...group(rows, r => `${examKey(r.exam)}|${r.room}`).values()]
    .sort((a, b) => cmp(a[0].exam.date, b[0].exam.date) || slotOf(a[0].exam) - slotOf(b[0].exam) || cmp(a[0].room, b[0].room));
  const doc = new jsPDF({ format: 'a4', orientation: 'portrait' });
  pages.forEach((list, i) => {
    if (i) doc.addPage();
    list.sort((a, b) => cmp(a.subject, b.subject) || cmp(nomOf(a.student), nomOf(b.student)));
    const exam = list[0].exam;
    const slotTitle = `Spécialité ${slotOf(exam)}`;
    const subtitle = `${slotTitle} · ${longDate(exam.date)} · ${exam.time || ''} · Salle ${list[0].room}`;
    header(doc, db, "LISTE D'ÉMARGEMENT PAR SPÉCIALITÉ", subtitle);
    autoTable(doc, {
      ...STYLE, startY: 35, margin: { top: 35, bottom: 18 },
      head: [['N°', 'Nom et prénom', 'Classe', 'Spécialité', 'T.-T.', 'Signature']],
      body: list.map((r, n) => [String(n + 1), nomOf(r.student), r.student.classe, r.subject, isTT(r.student) ? 'Oui' : '', '']),
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 55 },
        2: { cellWidth: 18, halign: 'center' },
        3: { cellWidth: 45 },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 'auto', minCellWidth: 32 },
      },
      styles: { fontSize: 9, minCellHeight: 7, valign: 'middle' },
      didDrawPage: () => {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
        doc.text(`LFI Victor Hugo Djerba · ${db.config.year}`, 14, doc.internal.pageSize.getHeight() - 8);
        doc.text(`Salle ${list[0].room} · ${slotTitle}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
      },
    });
  });
  return doc;
}

export function buildSpeCounts(db: DB): jsPDF | null {
  const data = speCounts(speRows(db));
  if (!data.length) return null;
  const doc = new jsPDF({ format: 'a4' });
  data.forEach((d, i) => {
    if (i) doc.addPage();
    header(doc, db, 'SUJETS À IMPRIMER', examTitle(d.exam));
    autoTable(doc, {
      ...STYLE, startY: 34,
      head: [['Spécialité', "Nombre d'élèves", 'dont tiers-temps']],
      body: d.subjects.map(s => [s.subject, String(s.total), String(s.tt)]),
      foot: [['TOTAL', String(d.total), String(d.subjects.reduce((n, s) => n + s.tt, 0))]],
    });
  });
  return doc;
}

export interface SujetSalleRow {
  id: string;
  exam: Exam;
  room: string;
  level: string;
  subject: string;
  total: number;
  tt: number;
}

/** Comptage des sujets par épreuve, salle, niveau et discipline pour tous les niveaux. */
export function sujetsParSalle(db: DB): SujetSalleRow[] {
  const counts = new Map<string, SujetSalleRow>();
  const specialtyAssignments = suggestedSpeAssignments(db);
  [...db.exams].filter(e => e.date).sort((a, b) => cmp(a.date, b.date) || cmp(a.time || '', b.time || '')).forEach(exam => {
    const roomById = new Map<string, string>();
    Object.entries(distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam))
      .forEach(([room, list]) => (list || []).forEach(s => { if (!roomById.has(s.id)) roomById.set(s.id, room); }));
    db.students.forEach(student => {
      if (!takesExam(student, exam)) return;
      const level = levelOf(student.classe) || student.classe || 'Niveau non renseigné';
      const specialty = level === 'Tle' ? studentSpecialtyFor(student, exam) : undefined;
      if (level === 'Tle' && exam.specialtySlot &&
          (!specialty || isCned(specialty) || (student.cnedSpecialties || []).includes(specialty))) return;
      const proposedRoom = level === 'Tle' && exam.specialtySlot
        ? specialtyAssignments.get(`${examKey(exam)}|${student.id}`) : undefined;
      const room = proposedRoom || roomById.get(student.id) || NON_PLACE;
      const subject = label(specialty || exam.specialty || exam.discipline || exam.name || 'Épreuve');
      const id = [examKey(exam), room, level, subject].join('|');
      const row = counts.get(id) || { id, exam, room, level, subject, total: 0, tt: 0 };
      row.total++;
      if (isTT(student)) row.tt++;
      counts.set(id, row);
    });
  });
  return [...counts.values()].sort((a, b) =>
    cmp(a.exam.date, b.exam.date) || cmp(a.exam.time || '', b.exam.time || '') ||
    cmp(a.room, b.room) || cmp(a.level, b.level) || cmp(a.subject, b.subject));
}

/**
 * Proposition d'organisation des spécialités : conserve chaque groupe de spécialité entier,
 * respecte l'ordre d'apparition des spécialités et regroupe deux spécialités successives par salle.
 * Cette règle reproduit une organisation lisible et limite les changements de salle.
 * La capacité est contrôlée ; une alerte est ajoutée si une paire dépasse la capacité disponible.
 */
/** Affectations proposées des candidats de spécialité : deux spécialités successives par salle. */
export function suggestedSpeAssignments(db: DB): Map<string, string> {
  const assignments = new Map<string, string>();
  const byExam = [...group(speRows(db), r => examKey(r.exam)).values()];
  byExam.forEach(list => {
    const subjects = [...new Set(list.map(r => r.subject))];
    const occupied = [...new Set(list.map(r => r.room).filter(r => r !== NON_PLACE))].sort(cmp);
    const eligible = (db.rooms || []).filter(r => !r.isSpecial && (!r.niveaux?.length || r.niveaux.includes('Tle')))
      .map(r => r.nom).filter(Boolean).sort(cmp);
    // Utilise les salles existantes autorisées pour la Terminale, même si l'ancienne répartition
    // avait concentré tous les candidats dans une seule salle.
    const rooms = eligible.length ? eligible : occupied;
    if (!rooms.length) return;
    subjects.forEach((subject, index) => {
      const room = rooms[Math.floor(index / 2)] || rooms[rooms.length - 1];
      list.filter(r => r.subject === subject).forEach(r => assignments.set(`${examKey(r.exam)}|${r.student.id}`, room));
    });
  });
  return assignments;
}

/**
 * Proposition d'organisation des spécialités : conserve chaque groupe entier et regroupe
 * deux spécialités successives par salle. Les salles existantes et autorisées Terminale
 * sont utilisées dans l'ordre naturel ; la capacité est contrôlée et les dépassements signalés.
 */
export function suggestedSpeRoomRecap(db: DB) {
  const assignments = suggestedSpeAssignments(db);
  return [...group(speRows(db), r => examKey(r.exam)).values()].map(list => {
    const subjects = [...new Set(list.map(r => r.subject))];
    const capacity = new Map((db.rooms || []).map(r => [r.nom, r.capacite]));
    const allocations = new Map<string, SpeRow[]>();
    const warnings: string[] = [];
    list.forEach(r => {
      const room = assignments.get(`${examKey(r.exam)}|${r.student.id}`);
      if (!room) { warnings.push(`${nomOf(r.student)} : aucune salle proposée.`); return; }
      if (!allocations.has(room)) allocations.set(room, []);
      allocations.get(room)!.push(r);
    });
    const body = [...allocations.entries()].sort(([a], [b]) => cmp(a, b)).map(([room, assigned]) => {
      const line = [room, ...subjects.map(s => String(assigned.filter(r => r.subject === s).length || '')), String(assigned.length)];
      const cap = capacity.get(room);
      if (cap && assigned.length > cap) warnings.push(`Salle ${room} : ${assigned.length} candidats proposés pour une capacité de ${cap}.`);
      return line;
    });
    const line = (name: string, l: SpeRow[]) => [name, ...subjects.map(s => String(l.filter(r => r.subject === s).length || '')), String(l.length)];
    return { exam: list[0].exam, head: ['Salle', ...subjects, 'Total'], body, foot: line('TOTAL', list), warnings };
  });
}

/** Tableau de validation des quantités de sujets par salle, tous niveaux confondus. */
export function buildSujetsParSalle(db: DB, rows = sujetsParSalle(db)): jsPDF | null {
  if (!rows.length) return null;
  const doc = new jsPDF({ format: 'a4', orientation: 'landscape' });
  const H = doc.internal.pageSize.getHeight();
  const pageTitle = 'QUANTITÉ DE SUJETS À PRÉPARER PAR SALLE';
  const pageSubtitle = db.session?.label || `Année scolaire ${db.config.year || ''}`;
  const drawPage = () => header(doc, db, pageTitle, pageSubtitle);
  drawPage();
  let y = 36;
  const byExam = [...group(rows, r => examKey(r.exam)).values()];
  byExam.forEach(list => {
    const estimated = 12 + list.length * 7 + 10;
    if (y + estimated > H - 16) {
      doc.addPage();
      drawPage();
      y = 36;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(28, 52, 84);
    const title = examTitle(list[0].exam);
    doc.text(title, 14, y);
    y += 3;
    autoTable(doc, {
      ...STYLE, startY: y,
      margin: { top: 36, bottom: 16 },
      head: [['Salle', 'Niveau', 'Matière / spécialité', 'Nombre de sujets', 'Dont tiers-temps']],
      body: list.map(r => [r.room, r.level, r.subject, String(r.total), String(r.tt)]),
      foot: [['TOTAL', '', '', String(list.reduce((n, r) => n + r.total, 0)), String(list.reduce((n, r) => n + r.tt, 0))]],
      styles: { ...STYLE.styles, fontSize: 8.5, cellPadding: 1.5 },
      didDrawPage: drawPage,
    });
    y = (doc as any).lastAutoTable.finalY + 7;
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 117, 125);
    doc.text(`EXAMENVH · ${db.config.year || ''}`, 14, H - 6);
    doc.text(`Page ${i} / ${pages}`, doc.internal.pageSize.getWidth() - 14, H - 6, { align: 'right' });
  }
  return doc;
}

/** Récapitulatif salle × spécialité pour TOUS les niveaux (3e, 2nde, 1re et Tle).
 * Les candidats de Terminale en spécialité utilisent la proposition de regroupement ;
 * les autres niveaux conservent leur salle issue de la répartition de l'épreuve.
 */
export function buildSpeRoomRecap(db: DB): jsPDF | null {
  const rows = sujetsParSalle(db);
  if (!rows.length) return null;
  const doc = new jsPDF({ format: 'a4', orientation: 'landscape' });
  const H = doc.internal.pageSize.getHeight();
  const pageTitle = 'RÉCAPITULATIF PAR SALLE ET SPÉCIALITÉ';
  const pageSubtitle = db.session?.label || `Année scolaire ${db.config.year || ''}`;
  const drawPage = () => header(doc, db, pageTitle, pageSubtitle);
  drawPage();
  let y = 36;
  const byExam = [...group(rows, r => examKey(r.exam)).values()];
  byExam.forEach(list => {
    const totalHeight = 15 + list.length * 7 + 12;
    if (y + totalHeight > H - 14) {
      doc.addPage();
      drawPage();
      y = 36;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(28, 52, 84);
    doc.text(examTitle(list[0].exam), 14, y);
    y += 3;
    autoTable(doc, {
      ...STYLE,
      startY: y,
      margin: { top: 36, bottom: 16 },
      head: [['Salle', 'Niveau', 'Matière / spécialité', 'Nombre de sujets', 'Dont tiers-temps']],
      body: list.map(r => [r.room, r.level, r.subject, String(r.total), String(r.tt)]),
      foot: [['TOTAL', '', '', String(list.reduce((n, r) => n + r.total, 0)), String(list.reduce((n, r) => n + r.tt, 0))]],
      styles: { ...STYLE.styles, fontSize: 8.5, cellPadding: 1.5 },
      didDrawPage: drawPage,
    });
    y = (doc as any).lastAutoTable.finalY + 7;
  });
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110, 117, 125);
    doc.text(`EXAMENVH · ${db.config.year || ''}`, 14, H - 6);
    doc.text(`Page ${i} / ${pages}`, doc.internal.pageSize.getWidth() - 14, H - 6, { align: 'right' });
  }
  return doc;
}


/** Effectifs de chaque épreuve, détaillés par salle et par classe. */
export function buildExamEffectifs(db: DB): jsPDF | null {
  const exams = [...db.exams].filter(e => e.date).sort((a, b) => cmp(a.date, b.date) || cmp(a.time || '', b.time || '') || cmp(a.name, b.name));
  const byDate = new Map<string, { subject: string; level: string; count: number; tt: number }[]>();
  exams.forEach(exam => {
    const subject = exam.discipline || exam.name;
    const byLevel = new Map<string, Student[]>();
    db.students.filter(student => takesExam(student, exam)).forEach(student => {
      const level = levelOf(student.classe) || student.classe || 'Niveau non renseigné';
      if (!byLevel.has(level)) byLevel.set(level, []);
      byLevel.get(level)!.push(student);
    });
    if (!byDate.has(exam.date)) byDate.set(exam.date, []);
    byLevel.forEach((students, level) => {
      byDate.get(exam.date)!.push({
        subject, level, count: students.length, tt: students.filter(isTT).length,
      });
    });
  });
  const entries = [...byDate.entries()].filter(([, rows]) => rows.length);
  if (!entries.length) return null;
  const doc = new jsPDF({ format: 'a4', orientation: 'landscape' });
  entries.forEach(([date, rawRows], pageIndex) => {
    if (pageIndex) doc.addPage();
    const grouped = new Map<string, { subject: string; level: string; count: number; tt: number }>();
    rawRows.forEach(row => {
      const key = `${label(row.subject)}|${row.level}`;
      const old = grouped.get(key);
      if (old) { old.count += row.count; old.tt += row.tt; }
      else grouped.set(key, { ...row });
    });
    const rows = [...grouped.values()].sort((a, b) => cmp(a.subject, b.subject) || cmp(a.level, b.level));
    const total = rows.reduce((n, row) => n + row.count, 0);
    const tt = rows.reduce((n, row) => n + row.tt, 0);
    header(doc, db, 'RÉCAPITULATIF DES EFFECTIFS PAR MATIÈRE ET NIVEAU', longDate(date));
    autoTable(doc, {
      ...STYLE, startY: 34,
      head: [['Matière / Épreuve', 'Niveau', "Nombre d'élèves", 'Dont tiers-temps']],
      body: rows.map(row => [row.subject, row.level, String(row.count), String(row.tt)]),
      foot: [['TOTAL JOURNÉE', '', String(total), String(tt)]],
      styles: { fontSize: 9, valign: 'middle', cellPadding: 2 },
      columnStyles: { 0: { cellWidth: 105 }, 1: { cellWidth: 48 }, 2: { cellWidth: 48, halign: 'center' }, 3: { cellWidth: 48, halign: 'center' } },
    });
  });
  return doc;
}
