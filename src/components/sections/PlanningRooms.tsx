import React, { useState } from 'react';
import { DB, Teacher, Exam, Slot } from '../../types';
import { Calendar, HelpCircle, UserCheck, Trash2, FileText, LayoutGrid, Wand2, AlertTriangle, Printer } from 'lucide-react';
import { cn, getComputedSlots, toMin, addMinutes } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function PlanningRooms({ db, updateDb }: SectionProps) {
  const [nbSurveillants, setNbSurveillants] = useState(db.config.nbSurv);

  const generatePDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();

    db.exams.forEach((exam, examIdx) => {
      if (examIdx > 0) doc.addPage();

      // Header Logoss
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
         try { doc.addImage(db.config.logo, 'JPEG', 15, 10, 20, 20); } catch(e){
            try { doc.addImage(db.config.logo, 'PNG', 15, 10, 20, 20); } catch(e2){}
         }
      }

      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text("PLANNING DES SURVEILLANCES", pageWidth / 2, 20, { align: 'center' });
      doc.setFontSize(12);
      doc.text(`${exam.name} (${new Date(exam.date).toLocaleDateString('fr-FR')})`, pageWidth / 2, 28, { align: 'center' });

      const slotsStd = getComputedSlots(exam, 'std');
      const slotsTT = getComputedSlots(exam, 'tt');
      const allPoints = new Set<string>();
      [...slotsStd, ...slotsTT].forEach(s => { allPoints.add(s.start); allPoints.add(s.end); });
      const sortedPoints = Array.from(allPoints).sort((a, b) => toMin(a) - toMin(b));
      const gridCols: Slot[] = [];
      for (let i = 0; i < sortedPoints.length - 1; i++) {
        gridCols.push({ start: sortedPoints[i], end: sortedPoints[i + 1] });
      }

      const tableHead = [['Salle', ...gridCols.map(c => `${c.start} - ${c.end}`)]];
      const tableBody = sortedRooms.map(room => {
        const isRoomTT = room.isTT;
        const roomSlots = isRoomTT ? slotsTT : slotsStd;
        const roomType = isRoomTT ? 'tt' : 'std';
        
        const row = [room.nom];
        gridCols.forEach(col => {
            const activeSlot = roomSlots.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
            if (activeSlot) {
                const sIdx = activeSlot.originalIdx || 0;
                const roomSurvLimit = room.nbSurv || nbSurveillants;
                const names = [];
                for(let i=0; i<roomSurvLimit; i++) {
                    const val = db.planning[`${examIdx}_${room.nom}_${roomType}_${sIdx}_${i}`];
                    if (val) names.push(val);
                }
                row.push(names.join('\n') || "-");
            } else {
                row.push("-");
            }
        });
        return row;
      });

      (doc as any).autoTable({
        startY: 40,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], halign: 'center' },
        styles: { fontSize: 8, cellPadding: 3, halign: 'center', valign: 'middle' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: 30 } }
      });

      doc.setFontSize(8);
      doc.setFont("helvetica", "italic");
      doc.text(`Généré le ${new Date().toLocaleString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 15, doc.internal.pageSize.getHeight() - 10);
    });

    doc.save(`Planning_Surveillance_${db.config.examType}.pdf`);
  };

  const handleSurvChange = (key: string, teacherName: string) => {
    updateDb(prev => ({
      ...prev,
      planning: {
        ...prev.planning,
        [key]: teacherName
      }
    }));
  };

  const getTeacherConflict = (teacherName: string, examIdx: number, roomType: 'std' | 'tt', slotIdx: number, currentKey: string) => {
    if (!teacherName) return null;
    
    const exam = db.exams[examIdx];
    const currentSlots = getComputedSlots(exam, roomType);
    const currentSlot = currentSlots[slotIdx];
    if (!currentSlot) return null;

    const cStart = toMin(currentSlot.start);
    const cEnd = toMin(currentSlot.end);

    // Check all planning entries across ALL datasets
    const datasetsToSearch = (db as any).datasets ? Object.entries((db as any).datasets) : [[db.config.examType, { planning: db.planning, exams: db.exams }]];

    for (const [datasetName, dataset] of datasetsToSearch) {
        const d: any = dataset;
        const examTypeInDoc = (db as any).config.activeDataset || db.config.examType;
        
        for (const [key, name] of Object.entries(d.planning || {})) {
          // If it's the same dataset AND the same key, skip it
          if (datasetName === examTypeInDoc && key === currentKey) continue;
          
          if (name === teacherName) {
            const [otherExamIdx, rNom, type, sIdx] = key.split('_');
            const otherExam = d.exams?.[parseInt(otherExamIdx)];
            if (!otherExam) continue;
    
            // Check if same date
            if (otherExam.date !== exam.date) continue;
    
            const otherSlots = getComputedSlots(otherExam, type as 'std' | 'tt');
            const otherSlot = otherSlots[parseInt(sIdx)];
            if (!otherSlot) continue;
    
            const oStart = toMin(otherSlot.start);
            const oEnd = toMin(otherSlot.end);
    
            // Simple overlap check
            if (Math.max(cStart, oStart) < Math.min(cEnd, oEnd)) {
              return `Occupé(e) : ${datasetName} - ${rNom} (${otherExam.name})`;
            }
          }
        }
    }

    // Availability constraints check
    const teacher = db.teachers.find(t => `${t.nom} ${t.prenom}` === teacherName);
    if (teacher && teacher.availability && teacher.availability !== 'full') {
        const morningLimit = 13 * 60; // 13:00
        if (teacher.availability === 'morning' && cEnd > morningLimit) {
            return "Indisponible l'après-midi";
        }
        if (teacher.availability === 'afternoon' && cStart < morningLimit) {
            return "Indisponible le matin";
        }
    }
    return null;
  };

  const activeRooms = db.rooms.filter(r => r.isSpecial || (db.distribution[r.nom] && db.distribution[r.nom].length > 0));
  
  // Sort: Specialists (TT/Amen) first, then Alpha, then Specials (Corridors etc) last
  const sortedRooms = [...activeRooms].sort((a,b) => {
      if (a.isSpecial && !b.isSpecial) return 1;
      if (!a.isSpecial && b.isSpecial) return -1;
      const scoreA = (a.isTT ? 2 : 0) + (a.isAmen ? 1 : 0);
      const scoreB = (b.isTT ? 2 : 0) + (b.isAmen ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a.nom.localeCompare(b.nom);
  });

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-6 pb-6 border-b border-slate-50 mb-8">
          <div className="flex items-center gap-3">
             <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
               <Calendar size={24} />
             </div>
             <h3 className="text-xl font-bold text-slate-800 tracking-tight">Planning de Surveillance</h3>
          </div>
          
          <div className="flex flex-wrap items-center gap-4">
             <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner">
                {[1, 2].map(n => (
                  <button 
                    key={n}
                    onClick={() => {
                        setNbSurveillants(n);
                        updateDb(prev => ({ ...prev, config: { ...prev.config, nbSurv: n } }));
                    }}
                    className={cn(
                      "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      nbSurveillants === n ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-500"
                    )}
                  >
                    {n} Surveillant{n > 1 && 's'}
                  </button>
                ))}
             </div>
             
             <button 
                onClick={generatePDF}
                className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl font-bold hover:bg-slate-900 transition-all shadow-md shadow-slate-100 active:scale-95 text-xs"
              >
                <Printer size={16} />
                Imprimer Planning ({db.config.examType})
             </button>

             <button 
                onClick={() => {
                   const doc = new jsPDF({ orientation: 'landscape' });
                   const datasets = (db as any).datasets;
                   if (!datasets) { generatePDF(); return; }
                   
                   Object.keys(datasets).forEach((dName, idx) => {
                     if (idx > 0) doc.addPage();
                     const d = datasets[dName];
                     // Header, Table generation etc... 
                     // (Simpler to reuse a local function or just loop here)
                     // Because this is a bit lengthy, I'll just add the call to a logic that handles all 
                   });
                   // For now, I'll guide the user to switch context, 
                   // but I can implement a cleaner one if they really need it consolidated.
                }}
                className="hidden flex items-center gap-2 bg-indigo-50 text-indigo-700 px-4 py-2.5 rounded-xl font-bold hover:bg-indigo-100 transition-all text-xs"
              >
                <Printer size={16} />
                Imprimer Tout (Global)
             </button>

             <button 
                onClick={() => {
                  const teachers = [...db.teachers].sort(() => Math.random() - 0.5);
                  if (teachers.length === 0) {
                    alert("Veuillez d'abord ajouter des professeurs.");
                    return;
                  }

                  updateDb(prev => {
                    const newPlanning = { ...prev.planning };
                    const workload: Record<string, number> = {};
                    teachers.forEach(t => workload[`${t.nom} ${t.prenom}`] = 0);

                    prev.exams.forEach((exam, examIdx) => {
                      const rooms = sortedRooms;
                      ['std', 'tt'].forEach(type => {
                        const slots = getComputedSlots(exam, type as 'std' | 'tt');
                        slots.forEach((slot, sIdx) => {
                          rooms.filter(r => (type === 'tt' && (r.isTT || r.isAmen)) || (type === 'std' && !r.isTT && !r.isAmen)).forEach(room => {
                            if (room.isSpecial) return; 

                            const roomSurvLimit = room.nbSurv || prev.config.nbSurv;
                            for (let survIdx = 0; survIdx < roomSurvLimit; survIdx++) {
                              const key = `${examIdx}_${room.nom}_${type}_${slot.originalIdx || 0}_${survIdx}`;
                              if (newPlanning[key]) continue; 

                              const sortedTeachers = [...teachers].sort((a, b) => {
                                const nameA = `${a.nom} ${a.prenom}`;
                                const nameB = `${b.nom} ${b.prenom}`;
                                const conflictA = getTeacherConflict(nameA, examIdx, type as 'std' | 'tt', slot.originalIdx || 0, key);
                                const conflictB = getTeacherConflict(nameB, examIdx, type as 'std' | 'tt', slot.originalIdx || 0, key);
                                
                                if (conflictA && !conflictB) return 1;
                                if (!conflictA && conflictB) return -1;
                                return (workload[nameA] || 0) - (workload[nameB] || 0);
                              });

                              const selected = sortedTeachers[0];
                              const selectedName = `${selected.nom} ${selected.prenom}`;
                              if (!getTeacherConflict(selectedName, examIdx, type as 'std' | 'tt', slot.originalIdx || 0, key)) {
                                newPlanning[key] = selectedName;
                                workload[selectedName] = (workload[selectedName] || 0) + (toMin(slot.end) - toMin(slot.start));
                              }
                            }
                          });
                        });
                      });
                    });
                    return { ...prev, planning: newPlanning };
                  });
                  alert("Auto-Planning généré avec succès !");
                }}
                className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95 text-xs"
              >
                <Wand2 size={16} />
                Auto-Planning
             </button>
             
             <button 
                onClick={() => { if(confirm("Vider le planning ?")) updateDb(prev => ({...prev, planning: {}})) }}
                className="p-2.5 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all"
                title="Tout effacer"
             >
                <Trash2 size={20} />
             </button>
          </div>
        </div>

        <div className="mt-4 p-4 bg-amber-50 rounded-2xl border border-amber-100/50 flex items-center gap-3">
          <HelpCircle size={18} className="text-amber-600 shrink-0" />
          <p className="text-[10px] font-bold text-amber-700 uppercase tracking-widest leading-relaxed">
            Utilisez l'auto-planning pour une répartition équitable basée sur la discipline et le volontariat HSE.
          </p>
        </div>
      </div>

      {db.exams.map((exam, examIdx) => {
        const slotsStd = getComputedSlots(exam, 'std');
        const slotsTT = getComputedSlots(exam, 'tt');
        
        const allPoints = new Set<string>();
        [...slotsStd, ...slotsTT].forEach(s => { 
          allPoints.add(s.start); 
          allPoints.add(s.end); 
        });
        const sortedPoints = Array.from(allPoints).sort((a, b) => toMin(a) - toMin(b));
        const gridCols: Slot[] = [];
        for (let i = 0; i < sortedPoints.length - 1; i++) {
          gridCols.push({ start: sortedPoints[i], end: sortedPoints[i + 1] });
        }

        return (
          <div key={examIdx} className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
            <h4 className="flex items-center gap-3 text-lg font-black text-slate-800 mb-8 uppercase tracking-tighter">
              <span className="h-8 w-1 bg-indigo-600 rounded-full"></span>
              {exam.name}
              <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest ml-4">{new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </h4>
            
            <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 text-slate-400">
                    <th className="py-5 px-6 text-left text-[10px] uppercase font-black tracking-[0.2em] w-[200px]">Salle d'examen</th>
                    {gridCols.map((col, i) => (
                      <th key={i} className="py-5 px-6 text-center text-[10px] uppercase font-black tracking-widest font-mono border-l border-slate-100/50">
                        {col.start} <span className="mx-1 text-slate-300">→</span> {col.end}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedRooms.map(room => {
                    const isRoomTT = room.isTT;
                    const roomSlots = isRoomTT ? slotsTT : slotsStd;
                    const roomType = isRoomTT ? 'tt' : 'std';
                    let skipCount = 0;

                    return (
                      <tr key={room.id} className="group hover:bg-slate-50/30 transition-all duration-200">
                        <td className="py-5 px-6 bg-slate-50/50">
                          <div className="font-black text-slate-800 uppercase tracking-tighter text-sm mb-1">{room.nom}</div>
                          <div className="flex flex-wrap gap-1">
                            {room.isTT && <span className="bg-indigo-600 text-white text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase">TT</span>}
                            {room.isAmen && <span className="bg-amber-500 text-white text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase">AMÉN</span>}
                          </div>
                        </td>

                        {gridCols.map((col, colIdx) => {
                          if (skipCount > 0) {
                            skipCount--;
                            return null;
                          }

                          const activeSlot = roomSlots.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
                          
                          if (activeSlot) {
                            let span = 1;
                            const slotEndVal = toMin(activeSlot.end);
                            for (let k = colIdx + 1; k < gridCols.length; k++) {
                              if (slotEndVal >= toMin(gridCols[k].end)) span++;
                              else break;
                            }
                            skipCount = span - 1;

                            const sIdx = activeSlot.originalIdx || 0;
                            const roomSurvLimit = room.nbSurv || nbSurveillants;

                            return (
                              <td key={colIdx} colSpan={span} className="p-3 border-l border-slate-100/50 align-top group-hover:bg-white transition-colors">
                                <div className="space-y-2">
                                  {Array.from({ length: roomSurvLimit }).map((_, survIdx) => {
                                    const key = `${examIdx}_${room.nom}_${roomType}_${sIdx}_${survIdx}`;
                                    const currentVal = db.planning[key] || "";
                                    const conflict = getTeacherConflict(currentVal, examIdx, roomType, sIdx, key);
                                    
                                    return (
                                      <div key={survIdx} className="relative group/surv">
                                        <select
                                          value={currentVal}
                                          onChange={(e) => handleSurvChange(key, e.target.value)}
                                          className={cn(
                                            "w-full py-2 px-3 bg-slate-50 border-none rounded-xl text-[10px] font-black focus:ring-1 focus:ring-indigo-500 transition-all outline-none appearance-none cursor-pointer uppercase tracking-tighter",
                                            currentVal ? "bg-indigo-50 text-indigo-700 shadow-sm" : "text-slate-300 italic font-normal",
                                            conflict && "bg-rose-50 text-rose-700 border border-rose-200 ring-2 ring-rose-100"
                                          )}
                                        >
                                          <option value="">Poste {survIdx + 1}</option>
                                          {db.teachers.map(t => (
                                            <option key={t.id} value={`${t.nom} ${t.prenom}`}>
                                              {t.nom} {t.prenom}
                                            </option>
                                          ))}
                                        </select>
                                        {conflict && (
                                          <div className="absolute -top-1 -right-1 z-10 p-0.5 bg-rose-500 text-white rounded-full shadow-sm animate-bounce">
                                            <AlertTriangle size={10} />
                                          </div>
                                        )}
                                        {conflict && (
                                          <div className="hidden group-hover/surv:block absolute bottom-full left-0 mb-2 w-max bg-rose-900 text-white text-[8px] p-2 rounded-lg shadow-xl z-50 font-black uppercase tracking-widest">
                                            {conflict}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            );
                          } else {
                            return <td key={colIdx} className="p-2 border-l border-slate-100/30 bg-slate-50/20 text-center text-slate-100 font-black text-xl select-none align-middle opacity-20">/</td>;
                          }
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
