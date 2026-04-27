import React, { useState } from 'react';
import { DB } from '../../types';
import { Mail, GraduationCap, Printer, AlertCircle } from 'lucide-react';
import { cn, getComputedSlots, toMin } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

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

      // Header - Logo - Centered (Format 604x91 respecté)
      if (db.config.logo) {
        const logoWidth = 100;
        const logoHeight = 15;
        try {
          doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
        } catch (e) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch (e2) {}
        }
      }

      // Header Context
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(db.config.examType || "EXAMEN", pageWidth - 15, 15, { align: 'right' });
      doc.text(`Session ${db.config.year}`, pageWidth - 15, 20, { align: 'right' });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text(db.config.schoolName || "", pageWidth / 2, 38, { align: 'center' });

      // Title
      doc.setFontSize(24);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION SURVEILLANCE", pageWidth / 2, 60, { align: 'center' });

      // Recipient box (Modern rounded look)
      doc.setDrawColor(31, 41, 55);
      doc.setLineWidth(0.7);
      doc.roundedRect(15, 80, pageWidth - 30, 18, 2, 2);
      doc.setFontSize(14);
      doc.text(`Destinataire : ${teacher.civ} ${teacher.nom.toUpperCase()} ${teacher.prenom}`, 22, 91);

      const tableData: any[] = [];
      let totalMins = 0;

      Object.entries(db.planning).forEach(([key, name]) => {
        if (name === fullName) {
          const parts = key.split('_');
          const isVolant = parts[1] === 'VOLANT';
          const eIdx = parseInt(parts[0]);
          const exam = db.exams[eIdx];
          
          if (!exam) return;
          
          // Skip excluded exams (like Saturday/Philo as requested by use case)
          if (exam.excludeFromAutoPlanning) return;

          let rNom: string;
          let type: string;
          let sIdx: string;

          if (isVolant) {
             rNom = "VOLANT (Couloir)"; // Explicit label for volants
             type = parts.length === 5 ? parts[2] : 'std';
             sIdx = parts.length === 5 ? parts[3] : parts[2];
          } else {
             rNom = parts[1];
             type = parts[2];
             sIdx = parts[3];
          }

          const slots = getComputedSlots(exam, (isVolant ? 'std' : type) as 'std' | 'tt');
          const slotIdxParsed = parseInt(sIdx);
          const slot = slots.find(s => s.originalIdx === slotIdxParsed) || slots[0];
          
          if (slot) {
            const duration = toMin(slot.end) - toMin(slot.start);
            // Only count non-volant hours in the total as requested
            if (!isVolant) {
              totalMins += duration;
            }

            tableData.push([
              new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
              slot.start,
              slot.end,
              exam.category ? `[${exam.category}] ${exam.name}` : exam.name,
              rNom
            ]);
          }
        }
      });

      // Sort by date then time
      tableData.sort((a,b) => {
        const d1 = a[0];
        const d2 = b[0];
        if (d1 !== d2) return d1.localeCompare(d2);
        return a[1].localeCompare(b[1]);
      });

      if (tableData.length === 0) return; // Skip teachers with no sessions after filtering

      autoTable(doc, {
        startY: 110,
        head: [['Date', 'Début', 'Fin', 'Épreuve', 'Salle']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
        styles: { fontSize: 10, cellPadding: 5, halign: 'center' },
        columnStyles: { 0: { halign: 'left', cellWidth: 50 }, 3: { halign: 'left' } }
      });

      const tableFinalY = (doc as any).lastAutoTable.finalY;

      // Add Total Duration (Excluding volants)
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(`Total heures de surveillance (hors volant) : ${h}h${m.toString().padStart(2, '0')}`, pageWidth - 15, tableFinalY + 10, { align: 'right' });

      const finalY = tableFinalY + 20;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("CONSIGNES :", 15, finalY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      
      const infoList = teacherConvocInfo.split('\n');
      let currentY = finalY + 7;
      infoList.forEach(line => {
          const splitLine = doc.splitTextToSize(line, pageWidth - 30);
          doc.text(splitLine, 15, currentY);
          currentY += (splitLine.length * 6);
      });

      const sigY = Math.max(currentY + 20, pageHeight - 55);
      const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
      doc.setFontSize(10);
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, pageWidth - 15, sigY, { align: 'right' });

      // Note obligatoire
      doc.setFont("helvetica", "bolditalic");
      doc.setFontSize(9);
      doc.setTextColor(220, 38, 38); // Red-600
      doc.text("NOTE : Votre présence est obligatoire pendant les jours 07-08/05 même si vous n'êtes pas convoqués en surveillance.", 15, pageHeight - 65);
      doc.setTextColor(0);

      doc.setFont("helvetica", "bold");
      doc.text(`${db.config.director.civ}`, pageWidth - 15, sigY + 8, { align: 'right' });
      
      if (db.config.signatureImage) {
          try {
              doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 45, sigY + 10, 30, 15);
          } catch(e) {}
      }
      
      doc.text(`${db.config.director.name}`, pageWidth - 15, sigY + 32, { align: 'right' });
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
