import React, { useState } from 'react';
import { AlertOctagon, Plus, Printer, Download, Trash2 } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, DataTable, inputCls, frDate } from './ui';
import { can, withAudit } from '../../domain/store';
import { teacherName } from '../../domain/context';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { Incident } from '../../types';

const TYPES: Record<Incident['type'], string> = { absence: 'Absence', retard: 'Retard', incident: 'Incident', amenagement: 'Aménagement' };

export function Incidents({ db, updateDb }: PageProps) {
  const role = db.uiState.currentRole;
  const list = db.incidents || [];
  const [f, setF] = useState({ type: 'absence' as Incident['type'], date: new Date().toISOString().slice(0, 10), studentId: '', teacherName: '', examIdx: '', description: '' });
  const student = (id?: string) => db.students.find(s => s.id === id);

  const add = () => {
    if (!f.description.trim() && f.type !== 'absence') return alert('Décrivez l\'événement.');
    if (!f.studentId && !f.teacherName) return alert('Choisissez un candidat ou un enseignant.');
    const inc: Incident = {
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, type: f.type, date: f.date,
      studentId: f.studentId || undefined, teacherName: f.teacherName || undefined,
      examIdx: f.examIdx === '' ? undefined : Number(f.examIdx), description: f.description.trim(),
      createdAt: new Date().toISOString(), createdBy: db.uiState.currentUser || '?',
    };
    updateDb(prev => withAudit({ ...prev, incidents: [inc, ...(prev.incidents || [])] }, `${TYPES[inc.type]} enregistré(e)`, inc.description));
    setF({ ...f, description: '', studentId: '', teacherName: '' });
  };

  const rows = list.map(i => {
    const s = student(i.studentId);
    return [frDate(i.date), TYPES[i.type], s ? `${s.nom} ${s.prenom} (${s.classe})` : i.teacherName || '', i.examIdx !== undefined ? db.exams[i.examIdx]?.name || '' : '', i.description, `${i.createdBy} – ${new Date(i.createdAt).toLocaleString('fr-FR')}`];
  });

  return (
    <Page title="Absences, incidents et aménagements" subtitle="Suivi daté et tracé de chaque événement de la session." icon={AlertOctagon}
      actions={<>
        <Button variant="secondary" onClick={() => exportXlsx(`Incidents_${db.uiState.activeDataset}.xlsx`, [{ name: 'Incidents', rows: [['Date', 'Type', 'Personne', 'Épreuve', 'Description', 'Saisi par'], ...rows] }])}><Download size={16} />Excel</Button>
        <Button variant="secondary" onClick={() => pdfTable(db, 'Suivi des incidents', ['Date', 'Type', 'Personne', 'Épreuve', 'Description', 'Saisi par'], rows, { filename: `Suivi_incidents_${db.uiState.activeDataset}.pdf`, landscape: true })}><Printer size={16} />PDF</Button>
      </>}>
      {can(role, 'modifier') && (
        <Card title={<span className="flex items-center gap-2"><Plus size={18} />Nouvel enregistrement</span>}>
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <Field label="Type"><select className={inputCls} value={f.type} onChange={e => setF({ ...f, type: e.target.value as Incident['type'] })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
            <Field label="Candidat"><select className={inputCls} value={f.studentId} onChange={e => setF({ ...f, studentId: e.target.value })}><option value="">—</option>{[...db.students].sort((a, b) => a.nom.localeCompare(b.nom)).map(s => <option key={s.id} value={s.id}>{s.nom} {s.prenom} ({s.classe})</option>)}</select></Field>
            <Field label="ou enseignant"><select className={inputCls} value={f.teacherName} onChange={e => setF({ ...f, teacherName: e.target.value })}><option value="">—</option>{db.teachers.map(t => <option key={t.id}>{teacherName(t)}</option>)}</select></Field>
            <Field label="Épreuve"><select className={inputCls} value={f.examIdx} onChange={e => setF({ ...f, examIdx: e.target.value })}><option value="">—</option>{db.exams.map((e, i) => <option key={i} value={i}>{e.name} ({e.date})</option>)}</select></Field>
            <Button onClick={add}>Enregistrer</Button>
          </div>
          <div className="mt-3"><Field label="Description"><textarea className={inputCls} rows={2} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field></div>
        </Card>
      )}
      <Card title={`${list.length} enregistrement(s)`}>
        <DataTable<Incident> rows={list} search={i => `${student(i.studentId)?.nom || ''} ${i.teacherName || ''} ${i.description}`}
          columns={[
            { key: 'd', label: 'Date', render: i => frDate(i.date), sort: i => i.date },
            { key: 't', label: 'Type', render: i => <Badge tone={i.type === 'incident' ? 'bad' : i.type === 'absence' ? 'warn' : 'info'}>{TYPES[i.type]}</Badge>, sort: i => i.type },
            { key: 'p', label: 'Personne', render: i => { const s = student(i.studentId); return s ? `${s.nom} ${s.prenom} (${s.classe})` : i.teacherName; } },
            { key: 'e', label: 'Épreuve', render: i => (i.examIdx !== undefined ? db.exams[i.examIdx]?.name : '') },
            { key: 'x', label: 'Description', render: i => i.description },
            { key: 'a', label: '', render: i => can(role, 'parametres') ? <Button variant="ghost" title="Supprimer" onClick={() => { if (confirm('Supprimer cet enregistrement ?')) updateDb(prev => withAudit({ ...prev, incidents: (prev.incidents || []).filter(x => x.id !== i.id) }, 'Incident supprimé', i.description)); }}><Trash2 size={14} /></Button> : null },
          ]} />
      </Card>
    </Page>
  );
}
