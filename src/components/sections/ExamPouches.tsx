import React from 'react';
import { DB, Exam, Student } from '../../types';
import { candidateWindows, distributionFor, levelOf, roomIndex, seatFor, takesExam } from '../../domain/enrollment';
import { studentSpecialtyFor } from '../../domain/disciplines';
import { contextFromDb } from '../../domain/context';
import { buildNeeds } from '../../domain/surveillance';
import { jsPDF } from 'jspdf';
import { Printer, Settings2, RotateCcw, Download, Eye, Palette, FileText, SlidersHorizontal, Save } from 'lucide-react';

type PaletteKey = 'institutionnel' | 'ardoise' | 'emeraude' | 'bordeaux';
type Pouch = { key: string; exam: Exam; examIndex: number; room: string; specialty?: string; students: Student[]; classes: string[]; count: number; supervisors: string[] };
type Design = {
  palette: PaletteKey; accent: string; title: string; department: string; deadline: string;
  font: 'helvetica' | 'times' | 'courier'; showLogo: boolean; showFooter: boolean;
};
const DESIGN_KEY = 'examcontrol-pochettes-design-v1';
const PALETTES: Record<PaletteKey, { label: string; color: string; pale: string; dark: string }> = {
  institutionnel: { label: 'Institutionnel bleu', color: '#17365D', pale: '#EAF0F7', dark: '#102743' },
  ardoise: { label: 'Ardoise moderne', color: '#475569', pale: '#F1F5F9', dark: '#1E293B' },
  emeraude: { label: 'Émeraude', color: '#166534', pale: '#ECFDF3', dark: '#14532D' },
  bordeaux: { label: 'Bordeaux classique', color: '#7F1D3A', pale: '#FDF0F3', dark: '#4C1025' },
};
const DEFAULT_DESIGN: Design = { palette: 'institutionnel', accent: '#17365D', title: 'POCHETTE D’EXAMEN', department: 'DIRECTION PÉDAGOGIQUE • SECRÉTARIAT D’EXAMEN', deadline: '15/01/2027', font: 'helvetica', showLogo: true, showFooter: true };
const fmtDate = (value?: string) => {
  if (!value) return 'À compléter';
  const d = new Date(value + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('fr-FR');
};
const safeName = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();

function buildPouches(db: DB): { pouches: Pouch[]; missingSpecialtyAssignments: number } {
  const result: Pouch[] = [];
  const context = contextFromDb(db);
  const needs = buildNeeds(context, context);
  const supervisorsFor = (room: string, examIndex: number) => [...new Set(needs
    .filter(n => !n.volant && n.room === room && (n.examIdx === examIndex || (n.examIdxs || []).includes(examIndex)))
    .map(n => (db.planning || {})[n.key])
    .filter((name): name is string => !!name && !!name.trim()))];
  const classesFor = (students: Student[]) => [...new Set(students.map(s => s.classe).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));

  // Reprendre exactement la règle de placement du PDF officiel d'émargement :
  // candidateWindows + roomIndex + seatFor. La pochette est ensuite séparée par spécialité.
  const roomLookup = roomIndex(db.distribution || {}, db.distributionParEpreuve);
  const specialtyExamIndexes = new Set<number>();
  let missingSpecialtyAssignments = 0;
  const specialtyGroups = new Map<string, { exam: Exam; examIndex: number; room: string; specialty: string; students: Student[] }>();
  (db.exams || []).forEach((exam, examIndex) => {
    const isSpecialtyExam = !!exam.specialtySlot || (db.students || []).some(student =>
      levelOf(student.classe) === 'Tle' && !!studentSpecialtyFor(student, exam)
    );
    if (!isSpecialtyExam) return;
    specialtyExamIndexes.add(examIndex);
    (db.students || []).forEach(student => {
      if (levelOf(student.classe) !== 'Tle' || !candidateWindows(student, exam).length) return;
      const specialty = studentSpecialtyFor(student, exam) || exam.specialty || exam.discipline;
      if (!specialty) { missingSpecialtyAssignments++; return; }
      const normalized = specialty.trim().toUpperCase();
      if (!normalized || normalized === 'CNED' || (student.cnedSpecialties || []).some(value => value.trim().toUpperCase() === normalized)) return;
      const room = seatFor(student.id, exam, roomLookup);
      if (!room) { missingSpecialtyAssignments++; return; }
      const key = [examIndex, room, normalized].join('::');
      if (!specialtyGroups.has(key)) specialtyGroups.set(key, { exam, examIndex, room, specialty: normalized, students: [] });
      const group = specialtyGroups.get(key)!;
      if (!group.students.some(existing => existing.id === student.id)) group.students.push(student);
    });
  });
  specialtyGroups.forEach(group => {
    result.push({
      key: `${group.exam.id || group.exam.name || group.examIndex}::${group.room}::${safeName(group.specialty)}`,
      exam: group.exam, examIndex: group.examIndex, room: group.room, specialty: group.specialty,
      students: group.students, classes: classesFor(group.students), count: group.students.length,
      supervisors: supervisorsFor(group.room, group.examIndex),
    });
  });

  // Les autres épreuves gardent leur fonctionnement habituel.
  (db.exams || []).forEach((exam, examIndex) => {
    if (specialtyExamIndexes.has(examIndex)) return;
    const assigned = distributionFor(db.students || [], db.distribution || {}, db.distributionParEpreuve, exam);
    Object.entries(assigned).forEach(([room, roster]) => {
      const students = (roster || []).filter(student => takesExam(student, exam));
      if (!students.length) return;
      result.push({
        key: `${exam.id || exam.name || examIndex}::${room}`, exam, examIndex, room,
        students, classes: classesFor(students), count: students.length,
        supervisors: supervisorsFor(room, examIndex),
      });
    });
  });
  const pouches = result.sort((a, b) =>
    (a.exam.date || '').localeCompare(b.exam.date || '') ||
    a.room.localeCompare(b.room, 'fr', { numeric: true }) ||
    (a.specialty || '').localeCompare(b.specialty || '', 'fr') ||
    (a.exam.time || '').localeCompare(b.exam.time || '') ||
    a.exam.name.localeCompare(b.exam.name, 'fr'));
  return { pouches, missingSpecialtyAssignments };
}

async function logoAsPng(dataUrl?: string): Promise<string | undefined> {
  if (!dataUrl) return undefined;
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1200 / image.naturalWidth, 1200 / image.naturalHeight, 1);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
        const context = canvas.getContext('2d');
        if (!context) return resolve(undefined);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      } catch { resolve(undefined); }
    };
    image.onerror = () => resolve(undefined);
    image.src = dataUrl;
  });
}

