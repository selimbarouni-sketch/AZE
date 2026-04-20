import React, { useState } from 'react';
import { DB } from '../../types';
import { Mail, GraduationCap, Printer, AlertCircle } from 'lucide-react';
import { cn, getComputedSlots } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ConvocTeachers({ db, updateDb }: SectionProps) {
  const [teacherConvocInfo, setTeacherConvocInfo] = useState(db.config.txtConvocProfsInfo || `Les surveillants sont priés de se présenter au secrétariat 15 minutes avant le début des épreuves pour récupérer les pochettes de salle et les listes d'émargement.`);

  const handleInfoChange = (val: string) => {
    setTeacherConvocInfo(val);
    updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocProfsInfo: val } }));
  };

  const generatePDF = () => {
    const teachersWithPlanning = db.teachers.filter(t => 
      Object.values(db.planning).includes(`${t.nom} ${t.prenom}`)
    );

    if (teachersWithPlanning.length === 0) {
      alert("Aucun professeur n'est encore affecté au planning pour cette épreuve.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    teachersWithPlanning.filter(t => t && t.nom).sort((a,b) => (a.nom || "").localeCompare(b.nom || "")).forEach((teacher, idx) => {
      if (idx > 0) doc.addPage();
      const fullName = `${teacher.nom} ${teacher.prenom}`;

      // Header - Logo
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
        try {
          doc.addImage(db.config.logo, 'JPEG', 15, 10, 20, 20); 
        } catch (e) {
          try { doc.addImage(db.config.logo, 'PNG', 15, 10, 20, 20); } catch (e2) {}
        }
      }

      // Header Center
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.schoolName || "LFI Victor Hugo Djerba TUNISIE", pageWidth / 2, 20, { align: 'center' });
      
      // Header Right
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.examType || "DNB BLANC", pageWidth - 15, 18, { align: 'right' });
      doc.text(`Session ${db.config.year}`, pageWidth - 15, 23, { align: 'right' });

      // Title
      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION SURVEILLANCE", pageWidth / 2, 45, { align: 'center' });

      // Recipient box
      doc.setDrawColor(0);
      doc.setLineWidth(0.5);
      doc.rect(15, 55, pageWidth - 30, 20);
      doc.setFontSize(14);
      doc.text(`Destinataire : ${teacher.civ} ${teacher.nom} ${teacher.prenom}`, 20, 68);

      const tableData: any[] = [];
      Object.entries(db.planning).forEach(([key, name]) => {
        if (name === fullName) {
          const [eIdx, rNom, type, sIdx] = key.split('_');
          const exam = db.exams[parseInt(eIdx)];
          if (!exam) return;
          const slots = getComputedSlots(exam, type as 'std' | 'tt');
          const slotIdxParsed = parseInt(sIdx);
          const slot = slots.find(s => s.originalIdx === slotIdxParsed) || slots[0];
          
          if (slot) {
            tableData.push([
               new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
               slot.start,
               slot.end,
               exam.name + (exam.specialty ? ` (${exam.specialty})` : ""),
               rNom
            ]);
          }
        }
      });

      // Sort by date then time
      tableData.sort((a,b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

      (doc as any).autoTable({
        startY: 85,
        head: [['Date', 'Début', 'Fin', 'Épreuve', 'Salle']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [51, 65, 85], textColor: 255 },
        styles: { fontSize: 10, cellPadding: 4 }
      });

      const finalY = (doc as any).lastAutoTable.finalY + 15;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("CONSIGNES :", 15, finalY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      
      const infoList = teacherConvocInfo.split('\n');
      let currentY = finalY + 7;
      infoList.forEach(line => {
          const splitLine = doc.splitTextToSize(line, pageWidth - 35);
          doc.text(splitLine, 20, currentY);
          currentY += (splitLine.length * 5);
      });

      const sigY = pageHeight - 45;
      doc.setFontSize(11);
      doc.text(`Fait à ${db.config.city || "TUNISIE"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 20, sigY, { align: 'right' });
      doc.setFont("helvetica", "bold");
      doc.text(`${db.config.director.civ}`, pageWidth - 20, sigY + 8, { align: 'right' });
      doc.text(`${db.config.director.name}`, pageWidth - 20, sigY + 16, { align: 'right' });
    });

    doc.save(`Convocations_Surveillants_${db.config.examType}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4 mb-8 pb-6 border-b border-slate-50">
          <div className="p-3 bg-slate-100 rounded-2xl text-slate-600">
            <GraduationCap size={28} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Convocations Corps Enseignant</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Surveillance & Logistique Interne</p>
          </div>
        </div>

        <div className="space-y-6 mb-10">
          <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] ml-1">
            Instructions Spécifiques Surveillants
          </label>
          
          <div className="relative group">
            <textarea 
              value={teacherConvocInfo}
              onChange={(e) => handleInfoChange(e.target.value)}
              className="w-full h-48 p-6 bg-slate-50 border-none rounded-[2rem] font-sans text-sm leading-relaxed text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all shadow-inner placeholder:text-slate-300"
              placeholder="Saisissez ici les instructions pour le personnel..."
            />
            <div className="absolute top-4 right-4 text-[10px] font-bold text-slate-300 group-focus-within:text-slate-500 transition-colors uppercase tracking-widest">
              Standard
            </div>
          </div>
        </div>
        
        <div className="p-10 bg-slate-50/50 border border-slate-100 rounded-[3rem] text-center">
            <button 
              onClick={generatePDF}
              className="flex items-center justify-center gap-4 py-5 bg-slate-800 text-white px-12 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-900 transition-all shadow-xl shadow-slate-200 active:scale-95 group mx-auto"
            >
              <div className="p-2 bg-white/10 rounded-xl group-hover:rotate-12 transition-transform">
                <Printer size={20} />
              </div>
              Imprimer Convocations Surveillants
            </button>
            
            <div className="mt-8 flex items-center justify-center gap-3 text-slate-400 font-bold text-[10px] uppercase tracking-widest">
              <AlertCircle size={16} className="text-indigo-400" />
              Sauts de page automatiques par intervenant active
            </div>
        </div>
      </div>
    </div>
  );
}
