import React from 'react';
import { DB, Room } from '../../types';
import { School, Lock, Unlock, Plus, Trash2, CheckCircle2, Sun } from 'lucide-react';
import { cn } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Rooms({ db, updateDb }: SectionProps) {
  const isLocked = db.uiState.locked.rooms;

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: {
          ...prev.uiState.locked,
          rooms: !isLocked
        }
      }
    }));
  };

  const addRoom = () => {
    const newRoom: Room = {
      id: crypto.randomUUID(),
      nom: "Salle 000",
      capacite: 20,
      isTT: false,
      isAmen: false
    };
    updateDb(prev => ({
      ...prev,
      rooms: [...prev.rooms, newRoom]
    }));
  };

  const removeRoom = (id: number | string) => {
    if (!confirm("Supprimer cette salle ?")) return;
    updateDb(prev => ({
      ...prev,
      rooms: prev.rooms.filter(r => r.id !== id)
    }));
  };

  const updateRoom = (id: number | string, field: keyof Room, value: any) => {
    updateDb(prev => ({
      ...prev,
      rooms: prev.rooms.map(r => r.id === id ? { ...r, [field]: value } : r)
    }));
  };

  const [filter, setFilter] = React.useState<'all' | 'std' | 'tt' | 'amen'>('all');

  const rooms = db.rooms.filter(r => {
    if (filter === 'std') return !r.isTT && !r.isAmen;
    if (filter === 'tt') return r.isTT;
    if (filter === 'amen') return r.isAmen;
    return true;
  });

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-8 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <School size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Configuration des Salles</h3>
          </div>
          <button 
            onClick={toggleLock}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95",
              isLocked 
                ? "bg-rose-500 text-white shadow-rose-100" 
                : "bg-indigo-600 text-white shadow-indigo-100"
            )}
          >
            {isLocked ? <Lock size={16} /> : <Unlock size={16} />}
            {isLocked ? "Salles figées" : "Mode édition"}
          </button>
        </div>

        <div className="mb-8 flex flex-wrap items-center gap-4">
          <div className="bg-slate-50 p-1.5 rounded-2xl border border-slate-100 flex items-center gap-1">
            {[
              { id: 'all', label: 'Toutes' },
              { id: 'std', label: 'Standard' },
              { id: 'tt', label: 'Tiers-Temps' },
              { id: 'amen', label: 'Aménagements' }
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id as any)}
                className={cn(
                  "px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                  filter === f.id ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!isLocked && (
            <div className="flex items-center gap-3 ml-auto">
              <button 
                onClick={addRoom}
                className="flex items-center gap-2 bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-emerald-600 transition-all shadow-md shadow-emerald-100 active:scale-95"
              >
                <Plus size={18} />
                Ajouter une salle
              </button>
              <button 
                onClick={() => { if(confirm("Vider toutes les salles ?")) updateDb(prev => ({...prev, rooms: []})) }}
                className="flex items-center gap-2 text-slate-400 px-5 py-2.5 rounded-xl font-bold hover:text-rose-600 hover:bg-rose-50 transition-all"
              >
                <Trash2 size={18} />
                Réinitialiser
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {rooms.map((room) => (
            <div key={room.id} className="group relative bg-white border border-slate-100 rounded-[2rem] p-6 hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-300">
              <div className="flex justify-between items-start mb-6">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <input 
                      type="text" 
                      value={room.nom}
                      disabled={isLocked}
                      onChange={(e) => updateRoom(room.id, 'nom', e.target.value)}
                      className="text-xl font-black text-slate-800 bg-transparent border-none outline-none w-full focus:ring-0 rounded p-0 uppercase tracking-tight"
                    />
                    {room.isTT && (
                      <div className="p-1.5 bg-amber-50 rounded-lg text-amber-500 shrink-0 animate-in zoom-in duration-300">
                        <Sun size={20} />
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Opérationnelle</span>
                  </div>
                </div>
                {!isLocked && (
                  <button 
                    onClick={() => removeRoom(room.id)}
                    className="opacity-0 group-hover:opacity-100 text-slate-200 hover:text-rose-500 p-2 transition-all"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100/50 transition-colors group-hover:bg-white group-hover:border-indigo-100">
                  <label className="block text-[0.65rem] uppercase font-black text-slate-400 tracking-wider mb-1">Capacité</label>
                  <input 
                    type="number" 
                    value={room.capacite}
                    disabled={isLocked}
                    onChange={(e) => updateRoom(room.id, 'capacite', parseInt(e.target.value) || 0)}
                    className="w-full bg-transparent border-none p-0 font-black text-slate-800 text-lg focus:ring-0"
                  />
                </div>
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100/50 transition-colors group-hover:bg-white group-hover:border-indigo-100">
                  <label className="block text-[0.65rem] uppercase font-black text-slate-400 tracking-wider mb-1">Surveillants</label>
                  <input 
                    type="number" 
                    value={room.nbSurv || db.config.nbSurv}
                    disabled={isLocked}
                    onChange={(e) => updateRoom(room.id, 'nbSurv', parseInt(e.target.value) || 1)}
                    className="w-full bg-transparent border-none p-0 font-black text-slate-800 text-lg focus:ring-0"
                  />
                </div>
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100/50 transition-colors group-hover:bg-white group-hover:border-indigo-100">
                  <label className="block text-[0.65rem] uppercase font-black text-slate-400 tracking-wider mb-1">Rangées (Plan)</label>
                  <select 
                    value={room.layoutCols || 3}
                    disabled={isLocked}
                    onChange={(e) => updateRoom(room.id, 'layoutCols', parseInt(e.target.value))}
                    className="w-full bg-transparent border-none p-0 font-black text-slate-800 text-lg focus:ring-0 appearance-none outline-none"
                  >
                    {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n} Rangs</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  disabled={isLocked}
                  onClick={() => updateRoom(room.id, 'isTT', !room.isTT)}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2 transition-all shadow-sm active:scale-95",
                    room.isTT ? "bg-indigo-600 text-white shadow-indigo-100" : "bg-slate-50 text-slate-400 hover:bg-slate-100"
                  )}
                >
                  <CheckCircle2 size={12} />
                  Tiers-Temps
                </button>
                <button
                  disabled={isLocked}
                  onClick={() => updateRoom(room.id, 'isAmen', !room.isAmen)}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-2 transition-all shadow-sm active:scale-95",
                    room.isAmen ? "bg-amber-500 text-white shadow-amber-100" : "bg-slate-50 text-slate-400 hover:bg-slate-100"
                  )}
                >
                  <CheckCircle2 size={12} />
                  Aménagements
                </button>
              </div>
            </div>
          ))}
          {db.rooms.length === 0 && (
            <div className="col-span-full p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30 rounded-[2rem] border-2 border-dashed border-slate-100">
              <div className="p-4 bg-white rounded-full shadow-sm">
                <School className="text-slate-200" size={48} />
              </div>
              <div>
                <h4 className="font-bold text-slate-400">Aucune salle configurée</h4>
                <p className="text-xs text-slate-300 uppercase tracking-widest mt-1">Ajoutez des salles pour commencer la répartition</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
