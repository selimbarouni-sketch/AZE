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
  
  const oralConfig: OralConfig = db.oralConfig || {
    type: 'DNB',
    date: '2026-06-15',
    startTime: '08:30',
    endTime: '17:30',
    durationPrep: 20,
    durationPassage: 20,
    breakTime: 5,
    juries: []
  };

  const updateOralConfig = (changes: Partial<OralConfig>) => {
    updateDb(prev => ({
      ...prev,
      oralConfig: { ...oralConfig, ...changes }
    }));
  };

  const addJury = () => {
    const newJury: Jury = {
      id: Math.random().toString(36).substr(2, 9),
      name: `Jury ${oralConfig.juries.length + 1}`,
      room: "",
      teachers: [],
      slots: []
    };
    updateOralConfig({ juries: [...oralConfig.juries, newJury] });
  };

  const removeJury = (id: string) => {
    updateOralConfig({ juries: oralConfig.juries.filter(j => j.id !== id) });
  };

  const updateJury = (id: string, charges: Partial<Jury>) => {
    updateOralConfig({
      juries: oralConfig.juries.map(j => j.id === id ? { ...j, ...charges } : j)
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

    const students = [...db.students].sort((a,b) => a.nom.localeCompare(b.nom));
    const juries = [...oralConfig.juries];
    
    // Reset slots for each jury
    juries.forEach(j => j.slots = []);

    let studentPointer = 0;
    const [startH, startM] = oralConfig.startTime.split(':').map(Number);
    const [endH, endM] = oralConfig.endTime.split(':').map(Number);
    const startTotal = startH * 60 + startM;
    const endTotal = endH * 60 + endM;

    let currentTotal = startTotal;
    while (studentPointer < students.length && currentTotal + oralConfig.durationPassage <= endTotal) {
        // Assign one student to each jury for this time slot
        for (let jIdx = 0; jIdx < juries.length; jIdx++) {
            if (studentPointer >= students.length) break;
            
            const jury = juries[jIdx];
            const startTimeStr = `${Math.floor(currentTotal / 60).toString().padStart(2, '0')}:${(currentTotal % 60).toString().padStart(2, '0')}`;
            const endTimeStr = `${Math.floor((currentTotal + oralConfig.durationPassage) / 60).toString().padStart(2, '0')}:${((currentTotal + oralConfig.durationPassage) % 60).toString().padStart(2, '0')}`;
            
            jury.slots.push({
                start: startTimeStr,
                end: endTimeStr,
                studentId: students[studentPointer].id
            });
            studentPointer++;
        }
        currentTotal += oralConfig.durationPassage + oralConfig.breakTime;

        // Lunch break logic (e.g. 12:00 to 13:30)
        if (currentTotal >= 12 * 60 && currentTotal < 13.5 * 60) {
            currentTotal = 13.5 * 60;
        }
    }

    updateOralConfig({ juries });
    
    // Sync with oralPlanning flat record for easier access in other components
    const oralPlanning: Record<string, any> = {};
    juries.forEach(jury => {
        jury.slots.forEach(slot => {
            if (slot.studentId) {
                oralPlanning[slot.studentId] = {
                    studentId: slot.studentId,
                    time: slot.start,
                    room: jury.room,
                    jury: jury.teachers
                };
            }
        });
    });
    updateDb(prev => ({ ...prev, oralPlanning }));

    alert(`Planning généré : ${studentPointer} élèves sur ${students.length} ont été placés.`);
  };

  const generatePDFConvocation = () => {
    if (!db.oralPlanning) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    Object.values(db.oralPlanning).forEach((plan: any, idx) => {
      const s = db.students.find(x => x.id === plan.studentId);
      if (!s) return;
      if (idx > 0) doc.addPage();

      // Header - Logo (Format 604x91 respecté)
      if (db.config.logo) {
          const logoW = 100;
          const logoH = 15;
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoW) / 2, 10, logoW, logoH); } catch(e){}
      }

      doc.setFontSize(10);
      doc.text(db.config.schoolName, pageWidth / 2, 35, { align: 'center' });
      doc.text(`${oralConfig.type} - Session ${db.config.year}`, pageWidth - 15, 15, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION ÉPREUVE ORALE", pageWidth / 2, 40, { align: 'center' });
      
      doc.setDrawColor(0);
      doc.setLineWidth(0.5);
      doc.rect(15, 50, pageWidth - 30, 25);
      doc.setFontSize(14);
      doc.text(`CANDIDAT(E) : ${s.nom.toUpperCase()} ${s.prenom}`, 20, 60);
      doc.text(`Classe : ${s.classe}`, 20, 70);

      doc.setFontSize(12);
      doc.setFont("helvetica", "bold");
      doc.text("ORGANISATION DU PASSAGE", 15, 90);
      doc.line(15, 92, 100, 92);

      doc.setFont("helvetica", "normal");
      doc.text(`Date : ${new Date(oralConfig.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`, 20, 105);
      doc.text(`Lieu : ${db.config.schoolName}`, 20, 115);
      
      doc.setFillColor(245, 247, 250);
      doc.rect(15, 125, pageWidth - 30, 40, 'F');
      doc.setDrawColor(200);
      doc.rect(15, 125, pageWidth - 30, 40);
      
      doc.setFont("helvetica", "bold");
      doc.text(`Heure de passage : ${plan.time}`, 25, 140);
      doc.text(`Salle de passage : ${plan.room}`, 25, 155);

      doc.text("Membres du Jury :", 15, 180);
      doc.setFont("helvetica", "normal");
      (plan.jury || []).forEach((j: string, i: number) => {
          doc.text(`• ${j}`, 20, 190 + i * 8);
      });

      doc.setFontSize(10);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(100);
      const notice = [
          "Attention : Une pièce d'identité ou le carnet de correspondance est obligatoire.",
          `Vous devrez vous présenter au secrétariat des examens 15 minutes avant le début de votre passage.`,
          oralConfig.durationPrep > 0 ? `Une préparation de ${oralConfig.durationPrep} minutes est prévue en amont de l'entretien.` : ""
      ].filter(Boolean);
      doc.text(notice, 15, 220);

      doc.setTextColor(0);
      doc.setFont("helvetica", "normal");
      const sigY = pageHeight - 50;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 55, sigY + 5, 25, 12); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigY + 25, { align: 'right' });
    });

    doc.save(`Convocations_Orales_${oralConfig.type}.pdf`);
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
                   <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Date des épreuves</label>
                   <input 
                     type="date" 
                     value={oralConfig.date} 
                     onChange={e => updateOralConfig({ date: e.target.value })}
                     className="w-full bg-slate-50 border-none rounded-2xl py-3 px-6 font-bold text-slate-700" 
                   />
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
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{oralConfig.juries.length} Jury(s) configuré(s)</div>
                <button onClick={addJury} className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-900 transition-all shadow-md">
                   <Plus size={16} /> Ajouter un Jury
                </button>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {oralConfig.juries.map(jury => (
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
                        
                        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-50 space-y-3">
                           <div className="text-[9px] font-black text-slate-300 uppercase tracking-widest border-b border-slate-100 pb-2">Examinateurs (Binôme)</div>
                           <select 
                             className="w-full text-xs font-bold text-slate-600 border-none p-0 focus:ring-0"
                             onChange={e => {
                               if(!e.target.value) return;
                               const teachers = [...jury.teachers, e.target.value].slice(0, 2);
                               updateJury(jury.id, { teachers });
                               e.target.value = "";
                             }}
                           >
                              <option value="">Ajouter un prof...</option>
                              {db.teachers.map(t => (
                                <option key={t.id} value={`${t.nom} ${t.prenom}`}>{t.matiere} - {t.nom} {t.prenom}</option>
                              ))}
                           </select>
                           
                           <div className="flex flex-wrap gap-2 mt-2">
                              {jury.teachers.map((t, idx) => (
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
             <div className="flex justify-between items-center">
                <div className="space-y-1">
                   <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg">Planning de Passage</h4>
                   <p className="text-xs text-slate-400 font-medium">Récapitulatif chronologique par jury</p>
                </div>
                <div className="flex gap-3">
                   <button 
                     onClick={generatePDFConvocation}
                     disabled={!db.oralPlanning}
                     className="flex items-center gap-3 bg-slate-800 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg active:scale-95 disabled:opacity-30"
                   >
                     <Printer size={16} /> Imprimer Convocations
                   </button>
                </div>
             </div>

             {oralConfig.juries.some(j => j.slots.length > 0) ? (
               <div className="grid grid-cols-1 gap-12">
                 {oralConfig.juries.filter(j => j.slots.length > 0).map(jury => (
                   <div key={jury.id} className="space-y-4">
                      <div className="flex items-center gap-4 px-2">
                         <div className="px-5 py-2 bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-widest">{jury.name}</div>
                         <div className="text-xs font-bold text-slate-400">Salle : <span className="text-slate-700">{jury.room || "???"}</span></div>
                         <div className="text-xs font-bold text-slate-400">Jury : <span className="text-indigo-600">{jury.teachers.join(' / ') || "???"}</span></div>
                      </div>
                      
                      <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
                        <table className="w-full text-sm">
                           <thead className="bg-slate-50/50">
                              <tr>
                                 <th className="py-4 px-8 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Horaire</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Élève</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Statut</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-50 bg-white">
                              {jury.slots.map((slot, sIdx) => {
                                 const s = db.students.find(x => x.id === slot.studentId);
                                 return (
                                   <tr key={sIdx} className="hover:bg-indigo-50/20 transition-colors">
                                      <td className="py-4 px-8">
                                         <div className="flex items-center gap-3">
                                            <div className="p-2 bg-slate-50 rounded-lg text-slate-400">
                                               <Clock size={14} />
                                            </div>
                                            <span className="font-mono font-bold text-slate-700">{slot.start} - {slot.end}</span>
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
