import React, { useRef, useState } from 'react';
import { PenLine, Upload, Trash2, Eraser, Check } from 'lucide-react';
import { DB } from '../../types';
import { withAudit } from '../../domain/store';

/**
 * Signature du chef d'établissement : importée (image scannée) ou dessinée à la souris / au doigt.
 * Elle est apposée sur chaque document PDF généré (sauf si l'option est décochée).
 */
export function SignaturePanel({ db, updateDb, readOnly }: { db: DB; updateDb: (u: (prev: DB) => DB) => void; readOnly?: boolean }) {
  const [drawing, setDrawing] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const drawn = useRef(false);
  const cfg = db.config;
  const enabled = cfg.signAllDocs !== false;

  const setConfig = (patch: Partial<DB['config']>, what: string) =>
    updateDb(prev => withAudit({ ...prev, config: { ...prev.config, ...patch } }, what));

  const onFile = (f?: File) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return alert('Choisissez une image (PNG ou JPEG).');
    const r = new FileReader();
    r.onload = ev => setConfig({ signatureImage: ev.target?.result as string }, 'Signature du chef d\'établissement importée');
    r.readAsDataURL(f);
  };

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (e.currentTarget.width / r.width), y: (e.clientY - r.top) * (e.currentTarget.height / r.height) };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = pos(e); };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext('2d')!;
    const p = pos(e);
    ctx.strokeStyle = '#1e2a5a'; ctx.lineWidth = 3.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p; drawn.current = true;
  };
  const up = () => { last.current = null; };
  const clear = () => { const c = canvas.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height); drawn.current = false; };
  const keepDrawing = () => {
    if (!drawn.current || !canvas.current) return alert('Dessinez la signature dans le cadre.');
    setConfig({ signatureImage: canvas.current.toDataURL('image/png') }, 'Signature du chef d\'établissement dessinée');
    setDrawing(false);
  };

  return (
    <section aria-label="Signature du chef d'établissement" className="rounded-2xl border border-slate-200 bg-white p-4 text-sm max-w-2xl">
      <div className="flex flex-wrap items-start gap-4">
        <div className="h-20 w-44 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
          {cfg.signatureImage ? <img src={cfg.signatureImage} alt="Signature du chef d'établissement" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-slate-400">Aucune signature</span>}
        </div>
        <div className="flex-1 min-w-[14rem] space-y-2">
          <p className="font-bold text-slate-800 flex items-center gap-2"><PenLine size={16} />Signature du chef d'établissement</p>
          <p className="text-xs text-slate-500">{cfg.headTitle || cfg.director?.civ || 'Le chef d\'établissement'}{cfg.director?.name ? ` – ${cfg.director.name}` : ' (nom à renseigner dans « Établissement & documents »)'}</p>
          <label className="flex items-center gap-2">
            <input type="checkbox" disabled={readOnly || !cfg.signatureImage} checked={enabled && !!cfg.signatureImage} onChange={e => setConfig({ signAllDocs: e.target.checked }, e.target.checked ? 'Signature sur chaque document activée' : 'Signature sur chaque document désactivée')} />
            Apposer la signature sur chaque document généré
          </label>
          <div className="flex flex-wrap gap-2">
            <label className={'inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50 ' + (readOnly ? 'opacity-40 pointer-events-none' : 'cursor-pointer')}>
              <Upload size={14} />Importer une image
              <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={readOnly} onChange={e => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <button type="button" disabled={readOnly} onClick={() => { setDrawing(!drawing); drawn.current = false; }} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><PenLine size={14} />Dessiner</button>
            {cfg.signatureImage && <button type="button" disabled={readOnly} onClick={() => { if (confirm('Supprimer la signature ?')) setConfig({ signatureImage: '' }, 'Signature du chef d\'établissement supprimée'); }} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-rose-700 hover:bg-rose-50 disabled:opacity-40"><Trash2 size={14} />Supprimer</button>}
          </div>
        </div>
      </div>
      {drawing && (
        <div className="mt-3 space-y-2">
          <canvas ref={canvas} width={600} height={220} aria-label="Zone de signature"
            className="w-full max-w-lg h-40 rounded-xl border-2 border-indigo-200 bg-white touch-none cursor-crosshair"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
          <div className="flex gap-2">
            <button type="button" onClick={keepDrawing} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700"><Check size={14} />Utiliser cette signature</button>
            <button type="button" onClick={clear} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"><Eraser size={14} />Effacer</button>
          </div>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">Image conseillée : signature sur fond blanc ou transparent (PNG). Les documents qui ont déjà un emplacement de signature l'utilisent ; les autres la reçoivent en bas à droite de la dernière page (sauf étiquettes et plans de salle).</p>
    </section>
  );
}
