import React from 'react';
import { DB } from '../../types';
import { LayoutGrid, Printer, Users, ClipboardCheck, BarChart3 } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SecretariatAffichages({ db }: SectionProps) {
  
  const generateListesEmargement = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();

    db.exams.forEach((exam, eIdx) => {
      db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
        doc.addPage();

        // Header - Centered Logo
        if (db.config.logo) {
          const logoSize = 30;
          try { doc.addImage(db.config.logo, 'JPEG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e){
              try { doc.addImage(db.config.logo, 'PNG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e2){}
          }
        }

        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(db.config.schoolName, pageWidth / 2, 40, { align: 'center' });
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 47, { align: 'center' });
        
        doc.setFontSize(18);
        doc.setFont("helvetica", "bold");
        doc.text(`Émargement - ${exam.name} - Salle ${room.nom}`, 20, 65);
        
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.text(`Date : ${new Date(exam.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`, 20, 75);
        
        const type = room.isTT ? 'tt' : 'std';
        const slots = (exam.slots as any)[type] || [];
        const duration = room.isTT ? exam.durTT : exam.durStd;
        const startTime = room.isTT ? exam.timeTT : exam.time;
        
        // Calculate end time if only start is available
        const getEndTime = (start: string, durationMin: number) => {
            const [h, m] = start.split(':').map(Number);
            const date = new Date();
            date.setHours(h, m + durationMin);
            return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        };

        const slot = slots[0] || { start: startTime, end: getEndTime(startTime, duration) };
        
        doc.setFont("helvetica", "bold");
        doc.text(`Horaire : ${slot.start} - ${slot.end}`, 20, 83);
        doc.text(`Effectif : ${db.distribution[room.nom]?.length} élèves`, pageWidth - 20, 83, { align: 'right' });

        const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
        const body = students.map((s, i) => [s.nom.toUpperCase(), s.prenom, s.classe, s.anonymat || '', '']);

        autoTable(doc, {
          startY: 90,
          head: [['Nom', 'Prénom', 'Classe', 'Anonymat', 'Signature']],
          body: body,
          theme: 'grid',
          headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
          styles: { fontSize: 9, cellPadding: 4 },
          columnStyles: {
              4: { cellWidth: 50, minCellHeight: 12 }
          }
        });
      });
    });

    doc.deletePage(1);
    doc.save(`Emargements_${db.config.examType}.pdf`);
  };

  const generateEmergementSpecialites = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam, eIdx) => {
      // Grouping logic: We need to know which students are in which room for this exam
      // The distribution is already room-based in db.distribution
      db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
        doc.addPage();

        // 1. Header Logos (Centered)
        if (db.config.logo) {
          const logoWidth = 60;
          const logoHeight = logoWidth * 0.25;
          try {
            doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight);
          } catch (e) {}
        }

        // 2. Main Title Box
        doc.setDrawColor(0);
        doc.setLineWidth(0.5);
        
        // Title: Liste d'émergement (J1/J2)
        doc.setFillColor(240, 240, 240);
        doc.rect(20, 35, pageWidth - 40, 10, 'F');
        doc.rect(20, 35, pageWidth - 40, 10, 'D');
        doc.setFontSize(16);
        doc.setFont("helvetica", "bold");
        doc.text(`Liste d'émergement (J${eIdx + 1})`, pageWidth / 2, 42, { align: 'center' });

        // Subtitle: Bac Blanc N°1 (or exam name)
        doc.rect(20, 45, pageWidth - 40, 10, 'D');
        doc.setFontSize(14);
        doc.text(db.config.customExamName || exam.name || "Bac Blanc", pageWidth / 2, 52, { align: 'center' });

        // Room and Date Row
        doc.setFillColor(255, 200, 50); // Yellowish color for Room number
        doc.rect(20, 55, 60, 10, 'D');
        doc.setFontSize(14);
        doc.text("Salle", 50, 62, { align: 'center' });

        doc.rect(80, 55, 60, 10, 'F');
        doc.rect(80, 55, 60, 10, 'D');
        doc.text(room.nom, 110, 62, { align: 'center' });

        doc.rect(140, 55, 50, 10, 'D');
        doc.setFontSize(10);
        doc.text(new Date(exam.date).toLocaleDateString('fr-FR'), 165, 59, { align: 'center' });
        doc.setFontSize(9);
        doc.text(`Horaire: ${exam.time} - ${exam.timeTT}`, 165, 63, { align: 'center' });

        // 3. Table of Students
        const students = [...(db.distribution[room.nom] || [])].sort((a,b) => {
            const specA = a.specialty || "Sans Spé";
            const specB = b.specialty || "Sans Spé";
            return specA.localeCompare(specB) || a.nom.localeCompare(b.nom);
        });

        // Prepare table data
        const tableBody: any[] = students.map(s => [
            `${s.nom.toUpperCase()} ${s.prenom}`,
            "", 
            s.specialty || "N/A"
        ]);

        autoTable(doc, {
            startY: 70,
            head: [['Nom & prénom', 'Signature', 'EDS']],
            body: tableBody,
            theme: 'grid',
            headStyles: { 
                fillColor: [60, 60, 60], 
                textColor: 255, 
                fontStyle: 'bold', 
                halign: 'center',
                lineWidth: 0.5,
                lineColor: [0, 0, 0]
            },
            styles: { 
                fontSize: 10, 
                cellPadding: 6, 
                lineColor: [0, 0, 0], 
                lineWidth: 0.5,
                textColor: 0,
                valign: 'middle'
            },
            columnStyles: {
                0: { cellWidth: 75 },
                1: { cellWidth: 70 },
                2: { cellWidth: 25, halign: 'center', valign: 'middle', fillColor: [200, 240, 150] } 
            },
            margin: { left: 20, right: 20 },
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 2) {
                    const rowIndex = data.row.index;
                    const specialty = students[rowIndex].specialty || "N/A";
                    
                    const count = students.filter(st => (st.specialty || "N/A") === specialty).length;
                    const firstIndex = students.findIndex(st => (st.specialty || "N/A") === specialty);

                    if (rowIndex === firstIndex) {
                        data.cell.rowSpan = count;
                    } else {
                        data.cell.text = []; // Clear text for spanned cells
                    }
                }
            },
            didDrawCell: (data) => {
                if (data.section === 'body' && data.column.index === 2 && (data.cell as any).rowSpan > 0) {
                    const cell = data.cell;
                    const specialty = students[data.row.index].specialty || "N/A";
                    
                    doc.setFontSize(14);
                    doc.setFont("helvetica", "bold");
                    doc.setTextColor(0);
                    
                    const charList = specialty.split('');
                    const totalChars = charList.length;
                    const spacing = 7;
                    const startY = cell.y + (cell.height / 2) - ((totalChars * spacing) / 2) + 4;
                    
                    charList.forEach((char, i) => {
                        doc.text(char, cell.x + cell.width / 2, startY + (i * spacing), { align: 'center' });
                    });
                }
            }
        });

        // 4. Professor Signature Block
        const finalY = (doc as any).lastAutoTable.finalY + 20;
        if (finalY < pageHeight - 60) {
            autoTable(doc, {
                startY: finalY,
                head: [['Professeurs', 'Signature']],
                body: [['', ''], ['', ''], ['', '']],
                theme: 'grid',
                headStyles: { fillColor: [200, 200, 200], textColor: 0, halign: 'center' },
                styles: { cellPadding: 8, lineColor: [0, 0, 0], lineWidth: 0.5 },
                margin: { left: 20, right: 100 }, // Small table at bottom left
                tableWidth: 80
            });
        }
      });
    });

    doc.deletePage(1);
    doc.save(`Emargement_Specialites_${db.config.year}.pdf`);
  };

  const generateCorridorLists = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    
    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
        doc.addPage();
        
        if (db.config.logo) {
            const logoSize = 30;
            try { doc.addImage(db.config.logo, 'JPEG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e){
                try { doc.addImage(db.config.logo, 'PNG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e2){}
            }
        }
        
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(db.config.schoolName, pageWidth / 2, 40, { align: 'center' });
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 47, { align: 'center' });

        doc.setFontSize(18);
        doc.setFont("helvetica", "bold");
        doc.text(`Liste d'affichage - Salle ${room.nom}`, 20, 65);
        
        doc.setFontSize(12);
        doc.text(room.isTT ? "Tiers-Temps" : "Standard", 20, 75);
        doc.text(`Effectif : ${db.distribution[room.nom]?.length} élèves`, pageWidth - 20, 75, { align: 'right' });

        const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
        const body = students.map(s => [s.nom.toUpperCase(), s.prenom, s.classe, s.anonymat || '', s.tt ? 'OUI' : '']);

        autoTable(doc, {
            startY: 80,
            head: [['Nom', 'Prénom', 'Classe', 'Anonymat', 'TT']],
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55], textColor: 255 },
            styles: { fontSize: 10, cellPadding: 3, fontStyle: 'bold' }
        });
    });

    doc.deletePage(1);
    doc.save(`Listes_Affichage_Salles_${db.config.examType}.pdf`);
  };

  const generateStatsSalles = () => {
      const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      if (db.config.logo) {
          const logoSize = 35;
          try { doc.addImage(db.config.logo, 'JPEG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e){
              try { doc.addImage(db.config.logo, 'PNG', pageWidth / 2 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e2){}
          }
      }

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("Récapitulatif des Effectifs par Salle", pageWidth / 2, 45, { align: 'center' });

      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");
      doc.text(`Établissement : ${db.config.schoolName}`, 20, 60);
      doc.text(`Examen : ${db.config.examType}   Session : ${db.config.year}`, 20, 68);

      const tableData = db.rooms.filter(r => db.distribution[r.nom]?.length > 0).map(room => {
          const students = db.distribution[room.nom] || [];
          const ttCount = students.filter(s => s.tt).length;
          const stdCount = students.length - ttCount;
          return [room.nom, stdCount, ttCount, students.length];
      });

      const totalStudents = Object.values(db.distribution).flat().length;

      autoTable(doc, {
          startY: 80,
          head: [['Nom de la Salle', 'Élèves Standards', 'Tiers-Temps', 'Total Salle']],
          body: tableData,
          theme: 'grid',
          headStyles: { fillColor: [31, 41, 55], halign: 'center' },
          styles: { halign: 'center' },
          foot: [['TOTAL GÉNÉRAL', '', '', totalStudents]],
          footStyles: { fillColor: [239, 68, 68], textColor: 255, fontStyle: 'bold' }
      });

      doc.setFontSize(10);
      doc.text(`Document généré le ${new Date().toLocaleDateString('fr-FR')}`, 20, (doc as any).lastAutoTable.finalY + 20);

      doc.save(`Recapitulatif_Effectifs_${db.config.examType}.pdf`);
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {/* Emargement Spécialités */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-amber-500 mb-6">
                    <LayoutGrid size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Émargement Spé</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Format Bac Blanc : Listes avec regroupement par spécialités (EDS) et colonnes larges.
                </p>
                <button 
                  onClick={generateEmergementSpecialites}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-amber-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-700 transition-all shadow-lg shadow-amber-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Émargement Spé
                </button>
            </div>

            {/* Recap Effectifs */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-emerald-500 mb-6">
                    <BarChart3 size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Synthèse Salles</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Récapitulatif des effectifs par salle (Standards / Tiers-Temps / Total).
                </p>
                <button 
                  onClick={generateStatsSalles}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-emerald-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Synthèse
                </button>
            </div>

            {/* Listes Affichage */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-indigo-500 mb-6">
                    <Users size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Listes Affichage</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Listes par salle pour affichage sur les portes avec Anonymat et TT.
                </p>
                <button 
                  onClick={generateCorridorLists}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Listes Portes
                </button>
            </div>

            {/* Emargement */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-rose-500 mb-6">
                    <ClipboardCheck size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Émargements</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Listes par salle avec colonne de signature pour chaque épreuve.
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
