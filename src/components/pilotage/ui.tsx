import React from 'react';
import { cn } from '../../lib/utils';
import { DB } from '../../types';

export interface PageProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
  go?: (section: string) => void;
}

export function Page({ title, subtitle, icon: Icon, actions, children }: { title: string; subtitle?: string; icon?: any; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-6 max-w-7xl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {Icon && <div className="p-2.5 bg-indigo-50 rounded-xl text-indigo-600 shrink-0"><Icon size={22} /></div>}
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight">{title}</h2>
            {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ title, children, className, actions }: { title?: React.ReactNode; children: React.ReactNode; className?: string; actions?: React.ReactNode }) {
  return (
    <section className={cn('bg-white rounded-2xl border border-slate-200 shadow-sm p-4 md:p-6', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          {title && <h3 className="font-bold text-slate-800">{title}</h3>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'neutral' }: { label: string; value: React.ReactNode; hint?: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  return (
    <div className={cn('rounded-2xl border p-4 bg-white', {
      'border-slate-200': tone === 'neutral',
      'border-emerald-200 bg-emerald-50/40': tone === 'good',
      'border-amber-200 bg-amber-50/40': tone === 'warn',
      'border-rose-200 bg-rose-50/40': tone === 'bad',
    })}>
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-2xl font-black text-slate-800 mt-1 tabular-nums">{value}</div>
      {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info' }) {
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap', {
      'bg-slate-100 text-slate-600': tone === 'neutral',
      'bg-emerald-100 text-emerald-700': tone === 'good',
      'bg-amber-100 text-amber-800': tone === 'warn',
      'bg-rose-100 text-rose-700': tone === 'bad',
      'bg-sky-100 text-sky-700': tone === 'info',
    })}>{children}</span>
  );
}

export function Button({ children, onClick, variant = 'primary', disabled, title, type = 'button' }: { children: React.ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; title?: string; type?: 'button' | 'submit' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn('inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed', {
        'bg-indigo-600 text-white hover:bg-indigo-700': variant === 'primary',
        'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50': variant === 'secondary',
        'bg-rose-600 text-white hover:bg-rose-700': variant === 'danger',
        'text-slate-600 hover:bg-slate-100': variant === 'ghost',
      })}
    >
      {children}
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

/** Tableau simple avec tri par colonne et recherche. */
export function DataTable<T>({ rows, columns, empty = 'Aucune donnée', pageSize = 50, search }: {
  rows: T[];
  columns: { key: string; label: string; render: (r: T) => React.ReactNode; sort?: (r: T) => string | number }[];
  empty?: string;
  pageSize?: number;
  search?: (r: T) => string;
}) {
  const [sortKey, setSortKey] = React.useState<string | null>(null);
  const [dir, setDir] = React.useState<1 | -1>(1);
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(0);
  const filtered = React.useMemo(() => {
    let r = rows;
    if (q && search) {
      const n = q.toLowerCase();
      r = r.filter(x => search(x).toLowerCase().includes(n));
    }
    const col = columns.find(c => c.key === sortKey);
    if (col?.sort) r = [...r].sort((a, b) => { const A = col.sort!(a), B = col.sort!(b); return (A < B ? -1 : A > B ? 1 : 0) * dir; });
    return r;
  }, [rows, q, sortKey, dir, columns, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const view = filtered.slice(page * pageSize, page * pageSize + pageSize);
  React.useEffect(() => { if (page >= pages) setPage(0); }, [pages, page]);
  return (
    <div className="space-y-2">
      {search && <input aria-label="Rechercher" placeholder="Rechercher…" value={q} onChange={e => setQ(e.target.value)} className={cn(inputCls, 'max-w-xs')} />}
      <div className="overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map(c => (
                <th key={c.key} className="px-3 py-2 font-bold whitespace-nowrap">
                  {c.sort ? (
                    <button className="hover:text-slate-800" onClick={() => { if (sortKey === c.key) setDir(d => (d === 1 ? -1 : 1)); else { setSortKey(c.key); setDir(1); } }}>
                      {c.label}{sortKey === c.key ? (dir === 1 ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {view.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-slate-400">{empty}</td></tr>}
            {view.map((r, i) => <tr key={i} className="hover:bg-slate-50/60">{columns.map(c => <td key={c.key} className="px-3 py-2 align-top">{c.render(r)}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage(p => p - 1)}>‹ Précédent</Button>
          <span>Page {page + 1} / {pages} – {filtered.length} lignes</span>
          <Button variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)}>Suivant ›</Button>
        </div>
      )}
    </div>
  );
}

export const hours = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}`;

export const frDate = (iso: string) => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
};
