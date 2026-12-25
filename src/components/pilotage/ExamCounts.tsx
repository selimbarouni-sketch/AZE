import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Search } from 'lucide-react';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import type { DB, Exam, Student } from '../../types';
import { takesExam } from '../../domain/enrollment';

type Props = { db: DB };

type ExamCountRow = {
  exam: Exam;
  candidates: Student[];
  byClass: { classe: string; count: number }[];
};

const dateLabel = (value?: string) => {
  if (!value) return 'Date non renseignée';
  const d = new Date(value + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('fr-FR');
};

const safe = (value: unknown) => String(value ?? '').replace(/[\r\n;]+/g, ' ').trim();

export function ExamCounts({ db }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('TOUTES');

  const rows = useMemo<ExamCountRow[]>(() => {
    return (db.exams || []).map(exam => {
      const candidates = (db.students || []).filter(student => takesExam(student, exam));
      const counts = new Map<string, number>();
      candidates.forEach(student => counts.set(student.classe || 'Classe non renseignée', (counts.get(student.classe || 'Classe non renseignée') || 0) + 1));
      const byClass = [...counts.entries()].map(([classe, count]) => ({ classe, count })).sort((a, b) => a.classe.localeCompare(b.classe, 'fr', { numeric: true }));
      return { exam, candidates, byClass };
    }).sort((a, b) => (a.exam.date || '').localeCompare(b.exam.date || '') || (a.exam.time || '').localeCompare(b.exam.time || '') || a.exam.name.localeCompare(b.exam.name, 'fr'));
  }, [db.exams, db.students]);

  const categories = [...new Set(rows.map(r => r.exam.category || 'Autre'))].sort();
  const filtered = rows.filter(row => {
    const text = [row.exam.name, row.exam.category, row.exam.specialty, ...row.byClass.map(x => x.classe)].join(' ').toLocaleLowerCase('fr');
    return (category === 'TOUTES' || (row.exam.category || 'Autre') === category) && text.includes(query.toLocaleLowerCase('fr'));
  });
  const totalEntries = filtered.reduce((sum, row) => sum + row.candidates.length, 0);
  const uniqueStudents = new Set(filtered.flatMap(row => row.candidates.map(s => s.id))).size;

  const exportCsv = () => {
    const lines = [
      ['Date', 'Horaire', 'Épreuve', 'Catégorie', 'Spécialité', 'Classe', 'Nom', 'Prénom', 'Copies à préparer'].join(';'),
      ...filtered.flatMap(row => row.candidates.length
        ? row.candidates.map(student => [dateLabel(row.exam.date), row.exam.time, row.exam.name, row.exam.category || 'Autre', row.exam.specialty || '', student.classe, student.nom, student.prenom, 1].map(safe).join(';'))
        : [[dateLabel(row.exam.date), row.exam.time, row.exam.name, row.exam.category || 'Autre', row.exam.specialty || '', '', '', '', 0].map(safe).join(';')])
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'effectifs-par-epreuve.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Effectifs et copies à préparer par épreuve', 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text([db.session?.label || db.uiState.activeDataset, db.session?.year || db.config.year || '', 'Édité le ' + new Date().toLocaleDateString('fr-FR')].filter(Boolean).join(' · '), 14, 21);
    const body = filtered.flatMap(row => row.candidates.length
      ? row.candidates.map(student => [dateLabel(row.exam.date), row.exam.time || '—', row.exam.name, row.exam.category || 'Autre', student.classe, `${student.nom} ${student.prenom}`, '1'])
      : [[dateLabel(row.exam.date), row.exam.time || '—', row.exam.name, row.exam.category || 'Autre', '—', 'Aucun candidat', '0']]);
    (doc as any).autoTable({
      startY: 27,
      head: [['Date', 'Horaire', 'Épreuve', 'Catégorie', 'Classe', 'Candidat', 'Copies']],
      body,
      theme: 'grid',
      margin: { top: 12, right: 12, bottom: 16, left: 12 },
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.2, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: [31, 58, 95], textColor: 255, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 18 }, 2: { cellWidth: 64 }, 3: { cellWidth: 23 }, 4: { cellWidth: 24 }, 5: { cellWidth: 88 }, 6: { cellWidth: 16 } },
      rowPageBreak: 'avoid',
      showHead: 'everyPage',
    });
    const totalPages = (doc as any).internal.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      (doc as any).setPage(page);
      doc.setFontSize(8);
      doc.text('Page ' + page + ' / ' + totalPages, 280, 202, { align: 'right' });
    }
    doc.save('effectifs-par-epreuve.pdf');
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 no-print">
        <div>
          <p className="text-sm font-semibold text-indigo-700">Secrétariat · Préparation des copies</p>
          <h1 className="text-2xl font-bold text-slate-900">Effectifs par épreuve</h1>
          <p className="mt-1 text-sm text-slate-600">Toutes les épreuves de la session active, sans filtre prédéfini par niveau.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportPdf} className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800"><FileText size={16} /> PDF A4</button>
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><FileSpreadsheet size={16} /> Excel / CSV</button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Printer size={16} /> Imprimer</button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Épreuves affichées</p><p className="mt-1 text-2xl font-bold">{filtered.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Inscriptions aux épreuves</p><p className="mt-1 text-2xl font-bold">{totalEntries}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Élèves uniques concernés</p><p className="mt-1 text-2xl font-bold">{uniqueStudents}</p></div>
      </div>

      <div className="flex flex-wrap gap-3 no-print">
        <label className="relative min-w-[220px] flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher une épreuve ou une classe…" className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm" />
        </label>
        <select value={category} onChange={e => setCategory(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="TOUTES">Toutes les catégories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="space-y-3">
        {filtered.map(row => <details key={row.exam.id || row.exam.name} className="rounded-xl border border-slate-200 bg-white">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">
            {row.exam.name} · {dateLabel(row.exam.date)} · {row.candidates.length} candidat(s)
          </summary>
          <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-600"><tr><th className="px-3 py-2">Classe</th><th className="px-3 py-2">Nom</th><th className="px-3 py-2">Prénom</th><th className="px-3 py-2">Identifiant</th><th className="px-3 py-2">Aménagement</th></tr></thead>
              <tbody>{row.candidates.map(student => <tr key={student.id} className="border-t border-slate-100"><td className="px-3 py-2">{student.classe}</td><td className="px-3 py-2">{student.nom}</td><td className="px-3 py-2">{student.prenom}</td><td className="px-3 py-2">{student.anonymat || student.ine || '—'}</td><td className="px-3 py-2">{student.tt || student.tiersTemps ? 'Tiers-temps' : (student.labels || []).join(', ') || '—'}</td></tr>)}
              {row.candidates.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-500">Aucun candidat inscrit à cette épreuve.</td></tr>}</tbody>
            </table>
          </div>
        </details>)}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="font-semibold text-slate-800">Détail des copies à préparer</h2>
          <p className="text-xs text-slate-500">Une ligne par épreuve et par classe. Un élève inscrit à plusieurs épreuves compte une fois dans chacune.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-100 text-left text-xs font-bold text-slate-700">
              <tr><th className="px-3 py-3">Date</th><th className="px-3 py-3">Horaire</th><th className="px-3 py-3">Épreuve</th><th className="px-3 py-3">Catégorie</th><th className="px-3 py-3">Classe</th><th className="px-3 py-3 text-right">Candidats</th><th className="px-3 py-3 text-right">Copies</th></tr>
            </thead>
            <tbody>
              {filtered.flatMap(row => row.byClass.length
                ? row.byClass.map((c, index) => (
                  <tr key={row.exam.id + '-' + c.classe} className="border-t border-slate-100">
                    {index === 0 && <><td rowSpan={row.byClass.length} className="px-3 py-2 align-top whitespace-nowrap">{dateLabel(row.exam.date)}</td><td rowSpan={row.byClass.length} className="px-3 py-2 align-top whitespace-nowrap">{row.exam.time || '—'}</td><td rowSpan={row.byClass.length} className="px-3 py-2 align-top font-semibold">{row.exam.name}</td><td rowSpan={row.byClass.length} className="px-3 py-2 align-top">{row.exam.category || 'Autre'}</td></>}
                    <td className="px-3 py-2">{c.classe}</td><td className="px-3 py-2 text-right tabular-nums">{c.count}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{c.count}</td>
                  </tr>
                ))
                : [<tr key={row.exam.id || row.exam.name} className="border-t border-slate-100 text-slate-500"><td className="px-3 py-2">{dateLabel(row.exam.date)}</td><td className="px-3 py-2">{row.exam.time || '—'}</td><td className="px-3 py-2 font-semibold">{row.exam.name}</td><td className="px-3 py-2">{row.exam.category || 'Autre'}</td><td className="px-3 py-2">—</td><td className="px-3 py-2 text-right">0</td><td className="px-3 py-2 text-right">0</td></tr>])
              )}
              {filtered.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">Aucune épreuve ne correspond aux filtres.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          body { background: white !important; color: #111827 !important; }
          body * { visibility: hidden !important; }
          #root, #root * { visibility: visible !important; }
          .no-print { display: none !important; }
          #root { position: absolute; inset: 0; width: 100%; }
          section { width: 100% !important; }
          table { width: 100% !important; table-layout: fixed; border-collapse: collapse !important; font-size: 9pt !important; }
          th, td { border: 1px solid #9ca3af !important; padding: 5px !important; overflow-wrap: anywhere; }
          thead { display: table-header-group; }
          tr { break-inside: avoid; page-break-inside: avoid; }
          .overflow-hidden, .overflow-x-auto { overflow: visible !important; }
        }
      `}</style>
    </section>
  );
}
