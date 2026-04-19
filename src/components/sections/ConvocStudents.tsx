import React, { useState } from 'react';
import { DB } from '../../types';
import { Mail, FileText, Printer, AlertTriangle } from 'lucide-react';
import { cn, getComputedSlots } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ConvocStudents({ db, updateDb }: SectionProps) {
  const [convocInfo, setConvocInfo] = useState(db.config.txtConvocInfo || `- Attention : Les aménagements accordés pour cet examen ne préjugent pas de la décision finale qui sera rendue par les services du Rectorat pour l'examen officiel.
- Présence obligatoire 15 minutes avant le début des épreuves.
- Pièce d'identité ou carnet de correspondance obligatoire.
- Sacs et téléphones portables éteints à déposer à l'entrée.
- Toute tentative de fraude sera sanctionnée.
- Le silence est exigé dès l'entrée en salle d'examen.
- La calculatrice est autorisée sauf mention contraire sur le sujet.
- Les sorties anticipées ne sont pas autorisées.`);

  const handleInfoChange = (val: string) => {
    setConvocInfo(val);
    updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocInfo: val } }));
  };

  const generatePDF = () => {
    if (db.students.length === 0) {
      alert("Aucun élève dans la base.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.students.sort((a,b) => (a.classe + a.nom).localeCompare(b.classe + b.nom)).forEach((student, idx) => {
      if (idx > 0) doc.addPage();

      // Header - Logo
      if (db.config.logo) {
        try {
          // Use auto-detection by omitting the format or using a more robust approach
          doc.addImage(db.config.logo, 'JPEG', 20, 15, 20, 20); 
        } catch (e) {
          try {
            doc.addImage(db.config.logo, 'PNG', 20, 15, 20, 20);
          } catch (e2) {
            console.error("Erreur logo PDF:", e2);
          }
        }
      }

      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.schoolName || "Établissement Scolaire", 45, 20);
      doc.text(db.config.city || "", 45, 25);
      
      doc.setFontSize(16);
      doc.text("CONVOCATION AUX ÉPREUVES", pageWidth / 2, 45, { align: 'center' });
      doc.setFontSize(12);
      doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 52, { align: 'center' });

      // Student info box
      doc.setDrawColor(200);
      doc.setFillColor(245, 245, 245);
      doc.roundedRect(20, 65, pageWidth - 40, 30, 3, 3, 'FD');
      
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Candidat(e) :", 25, 75);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(`${student.nom} ${student.prenom}`, 25, 82);
      
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text("Classe :", pageWidth - 70, 75);
      doc.setFont("helvetica", "bold");
      doc.text(student.classe, pageWidth - 70, 82);

      // Exam Table
      const studentRoom = Object.keys(db.distribution).find(room => 
        db.distribution[room] && db.distribution[room].some(s => s.id === student.id)
      ) || "À définir";

      const tableData = db.exams.map(exam => {
        const type = student.tt ? 'tt' : 'std';
        const slots = getComputedSlots(exam, type);
        const startTime = slots[0].start;
        const endTime = slots[0].end;
        return [
          exam.name + (exam.specialty ? ` (${exam.specialty})` : ""),
          new Date(exam.date).toLocaleDateString('fr-FR'),
          startTime,
          endTime,
          studentRoom
        ];
      });

      (doc as any).autoTable({
        startY: 105,
        head: [['Épreuve', 'Date', 'Début', 'Fin', 'Salle']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [79, 70, 229], textColor: 255 },
        styles: { fontSize: 9 }
      });

      const finalY = (doc as any).lastAutoTable.finalY + 15;

      // Instructions
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("CONSIGNES IMPORTANTES :", 20, finalY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      const splitInfo = doc.splitTextToSize(convocInfo, pageWidth - 40);
      doc.text(splitInfo, 20, finalY + 7);

      // Signature
      const sigY = pageHeight - 40;
      doc.setFontSize(10);
      doc.text(`Fait à ${db.config.city || "................"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 80, sigY);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.civ || "Le Principal", pageWidth - 80, sigY + 7);
      doc.text(db.config.director.name || "", pageWidth - 80, sigY + 14);
      
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.text("Signature et cachet de l'établissement", pageWidth - 80, sigY + 22);
    });

    doc.save(`Convocations_Eleves_${db.config.examType}.pdf`);
  };

  const generatePochettes = () => {
    const doc = new jsPDF({
      orientation: 'landscape',
      format: 'a3'
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, idx) => {
      if (idx > 0) doc.addPage();
      
      // Border
      doc.setLineWidth(1.5);
      doc.setDrawColor(51, 65, 85);
      doc.rect(15, 15, pageWidth - 30, pageHeight - 30);
      
      // Logo
      if (db.config.logo) {
         try { doc.addImage(db.config.logo, 'PNG', pageWidth/2 - 20, 25, 40, 40); } catch(e){}
      }

      doc.setFontSize(14);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.schoolName, pageWidth / 2, 75, { align: 'center' });
      
      doc.setFontSize(60);
      doc.setFont("helvetica", "bold");
      doc.text(room.nom, pageWidth / 2, 110, { align: 'center' });
      
      doc.setFontSize(24);
      doc.text(`${db.config.examType} ${db.config.year}`, pageWidth / 2, 130, { align: 'center' });
      
      doc.setFontSize(20);
      doc.text(`EFFECTIF : ${db.distribution[room.nom]?.length} ÉLÈVES`, pageWidth / 2, 150, { align: 'center' });
      
      if (room.isTT || room.isAmen) {
        doc.setFillColor(243, 244, 246);
        doc.roundedRect(pageWidth / 2 - 60, 160, 120, 20, 5, 5, 'F');
        doc.setFont("helvetica", "bold");
        doc.text("SALLE AMÉNAGÉE / T.T", pageWidth / 2, 174, { align: 'center' });
      }

      // Student list for that room in 2 columns if many
      const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
      const studentData = students.map((s, i) => [i + 1, s.nom, s.prenom, s.classe, '']);
      
      (doc as any).autoTable({
        startY: 190,
        head: [['N°', 'NOM', 'PRÉNOM', 'CLASSE', 'ÉMARGEMENT']],
        body: studentData,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], fontSize: 12, halign: 'center' },
        styles: { fontSize: 11, cellPadding: 4 },
        columnStyles: {
          0: { cellWidth: 20, halign: 'center' },
          4: { cellWidth: 60 }
        },
        margin: { left: 40, right: 40 }
      });
    });
    
    doc.save(`Pochettes_A3_${db.config.examType}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4 mb-8 pb-6 border-b border-slate-50">
          <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
            <Mail size={28} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Convocations Élèves</h3>
            <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-0.5">Personnalisation & Impression</p>
          </div>
        </div>

        <div className="space-y-6 mb-10">
          <label className="block text-xs font-black text-slate-400 uppercase tracking-[0.2em] ml-1">
            Consignes & Mentions Légales
          </label>
          
          <div className="relative group">
            <textarea 
              value={convocInfo}
              onChange={(e) => handleInfoChange(e.target.value)}
              className="w-full h-96 p-6 bg-slate-50 border-none rounded-[2rem] font-sans text-sm leading-relaxed text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all shadow-inner placeholder:text-slate-300"
              placeholder="Saisissez ici les consignes officielles..."
            />
            <div className="absolute top-4 right-4 text-[10px] font-bold text-slate-300 group-focus-within:text-indigo-400 transition-colors uppercase tracking-widest">
              Édition active
            </div>
          </div>
        </div>
        
        <div className="p-10 bg-indigo-50/30 rounded-[3rem] border border-indigo-100/50 text-center">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto mb-8">
                <button 
                  onClick={generatePochettes}
                  className="flex items-center justify-center gap-4 py-5 bg-white text-slate-800 border border-slate-200 rounded-[2rem] font-black uppercase tracking-tighter text-sm hover:shadow-xl hover:shadow-indigo-200/40 hover:border-indigo-200 active:scale-95 transition-all group"
                >
                  <div className="p-2 bg-slate-100 rounded-xl text-slate-400 group-hover:text-indigo-600 group-hover:bg-indigo-50 transition-colors">
                      <FileText size={20} />
                  </div>
                  Impression Pochettes
                </button>
                
                <button 
                  onClick={generatePDF}
                  className="flex items-center justify-center gap-4 py-5 bg-indigo-600 text-white rounded-[2rem] font-black uppercase tracking-tighter text-sm hover:bg-indigo-700 hover:shadow-xl hover:shadow-indigo-500/30 active:scale-95 transition-all group shadow-lg shadow-indigo-100"
                >
                  <div className="p-2 bg-white/10 rounded-xl group-hover:scale-110 transition-transform">
                      <Printer size={20} />
                  </div>
                  Générer Convocations
                </button>
            </div>
            
            <div className="inline-flex items-center gap-3 text-amber-600 font-black text-[10px] uppercase tracking-widest bg-amber-50 px-6 py-3 rounded-2xl border border-amber-100/50">
              <AlertTriangle size={14} className="animate-pulse" />
              Impression Recto-Verso (Bords longs) recommandée
            </div>
        </div>
      </div>
    </div>
  );
}
