import React from 'react';
import { DB } from '../../types';
import { LayoutGrid, Printer, Users, ClipboardCheck } from 'lucide-react';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SecretariatAffichages({ db }: SectionProps) {
  
  const generateListesEmargement = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    db.exams.forEach((exam, eIdx) => {
      db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
        doc.addPage();

        // Header
        if (db.config.logo && db.config.logo.startsWith('data:image')) {
          try { doc.addImage(db.config.logo, 'JPEG', 20, 10, 15, 15); } catch(e){
              try { doc.addImage(db.config.logo, 'PNG', 20, 10, 15, 15); } catch(e2){}
          }
        }

        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text(db.config.schoolName, 40, 15);
        
        doc.setFontSize(16);
        doc.text(`LISTE D'ÉMARGEMENT - SALLE ${room.nom}`, pageWidth / 2, 35, { align: 'center' });
        doc.setFontSize(12);
        doc.text(`ÉPREUVE : ${exam.name}`, pageWidth / 2, 43, { align: 'center' });
        doc.setFontSize(10);
        doc.text(`Date : ${new Date(exam.date).toLocaleDateString('fr-FR')} - Session ${db.config.year}`, pageWidth / 2, 50, { align: 'center' });

        const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
        const body = students.map((s, i) => [i+1, s.nom.toUpperCase(), s.prenom, s.classe, '']);

        (doc as any).autoTable({
          startY: 60,
          head: [['N°', 'Nom', 'Prénom', 'Classe', 'Émargement']],
          body: body,
          theme: 'grid',
          headStyles: { fillColor: [51, 65, 85] },
          styles: { fontSize: 10, cellPadding: 3, fontStyle: 'bold' },
          columnStyles: {
              0: { cellWidth: 15 },
              4: { cellWidth: 50 }
          }
        });
      });
    });

    // Remove first empty page
    doc.deletePage(1);

    doc.save(`Listes_Emargement_Par_Salle_Et_Matiere_${db.config.examType}.pdf`);
  };

  const generateCorridorLists = () => {
    // Lists by alphabetical order for corridors (A to Z)
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text("LISTE GLOBALE DES CANDIDATS (AFFICHAGE COULOIR)", pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`${db.config.schoolName} - Session ${db.config.year}`, pageWidth / 2, 27, { align: 'center' });

    const allStudents: any[] = [];
    db.students.forEach(s => {
        const room = Object.keys(db.distribution).find(r => db.distribution[r]?.some(st => st.id === s.id)) || "??";
        allStudents.push([s.nom.toUpperCase(), s.prenom, s.classe, room]);
    });

    allStudents.sort((a,b) => a[0].localeCompare(b[0]));

    (doc as any).autoTable({
        startY: 35,
        head: [['Nom', 'Prénom', 'Classe', 'Salle d\'examen']],
        body: allStudents,
        theme: 'striped',
        headStyles: { fillColor: [79, 70, 229] },
        styles: { fontSize: 8, fontStyle: 'bold' }
    });

    doc.save(`Liste_Affichage_Couloir_${db.config.examType}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-4 mb-8">
            <div className="p-3 bg-rose-50 rounded-2xl text-rose-600">
                <LayoutGrid size={28} />
            </div>
            <div>
                <h3 className="text-xl font-bold text-slate-800 tracking-tight">Affichages Réglementaires</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Documents pour couloirs et salles</p>
            </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-indigo-500 mb-6">
                    <Users size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Liste Globale</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Liste alphabétique de tous les candidats avec leur salle respective pour affichage à l'entrée du centre.
                </p>
                <button 
                  onClick={generateCorridorLists}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Liste Couloir
                </button>
            </div>

            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-rose-500 mb-6">
                    <ClipboardCheck size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Listes d'Émargement</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Listes par salle avec colonne de signature pour le contrôle des présences lors de chaque épreuve.
                </p>
                <button 
                  onClick={generateListesEmargement}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-slate-800 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg shadow-slate-200 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Émargements
                </button>
            </div>
        </div>
      </div>
    </div>
  );
}
