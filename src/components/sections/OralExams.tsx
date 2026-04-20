import React, { useState } from 'react';
import { DB, Student, Teacher } from '../../types';
import { Zap, Clock, Users, MapPin, Wand2, Trash2, Printer } from 'lucide-react';
import { cn } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function OralExams({ db, updateDb }: SectionProps) {
  const [oralConfig, setOralConfig] = useState({
    date: '2026-06-15',
    start: '08:30',
    duration: 20,
    pause: 5
  });

  const generateOralPlanning = () => {
    if (db.students.length === 0) {
       alert("Aucun élève trouvé.");
       return;
    }
    
    // Simple logic: all students get a slot
    const oralPlanning: Record<string, any> = {};
    const rooms = db.rooms.filter(r => !r.isSpecial).slice(0, 5); // Use first 5 rooms
    const teachers = db.teachers;
    
    let studentIdx = 0;
    while(studentIdx < db.students.length) {
       const room = rooms[studentIdx % rooms.length];
       const timeIdx = Math.floor(studentIdx / rooms.length);
       const startTime = oralConfig.start;
       const [h, m] = startTime.split(':').map(Number);
       const totalMin = h * 60 + m + timeIdx * (oralConfig.duration + oralConfig.pause);
       const finalStart = `${Math.floor(totalMin / 60).toString().padStart(2, '0')}:${(totalMin % 60).toString().padStart(2, '0')}`;
       
       const student = db.students[studentIdx];
       oralPlanning[student.id] = {
         studentId: student.id,
         time: finalStart,
         room: room?.nom || "A1",
         jury: [
           teachers[studentIdx % teachers.length]?.nom || "Libre",
           teachers[(studentIdx + 1) % teachers.length]?.nom || "Libre"
         ]
       };
       studentIdx++;
    }

    updateDb(prev => ({ ...prev, oralPlanning }));
    alert("Planning Oral généré !");
  };

  const generatePDFConvocation = () => {
    if (!db.oralPlanning) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    Object.values(db.oralPlanning).forEach((plan: any, idx) => {
      const s = db.students.find(x => x.id === plan.studentId);
      if (!s) return;
      if (idx > 0) doc.addPage();

      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION ÉPREUVE ORALE", pageWidth / 2, 30, { align: 'center' });
      
      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");
      doc.text(`Évaluation : ${db.config.examType}`, pageWidth / 2, 40, { align: 'center' });

      doc.setLineWidth(0.5);
      doc.rect(20, 55, pageWidth - 40, 40);
      doc.setFont("helvetica", "bold");
      const studentName = `${s.nom.toUpperCase()} ${s.prenom}`;
      doc.text(studentName, 30, 70);
      doc.setFont("helvetica", "normal");
      doc.text(`Classe : ${s.classe}`, 30, 80);

      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text("VOTRE PASSAGE :", 20, 110);
      
      doc.setFontSize(12);
      doc.text(`Date : ${oralConfig.date}`, 30, 125);
      doc.text(`Heure de passage : ${plan.time}`, 30, 135);
      doc.text(`Salle : ${plan.room}`, 30, 145);

      doc.text("Composition du Jury :", 20, 165);
      plan.jury.forEach((j: string, i: number) => {
          doc.text(`- ${j}`, 30, 175 + i * 10);
      });

      doc.setFontSize(10);
      doc.text("Veuillez vous présenter 15 minutes avant l'heure indiquée.", 20, 220);

      const sigY = 250;
      doc.text(`Fait à ${db.config.city}, le ${new Date().toLocaleDateString()}`, pageWidth - 20, sigY, { align: 'right' });
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 20, sigY + 10, { align: 'right' });
    });

    doc.save("Convocations_Orals.pdf");
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center justify-between mb-8">
           <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
                <Zap size={24} />
              </div>
              <h3 className="text-xl font-bold text-slate-800">Gestion des Épreuves Orales</h3>
           </div>
           <div className="flex gap-3">
              <button onClick={generateOralPlanning} className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-md">
                <Wand2 size={16} /> Générer Planning
              </button>
              <button 
                onClick={generatePDFConvocation}
                disabled={!db.oralPlanning}
                className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-slate-900 transition-all shadow-md disabled:opacity-50"
              >
                <Printer size={16} /> Imprimer Convocations
              </button>
           </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 p-6 bg-slate-50 rounded-2xl border border-slate-100 mb-8">
            <div>
                <label className="block text-[10px] uppercase font-black text-slate-400 tracking-widest mb-1">Date</label>
                <input type="date" value={oralConfig.date} onChange={e => setOralConfig({...oralConfig, date: e.target.value})} className="w-full bg-white px-3 py-2 rounded-lg border-none text-sm outline-none ring-1 ring-slate-200" />
            </div>
            <div>
                <label className="block text-[10px] uppercase font-black text-slate-400 tracking-widest mb-1">Début Épreuve</label>
                <input type="time" value={oralConfig.start} onChange={e => setOralConfig({...oralConfig, start: e.target.value})} className="w-full bg-white px-3 py-2 rounded-lg border-none text-sm outline-none ring-1 ring-slate-200" />
            </div>
            <div>
                <label className="block text-[10px] uppercase font-black text-slate-400 tracking-widest mb-1">Durée passage (min)</label>
                <input type="number" value={oralConfig.duration} onChange={e => setOralConfig({...oralConfig, duration: parseInt(e.target.value)})} className="w-full bg-white px-3 py-2 rounded-lg border-none text-sm outline-none ring-1 ring-slate-200" />
            </div>
            <div>
                <label className="block text-[10px] uppercase font-black text-slate-400 tracking-widest mb-1">Inter-cours (min)</label>
                <input type="number" value={oralConfig.pause} onChange={e => setOralConfig({...oralConfig, pause: parseInt(e.target.value)})} className="w-full bg-white px-3 py-2 rounded-lg border-none text-sm outline-none ring-1 ring-slate-200" />
            </div>
        </div>

        {db.oralPlanning ? (
          <div className="overflow-hidden border border-slate-100 rounded-[2rem] shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="py-4 px-6 text-left text-[10px] uppercase font-black tracking-widest text-slate-400">Élève</th>
                  <th className="py-4 px-6 text-center text-[10px] uppercase font-black tracking-widest text-slate-400">Heure</th>
                  <th className="py-4 px-6 text-center text-[10px] uppercase font-black tracking-widest text-slate-400">Salle</th>
                  <th className="py-4 px-6 text-left text-[10px] uppercase font-black tracking-widest text-slate-400">Jury</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {db.students.map(s => {
                  const p = db.oralPlanning![s.id];
                  if (!p) return null;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-4 px-6">
                        <div className="font-bold text-slate-800">{s.nom} {s.prenom}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{s.classe}</div>
                      </td>
                      <td className="py-4 px-6 text-center font-mono font-bold text-indigo-600">{p.time}</td>
                      <td className="py-4 px-6 text-center">
                         <span className="px-2 py-1 bg-slate-100 rounded-lg font-bold text-xs">{p.room}</span>
                      </td>
                      <td className="py-4 px-6">
                         <div className="flex flex-wrap gap-1">
                            {p.jury.map((j: string, i: number) => (
                              <span key={i} className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-bold">{j}</span>
                            ))}
                         </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-20 text-center bg-slate-50/50 rounded-3xl border-2 border-dashed border-slate-100 italic text-slate-400">
            Aucun planning oral généré. Cliquez sur le bouton "Générer Planning" ci-dessus.
          </div>
        )}
      </div>
    </div>
  );
}
