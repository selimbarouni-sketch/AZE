import { SUBFOLDERS, saveFile } from '../../lib/examFolder';
import React, { useState } from 'react';
import { Layers, Plus, Play, Trash2, Eraser } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, inputCls, frDate } from './ui';
import { STATUS_LABELS, ROLE_LABELS, canTransition, can, defaultMeta, deleteDataset, emptyDataset, findTestData, removeTestData, resetAllData, nextStatuses, pickDataset, switchDataset, withAudit, newExamId } from '../../domain/store';
import { deleteSnapshotsOf, makeSnapshot, saveSnapshot } from '../../lib/snapshots';
import { SessionMeta, SessionStatus, UserRole, ExamDataset } from '../../types';

const ACTION_LABELS: Record<SessionStatus, string> = {
  brouillon: 'Repasser en brouillon', preparation: 'Repasser en préparation', valide: 'Valider la session',
  publie: 'Publier', termine: 'Marquer terminée', archive: 'Archiver',
};

const TONE: Record<SessionStatus, 'neutral' | 'info' | 'good' | 'warn' | 'bad'> = {
  brouillon: 'neutral', preparation: 'info', valide: 'good', publie: 'good', termine: 'neutral', archive: 'neutral',
};

export function Sessions({ db, updateDb }: PageProps) {
  const role = db.uiState.currentRole;
  const datasets = { ...db.datasets, [db.uiState.activeDataset]: pickDataset(db) };
  const [form, setForm] = useState({ name: '', type: 'DNB' as SessionMeta['examType'], year: db.config.year, copyFrom: '' });

  const create = () => {
    const name = form.name.trim();
    if (!name) return alert('Indiquez un nom de session.');
    if (db.datasets[name]) return alert('Une session porte déjà ce nom.');
    const meta: SessionMeta = { label: name, year: form.year, examType: form.type, status: 'brouillon' };
    const ds: ExamDataset = emptyDataset(meta);
    if (form.copyFrom && datasets[form.copyFrom]) {
      const src = datasets[form.copyFrom];
      ds.exams = src.exams.map(e => ({ ...e, id: newExamId() }));
      ds.students = src.students.map(s => ({ ...s, epreuves: undefined }));
    }
    updateDb(prev => withAudit({ ...prev, datasets: { ...prev.datasets, [prev.uiState.activeDataset]: pickDataset(prev), [name]: ds } }, 'Création de session', name));
    setForm({ ...form, name: '' });
  };

  const setStatus = async (key: string, to: SessionStatus) => {
    if (to === 'publie') return alert('La publication se fait depuis « Contrôle & publication », après vérification.');
    const isActive = key === db.uiState.activeDataset;
    const cur = (isActive ? db.session : db.datasets[key].session) || defaultMeta(key, db.config.year);
    if (!canTransition(cur.status, to)) return;
    if (cur.status === 'publie' && !confirm('Repasser une session publiée en préparation : les convocations diffusées pourront devenir obsolètes. Continuer ?')) return;
    if (to === 'archive') {
      const finalData = isActive ? pickDataset(db) : db.datasets[key];
      try {
        await saveSnapshot(makeSnapshot(key, db.uiState.currentUser || 'Direction', 'Copie finale avant archivage', finalData, true));
      } catch (error) {
        console.error('Échec de la sauvegarde finale avant archivage', error);
        alert('La copie finale n’a pas pu être enregistrée. La session n’a pas été archivée. Vérifiez le stockage du navigateur puis réessayez.');
        return;
      }
    }
    updateDb(prev => {
      const session = { ...cur, status: to };
      const next = isActive ? { ...prev, session } : { ...prev, datasets: { ...prev.datasets, [key]: { ...prev.datasets[key], session } } };
      return withAudit(next, 'Changement de statut', `${key} : ${STATUS_LABELS[cur.status]} → ${STATUS_LABELS[to]}`);
    });
  };

  /** Suppression définitive d'une session, après une double confirmation explicite. */
  const remove = async (key: string) => {
    const d = datasets[key];
    const meta = d.session || defaultMeta(key, db.config.year, d);
    const resume = [
      `${d.students.length} élève(s)`, `${d.exams.length} épreuve(s)`,
      `${Object.values(d.planning || {}).filter(Boolean).length} surveillance(s)`,
      `${Object.values(d.distribution || {}).reduce((a, l) => a + l.length, 0)} placement(s) en salle`,
      d.orals ? 'les oraux (stage, EAF, DNB)' : '', (d.incidents || []).length ? `${d.incidents!.length} incident(s)` : '',
    ].filter(Boolean).join(', ');
    if (!confirm(`Supprimer DÉFINITIVEMENT la session « ${meta.label} » ?\n\nSeront supprimés : ${resume}, ainsi que les versions enregistrées de cette session.\nLes salles et les enseignants (communs à toutes les sessions) sont conservés.\n\nCette action est irréversible. Pensez à « Sauvegarder Projet » avant si vous voulez garder une copie.`)) return;
    const typed = prompt(`Pour confirmer, saisissez exactement le nom de la session :\n${key}`);
    if (typed === null) return;
    if (typed.trim() !== key) { alert('Nom différent : la session n\'a pas été supprimée.'); return; }
    const versions = await deleteSnapshotsOf(key).catch(() => 0);
    updateDb(prev => withAudit(deleteDataset(prev, key), 'Suppression de session', `${key} : ${resume}${versions ? `, ${versions} version(s)` : ''}`));
  };

  /** Copie de sécurité téléchargée avant toute suppression de masse. */
  const backup = (why: string) => {
    const d = new Date().toISOString().slice(0, 10);
    void saveFile(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }), `${d} - Sauvegarde avant ${why}.json`.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), SUBFOLDERS.sauvegardes);
  };
  const testData = findTestData(db);
  const removeTest = () => {
    if (!testData.total) return;
    const nStud = Object.values(testData.students).reduce((a, n) => a + n, 0);
    const detail = [testData.sessions.length && `${testData.sessions.length} session(s) de test (${testData.sessions.join(', ')})`, nStud && `${nStud} élève(s) de test dans vos sessions`, testData.teachers && `${testData.teachers} enseignant(s) de test`, testData.rooms && `${testData.rooms} salle(s) de test`].filter(Boolean).join('\n- ');
    if (!confirm(`Supprimer les données de test ?\n\n- ${detail}\n\nVos vraies données ne sont pas touchées. Une sauvegarde (.json) va être téléchargée d'abord.`)) return;
    backup('suppression des données de test');
    updateDb(prev => { const r = removeTestData(prev); return withAudit(r.db, 'Suppression des données de test', detail.replace(/\n- /g, ' ; ')); });
  };
  const resetAll = () => {
    if (!confirm('Repartir de zéro ?\n\nToutes les sessions, tous les élèves, enseignants et salles seront supprimés. Les paramètres de l\'établissement (nom, logo, signature, textes des documents) et les comptes utilisateurs sont conservés.\n\nUne sauvegarde (.json) va être téléchargée d\'abord.')) return;
    const typed = prompt('Pour confirmer, saisissez EFFACER');
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== 'EFFACER') { alert('Confirmation incorrecte : rien n\'a été supprimé.'); return; }
    backup('remise à zéro');
    updateDb(prev => withAudit(resetAllData(prev), 'Remise à zéro de toutes les données', 'sessions, élèves, enseignants et salles supprimés'));
  };

  const updateMeta = (key: string, patch: Partial<SessionMeta>) => {
    const isActive = key === db.uiState.activeDataset;
    updateDb(prev => {
      const cur = (isActive ? prev.session : prev.datasets[key].session) || defaultMeta(key, prev.config.year);
      const session = { ...cur, ...patch };
      return isActive ? { ...prev, session } : { ...prev, datasets: { ...prev.datasets, [key]: { ...prev.datasets[key], session } } };
    });
  };

  return (
    <Page title="Sessions d'examen" subtitle="Chaque session (DNB blanc, bac blanc, EAF…) a ses propres candidats, épreuves, répartitions et surveillances. Salles et enseignants sont communs." icon={Layers}>
      <p className="text-sm text-slate-600">Connecté(e) : <strong>{db.uiState.currentUser}</strong> – {ROLE_LABELS[role || 'consultation']}. Les comptes et les rôles se gèrent dans Aide &gt; {role === 'admin' ? 'Comptes utilisateurs' : 'Mon compte'}.</p>

      <div className="border-l-4 border-indigo-600 bg-white p-4 text-sm text-slate-700 space-y-1">
        <p className="font-semibold text-slate-800">DNB, bac et EAF pendant la même période</p>
        <p>Créez une seule session « mixte » qui contient les trois examens : la répartition, les surveillances, les oraux et le contrôle traitent alors tout ensemble (salles choisies par niveau, jamais deux niveaux dans une même salle, aucun enseignant à deux endroits).</p>
        <p>Si vous gardez des sessions séparées, l'application vérifie quand même les salles et les enseignants entre les sessions : une salle déjà occupée par une autre session au même moment est évitée et signalée.</p>
      </div>

      <Card title="Sessions">
        <div className="grid gap-3">
          {Object.entries(datasets).map(([key, d]) => {
            const meta = d.session || defaultMeta(key, db.config.year, d);
            const active = key === db.uiState.activeDataset;
            const dates = d.exams.map(e => e.date).filter(Boolean).sort();
            return (
              <div key={key} className={`p-4 rounded-2xl border ${active ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-200'} flex flex-wrap gap-4 items-center justify-between`}>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <input aria-label="Nom affiché" className="font-bold text-slate-800 bg-transparent border-b border-dashed border-slate-300 focus:outline-none" value={meta.label} onChange={e => updateMeta(key, { label: e.target.value })} disabled={!can(role, 'modifier')} />
                    <Badge tone={TONE[meta.status]}>{STATUS_LABELS[meta.status]}</Badge>
                    <Badge>{meta.examType}</Badge>
                    {active && <Badge tone="info">Session active</Badge>}
                  </div>
                  <div className="text-xs text-slate-500">
                    Année {meta.year || '–'} · {d.students.length} élèves · {d.exams.length} épreuves · {dates.length ? `${frDate(dates[0])} → ${frDate(dates[dates.length - 1])}` : 'pas de dates'}
                    {meta.publishedAt && ` · publiée le ${new Date(meta.publishedAt).toLocaleDateString('fr-FR')}`}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <select aria-label="Type d'examen" className={inputCls + ' w-auto'} value={meta.examType} onChange={e => updateMeta(key, { examType: e.target.value as SessionMeta['examType'] })} disabled={!can(role, 'modifier')}>
                    {['DNB', 'BAC', 'EAF', 'MIXTE'].map(t => <option key={t}>{t}</option>)}
                  </select>
                  {nextStatuses(meta.status).filter(s => s !== 'publie').map(s => (
                    <Button key={s} variant="secondary" disabled={!can(role, s === 'valide' || s === 'archive' ? 'publier' : 'modifier')} onClick={() => setStatus(key, s)}>{ACTION_LABELS[s]}</Button>
                  ))}
                  {!active && <Button onClick={() => updateDb(prev => withAudit(switchDataset(prev, key), 'Changement de session active', key))}><Play size={14} />Ouvrir</Button>}
                  {can(role, 'publier') && <Button variant="danger" title="Supprimer définitivement cette session et toutes ses données" onClick={() => remove(key)}><Trash2 size={14} />Supprimer</Button>}
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 mt-3">Une session terminée peut être archivée (lecture seule, toujours consultable) ou supprimée définitivement avec toutes ses données (élèves, épreuves, répartition, surveillances, oraux, incidents, versions). La suppression est réservée à la direction et à l'administrateur et demande une double confirmation.</p>
      </Card>

      {can(role, 'publier') && (
        <Card title={<span className="flex items-center gap-2"><Eraser size={18} />Données de test</span>}>
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex-1 min-w-[16rem] text-slate-700">
                {testData.total
                  ? <>Données de test détectées : {[testData.sessions.length && `${testData.sessions.length} session(s) (${testData.sessions.join(', ')})`, Object.keys(testData.students).length && `${Object.values(testData.students).reduce((a, n) => a + n, 0)} élève(s) dans vos sessions`, testData.teachers && `${testData.teachers} enseignant(s)`, testData.rooms && `${testData.rooms} salle(s)`].filter(Boolean).join(', ')}.</>
                  : 'Aucune donnée de l\'ancien jeu de test n\'est présente.'}
              </p>
              <Button variant="danger" disabled={!testData.total} onClick={removeTest}><Eraser size={14} />Supprimer les données de test</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
              <p className="flex-1 min-w-[16rem] text-slate-600">Vous avez saisi des essais à la main ? « Repartir de zéro » efface toutes les sessions, élèves, enseignants et salles, mais garde les paramètres de l'établissement et les comptes. Une sauvegarde est téléchargée avant.</p>
              <Button variant="secondary" onClick={resetAll}><Trash2 size={14} />Repartir de zéro</Button>
            </div>
          </div>
        </Card>
      )}

      {can(role, 'modifier') && (
        <Card title={<span className="flex items-center gap-2"><Plus size={18} />Nouvelle session</span>}>
          <div className="grid md:grid-cols-4 gap-4 items-end">
            <Field label="Nom"><input className={inputCls} placeholder="Bac blanc février 2027" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Type"><select className={inputCls} value={form.type} onChange={e => setForm({ ...form, type: e.target.value as SessionMeta['examType'] })}>{['DNB', 'BAC', 'EAF', 'MIXTE'].map(t => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Année scolaire"><input className={inputCls} value={form.year} onChange={e => setForm({ ...form, year: e.target.value })} /></Field>
            <Field label="Reprendre épreuves et élèves de"><select className={inputCls} value={form.copyFrom} onChange={e => setForm({ ...form, copyFrom: e.target.value })}><option value="">(session vide)</option>{Object.keys(datasets).map(k => <option key={k}>{k}</option>)}</select></Field>
          </div>
          <div className="mt-4"><Button onClick={create}><Plus size={16} />Créer la session</Button></div>
        </Card>
      )}
    </Page>
  );
}