function drawPouch(pdf: jsPDF, pouch: Pouch, db: DB, design: Design, copies: number, logo?: string) {
  const margin = 12, right = 198, width = right - margin;
  const palette = { ...PALETTES[design.palette], color: design.accent || PALETTES[design.palette].color };
  const ink = '#172033', muted = '#64748B';
  const rgb = (hex: string) => { const h = hex.replace('#', ''); return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)] as [number,number,number]; };
  const fill = (hex: string) => pdf.setFillColor(...rgb(hex));
  const stroke = (hex: string) => pdf.setDrawColor(...rgb(hex));
  const textColor = (hex: string) => pdf.setTextColor(...rgb(hex));
  const box = (x:number,y:number,w:number,h:number,label:string,value:string,opts:{shade?:boolean;valueSize?:number}={}) => {
    fill(opts.shade ? palette.pale : '#FFFFFF'); stroke('#CBD5E1'); pdf.setLineWidth(0.22); pdf.roundedRect(x,y,w,h,1,1,'FD');
    textColor(muted); pdf.setFont(design.font,'bold'); pdf.setFontSize(5.8); pdf.text(label.toUpperCase(),x+2.5,y+3.7);
    textColor(ink); pdf.setFont(design.font,'bold'); pdf.setFontSize(opts.valueSize || 8);
    const lines = pdf.splitTextToSize(value || ' ', w-5); pdf.text(lines.slice(0,1),x+2.5,y+8.4);
  };
  const section = (y:number,n:string,title:string) => {
    fill(palette.color); pdf.roundedRect(margin,y,width,5,0.8,0.8,'F');
    textColor('#FFFFFF'); pdf.setFont(design.font,'bold'); pdf.setFontSize(7.2); pdf.text(n+'  '+title.toUpperCase(),margin+2.5,y+3.6);
  };
  // Cadre extérieur de la feuille A4, tracé en premier pour ne jamais recouvrir le contenu.
  stroke('#94A3B8'); pdf.setLineWidth(0.45); pdf.rect(5,5,200,287);
  let y=8;
  // Le logo est seul, centré en haut de page ; les informations viennent en dessous.
  if (design.showLogo && logo) {
    try {
      // Même gabarit que les pochettes/convocations : logo centré sur 80 mm,
      // avec conservation du ratio pour éviter toute déformation.
      const props = pdf.getImageProperties(logo);
      const maxW = 80, maxH = 16;
      const scale = Math.min(maxW / props.width, maxH / props.height);
      const logoW = props.width * scale, logoH = props.height * scale;
      pdf.addImage(logo,'PNG',(210-logoW)/2,10,logoW,logoH,undefined,'FAST');
    } catch { /* Le document reste imprimable sans logo si le fichier est invalide. */ }
  }
  y+=21;
  textColor(muted); pdf.setFont(design.font,'bold'); pdf.setFontSize(6.5); pdf.text(design.department,105,y+2,{align:'center',maxWidth:185});
  textColor(palette.dark); pdf.setFont(design.font,'bold'); pdf.setFontSize(14); pdf.text(design.title,105,y+9,{align:'center',maxWidth:185});
  textColor(muted); pdf.setFont(design.font,'normal'); pdf.setFontSize(7); pdf.text(db.config.schoolName || 'Établissement scolaire',105,y+14,{align:'center',maxWidth:185});
  textColor(palette.color); pdf.setFont(design.font,'bold'); pdf.setFontSize(6.5); pdf.text('SESSION : '+(db.session?.label || db.config.examType || 'Session').toUpperCase().slice(0,22)+' • '+(db.session?.year || db.config.year || ''),105,y+19,{align:'center'});
  y+=25;

  section(y,'1.','Identification de l’épreuve'); y+=6;
  const gap=3, half=(width-gap)/2;
  box(margin,y,half,11,'Épreuve / spécialité',pouch.specialty ? `${pouch.exam.name} • ${pouch.specialty}` : pouch.exam.name+(pouch.exam.specialty?' • '+pouch.exam.specialty:''),{valueSize:8}); box(margin+half+gap,y,half,11,'Date',fmtDate(pouch.exam.date)); y+=13;
  box(margin,y,half,11,'Niveau / classe(s)',pouch.classes.join(', ')||'À compléter'); box(margin+half+gap,y,half,11,'Horaire',pouch.exam.time||'À compléter'); y+=13;
  box(margin,y,half,11,'Salle d’examen',pouch.room,{shade:true,valueSize:9}); 
  const duration=Number(pouch.exam.durStd||0);
  box(margin+half+gap,y,half,11,'Durée',duration?`${Math.floor(duration/60)} h ${String(duration%60).padStart(2,'0')} min`:'À compléter'); y+=14;

  section(y,'2.','Effectifs & contrôle des copies'); y+=6;
  const statGap=2, statW=(width-statGap*3)/4;
  box(margin,y,statW,12,'Inscrits',String(pouch.count),{shade:true,valueSize:12});
  box(margin+statW+statGap,y,statW,12,'Présents','________',{valueSize:9});
  box(margin+(statW+statGap)*2,y,statW,12,'Absents','________',{valueSize:9});
  box(margin+(statW+statGap)*3,y,statW,12,'Copies rendues','________',{valueSize:8}); y+=14;
  fill('#FFFFFF'); stroke('#CBD5E1'); pdf.roundedRect(margin,y,width,14,1,1,'FD');
  textColor(ink); pdf.setFont(design.font,'bold'); pdf.setFontSize(6.2); pdf.text('NOMS ET PRÉNOMS DES ÉLÈVES ABSENTS (OU INCIDENTS ÉVENTUELS) :',margin+2.5,y+4);
  y+=16;

  section(y,'3.','Équipe de surveillance'); y+=6;
  const supervisors=pouch.supervisors.length?pouch.supervisors:['Surveillant 1 : à affecter','Surveillant 2 : à affecter'];
  const rows=Math.max(2,supervisors.length);
  const rowH=10;
  supervisors.forEach((name,i)=>{
    const rowName=name || `Surveillant ${i+1}`;
    box(margin,y,half,rowH,`Surveillant ${i+1} – Nom & prénom`,rowName,{valueSize:7.5});
    box(margin+half+gap,y,half,rowH,'Émargement / signature','');
    y+=rowH+1;
  });
  y+=2;

  section(y,'4.','Suivi de la correction & remise'); y+=6;
  box(margin,y,half,11,'Nom du correcteur',''); box(margin+half+gap,y,half,11,'Date & signature de retrait',''); y+=13;
  box(margin,y,half,11,'Date limite de remise des rapports',design.deadline); box(margin+half+gap,y,half,11,'Date & signature de retour des copies',''); y+=13;
  box(margin,y,width,10,'Observations du secrétariat',''); y+=13;

  textColor(palette.dark); pdf.setFont(design.font,'bold'); pdf.setFontSize(7); pdf.text('CONTENU VÉRIFIÉ DE LA POCHETTE :',margin,y); y+=5;
  pdf.setFont(design.font,'normal'); pdf.setFontSize(7);
  ['Sujets restants','Copies corrigées','Feuille d’émargement','Rapport (si incident)'].forEach((label,i)=>{
    const x=margin+(i%2)*91, yy=y+Math.floor(i/2)*6;
    stroke('#475569'); pdf.rect(x,yy-2.5,3,3); textColor(ink); pdf.text(label,x+5,yy);
  });
  y+=13;
  fill(palette.pale); stroke(palette.color); pdf.roundedRect(margin,y,width,11,1,1,'FD');
  textColor(palette.dark); pdf.setFont(design.font,'bold'); pdf.setFontSize(7); pdf.text('QUANTITÉ À PLACER DANS L’ENVELOPPE',margin+3,y+4.5);
  pdf.setFontSize(12); pdf.text(String(copies),right-4,y+8,{align:'right'});
  if(design.showFooter){
    textColor(muted); pdf.setFont(design.font,'normal'); pdf.setFontSize(6);
    pdf.text(`${db.config.city?db.config.city+' • ':''}${db.config.schoolName||'EXAMCONTROL'} | Document de suivi interne`,105,291,{align:'center'});
  }
}

