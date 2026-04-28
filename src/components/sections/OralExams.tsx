import React, { useState, useMemo } from 'react';
import { DB, Student, Teacher, Jury, OralConfig } from '../../types';
import { Zap, Clock, Users, MapPin, Wand2, Trash2, Printer, Plus, Trash, UserCheck, Calendar } from 'lucide-react';
import { cn } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function OralExams({ db, updateDb }: SectionProps) {
  const [activeTab, setActiveTab] = useState<'config' | 'jurys' | 'planning'>('config');
  
  const defaultOralConfig: OralConfig = {
    type: 'DNB',
    dates: ['2026-06-15'],
    startTime: '08:30',
    endTime: '17:30',
    durationPrep: 20,
    durationPassage: 20,
    breakTime: 5,
    juries: []
  };

  const oralConfig: OralConfig = useMemo(() => {
    if (!db.oralConfig) return defaultOralConfig;
    return {
      ...defaultOralConfig,
      ...db.oralConfig,
      // Ensure arrays exist even if old data was merged
      dates: db.oralConfig.dates || (db.oralConfig as any).date ? [(db.oralConfig as any).date] : defaultOralConfig.dates,
      juries: db.oralConfig.juries || []
    };
  }, [db.oralConfig]);

  const updateOralConfig = (changes: Partial<OralConfig>) => {
    updateDb(prev => ({
      ...prev,
      oralConfig: { ...oralConfig, ...changes }
    }));
  };

  const addJury = () => {
    const newJury: Jury = {
      id: Math.random().toString(36).substr(2, 9),
      name: `Jury ${(oralConfig.juries || []).length + 1}`,
      room: "",
      teachers: [],
      slots: []
    };
    updateOralConfig({ juries: [...(oralConfig.juries || []), newJury] });
  };

  const removeJury = (id: string) => {
    updateOralConfig({ juries: (oralConfig.juries || []).filter(j => j.id !== id) });
  };

  const updateJury = (id: string, charges: Partial<Jury>) => {
    updateOralConfig({
      juries: (oralConfig.juries || []).map(j => j.id === id ? { ...j, ...charges } : j)
    });
  };

  const generateOralPlanning = () => {
    if (db.students.length === 0) {
      alert("Aucun élève trouvé.");
      return;
    }
    if (oralConfig.juries.length === 0) {
        alert("Veuillez créer au moins un jury.");
        return;
    }

    // Filter students by level based on oral type
    let filteredStudents: Student[] = [];
    if (oralConfig.type === 'Grand Oral') {
      filteredStudents = db.students.filter(s => s.classe.includes('T') || s.classe.toLowerCase().includes('terminale'));
    } else if (oralConfig.type === 'Français') {
      filteredStudents = db.students.filter(s => s.classe.includes('1') || s.classe.toLowerCase().includes('premiere'));
    } else if (oralConfig.type === 'DNB') {
      filteredStudents = db.students.filter(s => s.classe.includes('3') || s.classe.toLowerCase().includes('troisieme'));
    } else {
      filteredStudents = [...db.students];
    }

    if (filteredStudents.length === 0) {
      alert(`Aucun élève de niveau correspondant trouvé pour l'épreuve : ${oralConfig.type}`);
      return;
    }

    const students = [...filteredStudents].sort((a,b) => a.nom.localeCompare(b.nom));
    const juries = [...oralConfig.juries];
    
    // Reset slots for each jury
    juries.forEach(j => j.slots = []);

    const [startH, startM] = oralConfig.startTime.split(':').map(Number);
    const [endH, endM] = oralConfig.endTime.split(':').map(Number);
    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    // Different logic based on exam type
    if (oralConfig.type === 'Grand Oral') {
      let studentPointer = 0;
      (oralConfig.dates || []).forEach(day => {
        (juries || []).forEach(jury => {
           let currentTotal = startTotal;
           while (studentPointer < students.length && currentTotal + oralConfig.durationPassage <= endTotal) {
             const student = students[studentPointer];
             const targetSpecialties = db.specialtyTLE?.[student.id] || [];
             const matchesSpecialty = !jury.specialty || targetSpecialties.includes(jury.specialty);

             if (matchesSpecialty) {
               const startTimeStr = `${Math.floor(currentTotal / 60).toString().padStart(2, '0')}:${(currentTotal % 60).toString().padStart(2, '0')}`;
               const endTimeStr = `${Math.floor((currentTotal + oralConfig.durationPassage) / 60).toString().padStart(2, '0')}:${((currentTotal + oralConfig.durationPassage) % 60).toString().padStart(2, '0')}`;
               
               jury.slots.push({
                 date: day,
                 start: startTimeStr,
                 end: endTimeStr,
                 studentId: student.id
               });
               studentPointer++;
               currentTotal += oralConfig.durationPassage + oralConfig.breakTime;
               if (currentTotal >= 12 * 60 && currentTotal < 13.5 * 60) currentTotal = 13.5 * 60;
             } else {
                // Try next jury for this student, or move to next student? 
                // Simple logic: if doesn't match this jury, skip for this time/jury slot
                break; 
             }
           }
        });
      });
    } else if (oralConfig.type === 'DNB') {
      let studentPointer = 0;
      const rotation = 15;
      (oralConfig.dates || []).forEach(day => {
        (juries || []).forEach(jury => {
          let currentTotal = startTotal;
          while (studentPointer < students.length && currentTotal + oralConfig.durationPassage <= endTotal) {
            const student = students[studentPointer];
            const startTimeStr = `${Math.floor(currentTotal / 60).toString().padStart(2, '0')}:${(currentTotal % 60).toString().padStart(2, '0')}`;
            const endTimeStr = `${Math.floor((currentTotal + oralConfig.durationPassage) / 60).toString().padStart(2, '0')}:${((currentTotal + oralConfig.durationPassage) % 60).toString().padStart(2, '0')}`;

            jury.slots.push({
              date: day,
              start: startTimeStr,
              end: endTimeStr,
              studentId: student.id
            });
            studentPointer++;
            currentTotal += rotation;
            if (currentTotal >= 12 * 60 && currentTotal < 13.5 * 60) currentTotal = 13.5 * 60;
          }
        });
      });
    } else {
      // EAF (1 day usually, but loop dates anyway)
      let studentPointer = 0;
      (oralConfig.dates || []).forEach(day => {
        let currentTotal = startTotal;
        while (studentPointer < students.length && currentTotal + oralConfig.durationPassage <= endTotal) {
            for (let jIdx = 0; jIdx < juries.length; jIdx++) {
                if (studentPointer >= students.length) break;
                
                const jury = juries[jIdx];
                const startTimeStr = `${Math.floor(currentTotal / 60).toString().padStart(2, '0')}:${(currentTotal % 60).toString().padStart(2, '0')}`;
                const endTimeStr = `${Math.floor((currentTotal + oralConfig.durationPassage) / 60).toString().padStart(2, '0')}:${((currentTotal + oralConfig.durationPassage) % 60).toString().padStart(2, '0')}`;
                
                jury.slots.push({
                    date: day,
                    start: startTimeStr,
                    end: endTimeStr,
                    studentId: students[studentPointer].id
                });
                studentPointer++;
            }
            currentTotal += oralConfig.durationPassage + oralConfig.breakTime;
            if (currentTotal >= 12 * 60 && currentTotal < 13.5 * 60) currentTotal = 13.5 * 60;
        }
      });
    }

    updateOralConfig({ juries });
    
    // Sync with oralPlanning flat record
    const oralPlanning: Record<string, any> = {};
    juries.forEach(jury => {
        jury.slots.forEach(slot => {
            if (slot.studentId) {
                oralPlanning[slot.studentId] = {
                    studentId: slot.studentId,
                    time: slot.start,
                    room: jury.room,
                    jury: jury.teachers,
                    type: oralConfig.type,
                    date: slot.date
                };
            }
        });
    });
    updateDb(prev => ({ ...prev, oralPlanning: { ...(prev.oralPlanning || {}), ...oralPlanning } }));

    alert(`Planning généré.`);
  };

  const generatePDFConvocation = () => {
    if (!db.oralPlanning) {
       alert("Aucun planning généré.");
       return;
    }
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Student Convocations
    Object.values(db.oralPlanning).forEach((plan: any, idx) => {
      // Filter for current exam type only
      if (plan.type !== oralConfig.type) return;

      const s = db.students.find(x => x.id === plan.studentId);
      if (!s) return;
      if (idx > 0) doc.addPage();

      if (db.config.logo) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(10);
      doc.text(db.config.schoolName, pageWidth / 2, 35, { align: 'center' });
      doc.text(`${oralConfig.type} - Session ${db.config.year}`, pageWidth - 15, 15, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION CANDIDAT", pageWidth / 2, 45, { align: 'center' });
      
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 25);
      doc.setFontSize(14);
      doc.text(`CANDIDAT(E) : ${s.nom.toUpperCase()} ${s.prenom}`, 20, 65);
      doc.text(`Classe : ${s.classe}`, 20, 75);

      doc.setFontSize(12);
      doc.text("ORGANISATION DU PASSAGE", 15, 95);
      doc.line(15, 97, 100, 97);

      doc.setFont("helvetica", "normal");
      const dateStr = plan.date ? new Date(plan.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : "???";
      doc.text(`Date : ${dateStr}`, 20, 110);
      doc.text(`Lieu : ${db.config.schoolName}`, 20, 120);
      
      doc.setFillColor(245, 247, 250);
      doc.rect(15, 130, pageWidth - 30, 40, 'F');
      doc.rect(15, 130, pageWidth - 30, 40);
      
      doc.setFont("helvetica", "bold");
      doc.text(`Heure de passage : ${plan.time}`, 25, 145);
      doc.text(`Salle de passage : ${plan.room}`, 25, 160);

      doc.text("Membres du Jury :", 15, 185);
      doc.setFont("helvetica", "normal");
      (plan.jury || []).forEach((j: string, i: number) => {
          doc.text(`• ${j}`, 20, 195 + i * 8);
      });

      const notice = [
          "Information : Pièce d'identité ou carnet de correspondance obligatoire.",
          `Présentation au secrétariat 15 minutes avant le passage.`,
          oralConfig.durationPrep > 0 ? `Préparation de ${oralConfig.durationPrep} minutes incluse.` : ""
      ].filter(Boolean);
      doc.setFontSize(10);
      doc.setFont("helvetica", "italic");
      doc.text(notice, 15, 230);

      doc.setTextColor(0);
      doc.setFont("helvetica", "normal");
      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      
      const sigBlockY = sigY + 5;
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigBlockY, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
    });

    doc.save(`Convocations_Eleves_${oralConfig.type}.pdf`);
  };

  const generatePDFProfConvocation = () => {
    if (oralConfig.juries.length === 0) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Unique list of teachers
    const teachersList = Array.from(new Set((oralConfig.juries || []).flatMap(j => (j.teachers || []))));

    teachersList.forEach((prof, idx) => {
      if (idx > 0) doc.addPage();
      
      if (db.config.logo) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(20);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION EXAMINATEUR", pageWidth / 2, 45, { align: 'center' });

      doc.setFontSize(14);
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 20);
      doc.text(`M / Mme ${prof.toUpperCase()}`, pageWidth / 2, 68, { align: 'center' });

      doc.setFontSize(12);
      doc.text(`Vous êtes convoqué(e) au titre de membre du jury pour l'épreuve :`, 15, 85);
      doc.setFont("helvetica", "bold");
      doc.text(`${oralConfig.type.toUpperCase()}`, 15, 92);

      doc.setFont("helvetica", "normal");
      doc.text("DÉTAIL DE VOTRE MISSION :", 15, 105);
      doc.line(15, 107, 75, 107);

      const profJuries = oralConfig.juries.filter(j => j.teachers.includes(prof));
      let currentY = 115;

      profJuries.forEach(jury => {
          doc.setFont("helvetica", "bold");
          doc.text(`Commission : ${jury.name} (Salle ${jury.room})`, 20, currentY);
          currentY += 7;
          
          doc.setFont("helvetica", "italic");
          doc.setFontSize(10);
          doc.text(`Membres du jury : ${jury.teachers.join(' / ')}`, 20, currentY);
          currentY += 8;
          
          doc.setFont("helvetica", "normal");
          doc.setFontSize(12);
          
          // Group slots by date
          const dates = Array.from(new Set(jury.slots.map(s => s.date))).sort();
          dates.forEach(d => {
             const daySlots = jury.slots.filter(s => s.date === d);
             if (daySlots.length > 0) {
               doc.text(`• ${new Date(d).toLocaleDateString('fr-FR')} : ${daySlots[0].start} à ${daySlots[daySlots.length-1].end}`, 25, currentY);
               currentY += 7;
             }
          });
          currentY += 5;
      });

      doc.setFontSize(11);
      doc.text("Nous vous remercions de bien vouloir vous présenter 15 minutes avant le début des épreuves pour la mise en place et d'éventuelles consignes de dernière minute.", 15, currentY + 10, { maxWidth: pageWidth - 30 });

      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      
      const sigBlockY = sigY + 5;
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigBlockY, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
    });

    doc.save(`Convocations_Profs_${oralConfig.type}.pdf`);
  };

  const generatePDFGlobalPlanning = () => {
    const doc = new jsPDF('landscape');
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(18);
    doc.text(`PLANNING GLOBAL : ${oralConfig.type}`, pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Session ${db.config.year} - ${db.config.schoolName}`, pageWidth / 2, 27, { align: 'center' });

    (oralConfig.dates || []).forEach((date, dIdx) => {
       if (dIdx > 0) doc.addPage('landscape');
       doc.setFontSize(14);
       doc.setFont("helvetica", "bold");
       doc.text(`DATE : ${new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`, 15, 40);

       const tableBody: any[] = [];
       // Get all unique times for this day
       const times = Array.from(new Set(oralConfig.juries.flatMap(j => j.slots.filter(s => s.date === date).map(s => s.start)))).sort();

       times.forEach(time => {
          const row: any[] = [time];
          oralConfig.juries.forEach(jury => {
             const slot = jury.slots.find(s => s.date === date && s.start === time);
             if (slot?.studentId) {
                const s = db.students.find(x => x.id === slot.studentId);
                row.push(s ? `${s.nom} (${s.classe})` : "???");
             } else {
                row.push("-");
             }
          });
          tableBody.push(row);
       });

       autoTable(doc, {
          startY: 45,
          head: [['Heure', ...oralConfig.juries.map(j => `${j.name}\n(${j.room})`)]],
          body: tableBody,
          theme: 'grid',
          headStyles: { fillColor: [51, 65, 85], fontSize: 8, halign: 'center' },
          styles: { fontSize: 8, cellPadding: 2 },
          columnStyles: { 0: { fontStyle: 'bold', halign: 'center', cellWidth: 20 } }
       });

       // Signature block
       const finalY = (doc as any).lastAutoTable.finalY + 15;
       const pageHeight = doc.internal.pageSize.getHeight();
       if (finalY < pageHeight - 50) {
         doc.setFontSize(10);
         doc.setFont("helvetica", "normal");
         doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, finalY, { align: 'right' });
         
         const sigBlockY = finalY + 5;
         if (db.config.signatureImage) {
             try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 55, sigBlockY, 35, 18); } catch(e){}
         }
         doc.setFont("helvetica", "bold");
         doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
         doc.setFont("helvetica", "normal");
         doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
       }
    });

    doc.save(`Planning_Global_${oralConfig.type}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-6 mb-10 pb-6 border-b border-slate-50">
           <div className="flex items-center gap-3">
              <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
                <Calendar size={28} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-800 tracking-tight">Organisation des Épreuves Orales</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Grand Oral, Oral DNB, Français</p>
              </div>
           </div>
           
           <div className="flex bg-slate-100 p-1.5 rounded-2xl gap-1">
             {(['config', 'jurys', 'planning'] as const).map(tab => (
               <button
                 key={tab}
                 onClick={() => setActiveTab(tab)}
                 className={cn(
                   "px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                   activeTab === tab ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                 )}
               >
                 {tab === 'config' ? 'Paramètres' : tab === 'jurys' ? 'Jurys' : 'Planning'}
               </button>
             ))}
           </div>
        </div>

        {activeTab === 'config' && (
          <div className="max-w-4xl mx-auto space-y-10 py-4">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                   <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Type d'épreuve</label>
                   <select 
                     value={oralConfig.type} 
                     onChange={e => updateOralConfig({ type: e.target.value as any })}
                     className="w-full bg-slate-50 border-none rounded-2xl py-3.5 px-6 font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500/20"
                   >
                     <option value="DNB">Oral DNB</option>
                     <option value="Français">Oral de Français (EAF)</option>
                     <option value="Grand Oral">Grand Oral du Bac</option>
                   </select>
                </div>
                <div className="space-y-4">
                   <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Date(s) des épreuves</label>
                   <div className="flex flex-wrap gap-2">
                      <input 
                        type="date" 
                        id="new-date-input"
                        className="bg-slate-50 border-none rounded-xl py-2 px-4 font-bold text-slate-700 text-xs" 
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = (e.target as HTMLInputElement).value;
                            if (val && !oralConfig.dates.includes(val)) {
                              updateOralConfig({ dates: [...oralConfig.dates, val].sort() });
                            }
                          }
                        }}
                      />
                      <button 
                        onClick={() => {
                          const input = document.getElementById('new-date-input') as HTMLInputElement;
                          const val = input.value;
                          if (val && !oralConfig.dates.includes(val)) {
                            updateOralConfig({ dates: [...oralConfig.dates, val].sort() });
                          }
                        }}
                        className="bg-slate-800 text-white p-2 rounded-xl"
                      >
                        <Plus size={16} />
                      </button>
                   </div>
                   <div className="flex flex-wrap gap-2 mt-2">
                      {oralConfig.dates.map(d => (
                         <div key={d} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-100 text-[10px] font-bold text-slate-600">
                            {new Date(d).toLocaleDateString('fr-FR')}
                            <button onClick={() => updateOralConfig({ dates: oralConfig.dates.filter(x => x !== d) })} className="text-rose-500">
                               <Trash2 size={12} />
                            </button>
                         </div>
                      ))}
                   </div>
                </div>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Début (Matin)</label>
                    <input type="time" value={oralConfig.startTime} onChange={e => updateOralConfig({ startTime: e.target.value })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-mono font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Fin (Après-midi)</label>
                    <input type="time" value={oralConfig.endTime} onChange={e => updateOralConfig({ endTime: e.target.value })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-mono font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Préparation (min)</label>
                    <input type="number" value={oralConfig.durationPrep} onChange={e => updateOralConfig({ durationPrep: parseInt(e.target.value) })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Passage (min)</label>
                    <input type="number" value={oralConfig.durationPassage} onChange={e => updateOralConfig({ durationPassage: parseInt(e.target.value) })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-bold" />
                </div>
             </div>

             <div className="p-8 bg-indigo-50/30 rounded-[2.5rem] border border-indigo-100/50 flex flex-col items-center text-center space-y-4">
                <div className="p-4 bg-white rounded-2xl shadow-sm text-indigo-500">
                    <Zap size={32} />
                </div>
                <h4 className="font-bold text-slate-800">Prêt pour la configuration des Jurys ?</h4>
                <p className="text-sm text-slate-400 max-w-sm">Définissez vos binômes d'examinateurs et les salles affectées dans l'onglet suivant.</p>
                <button onClick={() => setActiveTab('jurys')} className="mt-2 bg-indigo-600 text-white px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg active:scale-95">
                  Gérer les Jurys
                </button>
             </div>
          </div>
        )}

        {activeTab === 'jurys' && (
          <div className="space-y-6">
             <div className="flex justify-between items-center px-2">
                <div className="flex items-center gap-4">
                   <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{(oralConfig.juries || []).length} Jury(s) configuré(s)</div>
                   {oralConfig.type === 'Français' && oralConfig.juries.length === 0 && (
                     <button 
                       onClick={() => {
                         const teachers = ["Mme NOEL", "MME ELManaa", "Mme ADDAD"];
                         const newJuries = teachers.map((name, i) => ({
                           id: Math.random().toString(36).substr(2, 9),
                           name: `Commission ${i + 1}`,
                           room: "",
                           teachers: [name],
                           slots: []
                         }));
                         updateOralConfig({ juries: newJuries });
                       }}
                       className="flex items-center gap-2 bg-indigo-50 text-indigo-600 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-all border border-indigo-100 shadow-sm"
                     >
                       <Zap size={14} /> Setup EAF (3 Groupes)
                     </button>
                   )}
                </div>
                <button onClick={addJury} className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-900 transition-all shadow-md">
                   <Plus size={16} /> Ajouter un Jury
                </button>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {(oralConfig.juries || []).map(jury => (
                  <div key={jury.id} className="p-6 bg-slate-50 rounded-[2rem] border border-slate-100 hover:bg-white hover:shadow-xl hover:shadow-slate-200/40 transition-all group">
                     <div className="flex justify-between items-start mb-6">
                        <input 
                           value={jury.name} 
                           onChange={e => updateJury(jury.id, { name: e.target.value })}
                           className="font-black text-slate-800 uppercase tracking-tighter bg-transparent border-none p-0 focus:ring-0 text-lg w-2/3"
                        />
                        <button onClick={() => removeJury(jury.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors">
                           <Trash2 size={18} />
                        </button>
                     </div>
                     
                     <div className="space-y-4">
                        <div className="flex items-center gap-3 bg-white p-3 rounded-2xl shadow-sm border border-slate-50">
                           <MapPin size={16} className="text-slate-400" />
                           <input 
                             placeholder="Numéro de Salle..."
                             value={jury.room}
                             onChange={e => updateJury(jury.id, { room: e.target.value })}
                             className="text-xs font-bold text-slate-700 border-none p-0 focus:ring-0 w-full"
                           />
                        </div>

                        {oralConfig.type === 'Grand Oral' && (
                           <div className="flex items-center gap-3 bg-indigo-50/50 p-3 rounded-2xl border border-indigo-100">
                              <Zap size={14} className="text-indigo-500" />
                              <select
                                value={jury.specialty || ""}
                                onChange={e => updateJury(jury.id, { specialty: e.target.value })}
                                className="text-[10px] font-black uppercase tracking-widest text-indigo-700 bg-transparent border-none p-0 focus:ring-0 w-full italic"
                              >
                                <option value="">Spécialité du Jury...</option>
                                {Array.from(new Set(Object.values(db.specialtyTLE || {}).flat())).map(spec => (
                                  <option key={spec} value={spec}>{spec}</option>
                                ))}
                              </select>
                           </div>
                        )}
                        
                        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-50 space-y-3">
                           <div className="text-[9px] font-black text-slate-300 uppercase tracking-widest border-b border-slate-100 pb-2">
                             Examinateurs ({oralConfig.type === 'Français' ? 'Individuel (1 prof)' : (oralConfig.type === 'DNB' ? 'Binôme (2 profs)' : 'Binôme (2 profs, dont 1 de spécialité)')})
                           </div>
                           <div className="flex gap-2">
                             <div className="relative flex-1">
                               <input 
                                 type="text" 
                                 id={`manual-input-${jury.id}`}
                                 placeholder="Saisie manuelle..."
                                 className="w-full text-[10px] font-bold bg-slate-50 border-none rounded-lg py-2 px-3 focus:ring-1 focus:ring-indigo-400 outline-none pr-8"
                                 onKeyDown={(e) => {
                                   if (e.key === 'Enter') {
                                      const val = (e.target as HTMLInputElement).value.trim();
                                      const max = oralConfig.type === 'Français' ? 1 : 2;
                                      if (val && jury.teachers.length < max) {
                                        updateJury(jury.id, { teachers: [...jury.teachers, val] });
                                        (e.target as HTMLInputElement).value = "";
                                      }
                                   }
                                 }}
                               />
                               <button 
                                 onClick={() => {
                                    const input = document.getElementById(`manual-input-${jury.id}`) as HTMLInputElement;
                                    const val = input.value.trim();
                                    const max = oralConfig.type === 'Français' ? 1 : 2;
                                    if (val && jury.teachers.length < max) {
                                      updateJury(jury.id, { teachers: [...jury.teachers, val] });
                                      input.value = "";
                                    }
                                 }}
                                 className="absolute right-2 top-1/2 -translate-y-1/2 text-indigo-500 hover:text-indigo-600"
                               >
                                  <Plus size={14} />
                               </button>
                             </div>
                             <select 
                               className="w-32 text-[9px] font-black uppercase bg-slate-100 border-none rounded-lg py-2 px-2 focus:ring-0 cursor-pointer"
                               onChange={e => {
                                 if(!e.target.value) return;
                                 const max = oralConfig.type === 'Français' ? 1 : 2;
                                 if (jury.teachers.length < max) {
                                   updateJury(jury.id, { teachers: [...jury.teachers, e.target.value] });
                                 }
                                 e.target.value = "";
                               }}
                             >
                                <option value="">Profs DB</option>
                                {(db.teachers || []).map(t => (
                                  <option key={t.id} value={`${t.nom} ${t.prenom}`}>{t.matiere.substring(0,10)} - {t.nom}</option>
                                ))}
                             </select>
                           </div>
                           
                           <div className="flex flex-wrap gap-2 mt-2">
                              {(jury.teachers || []).map((t, idx) => (
                                <div key={idx} className="flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl font-bold text-[10px]">
                                   {t}
                                   <button onClick={() => {
                                     const teachers = jury.teachers.filter((_, i) => i !== idx);
                                     updateJury(jury.id, { teachers });
                                   }}><Trash size={12} /></button>
                                </div>
                              ))}
                              {jury.teachers.length === 0 && <div className="text-[10px] text-slate-300 italic">Aucun professeur affecté</div>}
                           </div>
                        </div>
                     </div>
                  </div>
                ))}
             </div>
             
             {oralConfig.juries.length > 0 && (
               <div className="flex justify-center pt-10">
                  <button onClick={generateOralPlanning} className="flex items-center gap-3 bg-indigo-600 text-white px-10 py-4 rounded-2xl font-black uppercase tracking-[0.1em] text-xs hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-95 group">
                     <Wand2 size={20} className="group-hover:rotate-12 transition-transform" />
                     Générer le planning automatique
                  </button>
               </div>
             )}
          </div>
        )}

        {activeTab === 'planning' && (
          <div className="space-y-8">
             <div className="flex flex-wrap justify-between items-center gap-6">
                <div className="space-y-1">
                   <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg">Planning de Passage</h4>
                   <p className="text-xs text-slate-400 font-medium">Récapitulatif chronologique par jury</p>
                </div>
                <div className="flex flex-wrap justify-end gap-3">
                    <button 
                      onClick={generatePDFGlobalPlanning}
                      disabled={oralConfig.juries.length === 0}
                      className="flex items-center gap-3 bg-indigo-50 text-indigo-700 px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-100 transition-all border border-indigo-100 disabled:opacity-30 shadow-sm"
                    >
                      <Zap size={16} /> Planning Global
                    </button>
                    <button 
                      onClick={generatePDFProfConvocation}
                      disabled={oralConfig.juries.length === 0}
                      className="flex items-center gap-3 bg-slate-100 text-slate-700 px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-200 transition-all border border-slate-200 disabled:opacity-30 shadow-sm"
                    >
                      <Users size={16} /> Convocations Profs
                    </button>
                    <button 
                      onClick={generatePDFConvocation}
                      disabled={!db.oralPlanning}
                      className="flex items-center gap-3 bg-slate-800 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg active:scale-95 disabled:opacity-30"
                    >
                      <Printer size={16} /> Convocations Élèves
                    </button>
                </div>
             </div>

             {oralConfig.juries && oralConfig.juries.some(j => j.slots && j.slots.length > 0) ? (
               <div className="grid grid-cols-1 gap-12">
                 {(oralConfig.juries || []).filter(j => j.slots && j.slots.length > 0).map(jury => (
                   <div key={jury.id} className="space-y-4">
                      <div className="flex flex-wrap items-center gap-4 px-2">
                         <div className="px-5 py-2 bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-widest">{jury.name}</div>
                         <div className="text-xs font-bold text-slate-400">Salle : <span className="text-slate-700">{jury.room || "???"}</span></div>
                         <div className="text-xs font-bold text-slate-400">Jury : <span className="text-indigo-600">{jury.teachers.join(' / ') || "???"}</span></div>
                      </div>
                      
                      <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
                        <table className="w-full text-sm">
                           <thead className="bg-slate-50/50">
                              <tr>
                                 <th className="py-4 px-8 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Date & Horaire</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Élève</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Statut</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-50 bg-white">
                              {(jury.slots || []).map((slot, sIdx) => {
                                 const s = db.students.find(x => x.id === slot.studentId);
                                 return (
                                   <tr key={sIdx} className="hover:bg-indigo-50/20 transition-colors">
                                      <td className="py-4 px-8">
                                         <div className="flex items-center gap-3">
                                            <div className="p-2 bg-slate-50 rounded-lg text-slate-400">
                                               <Clock size={14} />
                                            </div>
                                            <div className="flex flex-col">
                                               <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest">{new Date(slot.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                                               <span className="font-mono font-bold text-slate-700">{slot.start} - {slot.end}</span>
                                            </div>
                                         </div>
                                      </td>
                                      <td className="py-4 px-6">
                                         {s ? (
                                           <div className="flex flex-col">
                                              <span className="font-black text-slate-800 uppercase tracking-tight">{s.nom} {s.prenom}</span>
                                              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{s.classe}</span>
                                           </div>
                                         ) : <span className="text-slate-300 italic">Libre</span>}
                                      </td>
                                      <td className="py-4 px-6">
                                         <span className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 text-emerald-600 rounded-full text-[9px] font-black uppercase tracking-widest">
                                            <UserCheck size={10} /> Détaché de classe
                                         </span>
                                      </td>
                                   </tr>
                                 );
                              })}
                           </tbody>
                        </table>
                      </div>
                   </div>
                 ))}
               </div>
             ) : (
               <div className="py-24 flex flex-col items-center gap-6 bg-slate-50/50 rounded-[3rem] border-2 border-dashed border-slate-100">
                  <div className="p-5 bg-white rounded-full shadow-sm text-slate-200">
                     <Wand2 size={48} />
                  </div>
                  <div className="text-center">
                     <h4 className="font-black text-slate-400 uppercase tracking-widest text-xs">Aucun planning actif</h4>
                     <p className="text-sm text-slate-300 mt-2">Générez un planning automatique depuis l'onglet "Jurys"</p>
                  </div>
               </div>
             )}
          </div>
        )}
      </div>
    </div>
  );
}
