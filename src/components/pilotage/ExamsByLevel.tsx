import React, { useState } from 'react';
import { CalendarClock, Plus, Trash2, Wand2, AlertTriangle } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, inputCls, frDate } from './ui';
import { CATEGORY_LABELS, ExamCategory, examTemplate, saturdayOf } from '../../domain/examTemplates';
import { can, isReadOnly, newExamId, withAudit } from '../../domain/store';
import { DB, Exam } from '../../types';
import { timeToMinSafe } from '../../domain/enrollment';

const TABS: { id: ExamCategory | 'Autre'; label: string; niveau: string }[] = [
  { id: 'BAC', label: 'Terminale – bac', niveau: 'Terminale' },
  { id: 'DNB', label: '3e – DNB', niveau: '3e' },
  { id: 'EAF', label: 'Première – EAF', niveau: 'Première' },
  { id: 'Autre', label: 'Autres épreuves', niveau: '' },
];

const catOf = (e: Exam): ExamCategory | 'Autre' => (e.category === 'BAC' || e.category === 'DNB' || e.category === 'EAF' ? e.category : 'Autre');

/**
 * Remplace la liste des épreuves en conservant les surveillances : les clés du planning
 * commencent par l'indice de l'épreuve, elles sont renumérotées (et celles des épreuves
 * supprimées retirées).
 */
export function replaceExams(db: DB, next: Exam[]): DB {
  const newIdx = new Map(next.map((e, i) => [e.id, i]));
  const map = (rec: Record<string, any> = {}) => {
    const out: Record<string, any> = {};
    Object.entries(rec).forEach(([k, v]) => {
      const m = k.match(/^(\d+)_(.*)$/);
      if (!m) { out[k] = v; return; }
      const old = db.exams[Number(m[1])];
      const ni = old?.id !== undefined ? newIdx.get(old.id) : undefined;
      if (ni !== undefined) out[`${ni}_${m[2]}`] = v;
    });
    return out;
  };
  return { ...db, exams: next, planning: map(db.planning), planningLocks: map(db.planningLocks) };
}

