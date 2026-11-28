import React, { useMemo, useState } from 'react';
import { Wand2, CheckCircle2, Download, Printer, Plus, Trash2 } from 'lucide-react';
import { PageProps, Card, Stat, Badge, Button, Field, inputCls, frDate, hours } from './ui';
import { DatesEditor, RoomsEditor, JurorsPool, TeacherSelect } from './oralUi';
import { contextFromDb, teacherName } from '../../domain/context';
import { examinerBusy } from '../../domain/surveillance';
import { DEFAULT_DNB, creneauLabel, dnbDayLabel, dnbJuryKey } from '../../domain/oralDuties';
import { DnbResult, dnbCandidates, jurorConflict, langueOf, scheduleDnb } from '../../domain/oralsExam';
import { LANGUES, teachesLanguage } from '../../domain/disciplines';
import { timeToMinSafe } from '../../domain/enrollment';
import { can, isReadOnly, withAudit } from '../../domain/store';
import { exportXlsx, pdfTable } from '../../lib/reports';
import { DnbOral, OralLangue } from '../../types';

const norm = (s: string) => (s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export function OralDnb({ db, updateDb }: PageProps) {
  const cfg: DnbOral = db.orals?.dnb || DEFAULT_DNB;
  const readOnly = isReadOnly(db.session) || !can(db.uiState.currentRole, 'modifier');
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const env = useMemo(() => ({ teachers: db.teachers, busy: examinerBusy(ctx, 'dnb'), exams: db.exams }), [ctx, db.teachers, db.exams]);
  const [result, setResult] = useState<DnbResult | null>(null);
  const [keepJuries, setKeepJuries] = useState(false);
  const [langFilter, setLangFilter] = useState<'tous' | OralLangue>('tous');

  const save = (patch: Partial<DnbOral>, audit?: string) => updateDb(prev => {
    const next = { ...prev, orals: { ...(prev.orals || {}), dnb: { ...(prev.orals?.dnb || DEFAULT_DNB), ...patch } } };
    return audit ? withAudit(next, audit) : next;
  });
  const candidates = dnbCandidates(db.students).sort((a, b) => a.classe.localeCompare(b.classe, 'fr', { numeric: true }) || a.nom.localeCompare(b.nom));
  const byId = new Map(db.students.map(s => [s.id, s]));
  const passages = result?.passages || cfg.passages;
  const juries = result?.juries || cfg.juries;
  const setLangue = (id: string, l: OralLangue) => updateDb(prev => ({ ...prev, students: prev.students.map(s => (s.id === id ? { ...s, oralLangue: l === 'français' ? undefined : l } : s)) }));

  const run = () => setResult(scheduleDnb(cfg, db.students, env, { keepJuries }));
  const apply = () => { if (!result) return; save({ passages: result.passages, juries: result.juries }, 'Planification de l\'oral du DNB'); setResult(null); };
  const setBoth = (p: DnbOral['passages'], j: Record<string, string[]>) => (result ? setResult({ ...result, passages: p, juries: j }) : save({ passages: p, juries: j }));

  // Groupes (salle × créneau) dans l'ordre chronologique
  const groups = [...new Set(passages.map(p => dnbJuryKey(p.date, p.creneau, p.room)))].sort((a, b) => {
    const [da, ca, ra] = a.split('|'), [dbb, cb, rb] = b.split('|');
    return da.localeCompare(dbb) || Number(ca) - Number(cb) || ra.localeCompare(rb, 'fr', { numeric: true });
  });
  const cellOptions = [...cfg.dates].sort().flatMap(d => cfg.creneaux.map((c, ci) => cfg.rooms.map(r => ({ key: dnbJuryKey(d, ci, r), label: `${dnbDayLabel(d)} · ${creneauLabel(c)} · ${r}` })))).flat();
  const moveStudent = (studentId: string, key: string) => {
    const [date, ci, room] = key.split('|');
    const list = passages.filter(p => p.studentId !== studentId);
    if (key) list.push({ studentId, date, creneau: Number(ci), room });
    setBoth(list, juries);
  };
  const setJuror = (key: string, idx: number, name: string) => {
    const j = [...(juries[key] || ['', ''])];
    while (j.length < 2) j.push('');
    j[idx] = name;
    setBoth(passages, { ...juries, [key]: j });
  };
  const jurorWarn = (key: string, name: string, idx: number): string | null => {
    if (!name) return null;
    const t = db.teachers.find(x => teacherName(x) === name);
    if (!t) return 'Enseignant inconnu';
    const [date, ci] = key.split('|');
    const c = cfg.creneaux[Number(ci)];
    if (!c) return null;
    const w = { date, start: timeToMinSafe(c.start), end: timeToMinSafe(c.end) };
    const conflict = jurorConflict(t, w, env);
    if (conflict) return conflict;
    const other = groups.find(k => k !== key && k.split('|')[0] === date && k.split('|')[1] === ci && (juries[k] || []).some(n => norm(n) === norm(name)));
    if (other) return `Déjà juré en salle ${other.split('|')[2]}`;
    if ((juries[key] || []).filter((n, k) => k !== idx && norm(n) === norm(name)).length) return 'Deux fois dans le même jury';
    return null;
  };
  const langWarn = (key: string) => {
    const langs = [...new Set(passages.filter(p => dnbJuryKey(p.date, p.creneau, p.room) === key).map(p => byId.get(p.studentId)).filter(Boolean).map(s => langueOf(s!)))].filter(l => l !== 'français');
    const jury = (juries[key] || []).map(n => db.teachers.find(t => teacherName(t) === n)).filter(Boolean);
    return langs.filter(l => !jury.some(t => teachesLanguage(t!, l)));
  };

  const exportRows = () => groups.flatMap(k => {
    const [date, ci, room] = k.split('|');
    const j = juries[k] || [];
    return passages.filter(p => dnbJuryKey(p.date, p.creneau, p.room) === k).map(p => {
      const s = byId.get(p.studentId);
      return [s ? `${s.nom} ${s.prenom}` : '?', dnbDayLabel(date), creneauLabel(cfg.creneaux[Number(ci)]), room, j[0] || '', j[1] || '', s ? langueOf(s) : ''];
    });
  });
  const load = new Map<string, number>();
  groups.forEach(k => (juries[k] || []).filter(Boolean).forEach(n => load.set(n, (load.get(n) || 0) + 1)));
  const placed = new Set(passages.map(p => p.studentId));
  const foreign = candidates.filter(s => langueOf(s) !== 'français').length;

  return (
    <div className="space-y-6">
      <Card title="1. Élèves de 3e et langue de présentation du projet">
        <p className="text-sm text-slate-600 mb-3">{candidates.length} élève(s) de 3e, dont {foreign} présentant dans une autre langue que le français. Quand la langue n'est pas le français, un professeur de cette langue est privilégié parmi les deux jurés.</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {(['tous', ...LANGUES] as const).map(l => <Button key={l} variant={langFilter === l ? 'primary' : 'secondary'} onClick={() => setLangFilter(l)}>{l === 'tous' ? 'Tous' : l} ({l === 'tous' ? candidates.length : candidates.filter(s => langueOf(s) === l).length})</Button>)}
        </div>
        <div className="max-h-72 overflow-y-auto border border-slate-100 rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left sticky top-0"><tr><th className="p-2">Élève</th><th className="p-2">Classe</th><th className="p-2">Langue de présentation</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {candidates.filter(s => langFilter === 'tous' || langueOf(s) === langFilter).map(s => (
                <tr key={s.id}>
                  <td className="p-2 font-semibold">{s.nom} {s.prenom}</td>
                  <td className="p-2">{s.classe}</td>
                  <td className="p-1"><select aria-label={`Langue de ${s.nom}`} disabled={readOnly} className={inputCls + ' max-w-[12rem]'} value={langueOf(s)} onChange={e => setLangue(s.id, e.target.value as OralLangue)}>{LANGUES.map(l => <option key={l} value={l}>{l}</option>)}</select></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="2. Dates, créneaux et salles">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <Field label="Dates de l'oral"><DatesEditor dates={cfg.dates} disabled={readOnly} onChange={dates => save({ dates })} /></Field>
            <Field label="Créneaux (1 h par groupe)">
              <div className="space-y-2">
                {cfg.creneaux.map((c, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    <input type="time" aria-label="Début du créneau" className={inputCls + ' max-w-[8rem]'} disabled={readOnly} value={c.start} onChange={e => save({ creneaux: cfg.creneaux.map((x, k) => (k === i ? { ...x, start: e.target.value } : x)) })} />
                    <span>–</span>
                    <input type="time" aria-label="Fin du créneau" className={inputCls + ' max-w-[8rem]'} disabled={readOnly} value={c.end} onChange={e => save({ creneaux: cfg.creneaux.map((x, k) => (k === i ? { ...x, end: e.target.value } : x)) })} />
                    <span className="text-xs text-slate-500">{creneauLabel(c)}</span>
                    {!readOnly && <Button variant="ghost" onClick={() => { if (passages.some(p => p.creneau >= i) && !confirm('Supprimer ce créneau ? Les passages planifiés seront à recalculer.')) return; save({ creneaux: cfg.creneaux.filter((_, k) => k !== i), passages: [], juries: {} }); }}><Trash2 size={14} /></Button>}
                  </div>
                ))}
                {!readOnly && <Button variant="secondary" onClick={() => { const last = cfg.creneaux[cfg.creneaux.length - 1]; const s = last ? last.end : '08:00'; const e = `${String(Math.min(23, Number(s.slice(0, 2)) + 1)).padStart(2, '0')}${s.slice(2)}`; save({ creneaux: [...cfg.creneaux, { start: s, end: e }] }); }}><Plus size={14} />Ajouter un créneau</Button>}
              </div>
            </Field>
          </div>
          <div className="space-y-4">
            <Field label="Salles"><RoomsEditor rooms={cfg.rooms} all={db.rooms} disabled={readOnly} onChange={rooms => save({ rooms })} /></Field>
            <Field label="Élèves par groupe (environ)"><input type="number" min={1} max={10} className={inputCls + ' w-24'} disabled={readOnly} value={cfg.groupSize} onChange={e => save({ groupSize: Math.max(1, Number(e.target.value) || 4) })} /></Field>
            <Field label="Enseignants pouvant être jurés"><JurorsPool selected={cfg.jurors || []} teachers={db.teachers} disabled={readOnly} onChange={jurors => save({ jurors })} /></Field>
            <p className="text-sm text-slate-600">Capacité : {cfg.dates.length * cfg.creneaux.length * cfg.rooms.length} groupe(s), soit {cfg.dates.length * cfg.creneaux.length * cfg.rooms.length * cfg.groupSize} élève(s) pour {candidates.length}.</p>
          </div>
        </div>
      </Card>

      <Card title="3. Planification" actions={<>
        <Button variant="secondary" disabled={!passages.length} onClick={() => exportXlsx('Oral_DNB.xlsx', [{ name: 'Oral DNB', rows: [['Élève', 'Jour', 'Créneau', 'Salle', 'Jury1', 'Jury2', 'Langue'], ...exportRows()] }])}><Download size={16} />Excel</Button>
        <Button variant="secondary" disabled={!passages.length} onClick={() => pdfTable(db, 'Oral du DNB', ['Élève', 'Jour', 'Créneau', 'Salle', 'Jury1', 'Jury2', 'Langue'], [], {
          filename: 'Oral_DNB.pdf', landscape: true,
          groups: [...new Set(passages.map(p => p.date))].sort().map(d => ({ title: dnbDayLabel(d), body: exportRows().filter(r => r[1] === dnbDayLabel(d)) })),
        })}><Printer size={16} />Imprimer</Button>
      </>}>
        <p className="text-sm text-slate-600 mb-3">Groupes d'environ {cfg.groupSize} élèves par créneau et par salle (élèves d'une même langue regroupés), puis 2 jurés par groupe : disponibles (indisponibilités, surveillances, autres jurys), le moins chargés possible, le même jury d'un créneau à l'autre dans une salle quand c'est possible, et un professeur de la langue de présentation si besoin. Tout reste modifiable ci-dessous.</p>
        <div className="flex flex-wrap gap-3 items-center">
          <Button disabled={readOnly || !candidates.length} onClick={run}><Wand2 size={16} />Calculer le planning</Button>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={keepJuries} onChange={e => setKeepJuries(e.target.checked)} />Conserver les jurés déjà saisis</label>
          {result && <><Button variant="secondary" onClick={() => setResult(null)}>Annuler</Button><Button onClick={apply}><CheckCircle2 size={16} />Appliquer</Button></>}
        </div>
        {result && (result.unplaced.length > 0 || result.warnings.length > 0) && (
          <ul className="mt-3 text-sm text-amber-800 list-disc ml-5">
            {result.unplaced.map(u => { const s = byId.get(u.id); return <li key={u.id} className="text-rose-800">{s ? `${s.nom} ${s.prenom}` : u.id} : {u.reason}</li>; })}
            {result.warnings.map((w, k) => <li key={k}>{w}</li>)}
          </ul>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <Stat label="Élèves de 3e" value={candidates.length} />
          <Stat label="Placés" value={placed.size} tone={placed.size >= candidates.length && candidates.length ? 'good' : 'warn'} />
          <Stat label="Groupes" value={groups.length} />
          <Stat label="Jurés mobilisés" value={load.size} hint={load.size ? `${Math.min(...load.values())} à ${Math.max(...load.values())} groupe(s) chacun` : undefined} />
        </div>
      </Card>

      {groups.length > 0 && (
        <Card title={result ? 'Planning proposé (non appliqué)' : 'Planning de l\'oral du DNB'}>
          <div className="space-y-4">
            {groups.map(k => {
              const [date, ci, room] = k.split('|');
              const list = passages.filter(p => dnbJuryKey(p.date, p.creneau, p.room) === k);
              const missing = langWarn(k);
              return (
                <div key={k} className="p-3 rounded-xl border border-slate-200">
                  <div className="flex flex-wrap gap-3 items-start">
                    <div className="min-w-[12rem]"><div className="font-bold">{dnbDayLabel(date)}</div><div className="text-sm">{creneauLabel(cfg.creneaux[Number(ci)])} · salle <strong>{room}</strong></div></div>
                    {[0, 1].map(i => (
                      <div key={i} className="min-w-[14rem]"><TeacherSelect label={`Jury${i + 1}`} disabled={readOnly} value={(juries[k] || [])[i] || ''} teachers={db.teachers} warn={jurorWarn(k, (juries[k] || [])[i] || '', i)} onChange={v => setJuror(k, i, v)} /></div>
                    ))}
                    {missing.length > 0 && <Badge tone="warn">Pas de professeur d'{missing.join(', ')}</Badge>}
                  </div>
                  <table className="w-full text-sm mt-2">
                    <tbody className="divide-y divide-slate-100">
                      {list.map(p => {
                        const s = byId.get(p.studentId);
                        return (
                          <tr key={p.studentId}>
                            <td className="p-1.5 font-semibold w-1/3">{s ? `${s.nom} ${s.prenom}` : 'élève retiré'} <span className="text-xs text-slate-500">{s?.classe}</span></td>
                            <td className="p-1.5 w-28">{s && langueOf(s) !== 'français' ? <Badge tone="info">{langueOf(s)}</Badge> : <span className="text-xs text-slate-400">français</span>}</td>
                            <td className="p-1"><select aria-label="Déplacer l'élève" disabled={readOnly} className={inputCls} value={k} onChange={e => moveStudent(p.studentId, e.target.value)}>
                              <option value="">— retirer du planning —</option>
                              {cellOptions.map(o => <option key={o.key} value={o.key}>{o.label} ({passages.filter(q => dnbJuryKey(q.date, q.creneau, q.room) === o.key).length})</option>)}
                            </select></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
          {candidates.some(s => !placed.has(s.id)) && (
            <div className="mt-4">
              <h4 className="font-semibold text-sm mb-2 text-rose-800">Élèves sans passage</h4>
              <div className="space-y-1">
                {candidates.filter(s => !placed.has(s.id)).map(s => (
                  <div key={s.id} className="flex flex-wrap gap-2 items-center text-sm">
                    <span className="font-semibold min-w-[14rem]">{s.nom} {s.prenom} ({s.classe})</span>
                    <select aria-label="Placer l'élève" disabled={readOnly} className={inputCls + ' max-w-md'} value="" onChange={e => moveStudent(s.id, e.target.value)}>
                      <option value="">Placer dans…</option>
                      {cellOptions.map(o => <option key={o.key} value={o.key}>{o.label} ({passages.filter(q => dnbJuryKey(q.date, q.creneau, q.room) === o.key).length})</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
          {load.size > 0 && <div className="mt-4 flex flex-wrap gap-2">{[...load.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => <Badge key={n}>{n} : {v} groupe(s)</Badge>)}</div>}
        </Card>
      )}
    </div>
  );
}
