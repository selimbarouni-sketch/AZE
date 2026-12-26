import React from 'react';
import { DB, Exam } from '../../types';
import { Palette, Settings, Save, Clock, Scissors, Plus, Trash2, Download, CheckCircle, Upload, Users } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ACCENTS, THEMES, themeOf } from '../../lib/themes';
import ReactQuill from 'react-quill-new';
import { ExamFolderPanel } from '../pilotage/ExamFolderPanel';
import { SignaturePanel } from '../pilotage/SignaturePanel';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Configuration({ db, updateDb, focus }: SectionProps & { focus?: 'apparence' }) {
  // Menu « Apparence (thème) » : on ouvre l'écran directement sur le choix du thème
  const themesRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (focus === 'apparence') themesRef.current?.scrollIntoView({ block: 'start' });
  }, [focus]);
  const quillModules = {
    toolbar: [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'color': [] }, { 'background': [] }],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      [{ 'align': [] }],
      ['clean']
    ],
  };

  const handleConfigChange = (field: string, value: any) => {
    updateDb(prev => {
      let nextDb = {
        ...prev,
        config: {
          ...prev.config,
          [field]: value
        }
      };

      return nextDb;
    });
  };

  const handleDirectorChange = (field: string, value: string) => {
    updateDb(prev => ({
      ...prev,
      config: {
        ...prev.config,
        director: {
          ...prev.config.director,
          [field]: value
        }
      }
    }));
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="p-4 rounded-2xl border border-sky-200 bg-sky-50 text-sm text-sky-900">
        La sauvegarde et la restauration du projet se font avec les boutons en bas de chaque page.
        Les données de test se suppriment dans <strong>Sessions d'examen &gt; Données de test</strong>.
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ExamFolderPanel />
        <SignaturePanel db={db} updateDb={updateDb} />
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3 mb-6">
          <Settings className="text-indigo-600" size={24} />
          <h3 className="text-xl font-bold text-slate-800 tracking-tight">Paramètres Établissement</h3>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-6 gap-6">
          <div className="md:col-span-1">
             <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Logo</label>
             <div className="flex flex-col gap-3">
               <div className="h-20 w-20 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden">
                 {db.config.logo ? (
                   <img src={db.config.logo} alt="Logo" className="w-full h-full object-contain" />
                 ) : (
                   <div className="text-slate-300 text-xs text-center p-2 font-bold uppercase tracking-tighter">Logo</div>
                 )}
               </div>
               <input 
                 type="file" 
                 accept="image/*"
                 onChange={(e) => {
                   const file = e.target.files?.[0];
                   if (file) {
                     const reader = new FileReader();
                     reader.onload = (ev) => handleConfigChange('logo', ev.target?.result as string);
                     reader.readAsDataURL(file);
                   }
                 }}
                 className="text-[10px] text-slate-400 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-[10px] file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer w-24"
               />
             </div>
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Accès</label>
            <button 
              onClick={() => updateDb(prev => ({ ...prev, uiState: { ...prev.uiState, isAdmin: !prev.uiState.isAdmin } }))}
              className={cn(
                "w-full py-3 px-4 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                db.uiState.isAdmin 
                  ? "bg-rose-600 text-white shadow-lg shadow-rose-100" 
                  : "bg-emerald-600 text-white shadow-lg shadow-emerald-100"
              )}
            >
              {db.uiState.isAdmin ? "Mode Admin" : "Mode Consultation"}
            </button>
            <p className="text-[9px] text-slate-400 mt-2 font-bold uppercase text-center tracking-tighter">
              {db.uiState.isAdmin ? "Modification autorisée" : "Lecture seule active"}
            </p>
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Établissement</label>
            <input 
              type="text" 
              value={db.config.schoolName}
              onChange={(e) => handleConfigChange('schoolName', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Ville</label>
            <input 
              type="text" 
              value={db.config.city}
              onChange={(e) => handleConfigChange('city', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Date d'impression</label>
            <input 
              type="text" 
              value={db.config.printDate || ""}
              onChange={(e) => handleConfigChange('printDate', e.target.value)}
              placeholder="Ex: 27 avril 2026"
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div className="md:col-span-1">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Session</label>
            <input 
              type="text" 
              value={db.config.year}
              onChange={(e) => handleConfigChange('year', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Évaluation</label>
            <select 
              value={db.config.examType}
              onChange={(e) => handleConfigChange('examType', e.target.value)}
              className="w-full bg-slate-50 border-none rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all appearance-none cursor-pointer"
            >
              <option value="Examen Blanc (DNB/BAC/EAF)">Examen Blanc (Groupé)</option>
              <option value="DNB Blanc">DNB Blanc</option>
              <option value="BAC Blanc">BAC Blanc</option>
              <option value="EAF Blanc">EAF Blanc</option>
              <option value="Devoir Commun">Devoir Commun</option>
              <option value="CUSTOM">✏️ Personnalisé...</option>
            </select>
            {db.config.examType === 'CUSTOM' && (
              <input 
                type="text" 
                placeholder="Intitulé personnalisé"
                value={db.config.customExamName || ""}
                onChange={(e) => handleConfigChange('customExamName', e.target.value)}
                className="mt-3 w-full bg-slate-50 border-2 border-dashed border-indigo-200 rounded-xl py-2.5 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            )}
          </div>
        </div>

        <div ref={themesRef} id="apparence" className="mt-8 pt-8 border-t border-slate-100 space-y-6 scroll-mt-4">
          <div>
            <h4 className="text-sm font-bold text-slate-700 mb-3">Thème de l'interface</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" role="radiogroup" aria-label="Thème de l'interface">
              {THEMES.map(t => {
                const active = themeOf(db.config.theme).id === t.id;
                return (
                  <button key={t.id} role="radio" aria-checked={active} onClick={() => handleConfigChange('theme', t.id)}
                    className={cn('text-left rounded-xl border-2 p-2.5 transition-colors', active ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 bg-slate-50 hover:border-slate-300')}>
                    {/* Aperçu : bandeau, barre d'accent et pastille, aux couleurs réelles du thème */}
                    <div className="rounded-lg overflow-hidden border" style={{ background: t.surface, borderColor: t.border }} aria-hidden="true">
                      <div className="h-3" style={{ background: t.sideDark ? t.side : t.surface }} />
                      <div className="flex items-center gap-1.5 px-2 py-2.5" style={{ background: t.dark ? t.bg : t.surface }}>
                        <span className="h-1.5 flex-1 rounded-full" style={{ background: t.accent }} />
                        <span className="h-1.5 w-5 rounded-full opacity-40" style={{ background: t.accent }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between mt-2 px-0.5">
                      <span className="text-xs font-bold text-slate-800">{t.label}</span>
                      {active && <span className="text-indigo-600 text-sm" aria-hidden="true">✓</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-700 mb-3">Couleur d'accent</h4>
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => handleConfigChange('accent', undefined)}
                className={cn('px-4 py-1.5 rounded-full border-2 text-xs font-bold', !db.config.accent ? 'border-indigo-600 text-indigo-700 bg-indigo-50' : 'border-slate-200 text-slate-600 bg-white')}>
                Du thème
              </button>
              {ACCENTS.map(c => (
                <button key={c} aria-label={`Accent ${c}`} title={c} onClick={() => handleConfigChange('accent', c)}
                  className={cn('h-8 w-8 rounded-full border-2', db.config.accent?.toLowerCase() === c ? 'ring-2 ring-offset-2 ring-slate-400 border-white' : 'border-transparent')}
                  style={{ background: c }} />
              ))}
              <label title="Couleur libre" className={cn('relative h-8 w-8 rounded-full border-2 border-dashed flex items-center justify-center cursor-pointer', db.config.accent && !ACCENTS.includes(db.config.accent.toLowerCase()) ? 'border-slate-500' : 'border-slate-300')}
                style={db.config.accent && !ACCENTS.includes(db.config.accent.toLowerCase()) ? { background: db.config.accent } : undefined}>
                <Palette size={14} className="text-slate-500" />
                <input type="color" aria-label="Couleur d'accent libre" className="absolute inset-0 opacity-0 cursor-pointer" value={db.config.accent || themeOf(db.config.theme).accent} onChange={e => handleConfigChange('accent', e.target.value)} />
              </label>
            </div>
            <p className="text-xs text-slate-500 mt-2">Le thème et l'accent ne concernent que l'écran : les documents imprimés gardent leur mise en page sobre.</p>
          </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <h3 className="text-xl font-bold text-slate-800 mb-6 tracking-tight">Direction & Signature</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            <div className="grid grid-cols-2 gap-3">
              {[
                'Le Principal',
                'La Principale',
                'Le Proviseur',
                'La Proviseure',
                "Le Chef d'Établissement",
                "La Cheffe d'Établissement"
              ].map(civ => (
              <button
                key={civ}
                onClick={() => {
                  handleDirectorChange('civ', civ);
                  handleConfigChange('headTitle', civ);
                }}
                className={cn(
                  "p-3 rounded-xl text-center transition-all text-[10px] font-black uppercase tracking-widest border-2",
                  db.config.director.civ === civ 
                    ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm" 
                    : "border-slate-50 bg-slate-50 text-slate-500 hover:bg-slate-100"
                )}
              >
                {civ}
              </button>
            ))}
          </div>
          <div className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Libellé du Visa (ex: VISA DU CHEF D'ÉTABLISSEMENT)</label>
              <div className="flex gap-3">
                <input 
                  type="text" 
                  value={db.config.visaLabel || `VISA DE/DU ${db.config.director.civ.toUpperCase()}`}
                  onChange={(e) => handleConfigChange('visaLabel', e.target.value)}
                  placeholder="VISA DU CHEF D'ÉTABLISSEMENT"
                  className="flex-1 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-inner"
                />
                <button 
                  onClick={() => handleConfigChange('hideVisa', !db.config.hideVisa)}
                  className={cn(
                    "px-4 rounded-xl text-[10px] font-black uppercase tracking-widest border-2 transition-all",
                    db.config.hideVisa ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"
                  )}
                >
                  {db.config.hideVisa ? "Masqué" : "Affiché"}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Nom du Chef d'établissement</label>
              <input 
                type="text" 
                value={db.config.director.name}
                onChange={(e) => handleDirectorChange('name', e.target.value)}
                placeholder="Ex: MAILLART"
                className="w-full bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all shadow-inner"
              />
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Signature (Image)</label>
              <div className="flex items-center gap-4">
                <div className="h-16 w-32 bg-slate-50 rounded-xl border border-dashed border-slate-200 flex items-center justify-center overflow-hidden">
                  {db.config.signatureImage ? (
                    <img src={db.config.signatureImage} alt="Signature" className="h-full object-contain" />
                  ) : (
                    <span className="text-[10px] text-slate-300">Pas d'image</span>
                  )}
                </div>
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (ev) => handleConfigChange('signatureImage', ev.target?.result as string);
                      reader.readAsDataURL(file);
                    }
                  }}
                  className="text-[10px] text-slate-400"
                />
              </div>
            </div>

            <div className="p-4 bg-indigo-900 rounded-2xl text-white shadow-lg overflow-hidden relative group">
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Settings size={64} />
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] opacity-60 mb-2">Aperçu Signature</p>
              <p className="text-xl italic font-serif leading-tight">
                {db.config.director.civ}<br />
                {db.config.director.name || "(Nom non défini)"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <h3 className="text-xl font-bold text-slate-800 mb-6 tracking-tight">Personnalisation des Documents</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Section ÉLÈVES */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest text-indigo-600">Convocations ÉLÈVES</label>
              <div className="flex gap-2">
                <select 
                  value={db.config.convocInfoFormat?.fontName || "helvetica"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontName: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="helvetica">Sans-serif</option>
                  <option value="times">Serif</option>
                  <option value="courier">Monospace</option>
                </select>
                <input 
                  type="number"
                  value={db.config.convocInfoFormat?.fontSize || 10}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontSize: parseInt(e.target.value) })}
                  className="w-12 text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold text-center outline-none"
                  min="6" max="30"
                />
                <input 
                  type="color"
                  value={db.config.convocInfoFormat?.fontColor || "#000000"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, fontColor: e.target.value })}
                  className="w-6 h-6 bg-transparent border-none rounded cursor-pointer overflow-hidden"
                />
                <select 
                  value={db.config.convocInfoFormat?.align || "left"}
                  onChange={(e) => handleConfigChange('convocInfoFormat', { ...db.config.convocInfoFormat, align: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="left">Gauche</option>
                  <option value="center">Centre</option>
                  <option value="right">Droite</option>
                  <option value="justify">Justifié</option>
                </select>
              </div>
            </div>
            <ReactQuill 
              theme="snow"
              value={db.config.txtConvocInfo || ""}
              onChange={(val) => handleConfigChange('txtConvocInfo', val)}
              modules={quillModules}
              className="bg-slate-50 rounded-xl overflow-hidden"
              style={{
                fontFamily: (db.config.convocInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocInfoFormat?.fontSize || 14}px`,
                textAlign: (db.config.convocInfoFormat?.align || 'left') as any
              }}
              placeholder="Consignes figurant sur les convocations élèves..."
            />
          </div>

          {/* Section SURVEILLANTS */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest text-indigo-600">Convocations SURVEILLANTS</label>
              <div className="flex gap-2">
                <select 
                  value={db.config.convocProfsInfoFormat?.fontName || "helvetica"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontName: e.target.value })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="helvetica">Sans-serif</option>
                  <option value="times">Serif</option>
                  <option value="courier">Monospace</option>
                </select>
                <input 
                  type="number"
                  value={db.config.convocProfsInfoFormat?.fontSize || 10}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontSize: parseInt(e.target.value) })}
                  className="w-12 text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold text-center outline-none"
                  min="6" max="30"
                />
                <input 
                  type="color"
                  value={db.config.convocProfsInfoFormat?.fontColor || "#000000"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, fontColor: e.target.value })}
                  className="w-6 h-6 bg-transparent border-none rounded cursor-pointer overflow-hidden"
                />
                <select 
                  value={db.config.convocProfsInfoFormat?.align || "left"}
                  onChange={(e) => handleConfigChange('convocProfsInfoFormat', { ...db.config.convocProfsInfoFormat, align: e.target.value as any })}
                  className="text-[10px] bg-slate-50 border-none rounded-lg p-1 font-bold outline-none"
                >
                  <option value="left">Gauche</option>
                  <option value="center">Centre</option>
                  <option value="right">Droite</option>
                  <option value="justify">Justifié</option>
                </select>
              </div>
            </div>
            <ReactQuill 
              theme="snow"
              value={db.config.txtConvocProfsInfo || ""}
              onChange={(val) => handleConfigChange('txtConvocProfsInfo', val)}
              modules={quillModules}
              className="bg-slate-50 rounded-xl overflow-hidden"
              style={{
                fontFamily: (db.config.convocProfsInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocProfsInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocProfsInfoFormat?.fontSize || 14}px`,
                textAlign: (db.config.convocProfsInfoFormat?.align || 'left') as any
              }}
              placeholder="Consignes figurant sur les convocations surveillants..."
            />
          </div>
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">Contenu "Pochette d'Organisation"</label>
            <textarea 
              value={db.config.txtPochetteOrga || ""}
              onChange={(e) => handleConfigChange('txtPochetteOrga', e.target.value)}
              placeholder="Instructions pour la pochette d'organisation..."
              className="w-full h-32 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest">Contenu "Pochettes Matières"</label>
            <textarea 
              value={db.config.txtPochetteMatieres || ""}
              onChange={(e) => handleConfigChange('txtPochetteMatieres', e.target.value)}
              placeholder="Instructions pour les pochettes par matière..."
              className="w-full h-32 bg-slate-50 border-none rounded-xl py-3 px-4 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
        </div>
      </div>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3 mb-2">
          <Clock className="text-indigo-600" size={24} />
          <h3 className="text-xl font-bold text-slate-800 tracking-tight">Épreuves et horaires</h3>
        </div>
        <p className="text-sm text-slate-600">Les épreuves se gèrent désormais par examen (Terminale, DNB, EAF), avec des modèles pré-remplis et modifiables : menu « Épreuves et horaires ».</p>
      </div>
    </div>
  );
}