export function ExamsByLevel({ db, updateDb }: PageProps) {
  const [tab, setTab] = useState<ExamCategory | 'Autre'>('BAC');
  const [firstDay, setFirstDay] = useState<Record<string, string>>({});
  const readOnly = isReadOnly(db.session) || !can(db.uiState.currentRole, 'modifier');
  const list = db.exams.map((e, i) => ({ e, i })).filter(x => catOf(x.e) === tab)
    .sort((a, b) => a.e.date.localeCompare(b.e.date) || a.e.time.localeCompare(b.e.time));

  const patch = (i: number, p: Partial<Exam>) => updateDb(prev => ({ ...prev, exams: prev.exams.map((e, k) => (k === i ? { ...e, ...p } : e)) }));

  const loadTemplate = () => {
    if (tab === 'Autre') return;
    const day = firstDay[tab];
    if (!day) return alert('Choisissez la date du premier jour d\'épreuves.');
    const existing = db.exams.filter(e => catOf(e) === tab);
    const assigned = Object.keys(db.planning).filter(k => db.planning[k] && existing.some(e => db.exams.indexOf(e) === Number(k.split('_')[0]))).length;
    if (existing.length && !confirm(`Remplacer les ${existing.length} épreuve(s) « ${CATEGORY_LABELS[tab]} » par le modèle ?${assigned ? `\n\n${assigned} surveillance(s) affectée(s) à ces épreuves seront retirées.` : ''}\nLes autres examens ne sont pas modifiés.`)) return;
    updateDb(prev => {
      const kept = prev.exams.filter(e => catOf(e) !== tab);
      return withAudit(replaceExams(prev, [...kept, ...examTemplate(tab, day)]), 'Modèle d\'épreuves appliqué', `${CATEGORY_LABELS[tab]} à partir du ${day}`);
    });
  };

  const add = () => updateDb(prev => replaceExams(prev, [...prev.exams, {
    id: newExamId(), name: 'Nouvelle épreuve', date: list[list.length - 1]?.e.date || new Date().toISOString().slice(0, 10),
    time: '08:00', timeTT: '08:00', durStd: 120, durTT: 160, slots: { std: [], tt: [] }, category: tab,
  }]));

  const remove = (i: number) => {
    const e = db.exams[i];
    const n = Object.keys(db.planning).filter(k => db.planning[k] && Number(k.split('_')[0]) === i).length;
    if (!confirm(`Supprimer l'épreuve « ${e.name} » ?${n ? `\n${n} surveillance(s) affectée(s) seront retirées.` : ''}`)) return;
    updateDb(prev => withAudit(replaceExams(prev, prev.exams.filter((_, k) => k !== i)), 'Épreuve supprimée', e.name));
  };

  // Avertissements de cohérence propres à l'examen
  const warnings: string[] = [];
  list.forEach(({ e }) => {
    if (!e.date || !e.time) warnings.push(`${e.name} : date ou heure manquante.`);
    if (e.durTT < e.durStd) warnings.push(`${e.name} : durée tiers-temps inférieure à la durée standard.`);
    if (/philo/i.test(e.name) && e.date && saturdayOf(e.date) !== e.date) warnings.push(`${e.name} : prévue le ${frDate(e.date)}, et non un samedi.`);
  });
  list.forEach((a, k) => list.slice(k + 1).forEach(b => {
    if (a.e.date !== b.e.date) return;
    if (a.e.specialtySlot && b.e.specialtySlot) return;
    const span = (x: Exam, tt: boolean) => { const s0 = timeToMinSafe(tt ? x.timeTT || x.time : x.time); return [s0, s0 + Number(tt ? x.durTT || x.durStd : x.durStd)]; };
    const clash = (tt: boolean) => { const [s1, e1] = span(a.e, tt), [s2, e2] = span(b.e, tt); return s1 < e2 && s2 < e1; };
    if (clash(false)) warnings.push(`${a.e.name} et ${b.e.name} se chevauchent le ${frDate(a.e.date)}.`);
    else if (clash(true)) warnings.push(`${a.e.name} et ${b.e.name} se chevauchent le ${frDate(a.e.date)} pour les tiers-temps : décalez l'heure tiers-temps.`);
  }));

  const cell = 'px-2 py-2 align-top';
  return (
    <Page title="Épreuves et horaires" subtitle="Un écran par examen. Les modèles sont pré-remplis et restent entièrement modifiables (dates, heures, durées, salle imposée)." icon={CalendarClock}>
      <div className="flex flex-wrap gap-2">
        {TABS.filter(t => t.id !== 'Autre' || db.exams.some(e => catOf(e) === 'Autre')).map(t => (
          <Button key={t.id} variant={tab === t.id ? 'primary' : 'secondary'} onClick={() => setTab(t.id)}>
            {t.label} <Badge tone={tab === t.id ? 'info' : 'neutral'}>{db.exams.filter(e => catOf(e) === t.id).length}</Badge>
          </Button>
        ))}
      </div>

      {tab !== 'Autre' && (
        <Card title={<span className="flex items-center gap-2"><Wand2 size={18} />Modèle {CATEGORY_LABELS[tab]}</span>}>
          <div className="text-sm text-slate-700 space-y-1 mb-4">
            {tab === 'BAC' && <>
              <p><strong>Philosophie</strong> le samedi de la semaine, <strong>Spécialité 1</strong> et <strong>Spécialité 2</strong> : chaque élève compose dans <em>ses</em> spécialités (renseignées à l'import des Terminales).</p>
              <p className="text-xs text-slate-500">Durée selon la spécialité de l'élève : 3 h 30 pour SVT, physique-chimie et NSI ; 4 h pour mathématiques, SES, HGGSP, HLP et LLCER (+ un tiers pour les tiers-temps). Pour les autres spécialités, la durée indiquée ci-dessous s'applique.</p>
            </>}
            {tab === 'EAF' && <p><strong>Français</strong> le matin (4 h), <strong>Mathématiques</strong> l'après-midi (2 h).</p>}
            {tab === 'DNB' && <p>Jour 1 : <strong>Français partie 1</strong> 08h30-10h00 (compréhension, grammaire et <strong>dictée</strong>), <strong>Français partie 2</strong> 10h15-11h45, <strong>Mathématiques</strong> à 14h00. Jour 2 : <strong>Histoire-géographie-EMC</strong> 08h30-10h30, <strong>Sciences</strong> 10h45-11h45. Les tiers-temps commencent la partie suivante après la fin de leur épreuve (heure TT modifiable).</p>}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Premier jour d'épreuves"><input type="date" className={inputCls} value={firstDay[tab] || ''} onChange={e => setFirstDay({ ...firstDay, [tab]: e.target.value })} /></Field>
            <Button disabled={readOnly} onClick={loadTemplate}><Wand2 size={16} />Appliquer le modèle</Button>
          </div>
        </Card>
      )}

      <Card title={`Épreuves – ${TABS.find(t => t.id === tab)!.label}`} actions={<Button disabled={readOnly} onClick={add}><Plus size={16} />Ajouter une épreuve</Button>}>
        {list.length === 0 ? <p className="text-sm text-slate-500">Aucune épreuve. Appliquez le modèle ou ajoutez une épreuve.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500 bg-slate-50">
                <tr>
                  <th className={cell}>Épreuve</th><th className={cell}>Date</th><th className={cell}>Heure</th><th className={cell}>Heure TT</th>
                  <th className={cell}>Durée (min)</th><th className={cell}>Durée TT</th>
                  {tab === 'BAC' && <th className={cell}>Spécialité</th>}
                  <th className={cell}>Discipline (règle de surveillance)</th><th className={cell}>Salle imposée</th><th className={cell}>Surveillance auto</th><th className={cell}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map(({ e, i }) => (
                  <tr key={e.id || i}>
                    <td className={cell}><input aria-label="Nom de l'épreuve" disabled={readOnly} className={inputCls + ' min-w-[13rem]'} value={e.name} onChange={ev => patch(i, { name: ev.target.value })} /></td>
                    <td className={cell}><input aria-label="Date" type="date" disabled={readOnly} className={inputCls + ' min-w-[9.5rem]'} value={e.date} onChange={ev => patch(i, { date: ev.target.value })} /><div className="text-[11px] text-slate-500 mt-1">{frDate(e.date)}</div></td>
                    <td className={cell}><input aria-label="Heure" type="time" disabled={readOnly} className={inputCls + ' min-w-[7.5rem]'} value={e.time} onChange={ev => patch(i, { time: ev.target.value, timeTT: e.timeTT === e.time ? ev.target.value : e.timeTT })} /></td>
                    <td className={cell}><input aria-label="Heure tiers-temps" type="time" disabled={readOnly} className={inputCls + ' min-w-[7.5rem]'} value={e.timeTT} onChange={ev => patch(i, { timeTT: ev.target.value })} /></td>
                    <td className={cell}><input aria-label="Durée" type="number" min={0} disabled={readOnly} className={inputCls + ' min-w-[5.5rem]'} value={e.durStd} onChange={ev => { const v = Number(ev.target.value) || 0; patch(i, { durStd: v, durTT: Math.round(v * 4 / 3) }); }} /></td>
                    <td className={cell}><input aria-label="Durée tiers-temps" type="number" min={0} disabled={readOnly} className={inputCls + ' min-w-[5.5rem]'} value={e.durTT} onChange={ev => patch(i, { durTT: Number(ev.target.value) || 0 })} /></td>
                    {tab === 'BAC' && (
                      <td className={cell}>
                        <select aria-label="Spécialité" disabled={readOnly} className={inputCls + ' min-w-[12rem]'} value={e.specialtySlot || ''} onChange={ev => patch(i, { specialtySlot: ev.target.value ? Number(ev.target.value) as 1 | 2 : undefined })}>
                          <option value="">— (tous)</option><option value="1">Spécialité 1 de l'élève</option><option value="2">Spécialité 2 de l'élève</option>
                        </select>
                      </td>
                    )}
                    <td className={cell}><input aria-label="Discipline" disabled={readOnly || !!e.specialtySlot} className={inputCls + ' min-w-[11rem]'} placeholder={e.specialtySlot ? 'selon les élèves de la salle' : 'ex. Mathématiques'} value={e.specialtySlot ? '' : e.discipline || ''} onChange={ev => patch(i, { discipline: ev.target.value })} /></td>
                    <td className={cell}>
                      <select aria-label="Salle imposée" disabled={readOnly} className={inputCls + ' min-w-[9rem]'} value={e.forcedRoom || ''} onChange={ev => patch(i, { forcedRoom: ev.target.value || undefined })}>
                        <option value="">— (répartition)</option>
                        {db.rooms.map(r => <option key={r.id} value={r.nom}>{r.nom}</option>)}
                      </select>
                    </td>
                    <td className={cell + ' text-center'}><input aria-label="Surveillance automatique" type="checkbox" disabled={readOnly} checked={!e.excludeFromAutoPlanning} onChange={ev => patch(i, { excludeFromAutoPlanning: !ev.target.checked })} /></td>
                    <td className={cell}><Button variant="ghost" disabled={readOnly} title="Supprimer l'épreuve" onClick={() => remove(i)}><Trash2 size={16} /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {warnings.length > 0 && (
          <ul className="mt-4 text-sm text-amber-800 space-y-1">{warnings.map((w, k) => <li key={k} className="flex gap-2"><AlertTriangle size={16} className="shrink-0" />{w}</li>)}</ul>
        )}
        <p className="text-xs text-slate-500 mt-3">La discipline sert à la règle « un professeur ne surveille jamais une épreuve de sa propre discipline » (elle est déduite du nom si elle est vide). Pour les épreuves de spécialité, ce sont les spécialités des élèves de chaque salle qui comptent.</p>
      </Card>
    </Page>
  );
}
