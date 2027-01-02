import React, { useEffect, useMemo, useState } from 'react';
import { Archive, BrainCircuit, Cloud, Download, RefreshCw, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import type { DB } from '../../types';
import type { AuthProvider } from '../../auth/types';
import { withAudit } from '../../domain/store';
import { Page, Card, Button, Badge, inputCls } from './ui';

type ArchiveMeta = { id:string; sessionId:string; label:string; createdAt:string|null; createdBy:string; length:number; status:string };
type Props = { db:DB; updateDb:(fn:(prev:DB)=>DB)=>void; auth:AuthProvider; autoBackup?:boolean };

export function ArchivesIA({db,updateDb,auth,autoBackup=true}:Props) {
  const [archives,setArchives] = useState<ArchiveMeta[]>([]);
  const [question,setQuestion] = useState('');
  const [answer,setAnswer] = useState('');
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [lastSaved,setLastSaved] = useState('');
  const [tab,setTab] = useState<'archives'|'ia'>('archives');
  const current = db.uiState.activeDataset || db.config.examType || 'Session';
  const payload = useMemo(()=>JSON.stringify(db),[db]);

  const call = async <T,>(name:string,data:unknown):Promise<T> => {
    if (auth.mode!=='firebase' || !('callFunction' in auth) || typeof (auth as any).callFunction!=='function') {
      throw new Error('La synchronisation cloud Firebase doit être configurée pour utiliser les archives partagées et Gemini.');
    }
    return (auth as any).callFunction(name,data) as Promise<T>;
  };
  const refresh = async () => {
    setBusy('list'); setError('');
    try { const r=await call<{archives:ArchiveMeta[]}>('examensListerArchives',{limit:60}); setArchives(r.archives||[]); }
    catch(e){setError((e as Error).message)} finally {setBusy('');}
  };
  const save = async (label='Sauvegarde manuelle') => {
    setBusy('save'); setError('');
    try {
      await call('examensArchiverSession',{sessionId:current,label,snapshot:payload,schemaVersion:1});
      setLastSaved(new Date().toLocaleString('fr-FR'));
      await refresh();
    } catch(e){setError((e as Error).message)} finally {setBusy('');}
  };
  useEffect(()=>{ if(auth.mode==='firebase') void refresh(); },[auth.mode]);
  useEffect(()=>{
    if(!autoBackup || auth.mode!=='firebase') return;
    const timer=window.setTimeout(()=>{ if(payload.length<4_000_000) void save('Sauvegarde automatique'); },120000);
    return ()=>window.clearTimeout(timer);
  },[payload,autoBackup,auth.mode]);

  const restore = async (item:ArchiveMeta) => {
    if(!confirm(`Restaurer la sauvegarde « ${item.label} » du ${item.createdAt ? new Date(item.createdAt).toLocaleString('fr-FR') : 'date inconnue'} ?\\n\\nUne copie cloud de l'état actuel sera créée avant restauration. Les données affichées seront remplacées.`)) return;
    setBusy('restore');setError('');
    try {
      await call('examensArchiverSession',{sessionId:current,label:'Sécurité avant restauration',snapshot:payload,schemaVersion:1});
      const r=await call<{snapshot:string}>('examensLireArchive',{archiveId:item.id});
      const parsed=JSON.parse(r.snapshot) as DB;
      if(!parsed || !parsed.config || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.teachers) || !parsed.datasets) throw new Error('Cette archive ne contient pas une sauvegarde EXAMCONTROL complète.');
      updateDb(()=>withAudit(parsed,'Restauration d’archive',`${item.label} – ${item.id}`));
      alert('Session restaurée. Vérifiez les données et la synchronisation.');
    } catch(e){setError((e as Error).message)} finally {setBusy('');}
  };

  const askAI = async () => {
    if(!question.trim()) return;
    setBusy('ia');setError('');setAnswer('');
    // Contexte volontairement agrégé : aucune donnée nominative d'élève ou d'enseignant n'est transmise.
    const context = JSON.stringify({
      session:current, year:db.config.year, examType:db.config.examType,
      totals:{students:db.students.length,teachers:db.teachers.length,rooms:db.rooms.length,exams:db.exams.length,archives:archives.length},
      exams:db.exams.map(e=>({subject:e.name,date:e.date,time:e.time,category:e.category||''})),
      rooms:db.rooms.map(r=>({capacity:r.capacite,accessible:!!r.accessible,special:!!r.isSpecial})),
      surveillanceCount:Object.keys(db.planning||{}).length,
      studentsByClass:Object.entries(db.students.reduce((a,s)=>{a[s.classe]=(a[s.classe]||0)+1;return a;},{} as Record<string,number>)),
      auditRecent:(db.audit||[]).slice(-30).map(e=>({date:e.at,action:e.action,details:e.details||''}))
    });
    try {const r=await call<{answer:string}>('examensAssistantIA',{question:question.trim(),context});setAnswer(r.answer||'Aucune réponse.');}
    catch(e){setError((e as Error).message)} finally {setBusy('');}
  };

  return <Page title="Archives & IA" subtitle="Sauvegardes cloud, historique des sessions, restauration contrôlée et assistant d'analyse." icon={Archive}>
    <div className="flex flex-wrap gap-2">
      <Button variant={tab==='archives'?'primary':'secondary'} onClick={()=>setTab('archives')}><Archive size={16}/>Archives & sauvegardes</Button>
      <Button variant={tab==='ia'?'primary':'secondary'} onClick={()=>setTab('ia')}><BrainCircuit size={16}/>Assistant IA</Button>
      <Button variant="secondary" onClick={refresh} disabled={busy!==' '}><RefreshCw size={15}/>Actualiser</Button>
    </div>
    {auth.mode!=='firebase' && <Card><p className="text-sm text-amber-800">Mode local : les archives partagées Web/Windows et Gemini nécessitent une connexion Firebase commune.</p></Card>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    {tab==='archives' ? <>
      <Card title="Sauvegarde de la session active" actions={<Badge tone={auth.mode==='firebase'?'good':'warn'}>{auth.mode==='firebase'?'Cloud connecté':'Stockage local'}</Badge>}>
        <p className="text-sm text-slate-600 mb-3">Session : <strong>{current}</strong>. La sauvegarde contient les paramètres, les salles, les enseignants et l'ensemble des sessions enregistrées dans l'état courant.</p>
        <div className="flex flex-wrap items-center gap-3"><Button onClick={()=>void save()} disabled={busy!==' '}><Save size={16}/>Sauvegarder maintenant</Button>{lastSaved&&<span className="text-xs text-slate-500">Dernière sauvegarde demandée : {lastSaved}</span>}</div>
      </Card>
      <Card title="Historique des archives" actions={<Button variant="secondary" onClick={()=>void refresh()} disabled={!!busy}><RefreshCw size={15}/>Actualiser</Button>}>
        {archives.length===0?<p className="text-sm text-slate-500">Aucune archive cloud trouvée. Créez une sauvegarde pour démarrer l'historique.</p>:<div className="space-y-2">{archives.map(a=><div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
          <div className="min-w-0"><p className="font-semibold text-sm text-slate-800">{a.label}</p><p className="text-xs text-slate-500">{a.createdAt?new Date(a.createdAt).toLocaleString('fr-FR'):'Date inconnue'} · {a.createdBy||'Utilisateur'} · {(a.length/1024).toFixed(1)} Ko</p></div>
          <Button variant="secondary" disabled={!!busy} onClick={()=>void restore(a)}><RotateCcw size={15}/>Restaurer</Button>
        </div>)}</div>}
      </Card>
      <Card title="Sécurité et synchronisation"><p className="text-sm text-slate-600"><ShieldCheck size={16} className="inline mr-2"/>Les archives sont isolées par compte Firebase. Une copie de l'état actuel est créée avant restauration. La restauration nécessite une confirmation et n'est jamais déclenchée par l'IA.</p></Card>
    </>:<Card title="Assistant intelligent Gemini">
      <p className="text-sm text-slate-600 mb-3">Posez une question sur l'organisation, les effectifs, les épreuves, les salles ou les risques de planning. Le contexte transmis est agrégé et ne contient pas les noms des élèves ou des enseignants.</p>
      <textarea className={inputCls+' min-h-28'} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ex. : repère les risques d'organisation et propose les vérifications prioritaires pour cette session."/>
      <div className="mt-3"><Button onClick={()=>void askAI()} disabled={!!busy||!question.trim()}><BrainCircuit size={16}/>{busy==='ia'?'Analyse…':'Analyser avec Gemini'}</Button></div>
      {answer&&<div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 text-sm whitespace-pre-wrap">{answer}</div>}
      <p className="mt-3 text-xs text-slate-500">Les recommandations sont indicatives. Toute modification doit être vérifiée et validée par un responsable.</p>
    </Card>}
  </Page>;
}