interface Props { db: DB }
export function ExamPouches({ db }: Props) {
  const [design,setDesign] = React.useState<Design>(() => {
    try { return { ...DEFAULT_DESIGN, ...JSON.parse(localStorage.getItem(DESIGN_KEY) || '{}') }; } catch { return DEFAULT_DESIGN; }
  });
  const [copies,setCopies] = React.useState<Record<string,number>>({});
  const [dateFilter,setDateFilter] = React.useState('ALL');
  const [examFilter,setExamFilter] = React.useState('ALL');
  const [roomFilter,setRoomFilter] = React.useState('ALL');
  const [selected,setSelected] = React.useState<string>('');
  const [customizing,setCustomizing] = React.useState(false);
  const [savedDesign,setSavedDesign] = React.useState(true);
  React.useEffect(()=>{ setSavedDesign(false); },[design]);
  const saveDesign=()=>{ try { localStorage.setItem(DESIGN_KEY,JSON.stringify(design)); setSavedDesign(true); } catch { setSavedDesign(false); } };
  const pouchBuild = React.useMemo(()=>buildPouches(db),[db]);
  const pouches = pouchBuild.pouches;
  const dates = [...new Set(pouches.map(p=>p.exam.date).filter(Boolean))].sort();
  const exams = [...new Set(pouches.map(p=>p.exam.name))].sort((a,b)=>a.localeCompare(b,'fr'));
  const rooms = [...new Set(pouches.map(p=>p.room))].sort((a,b)=>a.localeCompare(b,'fr',{numeric:true}));
  const filtered = pouches.filter(p=>(dateFilter==='ALL'||p.exam.date===dateFilter)&&(examFilter==='ALL'||p.exam.name===examFilter)&&(roomFilter==='ALL'||p.room===roomFilter));
  const terminaleSpecialtyPouches = filtered.filter(p => !!p.specialty);
  const active = filtered.find(p=>p.key===selected) || filtered[0];
  React.useEffect(()=>{ if(active && selected!==active.key) setSelected(active.key); },[active?.key]);
  const quantity = (p:Pouch)=>copies[p.key] ?? p.count;
  const updateDesign = (patch:Partial<Design>)=>setDesign(prev=>({...prev,...patch}));
  const exportPdf = async (items:Pouch[]) => {
    if(!items.length) return;
    if(items.some(p => !!p.specialty) && pouchBuild.missingSpecialtyAssignments > 0) {
      alert(`Génération annulée : ${pouchBuild.missingSpecialtyAssignments} candidat(s) de Terminale à une épreuve de spécialité n'ont pas de salle affectée. Corrigez la répartition avant de générer les pochettes.`);
      return;
    }
    const pdf = new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
    const logo = design.showLogo ? await logoAsPng(db.config.logo) : undefined;
    items.forEach((p,i)=>{ if(i) pdf.addPage(); drawPouch(pdf,p,db,design,quantity(p),logo); });
    const session=safeName(db.session?.label || db.config.examType || 'session');
    pdf.save(`pochettes-examen-${session}-${safeName(db.config.year || db.session?.year || 'session')}.pdf`);
  };
  const resetQuantities=()=>setCopies({});
  const fieldClass='w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
  const labelClass='mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500';
  const accent=design.accent || PALETTES[design.palette].color;
  return <div className="mx-auto max-w-7xl space-y-5">
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div><div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-500"><FileText size={15}/> Secrétariat d’examen</div><h1 className="text-2xl font-black tracking-tight text-slate-900">Pochettes d’examen</h1><p className="mt-1 text-sm text-slate-500">Une fiche A4 par épreuve et par salle ; pour la Terminale, une pochette distincte par spécialité, jour et salle.</p></div>
      <div className="flex flex-wrap gap-2"><button onClick={()=>setCustomizing(v=>!v)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><Settings2 size={16}/> Personnaliser</button><button onClick={()=>resetQuantities()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><RotateCcw size={16}/> Réinitialiser</button><button onClick={()=>exportPdf(terminaleSpecialtyPouches)} disabled={!terminaleSpecialtyPouches.length} className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-800 disabled:opacity-40"><Download size={16}/> Pochettes Terminale ({terminaleSpecialtyPouches.length})</button><button onClick={()=>exportPdf(filtered)} disabled={!filtered.length} className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-40" style={{background:accent}}><Download size={16}/> PDF groupé ({filtered.length})</button></div>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[['Pochettes',pouches.length],['Élèves inscrits',pouches.reduce((n,p)=>n+p.count,0)],['Salles concernées',rooms.length],['Quantités modifiées',Object.keys(copies).filter(k=>copies[k]!==pouches.find(p=>p.key===k)?.count).length]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div><div className="mt-1 text-2xl font-black text-slate-900">{value}</div></div>)}
    </div>
    {pouchBuild.missingSpecialtyAssignments > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">Attention : {pouchBuild.missingSpecialtyAssignments} candidat(s) de Terminale en spécialité ne sont affectés à aucune salle. L’export des pochettes de spécialité est bloqué jusqu’à correction de la répartition.</div>}
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)]">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2"><SlidersHorizontal size={17}/><h2 className="font-bold text-slate-900">Liste des pochettes</h2></div>
        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          <select className={fieldClass} value={dateFilter} onChange={e=>setDateFilter(e.target.value)}><option value="ALL">Toutes les dates</option>{dates.map(d=><option key={d} value={d}>{fmtDate(d)}</option>)}</select>
          <select className={fieldClass} value={examFilter} onChange={e=>setExamFilter(e.target.value)}><option value="ALL">Toutes les épreuves</option>{exams.map(e=><option key={e} value={e}>{e}</option>)}</select>
          <select className={fieldClass} value={roomFilter} onChange={e=>setRoomFilter(e.target.value)}><option value="ALL">Toutes les salles</option>{rooms.map(r=><option key={r} value={r}>{r}</option>)}</select>
        </div>
        {!filtered.length ? <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center"><FileText className="mx-auto mb-2 text-slate-400"/><p className="font-bold text-slate-700">Aucune pochette à générer</p><p className="mt-1 text-sm text-slate-500">Vérifiez les épreuves, les inscriptions et les répartitions dans les salles.</p></div> :
        <div className="max-h-[620px] space-y-2 overflow-y-auto pr-1">{filtered.map(p=><div key={p.key} className={`rounded-xl border p-3 transition ${active?.key===p.key?'border-slate-400 bg-slate-50':'border-slate-200'}`}>
          <button onClick={()=>setSelected(p.key)} className="w-full text-left"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="truncate font-bold text-slate-900">{p.specialty || p.exam.name}</div><div className="mt-1 text-xs text-slate-500">{fmtDate(p.exam.date)} • {p.exam.time || 'Horaire à compléter'} • Salle {p.room}{p.specialty ? ' • Terminale' : ''}</div><div className="mt-1 text-xs text-slate-500">{p.classes.join(', ')}</div></div><span className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-black" style={{background:PALETTES[design.palette].pale,color:PALETTES[design.palette].dark}}>{p.count} inscrits</span></div></button>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3"><label className="flex items-center gap-2 text-xs font-bold text-slate-600">Sujets à placer <input type="number" min="0" max="999" value={quantity(p)} onChange={e=>setCopies(prev=>({...prev,[p.key]:Math.max(0,Math.floor(Number(e.target.value)||0))}))} className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-sm font-black text-slate-900"/></label><button onClick={()=>exportPdf([p])} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-white"><Printer size={14}/> Imprimer cette pochette</button></div>
        </div>)}</div>}
      </section>
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-slate-100 p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><div className="flex items-center gap-2 font-bold text-slate-800"><Eye size={17}/> Aperçu avant impression</div>{active&&<span className="text-xs text-slate-500">A4 • Portrait</span>}</div>
        {active ? <div className="mx-auto max-w-[430px] border-2 border-slate-400 bg-white p-4 shadow-lg sm:p-6" style={{aspectRatio:'210/297',fontFamily:design.font==='times'?'Georgia,serif':design.font==='courier'?'monospace':'Arial,sans-serif'}}>
          <div className="flex flex-col items-center border-b-2 pb-3 text-center" style={{borderColor:accent}}>
            {design.showLogo&&db.config.logo&&<img src={db.config.logo} alt="Logo établissement" className="mb-2 h-16 max-w-[180px] object-contain"/>}
            <div className="text-[7px] font-bold uppercase tracking-wide text-slate-500">{design.department}</div><div className="mt-1 text-base font-black" style={{color:accent}}>{design.title}</div><div className="text-[8px] text-slate-500">{db.config.schoolName}</div><div className="mt-1 text-[7px] font-bold" style={{color:accent}}>SESSION : {db.session?.label||db.config.examType} • {db.config.year}</div>
          </div>
          <div className="mt-3 space-y-2 text-[8px] text-slate-700">
            {['1. IDENTIFICATION DE L’ÉPREUVE','2. EFFECTIFS & CONTRÔLE DES COPIES','3. ÉQUIPE DE SURVEILLANCE','4. SUIVI DE LA CORRECTION & REMISE'].map((s,i)=><div key={s}><div className="rounded px-2 py-1 font-black text-white" style={{background:accent}}>{s}</div>{i===0?<div className="grid grid-cols-2 gap-2 py-2"><div><b>ÉPREUVE / MATIÈRE :</b><br/>{active.specialty ? `${active.exam.name} • ${active.specialty}` : active.exam.name}</div><div><b>DATE :</b><br/>{fmtDate(active.exam.date)}</div><div><b>NIVEAU / CLASSE(S) :</b><br/>{active.classes.join(', ')}</div><div><b>HORAIRE :</b><br/>{active.exam.time}</div><div><b>SALLE :</b><br/>{active.room}</div><div><b>DURÉE :</b><br/>{active.exam.durStd?Math.floor(active.exam.durStd/60)+' h '+active.exam.durStd%60+' min':'À compléter'}</div></div>:i===1?<div className="grid grid-cols-4 gap-1 py-2 text-center">{[['INSCRITS',active.count],['PRÉSENTS','___'],['ABSENTS','___'],['COPIES','___']].map(([l,v])=><div key={String(l)} className="rounded border border-slate-200 p-1"><b>{l}</b><div className="mt-1 text-sm font-black">{v}</div></div>)}</div>:i===2?<div className="space-y-1 py-2">{(active.supervisors.length?active.supervisors:['Surveillants à affecter']).map((name,index)=><div key={name+'-'+index} className="grid grid-cols-2 gap-2"><div className="rounded border border-slate-200 p-1.5"><b>Surveillant {index+1} :</b> {name}</div><div className="rounded border border-slate-200 p-1.5 text-slate-500">Émargement / signature</div></div>)}</div>:<div className="h-12 border-b border-slate-200"/>}</div>)}
            <div className="pt-1"><b>CONTENU VÉRIFIÉ :</b><div className="mt-2 grid grid-cols-2 gap-2">{['Sujets restants','Copies corrigées','Feuille d’émargement','Rapport (si incident)'].map(s=><div key={s}>□ {s}</div>)}</div></div>
            <div className="mt-3 flex items-center justify-between rounded-lg p-2" style={{background:PALETTES[design.palette].pale,color:accent}}><b>QUANTITÉ DE SUJETS À PLACER</b><strong className="text-xl">{quantity(active)}</strong></div>
          </div>
          {design.showFooter&&<div className="mt-4 border-t pt-2 text-center text-[7px] text-slate-400">{db.config.city} • {db.config.schoolName}</div>}
        </div> : <div className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Sélectionnez une pochette pour afficher son aperçu.</div>}
        <p className="mt-3 text-center text-xs text-slate-500">Le PDF reprend la mise en page A4 et les couleurs du thème sélectionné.</p>
      </section>
    </div>
    {customizing && <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center gap-2"><Palette size={18} className="text-slate-600"/><h2 className="font-bold text-slate-900">Personnalisation du modèle</h2></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-4"><span className={labelClass}>Thème professionnel</span><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{(Object.keys(PALETTES) as PaletteKey[]).map(key=><button key={key} onClick={()=>updateDesign({palette:key,accent:PALETTES[key].color})} className={`rounded-xl border p-3 text-left ${design.palette===key?'border-slate-900 ring-2 ring-slate-200':'border-slate-200'}`}><span className="mb-2 block h-7 rounded-md" style={{background:PALETTES[key].color}}/><span className="text-xs font-bold text-slate-700">{PALETTES[key].label}</span></button>)}</div></div>
        <label><span className={labelClass}>Couleur principale</span><input type="color" value={accent} onChange={e=>updateDesign({accent:e.target.value})} className="h-10 w-full cursor-pointer rounded-lg border border-slate-200 p-1"/></label>
        <label><span className={labelClass}>Police du document</span><select className={fieldClass} value={design.font} onChange={e=>updateDesign({font:e.target.value as Design['font']})}><option value="helvetica">Helvetica – moderne</option><option value="times">Times – classique</option><option value="courier">Courier – administratif</option></select></label>
        <label><span className={labelClass}>Titre principal</span><input className={fieldClass} value={design.title} onChange={e=>updateDesign({title:e.target.value})}/></label>
        <label><span className={labelClass}>Direction / service</span><input className={fieldClass} value={design.department} onChange={e=>updateDesign({department:e.target.value})}/></label>
        <label><span className={labelClass}>Date limite des rapports</span><input className={fieldClass} value={design.deadline} onChange={e=>updateDesign({deadline:e.target.value})}/></label>
        <label className="flex items-center gap-2 pt-5 text-sm font-medium text-slate-700"><input type="checkbox" checked={design.showLogo} onChange={e=>updateDesign({showLogo:e.target.checked})}/> Afficher le logo de l’établissement</label>
        <label className="flex items-center gap-2 pt-5 text-sm font-medium text-slate-700"><input type="checkbox" checked={design.showFooter} onChange={e=>updateDesign({showFooter:e.target.checked})}/> Afficher le pied de page</label>
        <div className="flex items-end"><button onClick={()=>setDesign(DEFAULT_DESIGN)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">Restaurer le thème initial</button></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><p className="text-xs text-slate-500">Le logo provient de « Établissement & documents ». Les réglages restent disponibles sur cet appareil après enregistrement.</p><button onClick={saveDesign} className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold text-white" style={{background:accent}}><Save size={15}/> {savedDesign?'Enregistré':'Enregistrer les réglages'}</button></div>
    </div>}

  </div>;
}
