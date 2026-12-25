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
export function buildSpeEmargement(db: DB): jsPDF | null {
  const rows = speRows(db);
  if (!rows.length) return null;
  const doc = new jsPDF({ format: 'a4' });
  const pages = [...group(rows, r => `${examKey(r.exam)}|${r.room}`).values()]
    .sort((a, b) => cmp(a[0].exam.date, b[0].exam.date) || cmp(a[0].exam.name, b[0].exam.name) || cmp(a[0].room, b[0].room));
  pages.forEach((list, i) => {
    if (i) doc.addPage();
    list.sort((a, b) => cmp(a.subject, b.subject) || cmp(nomOf(a.student), nomOf(b.student)));
    autoTable(doc, {
      ...STYLE, startY: 34, margin: { top: 34, bottom: 14 }, rowPageBreak: 'avoid',
      didDrawPage: () => header(doc, db, "LISTE D'ÉMARGEMENT PAR SPÉCIALITÉ", `${examTitle(list[0].exam)} · Salle ${list[0].room}`),
      head: [['N°', 'Nom et prénom', 'Classe', 'Spécialité', 'T.-T.', 'Signature']],
      body: list.map((r, n) => [String(n + 1), nomOf(r.student), r.student.classe, r.subject, isTT(r.student) ? 'Oui' : '', '']),
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 55 }, 2: { cellWidth: 18 }, 3: { cellWidth: 45 }, 4: { cellWidth: 12 } },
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

export function buildSpeRoomRecap(db: DB): jsPDF | null {
  const data = speRoomRecap(speRows(db));
  if (!data.length) return null;
  const doc = new jsPDF({ format: 'a4', orientation: 'landscape' });
  data.forEach((d, i) => {
    if (i) doc.addPage();
    header(doc, db, 'RÉCAPITULATIF PAR SALLE ET SPÉCIALITÉ', examTitle(d.exam));
    autoTable(doc, { ...STYLE, startY: 34, head: [d.head], body: d.body, foot: [d.foot] });
  });
  return doc;
}
