import React, { useMemo, useState } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle, AlertTriangle, Send, Printer, ShieldAlert } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, inputCls } from './ui';
import { contextFromDb } from '../../domain/context';
import { canPublish, countIssues, runChecks } from '../../domain/checks';
import { computeFingerprints, obsoleteConvocations } from '../../domain/versions';
import { STATUS_LABELS, can, defaultMeta, pickDataset, withAudit } from '../../domain/store';
import { makeSnapshot, saveSnapshot } from '../../lib/snapshots';
import { pdfTable } from '../../lib/reports';

export function PublicationControl({ db, updateDb, go }: PageProps) {
  const role = db.uiState.currentRole;
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const groups = useMemo(() => runChecks(ctx, db.session), [ctx, db.session]);
  const counts = countIssues(groups);
  const publishable = canPublish(groups);
  const session = db.session || defaultMeta(db.uiState.activeDataset, db.config.year, db);
  const [open, setOpen] = useState<string | null>(null);
  const [justif, setJustif] = useState<Record<string, string>>({});
  const current = useMemo(() => computeFingerprints(ctx), [ctx]);
  const obsolete = session.publishedFingerprints ? obsoleteConvocations(session.publishedFingerprints, current) : null;
  const studentName = (id: string) => { const s = db.students.find(x => x.id === id); return s ? `${s.nom} ${s.prenom} (${s.classe})` : `Candidat retiré (${id})`; };

  const derogate = (id: string) => {
    const j = (justif[id] || '').trim();
    if (j.length < 10) return alert('Rédigez une justification d\'au moins 10 caractères.');
    updateDb(prev => {
      const s = prev.session || session;
      const derogations = [...(s.derogations || []).filter(d => d.checkId !== id), { checkId: id, justification: j, by: prev.uiState.currentUser || '?', at: new Date().toISOString() }];
      return withAudit({ ...prev, session: { ...s, derogations } }, 'Dérogation', `${id} : ${j}`);
    });
  };
  const removeDerogation = (id: string) => updateDb(prev => withAudit({ ...prev, session: { ...(prev.session || session), derogations: (prev.session?.derogations || []).filter(d => d.checkId !== id) } }, 'Dérogation retirée', id));

  const validate = async () => {
    if (!confirm('Valider la session ? Une copie de la version validée sera conservée.')) return;
    await saveSnapshot(makeSnapshot(db.uiState.activeDataset, db.uiState.currentUser || '?', 'Version validée', pickDataset(db), true));
    updateDb(prev => withAudit({ ...prev, session: { ...(prev.session || session), status: 'valide' } }, 'Validation de la session'));
  };

  const publish = async () => {
    if (!publishable) return;
    const republish = session.status === 'publie';
    if (!confirm(republish ? 'Republier : les convocations actuelles deviennent la référence officielle. Les anciennes convocations diffusées doivent être remplacées.' : 'Publier officiellement les convocations de cette session ?')) return;
    await saveSnapshot(makeSnapshot(db.uiState.activeDataset, db.uiState.currentUser || '?', republish ? 'Republication' : 'Publication', pickDataset(db), true));
    updateDb(prev => withAudit({
      ...prev,
      session: { ...(prev.session || session), status: 'publie', publishedAt: new Date().toISOString(), publishedBy: prev.uiState.currentUser, publishedFingerprints: computeFingerprints(contextFromDb(prev)) },
    }, republish ? 'Republication' : 'Publication', `${Object.keys(current.students).length} convocations candidats, ${Object.keys(current.teachers).length} surveillants`));
  };

  const exportReport = () => pdfTable(db, 'Rapport de contrôle', ['Contrôle', 'Gravité', 'Statut', 'Détail'],
    groups.flatMap(g => g.issues.length
      ? g.issues.map((i, k) => [k === 0 ? g.label : '', k === 0 ? g.severity : '', g.derogation ? `Dérogation : ${g.derogation.justification}` : 'À corriger', i])
      : [[g.label, g.severity, 'Conforme', '']]),
    { filename: `Rapport_controle_${db.uiState.activeDataset}.pdf`, landscape: true, subtitle: `${counts.bloquants} bloquant(s), ${counts.avertissements} avertissement(s)` });

  return (
    <Page title="Contrôle avant publication" subtitle={`Session ${session.label} – statut : ${STATUS_LABELS[session.status]}`} icon={ClipboardCheck}
      actions={<Button variant="secondary" onClick={exportReport}><Printer size={16} />Rapport des conflits (PDF)</Button>}>
      <div className={`p-4 rounded-2xl border flex flex-wrap gap-4 items-center justify-between ${publishable ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50'}`}>
        <div className="flex items-center gap-3">
          {publishable ? <CheckCircle2 className="text-emerald-600" /> : <XCircle className="text-rose-600" />}
          <div>
            <div className="font-bold">{publishable ? 'Publication possible' : `Publication bloquée : ${counts.bloquants} problème(s) bloquant(s)`}</div>
            <div className="text-sm text-slate-600">{counts.avertissements} avertissement(s) – ils n'empêchent pas la publication.</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {session.status === 'preparation' && <Button variant="secondary" disabled={!can(role, 'publier')} onClick={validate}>Valider la session</Button>}
          {(session.status === 'valide' || session.status === 'publie') && (
            <Button disabled={!publishable || !can(role, 'publier')} onClick={publish} title={!can(role, 'publier') ? 'Réservé à la direction et à l\'administrateur' : ''}>
              <Send size={16} />{session.status === 'publie' ? 'Republier' : 'Publier'}
            </Button>
          )}
          {session.status === 'brouillon' && <span className="text-sm text-slate-600">Passez la session « en préparation » dans Sessions d'examen.</span>}
        </div>
      </div>

      {obsolete && (
        <Card title="Convocations publiées devenues obsolètes">
          {obsolete.students.length + obsolete.teachers.length === 0
            ? <p className="text-sm text-emerald-700 font-semibold">Les convocations publiées correspondent au planning actuel.</p>
            : (
              <div className="space-y-3 text-sm">
                <p className="text-rose-800"><AlertTriangle size={16} className="inline mr-1" />Le planning a changé depuis la publication. Régénérez les convocations concernées puis republiez.</p>
                <div className="flex gap-2 flex-wrap">
                  <Button variant="secondary" onClick={() => go?.('convoc-eleves')}>Convocations élèves</Button>
                  <Button variant="secondary" onClick={() => go?.('convoc-profs')}>Convocations surveillants</Button>
                </div>
                {obsolete.students.length > 0 && <details><summary className="cursor-pointer font-semibold">{obsolete.students.length} candidat(s)</summary><ul className="list-disc ml-6 mt-1">{obsolete.students.map(id => <li key={id}>{studentName(id)}</li>)}</ul></details>}
                {obsolete.teachers.length > 0 && <details><summary className="cursor-pointer font-semibold">{obsolete.teachers.length} surveillant(s)</summary><ul className="list-disc ml-6 mt-1">{obsolete.teachers.map(n => <li key={n}>{n}</li>)}</ul></details>}
              </div>
            )}
        </Card>
      )}

      <div className="grid gap-3">
        {groups.map(g => {
          const ok = g.issues.length === 0;
          return (
            <Card key={g.id} className="!p-4">
              <button className="w-full flex flex-wrap items-center gap-3 text-left" onClick={() => setOpen(open === g.id ? null : g.id)} aria-expanded={open === g.id}>
                {ok ? <CheckCircle2 size={18} className="text-emerald-600" /> : g.derogation ? <ShieldAlert size={18} className="text-sky-600" /> : g.severity === 'bloquant' ? <XCircle size={18} className="text-rose-600" /> : <AlertTriangle size={18} className="text-amber-500" />}
                <span className="font-semibold flex-1 min-w-[12rem]">{g.label}</span>
                <Badge tone={ok ? 'good' : g.derogation ? 'info' : g.severity === 'bloquant' ? 'bad' : 'warn'}>{ok ? 'Conforme' : `${g.issues.length} problème(s)`}</Badge>
                <Badge>{g.severity}</Badge>
              </button>
              {open === g.id && !ok && (
                <div className="mt-3 space-y-3">
                  <ul className="text-sm list-disc ml-6 max-h-72 overflow-y-auto">{g.issues.map((i, k) => <li key={k}>{i}</li>)}</ul>
                  {g.severity === 'bloquant' && (
                    g.derogation ? (
                      <div className="text-sm p-3 rounded-xl bg-sky-50 border border-sky-200">
                        Dérogation accordée par {g.derogation.by} le {new Date(g.derogation.at).toLocaleString('fr-FR')} : « {g.derogation.justification} »
                        {can(role, 'deroger') && <Button variant="ghost" onClick={() => removeDerogation(g.id)}>Retirer</Button>}
                      </div>
                    ) : can(role, 'deroger') && (
                      <div className="flex flex-wrap gap-2 items-end">
                        <input className={inputCls + ' flex-1 min-w-[16rem]'} placeholder="Justification de la dérogation (tracée dans le journal)" value={justif[g.id] || ''} onChange={e => setJustif({ ...justif, [g.id]: e.target.value })} />
                        <Button variant="secondary" onClick={() => derogate(g.id)}>Accorder une dérogation</Button>
                      </div>
                    )
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </Page>
  );
}
