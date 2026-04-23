import React, { useState } from 'react';
import { DB, Student, Room } from '../../types';
import { Puzzle, Lock, Unlock, Zap, Save, Trash2, FileText, CheckCircle } from 'lucide-react';
import { cn, getLevelRank } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Organization({ db, updateDb }: SectionProps) {
  const [sourceRoom, setSourceRoom] = useState<string | null>(null);
  const [draggedStudent, setDraggedStudent] = useState<Student | null>(null);
  const [filterSpec, setFilterSpec] = useState<string>('ALL');

  const isLocked = db.uiState.locked.distrib;

  // Get unique specialties
  const specialties = Array.from(new Set(db.students.flatMap(s => [s.specialty, s.specialty1, s.specialty2]).filter(Boolean))).sort();

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: { ...prev.uiState.locked, distrib: !isLocked }
      }
    }));
  };

  const handleDragStart = (student: Student, roomName: string) => {
    if (isLocked) return;
    setDraggedStudent(student);
    setSourceRoom(roomName);
  };

  const handleDrop = (targetRoomName: string) => {
    if (isLocked || !draggedStudent || !sourceRoom || sourceRoom === targetRoomName) {
      setDraggedStudent(null);
      setSourceRoom(null);
      return;
    }

    updateDb(prev => {
      const nextDist = { ...prev.distribution };
      
      // Remove from source
      if (nextDist[sourceRoom]) {
        nextDist[sourceRoom] = nextDist[sourceRoom].filter(s => s.id !== draggedStudent.id);
      } else if (sourceRoom === "Zone Tampon") {
        // Special logic for zone tampon if it's not in distribution object
      }

      // Add to target
      if (!nextDist[targetRoomName]) nextDist[targetRoomName] = [];
      nextDist[targetRoomName] = [...nextDist[targetRoomName], draggedStudent];

      return { ...prev, distribution: nextDist };
    });

    setDraggedStudent(null);
    setSourceRoom(null);
  };

  const resetDistribution = () => {
    if (!confirm("Voulez-vous réinitialiser la répartition ? Tous les élèves seront remis en zone tampon.")) return;
    updateDb(prev => ({ ...prev, distribution: {} }));
  };

  const autoDistribute = () => {
    // Basic auto distribution logic
    updateDb(prev => {
      const distribution: Record<string, Student[]> = {};
      const students = [...prev.students].sort((a, b) => {
        const rankA = getLevelRank(a.classe);
        const rankB = getLevelRank(b.classe);
        if (rankA !== rankB) return rankA - rankB;
        return a.nom.localeCompare(b.nom);
      });
      
      // Separate TT and Std
      const ttStudents = students.filter(s => s.tt);
      const stdStudents = students.filter(s => !s.tt);

      // Separate TT and Std Rooms
      const ttRooms = prev.rooms.filter(r => r.isTT || r.isAmen).sort((a,b) => (a.nom).localeCompare(b.nom));
      const stdRooms = prev.rooms.filter(r => !r.isTT && !r.isAmen).sort((a,b) => (a.nom).localeCompare(b.nom));

      let ttIdx = 0;
      ttStudents.forEach(s => {
        while (ttIdx < ttRooms.length) {
          const room = ttRooms[ttIdx];
          if (!distribution[room.nom]) distribution[room.nom] = [];
          if (distribution[room.nom].length < room.capacite) {
            distribution[room.nom].push(s);
            return;
          }
          ttIdx++;
        }
      });

      let stdIdx = 0;
      stdStudents.forEach(s => {
        while (stdIdx < stdRooms.length) {
          const room = stdRooms[stdIdx];
          if (!distribution[room.nom]) distribution[room.nom] = [];
          if (distribution[room.nom].length < room.capacite) {
            distribution[room.nom].push(s);
            return;
          }
          stdIdx++;
        }
        // If standard rooms full, try TT rooms if they have space
        let backupIdx = 0;
        while (backupIdx < ttRooms.length) {
            const room = ttRooms[backupIdx];
            if (!distribution[room.nom]) distribution[room.nom] = [];
            if (distribution[room.nom].length < room.capacite) {
              distribution[room.nom].push(s);
              return;
            }
            backupIdx++;
          }
      });

      return { ...prev, distribution };
    });
    alert("Répartition automatique terminée !");
  };

  // Helper to find students not in any room
  const getUnassignedStudents = () => {
    const assignedIds = new Set();
    Object.values(db.distribution).forEach(list => list.forEach(s => assignedIds.add(s.id)));
    let students = db.students.filter(s => !assignedIds.has(s.id));
    if (filterSpec !== 'ALL') {
      students = students.filter(s => 
        s.specialty === filterSpec || 
        s.specialty1 === filterSpec || 
        s.specialty2 === filterSpec
      );
    }
    return students;
  };

  const unassigned = getUnassignedStudents();

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-8 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Puzzle size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Répartition Interactive</h3>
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
            {isLocked ? "Répartition figée" : "Mode édition"}
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          {!isLocked && (
            <>
              <button 
                onClick={autoDistribute}
                className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95"
              >
                <Zap size={18} />
                Répartition Automatique
              </button>
              <button 
                onClick={resetDistribution}
                className="flex items-center gap-2 text-slate-400 px-5 py-2.5 rounded-xl font-bold hover:text-rose-600 hover:bg-rose-50 transition-all"
              >
                <Trash2 size={18} />
                Réinitialiser
              </button>
            </>
          )}
          
          <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-100 shadow-inner">
             <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtrer Spécialité</span>
             <select 
               value={filterSpec}
               onChange={(e) => setFilterSpec(e.target.value)}
               className="bg-transparent border-none text-xs font-bold text-indigo-600 focus:ring-0 outline-none cursor-pointer"
             >
               <option value="ALL">Toutes</option>
               {specialties.map(spec => (
                 <option key={spec as string} value={spec as string}>{spec as string}</option>
               ))}
               <option value="">Sans spécialité</option>
             </select>
          </div>

          <button className="flex items-center gap-2 bg-white text-slate-700 border border-slate-200 px-5 py-2.5 rounded-xl font-bold hover:bg-slate-50 transition-all shadow-sm active:scale-95 ml-auto">
            <FileText size={18} />
            Listes d'affichage
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-start">
        {/* Unassigned Students Container */}
        <div 
          className={cn(
            "rounded-[2.5rem] border-2 border-dashed p-6 min-h-[400px] transition-all",
            "bg-amber-50/50 border-amber-200 hover:border-amber-400"
          )}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDrop("Zone Tampon")}
        >
          <div className="flex justify-between items-center mb-6 pb-2">
            <h4 className="font-black text-amber-700 uppercase tracking-widest text-xs">Attente répartition</h4>
            <span className="bg-white border border-amber-200 text-amber-700 text-[10px] px-3 py-1 rounded-full font-black shadow-sm">
              {unassigned.length} ÉLÈVES
            </span>
          </div>
          <div className="space-y-3">
            {unassigned.map(student => (
              <div 
                key={student.id}
                draggable={!isLocked}
                onDragStart={() => handleDragStart(student, "Zone Tampon")}
                className={cn(
                  "p-4 bg-white border border-slate-100 rounded-2xl shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition-all group",
                  student.tt && "ring-2 ring-indigo-500/20 shadow-indigo-100"
                )}
              >
                <div className="flex justify-between items-start gap-4">
                  <div className="flex-1 overflow-hidden">
                    <div className="font-black uppercase text-slate-800 text-xs truncate tracking-tighter">{student.nom}</div>
                    <div className="text-slate-400 text-[10px] font-bold mt-0.5 truncate">{student.prenom}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-black text-amber-600 bg-amber-50 px-1.5 rounded uppercase">{student.classe}</span>
                    {student.tt && (
                      <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 shadow-sm" title="Tiers-temps"></span>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {unassigned.length === 0 && (
              <div className="py-20 text-center flex flex-col items-center gap-3">
                <CheckCircle className="text-amber-200" size={32} />
                <p className="text-[10px] font-bold text-amber-400 uppercase tracking-widest">Zone vide</p>
              </div>
            )}
          </div>
        </div>

        {/* Room Containers */}
        {db.rooms.map(room => {
          const allRoomStudents = db.distribution[room.nom] || [];
          const roomStudents = filterSpec === 'ALL' 
            ? allRoomStudents 
            : allRoomStudents.filter(s => s.specialty === filterSpec || s.specialty1 === filterSpec || s.specialty2 === filterSpec);
          
          const isOverCapacity = allRoomStudents.length > room.capacite;

          return (
            <div 
              key={room.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(room.nom)}
              className={cn(
                "rounded-[2.5rem] border p-6 min-h-[400px] bg-white transition-all duration-300",
                isOverCapacity 
                  ? "border-rose-300 bg-rose-50/20 shadow-inner" 
                  : "border-slate-100/50 hover:border-indigo-200 hover:shadow-xl hover:shadow-slate-200/40"
              )}
            >
              <div className="flex justify-between items-start mb-6 pb-2">
                <div>
                  <h4 className="font-black text-slate-800 uppercase tracking-tighter text-sm mb-1">{room.nom}</h4>
                  <div className="flex flex-wrap gap-1">
                    {room.isTT && <span className="text-[8px] bg-indigo-600 text-white px-1.5 py-0.5 rounded-full uppercase font-black">TT</span>}
                    {room.isAmen && <span className="text-[8px] bg-amber-500 text-white px-1.5 py-0.5 rounded-full uppercase font-black">AMEN</span>}
                  </div>
                </div>
                <div className={cn(
                  "text-[10px] font-black px-3 py-1 rounded-full shadow-sm border",
                  isOverCapacity 
                    ? "bg-rose-500 text-white border-rose-600 shadow-rose-100" 
                    : "bg-slate-50 text-slate-600 border-slate-100"
                )}>
                  {roomStudents.length} / {room.capacite}
                </div>
              </div>
              
              <div className="space-y-3">
                {roomStudents.map(student => (
                  <div 
                    key={student.id}
                    draggable={!isLocked}
                    onDragStart={() => handleDragStart(student, room.nom)}
                    className={cn(
                      "p-4 bg-white border border-slate-100 rounded-2xl shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition-all group",
                      student.tt && "ring-2 ring-indigo-500/20 shadow-indigo-100"
                    )}
                  >
                     <div className="flex justify-between items-start gap-4">
                      <div className="flex-1 overflow-hidden">
                        <div className="font-black uppercase text-slate-800 text-xs truncate tracking-tighter">{student.nom}</div>
                        <div className="text-slate-400 text-[10px] font-bold mt-0.5 truncate">{student.prenom}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-[10px] font-black text-slate-400 bg-slate-50 px-1.5 rounded uppercase">{student.classe}</span>
                        {student.tt && (
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 shadow-sm" title="Tiers-temps"></span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {roomStudents.length === 0 && (
                  <div className="py-20 text-center text-slate-100 flex flex-col items-center gap-2">
                    <Puzzle size={32} />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-200">Emplacement vide</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
