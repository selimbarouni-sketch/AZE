import { drawImageFit } from '../../lib/pdfImage';
import React, { useState, useMemo } from 'react';
import { DB, Teacher, Exam } from '../../types';
import { Users, LayoutGrid, CheckCircle, Clock, Printer, X, MapPin, CalendarDays } from 'lucide-react';
import { cn, toMin, getComputedSlots, getLevelRank } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function PlanningProfs({ db, updateDb }: SectionProps) {
  const [viewMode, setViewMode] = useState<'synthesis' | 'planning'>('synthesis');
  const [showAllDays, setShowAllDays] = useState(false);
  const [selectedTeacher, setSelectedTeacher] = useState<string | null>(null);

  const teachersWorkload = useMemo(() => {
    const workload: Record<string, { assigned: number }> = {};
    const teacherSlotsDurations: Record<string, Record<string, number>> = {};
    
    // Initialize
    db.teachers.forEach(t => {
      const name = `${t.nom} ${t.prenom}`;
      workload[name] = { assigned: 0 };
      teacherSlotsDurations[name] = {};
    });

    const datasetsToSearch = [{ planning: db.planning, exams: db.exams }];

    datasetsToSearch.forEach((dataset: any) => {
      // Calculate assigned hours from planning
        Object.entries(dataset.planning || {}).forEach(([key, value]) => {
          if (!value) return;
          const name = value as string;
          
          const parts = key.split('_');
          const examIdx = parseInt(parts[0]);
          const exam = dataset.exams?.[examIdx];
          if (!exam) return;

          if (exam.excludeFromAutoPlanning) return;

          const isVolant = parts[1] === 'VOLANT';
          if (isVolant) return;

          const type = parts[2];
          const sIdx = parseInt(parts[3]);

          const slots = getComputedSlots(exam, type as 'std' | 'tt');
          const slot = slots.find(s => s.originalIdx === sIdx);
          
          if (slot && teacherSlotsDurations[name]) {
            const slotKey = `${examIdx}_${slot.originalIdx ?? 0}`;
            const duration = toMin(slot.end) - toMin(slot.start);
            teacherSlotsDurations[name][slotKey] = Math.max(teacherSlotsDurations[name][slotKey] || 0, duration);
          }
        });
    });

    // --- ADD: Repetitive sessions ---
    db.students.filter(s => s.profRepetiteur).forEach(student => {
       const fullName = student.profRepetiteur?.trim().toUpperCase();
       if (!fullName) return;
       
       const teacherKey = Object.keys(teacherSlotsDurations).find(k => k.toUpperCase() === fullName);
       if (!teacherKey) return;

       db.exams.forEach((exam, examIdx) => {
          const studentLevel = getLevelRank(student.classe);
          const exCat = (exam.category || "").toUpperCase();
          const isDNB = exCat === 'DNB';
          const isEAF = exCat === 'EAF';
          const isBAC = exCat === 'BAC';

          let takesExam = false;
          if (studentLevel === 10 && isDNB) takesExam = true;
          if (studentLevel === 20 && isEAF) takesExam = true;
          if (studentLevel === 30 && isBAC) {
            if (!exam.specialty) takesExam = true;
            else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
          }

          if (takesExam) {
            const type = student.tt ? 'tt' : 'std';
            const slots = getComputedSlots(exam, type);
            slots.forEach(slot => {
              const slotIdx = slot.originalIdx ?? 0;
              const slotKey = `${examIdx}_${slotIdx}`;
              const duration = toMin(slot.end) - toMin(slot.start);
              teacherSlotsDurations[teacherKey][slotKey] = Math.max(teacherSlotsDurations[teacherKey][slotKey] || 0, duration);
            });
          }
       });
    });

    // Sum up
    Object.keys(workload).forEach(name => {
      const slots = teacherSlotsDurations[name];
      workload[name].assigned = Object.values(slots).reduce((a, b) => a + b, 0);
    });

    return workload;
  }, [db.teachers, db.planning, db.exams, db.students, (db as any).datasets]);

  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = Math.round(mins % 60);
    if (h === 0 && m === 0) return "-";
    return `${h}h${m.toString().padStart(2, '0')}`;
  };

  const sortedTeachers = [...db.teachers].sort((a,b) => a.nom.localeCompare(b.nom));

  // Détail des affectations : épreuve, salle, type de créneau et horaires exacts.
  const assignmentsForTeacher = (fullName: string) => Object.entries(db.planning || {})
    .flatMap(([key, assignedName]) => {
      if (!assignedName || assignedName.trim().toLocaleLowerCase('fr') !== fullName.trim().toLocaleLowerCase('fr')) return [];
      const match = key.match(/^(\d+)_(.+)_(std|tt)_(\d+)_(\d+)$/);
      if (!match) return [];
      const exam = db.exams[Number(match[1])];
      if (!exam) return [];
      const roomKey = match[2], type = match[3] as 'std' | 'tt', slotIdx = Number(match[4]);
      const slot = getComputedSlots(exam, type).find(s => (s.originalIdx ?? 0) === slotIdx);
      if (!slot) return [];
      return [{ id: key, date: exam.date, exam: exam.name, room: roomKey === 'VOLANT' ? 'Volant (couloirs)' : roomKey, start: slot.start, end: slot.end, type }];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.room.localeCompare(b.room, 'fr', { numeric: true }));

  // Matrix Data Calculation
  const matrixData = useMemo(() => {
    if (viewMode !== 'planning') return null;

    const allSlots: { examIdx: number, type: 'std' | 'tt', slotIdx: number, label: string, date: string, start: string, end: string }[] = [];
    
    const sortedDates = [...new Set(db.exams.map(e => e.date))].sort();
    const firstDay = sortedDates[0];

    db.exams.forEach((exam, eIdx) => {
        if (!showAllDays && exam.date !== firstDay) return;

        ['std', 'tt'].forEach(type => {
            const slots = getComputedSlots(exam, type as 'std' | 'tt');
            slots.forEach((s, sIdx) => {
                allSlots.push({
                    examIdx: eIdx,
                    type: type as 'std' | 'tt',
                    slotIdx: s.originalIdx ?? sIdx,
                    label: `${exam.name} (${type.toUpperCase()})`,
                    date: exam.date,
                    start: s.start,
                    end: s.end
                });
            });
        });
    });

    // Sort slots by date and time
    allSlots.sort((a,b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

    const grid: Record<string, string[]> = {};
    Object.entries(db.planning).forEach(([key, name]) => {
        if (!name) return;
        const [eIdx, rNom, type, sIdx] = key.split('_');
        const slotKey = `${eIdx}_${type}_${sIdx}`;
        if (!grid[slotKey]) grid[slotKey] = [];
        grid[slotKey].push(`${name} (${rNom})`);
    });

    // --- ADD: Repetitive sessions to grid ---
    db.students.filter(s => s.profRepetiteur).forEach(student => {
       const fullName = student.profRepetiteur?.trim().toUpperCase();
       if (!fullName) return;

       db.exams.forEach((exam, examIdx) => {
          const studentLevel = getLevelRank(student.classe);
          const exCat = (exam.category || "").toUpperCase();
          let takesExam = false;
          if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
          if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
          if (studentLevel === 30 && exCat === 'BAC') {
             if (!exam.specialty) takesExam = true;
             else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
          }
          if (!takesExam) return;

          const type = student.tt ? 'tt' : 'std';
          const slots = getComputedSlots(exam, type);
          slots.forEach(slot => {
            const slotKey = `${examIdx}_${type}_${slot.originalIdx ?? 0}`;
            if (!grid[slotKey]) grid[slotKey] = [];
            const display = `${fullName} (ACC. ${student.nom.toUpperCase()})`;
            if (!grid[slotKey].includes(display)) {
              grid[slotKey].push(display);
            }
          });
       });
    });
    // --- END ADD ---

    return { allSlots, grid };
  }, [db.exams, db.planning, viewMode, showAllDays]);

  const generateMatrixPDF = () => {
    if (!matrixData) return;
    const { allSlots } = matrixData;
    
    // Group slots by date
    const dayGroups: Record<string, typeof allSlots> = {};
    allSlots.forEach(s => {
      if (!dayGroups[s.date]) dayGroups[s.date] = [];
      dayGroups[s.date].push(s);
    });

    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    const dates = Object.keys(dayGroups).sort();

    dates.forEach((date, idx) => {
      if (idx > 0) doc.addPage();
      const daySlots = dayGroups[date].sort((a,b) => toMin(a.start) - toMin(b.start));
      
      // Header Section
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
          const logoW = 100;
          const logoH = logoW * (91 / 604);
          try { 
             drawImageFit(doc, db.config.logo, { x: (pageWidth - logoW) / 2, y: 8, w: logoW, h: logoH }, 'center', 'top'); 
          } catch(e){
             try { drawImageFit(doc, db.config.logo, { x: (pageWidth - logoW) / 2, y: 8, w: logoW, h: logoH }, 'center', 'top'); } catch(e2){}
          }
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(24);
      doc.text("PLANNING GLOBAL DES SURVEILLANCES", pageWidth / 2, 32, { align: 'center' });
      
      doc.setFontSize(16);
      const friendlyDate = new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      doc.text(friendlyDate.toUpperCase(), pageWidth / 2, 40, { align: 'center' });
      doc.setFontSize(12);
      doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 46, { align: 'center' });

      const rooms = db.rooms.filter(r => !r.isSpecial).sort((a,b) => a.nom.localeCompare(b.nom));
      
      const head = [['Salles / Examens', ...daySlots.map(s => {
        const typeLabel = s.type === 'tt' ? ' (Tiers Temps)' : '';
        return `${s.label.split('(')[0].trim()}${typeLabel}\n${s.start} - ${s.end}`;
      })]];

      const body = rooms.map(room => {
        return [
          room.nom,
          ...daySlots.map(slot => {
            const isTT = slot.type === 'tt';
            const roomMatchesType = isTT ? (room.isTT || room.isAmen) : (!room.isTT && !room.isAmen);
            
            // Only process if room is appropriate for the slot type (TT vs Standard)
            if (!roomMatchesType) return '-';

            const exam = db.exams[slot.examIdx];
            const examLabel = exam ? (exam.name.includes('DNB') ? '3ème' : exam.name.includes('BAC') ? 'Term' : exam.name.includes('EAF') ? '1ère' : exam.name) : '';
            
            const keyBase = `${slot.examIdx}_${room.nom}_${slot.type}_${slot.slotIdx}`;
            const assigned = [];
            const survLimit = room.nbSurv || db.config.nbSurv;
            
            for(let i=0; i < survLimit; i++) {
                const name = db.planning[`${keyBase}_${i}`];
                if (name) assigned.push(name.toUpperCase());
            }

            if (assigned.length > 0) {
              return `${examLabel}\n---\n${assigned.join('\n')}`;
            } else {
              // If it's a valid room for this exam slot but no one is assigned
              return `${examLabel}\n---\n `;
            }
          })
        ];
      });

      // Volants
      body.push([
        "VOLANTS (COULOIRS)",
        ...daySlots.map(slot => {
          const assigned = [];
          for(let i=0; i<4; i++) {
              const name = db.planning[`${slot.examIdx}_VOLANT_${slot.type}_${slot.slotIdx}_${i}`];
              if (name) assigned.push(name.toUpperCase());
          }
          return assigned.join('\n') || ' ';
        })
      ]);

      autoTable(doc, {
        startY: 55,
        head: head,
        body: body,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2, halign: 'center', valign: 'middle', overflow: 'linebreak' },
        headStyles: { fillColor: [31, 41, 55], textColor: 255, fontSize: 9, halign: 'center', fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', fillColor: [240, 240, 240], cellWidth: 45 } },
        margin: { top: 60, bottom: 60 },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index > 0) {
            const content = data.cell.text.join('\n').trim();
            // Gray out if empty or ends with '---' (meaning room/exam identified but no teachers) or is just '-'
            if (content === '' || content === '-' || content.endsWith('---')) {
              data.cell.styles.fillColor = [240, 240, 240];
              data.cell.styles.textColor = [180, 180, 180];
            }
          }
        }
      });

      // Calculate availability for this day / slots
      const finalY = (doc as any).lastAutoTable.finalY + 10;
      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.text("PROFS DISPONIBLES (PAR ORDRE DE CHARGE TOTALE)", 20, finalY);

      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      
      // We list available per slot
      let currentX = 20;
      let availY = finalY + 5;
      
      daySlots.forEach((slot, sIdx) => {
          const assignedNames = new Set<string>();
          Object.entries(db.planning).forEach(([key, name]) => {
              if (!name) return;
              const parts = key.split('_');
              // examIdx_room_type_slotIdx_...
              if (parseInt(parts[0]) === slot.examIdx && parts[parts.length-2] === String(slot.slotIdx)) {
                  assignedNames.add(name);
              }
          });

          const available = db.teachers
              .map(t => `${t.nom} ${t.prenom}`)
              .filter(name => !assignedNames.has(name))
              .sort((a,b) => (teachersWorkload[a]?.assigned || 0) - (teachersWorkload[b]?.assigned || 0));

          const colW = (pageWidth - 40) / daySlots.length;
          doc.setFont("helvetica", "bold");
          doc.text(slot.label.split('(')[0].trim(), currentX, availY);
          doc.setFont("helvetica", "normal");
          let innerY = availY + 4;
          available.slice(0, 25).forEach((name, i) => { // Limit to 25 per slot to avoid overflow
              const totalMins = teachersWorkload[name]?.assigned || 0;
              doc.text(`- ${name} (${totalMins}m)`, currentX, innerY);
              innerY += 3.5;
          });
          currentX += colW;
      });

      // Footer
      const footerY = pageHeight - 10;
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(150);
      doc.text(`Document généré par AI Bac Solution - Imprimé le ${new Date().toLocaleDateString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 20, footerY);
      
      if (db.config.signatureImage) {
        try { drawImageFit(doc, db.config.signatureImage, { x: pageWidth - 70, y: pageHeight - 45, w: 50, h: 20 }, 'left', 'top'); } catch(e){}
      }
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(0);
      doc.text(db.config.director.name, pageWidth - 45, pageHeight - 15, { align: 'center' });
    });

    doc.save(`Planning_Matriciel_A3_${db.config.examType}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Users size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Gestion des Surveillance</h3>
          </div>
          
          <div className="flex items-center bg-slate-50 p-1.5 rounded-2xl border border-slate-100 shadow-inner">
            <button 
              onClick={() => setViewMode('synthesis')}
              className={cn(
                "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                viewMode === 'synthesis' ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
              )}
            >
              📊 Synthèse
            </button>
            <button 
              onClick={() => setViewMode('planning')}
              className={cn(
                "px-6 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all",
                viewMode === 'planning' ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
              )}
            >
              📅 Planning
            </button>
          </div>

          {viewMode === 'planning' && (
            <button 
              onClick={generateMatrixPDF}
              className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-900 transition-all shadow-md active:scale-95"
            >
              <Printer size={16} />
              IMPRIMER MATRICIEL A3
            </button>
          )}
        </div>
      </div>

      {viewMode === 'synthesis' ? (
        <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
          <div className="mb-8 p-6 bg-indigo-900 rounded-[2rem] text-white flex items-start gap-4 shadow-xl shadow-indigo-100">
             <div className="p-2 bg-white/10 rounded-xl">
               <Clock size={20} className="text-indigo-300" />
             </div>
             <div>
               <p className="font-bold text-sm">Récapitulatif des Charges de Surveillance</p>
               <p className="text-xs text-indigo-200 mt-1">Ce tableau présente le cumul des heures de surveillance affectées à chaque personnel. Les surveillances sont calculées sur la base des créneaux de chaque épreuve.</p>
             </div>
          </div>

          <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left">
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest">Enseignant</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Discipline</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Temps Total</th>
                  <th className="py-4 px-6 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-center">Status HSE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedTeachers.map((t) => {
                  const fullName = `${t.nom} ${t.prenom}`;
                  const stats = teachersWorkload[fullName] || { assigned: 0 };
                  
                  return (
                    <tr key={t.id} className="group hover:bg-slate-50/50 transition-all duration-200">
                      <td className="py-4 px-6">
                        <button type="button" onClick={() => setSelectedTeacher(fullName)} className="text-left rounded-lg hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-400 px-2 py-1 -ml-2">
                          <div className="font-black text-indigo-700 uppercase tracking-tighter">{t.nom}</div>
                          <div className="text-slate-400 text-[10px] font-bold">{t.prenom}</div>
                          <div className="text-[9px] text-indigo-400 font-semibold mt-1">Voir les affectations</div>
                        </button>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <span className="bg-slate-100 text-slate-500 px-3 py-1 rounded-xl text-[10px] font-black uppercase tracking-tight">
                          {t.matiere}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        <div className={cn(
                          "font-mono font-black text-lg",
                          stats.assigned > 0 ? "text-indigo-600" : "text-slate-200"
                        )}>
                          {formatDuration(stats.assigned)}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-center">
                        {t.noHSE ? (
                          <span className="text-rose-500 font-black text-[10px] uppercase tracking-widest bg-rose-50 px-3 py-1 rounded-xl border border-rose-100">Refus HSE</span>
                        ) : (
                          <span className="text-emerald-500 font-black text-[10px] uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-100">Volontaire</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sortedTeachers.length === 0 && (
              <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/30">
                <div className="p-4 bg-white rounded-full shadow-sm">
                  <Users className="text-slate-200" size={48} />
                </div>
                <h4 className="font-bold text-slate-400 uppercase tracking-widest text-[10px]">Aucune donnée disponible</h4>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
           <div className="mb-6 p-6 bg-slate-900 rounded-[2rem] text-white flex items-start gap-4 shadow-xl shadow-slate-100">
              <div className="p-2 bg-white/10 rounded-xl">
                <LayoutGrid size={20} className="text-slate-300" />
              </div>
              <div>
                <p className="font-bold text-sm">Vue Matricielle du Planning</p>
                <p className="text-xs text-slate-400 mt-1">Visualisation globale des affectations par créneau horaire et par épreuve.</p>
              </div>
           </div>

           <div className="overflow-x-auto border border-slate-100 rounded-[2rem]">
                <table className="w-full text-left border-collapse min-w-[1200px]">
                    <thead>
                        <tr className="bg-slate-50">
                            <th className="py-4 px-6 text-[10px] font-black text-slate-400 uppercase tracking-widest border-r border-slate-100 sticky left-0 bg-slate-50 z-10 w-48">Créneaux / Salles</th>
                            {matrixData?.allSlots.map((slot, idx) => (
                                <th key={idx} className="py-4 px-6 text-[10px] font-black text-slate-800 uppercase tracking-widest border-r border-slate-100 min-w-[200px] text-center">
                                    <div className="text-indigo-600 mb-1">{new Date(slot.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                                    <div className="text-slate-900">{slot.label}</div>
                                    <div className="text-[9px] text-slate-400 mt-1">{slot.start}</div>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {db.rooms.filter(r => !r.isSpecial).map(room => (
                            <tr key={room.id} className="hover:bg-slate-50/50 transition-colors">
                                <td className="py-4 px-6 font-black text-slate-600 text-xs uppercase tracking-tighter border-r border-slate-100 sticky left-0 bg-white z-10 border-b border-slate-50">
                                    {room.nom}
                                </td>
                                {matrixData?.allSlots.map((slot, sIdx) => {
                                    const keyBase = `${slot.examIdx}_${room.nom}_${slot.type}_${slot.slotIdx}`;
                                    const assigned = [];
                                    for(let i=0; i<(room.nbSurv || db.config.nbSurv); i++) {
                                        const name = db.planning[`${keyBase}_${i}`];
                                        if (name) assigned.push(name);
                                    }

                                    return (
                                        <td key={sIdx} className="py-4 px-6 border-r border-slate-100 text-center">
                                            {assigned.length > 0 ? (
                                                <div className="space-y-1">
                                                    {assigned.map((name, nIdx) => (
                                                        <button type="button" key={nIdx} title={'Afficher les surveillances de ' + name} onClick={() => setSelectedTeacher(name)} className="block w-full text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 py-1 px-2 rounded-lg truncate">
                                                            {name}
                                                        </button>
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="text-[9px] text-slate-200 font-bold uppercase tracking-widest italic">Libre</span>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                        {/* Volants row */}
                        <tr className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-4 px-6 font-black text-amber-600 text-xs uppercase tracking-tighter border-r border-slate-100 sticky left-0 bg-amber-50/50 z-10 border-b border-slate-50">
                                Volants (Couloirs)
                            </td>
                            {matrixData?.allSlots.map((slot, sIdx) => {
                                const assigned = [];
                                for(let i=0; i<3; i++) { // Max 3 volants per slot for display
                                    const name = db.planning[`${slot.examIdx}_VOLANT_${slot.type}_${slot.slotIdx}_${i}`];
                                    if (name) assigned.push(name);
                                }
                                return (
                                    <td key={sIdx} className="py-4 px-6 border-r border-slate-100 text-center bg-amber-50/10">
                                        {assigned.length > 0 ? (
                                            <div className="space-y-1">
                                                {assigned.map((name, nIdx) => (
                                                    <button type="button" key={nIdx} title={'Afficher les surveillances de ' + name} onClick={() => setSelectedTeacher(name)} className="block w-full text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 py-1 px-2 rounded-lg truncate">
                                                        {name}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            <span className="text-[9px] text-slate-200 font-bold uppercase tracking-widest italic">-</span>
                                        )}
                                    </td>
                                );
                            })}
                        </tr>
                    </tbody>
                </table>
           </div>
        </div>
      )}
      {selectedTeacher && (() => {
        const assignments = assignmentsForTeacher(selectedTeacher);
        return (
          <div className="fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="teacher-assignment-title" onClick={() => setSelectedTeacher(null)}>
            <div className="bg-white w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-3xl shadow-2xl" onClick={e => e.stopPropagation()}>
              <div className="p-5 sm:p-6 bg-slate-900 text-white flex items-start justify-between gap-4">
                <div><p className="text-xs uppercase tracking-widest text-indigo-300 font-bold">Détail des surveillances</p><h3 id="teacher-assignment-title" className="text-xl font-black mt-1">{selectedTeacher}</h3><p className="text-sm text-slate-300 mt-1">{assignments.length} affectation(s) dans la session active</p></div>
                <button type="button" aria-label="Fermer" onClick={() => setSelectedTeacher(null)} className="p-2 rounded-xl hover:bg-white/10"><X size={20}/></button>
              </div>
              <div className="p-4 sm:p-6 overflow-y-auto max-h-[65vh]">
                {assignments.length ? <div className="space-y-3">{assignments.map(a => (
                  <div key={a.id} className="border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 self-start"><CalendarDays size={18}/></div>
                    <div className="min-w-0 flex-1"><div className="font-bold text-slate-800">{a.exam}</div><div className="text-sm text-slate-500 mt-1">{a.date ? new Date(a.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Date non renseignée'} · {a.type === 'tt' ? 'Tiers-temps' : 'Créneau standard'}</div></div>
                    <div className="sm:text-right shrink-0"><div className="font-black text-indigo-700">{a.start} – {a.end}</div><div className="text-sm text-slate-600 flex sm:justify-end items-center gap-1 mt-1"><MapPin size={13}/>{a.room}</div></div>
                  </div>
                ))}</div> : <div className="text-center py-10 text-slate-500">Aucune surveillance affectée à ce professeur dans cette session.</div>}
              </div>
              <div className="p-4 border-t border-slate-100 flex justify-end"><button type="button" onClick={() => setSelectedTeacher(null)} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold">Fermer</button></div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
