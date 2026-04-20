import React, { useState } from 'react';
import { DB, Teacher, Exam, Slot } from '../../types';
import { Calendar, HelpCircle, UserCheck, Trash2, FileText, LayoutGrid, Wand2, AlertTriangle, Printer } from 'lucide-react';
import { cn, getComputedSlots, toMin, addMinutes } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function PlanningRooms({ db, updateDb }: SectionProps) {
  const [nbSurveillants, setNbSurveillants] = useState(db.config.nbSurv);

  const generatePDF = (format: 'a4' | 'a3' = 'a4') => {
    const doc = new jsPDF({ orientation: 'landscape', format: format });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam, examIdx) => {
      if (examIdx > 0) doc.addPage();

      // Better Logo placement (Left)
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
         try { 
            doc.addImage(db.config.logo, 'JPEG', 10, 10, 30, 15); 
         } catch(e){
            try { doc.addImage(db.config.logo, 'PNG', 10, 10, 30, 15); } catch(e2){}
         }
      }

      // Title Section (Centered)
      doc.setFont("helvetica", "bold");
      const titleFontSize = format === 'a3' ? 28 : 20;
      doc.setFontSize(titleFontSize);
      doc.text("PLANNING DES SURVEILLANCES", pageWidth / 2, 25, { align: 'center' });
      
      const subTitleFontSize = format === 'a3' ? 18 : 14;
      doc.setFontSize(subTitleFontSize);
      doc.text(`${exam.name} (${new Date(exam.date).toLocaleDateString('fr-FR')})`, pageWidth / 2, 35, { align: 'center' });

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
                    if (val) names.push(val.toUpperCase());
                }
                // Prepend the specific slot time for better matching with model
                const prefix = `${activeSlot.start} - ${activeSlot.end}`;
                row.push(`${prefix}\n${names.join('\n')}` || "-");
            } else {
                row.push("-");
            }
        });
        return row;
      });

      autoTable(doc, {
        startY: 45,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: { 
            fillColor: [31, 41, 55], // Darker navy for matching model
            halign: 'center', 
            fontSize: format === 'a3' ? 14 : 11,
            fontStyle: 'bold'
        },
        styles: { 
            fontSize: format === 'a3' ? 11 : 9, 
            cellPadding: format === 'a3' ? 4 : 3, 
            halign: 'center', 
            valign: 'middle', 
            fontStyle: 'normal',
            textColor: [31, 41, 55]
        },
        columnStyles: { 
            0: { halign: 'left', fontStyle: 'bold', cellWidth: format === 'a3' ? 40 : 25, fillColor: [249, 250, 251] } 
        },
        didParseCell: (data: any) => {
            // Apply bold to teacher names (anything after the first line)
            if (data.section === 'body' && data.column.index > 0 && data.cell.text.length > 1) {
                // jspdf-autotable doesn't easily support mixed styles in one cell, 
                // but we can make the whole cell bold for consistency with modern planning
                data.cell.styles.fontStyle = 'bold';
            }
        }
      });

      const footerY = doc.internal.pageSize.getHeight() - 10;
      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(150);
      doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 15, footerY);
    });

    doc.save(`Planning_Surveillance_${db.config.examType}.pdf`);
  };

  const generateTeacherPlanningPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("RÉCAPITULATIF DES SURVEILLANCES PAR PROFESSEUR", pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(12);
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 28, { align: 'center' });

    const teacherPlanning: Record<string, any[]> = {};
    db.teachers.forEach(t => {
        teacherPlanning[`${t.nom} ${t.prenom}`] = [];
    });

    Object.entries(db.planning).forEach(([key, name]) => {
        if (teacherPlanning[name]) {
            const [eIdx, rNom, type, sIdx] = key.split('_');
            const exam = db.exams[parseInt(eIdx)];
            if (!exam) return;
            const slots = getComputedSlots(exam, type as 'std' | 'tt');
            const slot = slots.find(s => s.originalIdx === parseInt(sIdx)) || slots[0];
            teacherPlanning[name].push({
                date: exam.date,
                exam: exam.name,
                room: rNom,
                time: `${slot.start} - ${slot.end}`
            });
        }
    });

    const body = Object.entries(teacherPlanning)
        .filter(([name, slots]) => slots.length > 0)
        .sort((a,b) => a[0].localeCompare(b[0]))
        .map(([name, slots]) => {
            slots.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
            const details = slots.map(s => `${new Date(s.date).toLocaleDateString('fr-FR')} : ${s.time} (${s.room} - ${s.exam})`).join('\n');
            return [name, slots.length, details];
        });

    autoTable(doc, {
        startY: 40,
        head: [['Nom du Professeur', 'Total créneaux', 'Détail des surveillances']],
        body: body,
        theme: 'grid',
        headStyles: { fillColor: [79, 70, 229] },
        styles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
            0: { cellWidth: 40, fontStyle: 'bold' },
            1: { cellWidth: 30, halign: 'center' }
        }
    });

    doc.save(`Recapitulatif_Surveillants_${db.config.examType}.pdf`);
  };

  const generateVerticalRoomPlanning = () => {
      const doc = new jsPDF({ orientation: 'portrait' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      db.rooms.filter(r => r.isSpecial || (db.distribution[r.nom] && db.distribution[r.nom].length > 0)).forEach((room, rIdx) => {
          doc.addPage();
          
          if (db.config.logo) {
              try { doc.addImage(db.config.logo, 'PNG', 15, 10, 20, 15); } catch(e){}
          }

          doc.setFontSize(22);
          doc.setFont("helvetica", "bold");
          doc.text("Planning de Surveillance", pageWidth / 2, 45, { align: 'center' });
          doc.setFontSize(18);
          doc.text(`Salle : ${room.nom}`, pageWidth / 2, 55, { align: 'center' });
          doc.setFontSize(12);
          doc.text(room.isTT ? "TEMPS MAJORÉ (TIERS-TEMPS)" : "DUREE STANDARD", pageWidth / 2, 63, { align: 'center' });

          const type = room.isTT ? 'tt' : 'std';
          const tableData: any[] = [];

          db.exams.forEach((exam, eIdx) => {
              const slots = getComputedSlots(exam, type);
              slots.forEach(slot => {
                  const sIdx = slot.originalIdx || 0;
                  const roomSurvLimit = room.nbSurv || db.config.nbSurv;
                  const names = [];
                  for(let i=0; i<roomSurvLimit; i++) {
                      const name = db.planning[`${eIdx}_${room.nom}_${type}_${sIdx}_${i}`];
                      if (name) names.push(name.toUpperCase());
                  }
                  tableData.push([
                      new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
                      `${slot.start} - ${slot.end}`,
                      exam.name,
                      names.join('\n') || 'Non assigné'
                  ]);
              });
          });

          autoTable(doc, {
              startY: 80,
              head: [['Date', 'Horaire', 'Épreuve', 'Surveillant(s)']],
              body: tableData,
              theme: 'grid',
              headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
              styles: { fontSize: 10, cellPadding: 5, valign: 'middle' },
              columnStyles: {
                  0: { cellWidth: 40 },
                  1: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
                  3: { fontStyle: 'bold' }
              }
          });

          doc.setFontSize(8);
          doc.setTextColor(150);
          doc.text(`${db.config.examType} ${db.config.year} - Planning Salle`, 15, pageHeight - 10);
          doc.text(`Page ${doc.getNumberOfPages()}`, pageWidth - 20, pageHeight - 10);
      });

      doc.deletePage(1);
      doc.save(`Planning_Vertical_Salles_${db.config.examType}.pdf`);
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

    // 1. Cross-Exam Dataset Conflict Check (A teacher can only be in one exam at a time)
    const datasetsToSearch = (db as any).datasets ? Object.entries((db as any).datasets) : [[db.config.examType, { planning: db.planning, exams: db.exams }]];

    for (const [datasetName, dataset] of datasetsToSearch) {
        const d: any = dataset;
        // Search in the planning of each dataset
        for (const [key, name] of Object.entries(d.planning || {})) {
          // If it's the current active dataset AND the same key, skip it
          if (datasetName === db.uiState.activeDataset && key === currentKey) continue;
          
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
    
            // Overlap check
            if (Math.max(cStart, oStart) < Math.min(cEnd, oEnd)) {
              return `DÉJÀ EN SURVEILLANCE : ${datasetName} - Salle ${rNom} (${otherExam.name})`;
            }
          }
        }
    }

    // 2. Precise Availability Slots Check
    const teacher = db.teachers.find(t => `${t.nom} ${t.prenom}` === teacherName);
    if (teacher && teacher.availabilitySlots && teacher.availabilitySlots.length > 0) {
        // Find if any slot covers THIS specific exam date
        const relevantSlots = teacher.availabilitySlots.filter(s => s.date === exam.date);
        
        if (relevantSlots.length === 0) {
            return "Indisponible ce jour (pas de plage définie)";
        }

        // Check if CURRENT exam time is WITHIN any of the teacher's available slots
        const isOk = relevantSlots.some(slot => {
            const sTime = toMin(slot.start);
            const eTime = toMin(slot.end);
            return (cStart >= sTime && cEnd <= eTime);
        });

        if (!isOk) {
            return "Hors plages de disponibilité définies";
        }
    } else if (teacher && teacher.availability && teacher.availability !== 'full') {
        // Fallback to old simple availability if no slots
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
                onClick={() => generatePDF('a4')}
                className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl font-bold hover:bg-slate-900 transition-all shadow-md shadow-slate-100 active:scale-95 text-xs"
              >
                <Printer size={16} />
                Imprimer Planning A4
             </button>

             <button 
                onClick={() => generatePDF('a3')}
                className="flex items-center gap-2 bg-indigo-50 text-indigo-700 px-4 py-2.5 rounded-xl font-bold hover:bg-indigo-100 transition-all text-xs border border-indigo-100 shadow-sm"
              >
                <Printer size={16} />
                Imprimer Planning A3
             </button>

             <button 
                onClick={generateTeacherPlanningPDF}
                className="flex items-center gap-2 bg-white text-emerald-700 px-4 py-2.5 rounded-xl font-bold hover:bg-emerald-50 transition-all text-xs border border-emerald-100 shadow-sm"
              >
                <Printer size={16} />
                Planning / Professeur
             </button>

             <button 
                onClick={generateVerticalRoomPlanning}
                className="flex items-center gap-2 bg-white text-rose-700 px-4 py-2.5 rounded-xl font-bold hover:bg-rose-50 transition-all text-xs border border-rose-100 shadow-sm"
              >
                <Printer size={16} />
                Planning / Salle (Vertical)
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
              {exam.category && (
                <span className={cn(
                  "ml-3 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-widest border",
                  exam.category === 'BAC' ? "bg-amber-100 text-amber-700 border-amber-200" :
                  exam.category === 'DNB' ? "bg-sky-100 text-sky-700 border-sky-200" :
                  exam.category === 'EAF' ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                  "bg-slate-100 text-slate-500 border-slate-200"
                )}>
                  {exam.category}
                </span>
              )}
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
