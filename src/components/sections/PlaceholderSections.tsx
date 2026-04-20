import React from 'react';
import { DB } from '../../types';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { ClipboardList, BookOpen, Package, Printer, FileText } from 'lucide-react';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function OralConfig({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 scale-90">Module en développement</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Config Épreuve Orale</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Ce module permettra de gérer les jurys et les ordres de passage pour l'épreuve orale du DNB.</p>
    </div>
  ); 
}

export function SecretariatOrga({ db }: SectionProps) { 
  const generatePDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Border
    doc.setLineWidth(2);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    // Header logic
    if (db.config.logo && db.config.logo.startsWith('data:image')) {
        try { doc.addImage(db.config.logo, 'JPEG', pageWidth / 2 - 15, 20, 30, 30); } catch(e){}
    }

    doc.setFontSize(32);
    doc.setFont("helvetica", "bold");
    doc.text("POCHETTE D'ORGANISATION GÉNÉRALE", pageWidth / 2, 70, { align: 'center' });
    doc.setFontSize(20);
    doc.text(db.config.schoolName, pageWidth / 2, 85, { align: 'center' });
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 95, { align: 'center' });

    doc.setDrawColor(0);
    doc.setLineWidth(1);
    doc.line(50, 105, pageWidth - 50, 105);

    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("CONSIGNES D'ORGANISATION :", 60, 125);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(14);
    
    const lines = (db.config.txtPochetteOrga || "Aucune consigne spécifique.").split('\n');
    let currentY = 135;
    lines.forEach(line => {
        const splitLine = doc.splitTextToSize(line, pageWidth - 120);
        doc.text(splitLine, 70, currentY);
        currentY += (splitLine.length * 8);
    });

    const body = [
        ["Effectif Total Élèves", db.students.length.toString()],
        ["Nombre de Salles", db.rooms.length.toString()],
        ["Équipe Enseignante", db.teachers.length.toString()],
        ["Ratio Surveillants / Salle", db.config.nbSurv.toString()]
    ];

    (doc as any).autoTable({
        startY: currentY + 20,
        head: [['Indicateur de pilotage', 'Valeur session']],
        body: body,
        theme: 'striped',
        headStyles: { fillColor: [51, 65, 85], fontSize: 14 },
        styles: { fontSize: 13, cellPadding: 10 },
        margin: { left: 60, right: 60 }
    });

    doc.save(`Organisation_Generale_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-indigo-50 rounded-full text-indigo-600">
          <ClipboardList size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes d'Organisation (A3)</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Génération du document de pilotage général au format A3.</p>
      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Document A3
      </button>
    </div>
  ); 
}

export function SecretariatMatieres({ db }: SectionProps) { 
  const generatePDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam, eIdx) => {
        db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
            doc.addPage();

            // Border
            doc.setLineWidth(1.5);
            doc.setDrawColor(211, 84, 0);
            doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

            // Header
            if (db.config.logo && db.config.logo.startsWith('data:image')) {
                try { doc.addImage(db.config.logo, 'JPEG', 30, 20, 25, 25); } catch(e){}
            }
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.text(db.config.schoolName, 65, 25);
            doc.setFont("helvetica", "normal");
            doc.text(db.config.city, 65, 32);

            doc.setFontSize(48);
            doc.setFont("helvetica", "bold");
            doc.text("POCHETTE MATIÈRE", pageWidth / 2, 65, { align: 'center' });

            doc.setDrawColor(0);
            doc.setLineWidth(1);
            doc.rect(40, 80, pageWidth - 80, 70);
            
            doc.setFontSize(28);
            doc.text(`ÉPREUVE : ${exam.name}`, 60, 105);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, 60, 125);
            doc.text(`SALLE : ${room.nom}`, 60, 145);

            doc.setFontSize(18);
            doc.text("CONSIGNES MATIÈRE :", 40, 175);
            doc.setFont("helvetica", "normal");
            doc.setFontSize(14);
            const lines = (db.config.txtPochetteMatieres || "Nombre exact de sujets selon l'effectif.").split('\n');
            let currentY = 190;
             lines.forEach(line => {
                const splitLine = doc.splitTextToSize(line, pageWidth - 100);
                doc.text(splitLine, 50, currentY);
                currentY += (splitLine.length * 8);
            });

            doc.setFont("helvetica", "bold");
            doc.setFontSize(24);
            doc.text(`EFFECTIF SALLE : ${db.distribution[room.nom]?.length} CANDIDATS`, 40, 240);
        });
    });

    // Remove first empty page
    doc.deletePage(1);

    doc.save(`Pochettes_Matieres_A3_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-amber-50 rounded-full text-amber-600">
          <BookOpen size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes Matières</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Étiquettes et documents pour les enveloppes de sujets par salle et par épreuve.</p>
      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-amber-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-700 transition-all shadow-lg shadow-amber-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Pochettes Matières
      </button>
    </div>
  ); 
}

export function SecretariatLots({ db }: SectionProps) { 
  const generatePDF = () => {
     const doc = new jsPDF();
     const pageWidth = doc.internal.pageSize.getWidth();

     doc.setFontSize(22);
     doc.setFont("helvetica", "bold");
     doc.text("LOTS DE COPIES POUR CORRECTION", pageWidth / 2, 40, { align: 'center' });
     
     doc.setFontSize(12);
     doc.setFont("helvetica", "normal");
     doc.text(`${db.config.examType} - ${db.config.year}`, pageWidth / 2, 50, { align: 'center' });

     (doc as any).autoTable({
         startY: 65,
         head: [['Lot ID', 'Nombre de Copies', 'Statut']],
         body: Object.entries(db.corrections.lots).map(([subj, lots]) => [
             subj,
             lots.reduce((acc, lot) => acc + lot.copies.length, 0),
             "Prêt pour distribution"
         ]),
         theme: 'grid',
         headStyles: { fillColor: [16, 185, 129] }
     });

     doc.save(`Lots_Copies_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-emerald-50 rounded-full text-emerald-600">
          <Package size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Lots de Copies</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Suivi et génération des feuilles de route pour les correcteurs.</p>
      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-emerald-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Bordereaux de Lots
      </button>
    </div>
  ); 
}
