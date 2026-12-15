import React, { useMemo, useState } from 'react';
import { LayoutDashboard, AlertTriangle, ArrowRight, Printer } from 'lucide-react';
import { PageProps, Page, Card, Stat, Badge, Button, frDate, inputCls } from './ui';
import { contextFromDb, datasetView, teacherName } from '../../domain/context';
import { runChecks, countIssues } from '../../domain/checks';
import { buildNeeds } from '../../domain/surveillance';
import { candidateWindows, fmtMin, roomIndex, seatFor } from '../../domain/enrollment';
import { computeFingerprints, obsoleteConvocations } from '../../domain/versions';
import { STATUS_LABELS } from '../../domain/store';
import { pdfTable } from '../../lib/reports';
import { DB, ExamDataset } from '../../types';

interface CalEntry { session: string; examIdx: number; name: string; category?: string; date: string; start: number; end: number; rooms: string[]; teachers: string[]; classes: string[] }

function calendar(db: DB): CalEntry[] {
  const all: [string, ExamDataset][] = Object.entries(db.datasets || {}).map(([k, d]) => [k, k === db.uiState.activeDataset ? (db as ExamDataset) : d]);
  const out: CalEntry[] = [];
  all.forEach(([name, d]) => {
    const view = datasetView(name, d);
    const idx = roomIndex(view.distribution, view.distributionParEpreuve);
    view.exams.forEach((exam, examIdx) => {
      let start = Infinity, end = -Infinity;
      const rooms = new Set<string>(), classes = new Set<string>();
      view.students.forEach(s => candidateWindows(s, exam).forEach(w => {
        start = Math.min(start, w.start); end = Math.max(end, w.end);
        const r = seatFor(s.id, exam, idx); if (r) rooms.add(r);
        classes.add(s.classe);
      }));
      if (!isFinite(start)) return;
      const teachers = Object.entries(view.planning).filter(([k, v]) => v && k.startsWith(`${examIdx}_`)).map(([, v]) => v);
      out.push({ session: d.session?.label || name, examIdx, name: exam.name, category: exam.category, date: exam.date, start, end, rooms: [...rooms], teachers: [...new Set(teachers)], classes: [...classes] });
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

export function Dashboard({ db, go }: PageProps) {
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const checks = useMemo(() => runChecks(ctx, db.session), [ctx, db.session]);
  const issues = countIssues(checks);
  const needs = useMemo(() => buildNeeds(ctx, ctx), [ctx]);
  const roomNeeds = needs.filter(n => !n.volant);
  const covered = roomNeeds.filter(n => db.planning[n.key]).length;
  const candidates = db.students.filter(s => db.exams.some(e => candidateWindows(s, e).length)).length;
  const roomsUsed = new Set(roomNeeds.map(n => n.room)).size;
  const generated = db.session?.generatedFingerprints;
  const nbConvocs = generated ? Object.keys(generated.students).length + Object.keys(generated.teachers).length : 0;
  const obsolete = useMemo(() => {
    if (!db.session?.publishedFingerprints) return null;
    return obsoleteConvocations(db.session.publishedFingerprints, computeFingerprints(ctx));
  }, [ctx, db.session?.publishedFingerprints]);

  const cal = useMemo(() => calendar(db), [db]);
  const [f, setF] = useState({ session: '', category: '', classe: '', matiere: '', date: '', salle: '', enseignant: '' });
  const filtered = cal.filter(e =>
    (!f.session || e.session === f.session) && (!f.category || e.category === f.category) &&
    (!f.classe || e.classes.includes(f.classe)) && (!f.matiere || e.name.toLowerCase().includes(f.matiere.toLowerCase())) &&
    (!f.date || e.date === f.date) && (!f.salle || e.rooms.includes(f.salle)) && (!f.enseignant || e.teachers.includes(f.enseignant)));
  const byDate = new Map<string, CalEntry[]>();
  filtered.forEach(e => { if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date)!.push(e); });
  const opt = (vals: string[]) => [...new Set(vals)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));

  const exportRecap = () => pdfTable(db, 'Récapitulatif direction', ['Indicateur', 'Valeur'], [
    ['Session', `${db.session?.label || db.uiState.activeDataset} (${STATUS_LABELS[db.session?.status || 'brouillon']})`],
    ['Candidats', candidates], ['Épreuves', db.exams.length], ['Salles mobilisées', roomsUsed],
    ['Postes de surveillance (salles)', roomNeeds.length], ['Postes pourvus', covered],
    ['Taux de couverture', `${roomNeeds.length ? Math.round(covered / roomNeeds.length * 100) : 100} %`],
    ['Problèmes bloquants', issues.bloquants], ['Avertissements', issues.avertissements],
    ...checks.map(g => [`Contrôle : ${g.label}`, g.issues.length ? `${g.issues.length} problème(s)${g.derogation ? ' – dérogation' : ''}` : 'OK']),
  ], { filename: `Recapitulatif_direction_${db.uiState.activeDataset}.pdf` });

  return (
    <Page title="Tableau de bord" subtitle={`${db.config.schoolName || 'Établissement'} – ${db.session?.label || db.uiState.activeDataset} – ${STATUS_LABELS[db.session?.status || 'brouillon']}`} icon={LayoutDashboard}
      actions={<Button variant="secondary" onClick={exportRecap}><Printer size={16} />Récapitulatif PDF</Button>}>
      {obsolete && (obsolete.students.length + obsolete.teachers.length > 0) && (
        <div role="alert" className="p-4 rounded-2xl border border-rose-200 bg-rose-50 text-rose-900 flex flex-wrap gap-3 items-center justify-between">
          <div className="flex gap-2 items-start"><AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <span><strong>Modification importante après publication :</strong> {obsolete.students.length} convocation(s) candidat et {obsolete.teachers.length} convocation(s) surveillant ne correspondent plus au planning publié.</span>
          </div>
          <Button variant="danger" onClick={() => go?.('publication')}>Voir et republier <ArrowRight size={16} /></Button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Stat label="Candidats" value={candidates} hint={`${db.students.length} élèves dans la session`} />
        <Stat label="Épreuves" value={db.exams.length} />
        <Stat label="Salles mobilisées" value={roomsUsed} hint={`${db.rooms.length} salles définies`} />
        <Stat label="Surveillants nécessaires" value={roomNeeds.length} hint={`+ ${needs.length - roomNeeds.length} volants`} />
        <Stat label="Surveillants affectés" value={covered} tone={covered === roomNeeds.length ? 'good' : 'warn'} />
        <Stat label="Couverture" value={`${roomNeeds.length ? Math.round(covered / roomNeeds.length * 100) : 100} %`} tone={covered === roomNeeds.length ? 'good' : 'warn'} />
        <Stat label="Conflits bloquants" value={issues.bloquants} tone={issues.bloquants ? 'bad' : 'good'} />
        <Stat label="Avertissements" value={issues.avertissements} tone={issues.avertissements ? 'warn' : 'good'} />
        <Stat label="Convocations générées" value={nbConvocs} hint={db.session?.documentsGeneratedAt ? 'Dernière : ' + new Date(Object.values(db.session.documentsGeneratedAt).sort().pop()!).toLocaleString('fr-FR') : 'Aucune'} />
        <Stat label="Documents publiés" value={db.session?.publishedFingerprints ? Object.keys(db.session.publishedFingerprints.students).length + Object.keys(db.session.publishedFingerprints.teachers).length : 0} hint={db.session?.publishedAt ? `Publié le ${new Date(db.session.publishedAt).toLocaleDateString('fr-FR')}` : 'Non publié'} />
      </div>

      <Card title="Problèmes à résoudre" actions={<Button variant="secondary" onClick={() => go?.('publication')}>Contrôle complet <ArrowRight size={16} /></Button>}>
        <ul className="divide-y divide-slate-100">
          {checks.filter(g => g.issues.length).map(g => (
            <li key={g.id} className="py-2 flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={g.derogation ? 'info' : g.severity === 'bloquant' ? 'bad' : 'warn'}>{g.derogation ? 'Dérogation' : g.severity === 'bloquant' ? 'Bloquant' : 'Avertissement'}</Badge>
              <span className="font-semibold">{g.label}</span>
              <span className="text-slate-500">– {g.issues.length} : {g.issues[0]}{g.issues.length > 1 ? '…' : ''}</span>
            </li>
          ))}
          {checks.every(g => !g.issues.length) && <li className="py-2 text-emerald-700 font-semibold">Aucun problème détecté.</li>}
        </ul>
      </Card>

      <Card title="Calendrier des épreuves – toutes sessions">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2 mb-4">
          <select aria-label="Session" className={inputCls} value={f.session} onChange={e => setF({ ...f, session: e.target.value })}><option value="">Toutes sessions</option>{opt(cal.map(c => c.session)).map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Type d'examen" className={inputCls} value={f.category} onChange={e => setF({ ...f, category: e.target.value })}><option value="">Tous types</option>{['DNB', 'BAC', 'EAF', 'Autre'].map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Classe" className={inputCls} value={f.classe} onChange={e => setF({ ...f, classe: e.target.value })}><option value="">Toutes classes</option>{opt(cal.flatMap(c => c.classes)).map(v => <option key={v}>{v}</option>)}</select>
          <input aria-label="Matière" placeholder="Matière…" className={inputCls} value={f.matiere} onChange={e => setF({ ...f, matiere: e.target.value })} />
          <select aria-label="Date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })}><option value="">Toutes dates</option>{opt(cal.map(c => c.date)).map(v => <option key={v} value={v}>{frDate(v)}</option>)}</select>
          <select aria-label="Salle" className={inputCls} value={f.salle} onChange={e => setF({ ...f, salle: e.target.value })}><option value="">Toutes salles</option>{opt(cal.flatMap(c => c.rooms)).map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Enseignant" className={inputCls} value={f.enseignant} onChange={e => setF({ ...f, enseignant: e.target.value })}><option value="">Tous enseignants</option>{opt(db.teachers.map(teacherName)).map(v => <option key={v}>{v}</option>)}</select>
        </div>
        {byDate.size === 0 && <p className="text-sm text-slate-400">Aucune épreuve ne correspond (les épreuves sans candidat inscrit ne sont pas affichées).</p>}
        <div className="space-y-4">
          {[...byDate.entries()].map(([date, list]) => (
            <div key={date}>
              <div className="text-xs font-black uppercase tracking-widest text-slate-500 mb-2">{frDate(date)}</div>
              <div className="grid gap-2">
                {list.map((e, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/50 text-sm">
                    <span className="font-mono font-bold tabular-nums">{fmtMin(e.start)} – {fmtMin(e.end)}</span>
                    <Badge tone="info">{e.session}</Badge>
                    {e.category && <Badge>{e.category}</Badge>}
                    <span className="font-semibold">{e.name}</span>
                    <span className="text-slate-500 text-xs">{e.rooms.length} salle(s) · {e.classes.length} classe(s) · {e.teachers.length} surveillant(s)</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </Page>
  );
}
