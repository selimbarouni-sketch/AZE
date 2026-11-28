import { drawImageFit } from '../../lib/pdfImage';
import React from 'react';
import { DB, Student } from '../../types';
import { FileText, Printer, FolderOpen, AlertCircle } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getNoteHGEMC } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsReleves({ db }: SectionProps) {
  
  const calculateStudentFinal = (s: Student) => {
    const g = s.grades || {};
    const nFr = Number(g.fr) || 0;
    const nMath = Number(g.math) || 0;
    const nOral = Number(g.oral) || 0;
    const nHG = getNoteHGEMC(s, !!db.config.splitHGEMC) || 0;
    let sumSc = 0, nbSc = 0;
    if (g.svt != null) { sumSc += Number(g.svt); nbSc++; }
    if (g.pc != null) { sumSc += Number(g.pc); nbSc++; }
    if (g.tech != null) { sumSc += Number(g.tech); nbSc++; }
    const nSciences = nbSc > 0 ? (sumSc / nbSc) : (Number(g.sciences) || 0);
    
    const nSocle = (Number(g.genAvg) || 0) * 20; 
    const nExamPts = nFr + nMath + nHG + nSciences + nOral;
    return (nSocle + nExamPts) / 40;
  };

  const getMention = (grade: number) => {
    if (grade >= 16) return "Très Bien";
    if (grade >= 14) return "Bien";
    if (grade >= 12) return "Assez Bien";
    if (grade >= 10) return "Admis";
    return "Refusé";
  };

  const generateReleves = () => {
    if (db.students.length === 0) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.students.sort((a,b) => a.classe.localeCompare(b.classe) || a.nom.localeCompare(b.nom)).forEach((student, sIdx) => {
      if (sIdx > 0) doc.addPage();

      // Header - Logo (Format 604x91 respecté)
      // Header - Logo Centré (Format 604x91 respecté)
      if (db.config.logo) {
          const logoW = 100;
          const logoH = 15;
          try { drawImageFit(doc, db.config.logo, { x: (pageWidth - logoW) / 2, y: 10, w: logoW, h: logoH }, 'center', 'top'); } catch(e){}
      }
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.schoolName, pageWidth / 2, 35, { align: 'center' });
      doc.text(`Année Scolaire ${db.config.year}`, pageWidth / 2, 40, { align: 'center' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("RELEVÉ DE NOTES", pageWidth / 2, 55, { align: 'center' });
      doc.setFontSize(14);
      doc.text(db.config.examType.toUpperCase(), pageWidth / 2, 63, { align: 'center' });

      // Student info
      doc.setFillColor(245, 247, 250);
      doc.rect(15, 65, pageWidth - 30, 25, 'F');
      doc.setFontSize(12);
      doc.text(`Nom : ${student.nom.toUpperCase()} ${student.prenom}`, 25, 75);
      doc.text(`Classe : ${student.classe}`, 25, 83);
      doc.text(`Sexe : ${student.sexe}`, pageWidth - 50, 75);

      // Grades Table
      const g = student.grades || {};
      const nHG = getNoteHGEMC(student, !!db.config.splitHGEMC);
      let sumSc = 0, nbSc = 0;
      if (g.svt != null) { sumSc += Number(g.svt); nbSc++; }
      if (g.pc != null) { sumSc += Number(g.pc); nbSc++; }
      if (g.tech != null) { sumSc += Number(g.tech); nbSc++; }
      const nSciences = nbSc > 0 ? (sumSc / nbSc) : (Number(g.sciences) || 0);

      const tableBody = [
          ["Français", "20", "1", (Number(g.fr) || 0).toFixed(2)],
          ["Mathématiques", "20", "1", (Number(g.math) || 0).toFixed(2)],
          ["Hist.-Géo. / EMC", "20", "1", nHG.toFixed(2)],
          ["Sciences (SVT/PC/T)", "20", "1", nSciences.toFixed(2)],
          ["Épreuve Orale", "20", "1", (Number(g.oral) || 0).toFixed(2)],
          ["Moyenne Annuelle", "20", "1", (Number(g.genAvg) || 0).toFixed(2)]
      ];

      autoTable(doc, {
          startY: 100,
          head: [['Discipline', 'Barème', 'Coeff.', 'Note / 20']],
          body: tableBody,
          theme: 'grid',
          headStyles: { fillColor: [31, 41, 55], halign: 'center' },
          styles: { halign: 'center', fontSize: 10 },
          columnStyles: { 0: { halign: 'left', cellWidth: 70 } }
      });

      const finalY = (doc as any).lastAutoTable.finalY + 15;
      const finalGrade = calculateStudentFinal(student);
      const mention = getMention(finalGrade);

      doc.setDrawColor(31, 41, 55);
      doc.setLineWidth(1);
      doc.rect(15, finalY, pageWidth - 30, 25);
      
      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text(`MOYENNE GÉNÉRALE : ${finalGrade.toFixed(2)} / 20`, 25, finalY + 16);
      
      doc.setFontSize(14);
      if (finalGrade >= 10) {
        doc.setTextColor(22, 163, 74);
      } else {
        doc.setTextColor(220, 38, 38);
      }
      doc.text(`RÉSULTAT : ${finalGrade >= 10 ? 'ADMIS' : 'REFUSÉ'}`, pageWidth - 25, finalY + 11, { align: 'right' });
      
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text(`Mention : ${mention}`, pageWidth - 25, finalY + 18, { align: 'right' });

      doc.setTextColor(0);
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 20, pageHeight - 40, { align: 'right' });
      
      const sigY = pageHeight - 35;
      if (db.config.signatureImage) {
          try { drawImageFit(doc, db.config.signatureImage, { x: pageWidth - 50, y: sigY, w: 30, h: 15 }, 'left', 'top'); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 20, sigY + 20, { align: 'right' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth - 20, sigY + 25, { align: 'right' });
    });

    doc.save(`Releves_Notes_${db.config.examType}.pdf`);
  };

  const generatePochettes = () => {
    const classes = Array.from(new Set(db.students.map(s => s.classe))).sort();
    if (classes.length === 0) return;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    classes.forEach((classe, idx) => {
      if (idx > 0) doc.addPage();

      doc.setLineWidth(2);
      doc.setDrawColor(51, 65, 85);
      doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

      if (db.config.logo) {
          const logoW = 100;
          const logoH = 15;
          try { drawImageFit(doc, db.config.logo, { x: (pageWidth - logoW) / 2, y: 30, w: logoW, h: logoH }, 'center', 'top'); } catch(e){}
      }

      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.schoolName || "", pageWidth / 2, 70, { align: 'center' });

      doc.setFontSize(60);
      doc.text(classe, pageWidth / 2, 130, { align: 'center' });

      doc.setFontSize(30);
      doc.text("POCHETTE DIVISIONNELLE", pageWidth / 2, 160, { align: 'center' });
      
      doc.setFontSize(18);
      doc.setFont("helvetica", "normal");
      doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 175, { align: 'center' });

      const studentsInClass = db.students.filter(s => s.classe === classe);
      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text(`EFFECTIF : ${studentsInClass.length} ÉLÈVES`, pageWidth / 2, 210, { align: 'center' });

      doc.setFontSize(12);
      doc.setFont("helvetica", "italic");
      doc.text("À l'attention du Professeur Principal", pageWidth / 2, 240, { align: 'center' });

      // Signature
      const sigY = pageHeight - 40;
      if (db.config.signatureImage) {
          try { drawImageFit(doc, db.config.signatureImage, { x: pageWidth/2 - 20, y: sigY - 20, w: 40, h: 20 }, 'center', 'top'); } catch(e){}
      }
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth / 2, sigY + 5, { align: 'center' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth / 2, sigY + 10, { align: 'center' });
    });

    doc.save(`Pochettes_Divisionnelles_${db.config.examType}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4 mb-8 pb-6 border-b border-slate-50">
          <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
            <FileText size={28} />
          </div>
          <div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Relevés de Notes</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Documents Officiels & Éditions</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 max-w-5xl mx-auto py-10">
          <div className="bg-slate-50/50 p-10 rounded-[3rem] border border-slate-100 flex flex-col items-center text-center space-y-6 hover:shadow-xl hover:shadow-slate-200/40 transition-all hover:-translate-y-1 group">
              <div className="bg-white p-5 rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                  <FolderOpen className="text-slate-400 group-hover:text-amber-500 transition-colors" size={40} />
              </div>
              <div className="space-y-2">
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg">Pochettes Divisionnelles</h4>
                <p className="text-sm text-slate-400 leading-relaxed font-medium">Pour regrouper les relevés par classe lors de la remise aux professeurs principaux.</p>
              </div>
              <button 
                  onClick={generatePochettes}
                  className="w-full bg-slate-800 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-md active:scale-95"
              >
                  Générer Pochettes
              </button>
          </div>
          
          <div className="bg-indigo-50/30 p-10 rounded-[3rem] border border-indigo-100/50 flex flex-col items-center text-center space-y-6 hover:shadow-xl hover:shadow-indigo-200/30 transition-all hover:-translate-y-1 group">
              <div className="bg-white p-5 rounded-3xl shadow-sm group-hover:scale-110 transition-transform">
                  <Printer className="text-indigo-600" size={40} />
              </div>
              <div className="space-y-2">
                <h4 className="font-black text-indigo-900 uppercase tracking-tighter text-lg">Relevés de Notes</h4>
                <p className="text-sm text-indigo-700/60 leading-relaxed font-medium">Génération individuelle avec logo, coefficients et graphiques de performance.</p>
              </div>
              <button 
                  onClick={generateReleves}
                  className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
              >
                  Édition Batch PDF
              </button>
          </div>
        </div>
        
        <div className="mt-8 p-6 bg-slate-50 rounded-[2rem] border border-slate-100 flex items-center justify-center gap-4">
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-pulse"></span>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] max-w-2xl text-center leading-relaxed">
              Les moyennes sont pondérées selon les coefficients définis lors du paramétrage.
            </p>
            <span className="h-2 w-2 bg-indigo-400 rounded-full animate-pulse"></span>
        </div>
      </div>
    </div>
  );
}
