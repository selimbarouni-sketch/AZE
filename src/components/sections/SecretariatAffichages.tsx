import React from 'react';
import { DB } from '../../types';
import { LayoutGrid, Printer, Users, ClipboardCheck, BarChart3 } from 'lucide-react';
import { getLevelRank } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SecretariatAffichages({ db }: SectionProps) {
  const [classFilter, setClassFilter] = React.useState<string>('ALL');
  const [examFilter, setExamFilter] = React.useState<string>('ALL');
  const [roomFilter, setRoomFilter] = React.useState<string>('ALL');

  const classes = Array.from(new Set(db.students.map(s => s.classe).filter(Boolean))).sort();
  const examNames = Array.from(new Set(db.exams.map(e => e.name).filter(Boolean))).sort();
  const rooms = Array.from(new Set(db.rooms.map(r => r.nom).filter(Boolean))).sort();
  
  const generateListesEmargement = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    let pageAdded = false;

    db.exams.forEach((exam, eIdx) => {
      if (examFilter !== 'ALL' && exam.name !== examFilter) return;

      db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
        let roomStudents = [...(db.distribution[room.nom] || [])];
        
        if (classFilter !== 'ALL') {
            roomStudents = roomStudents.filter(s => s.classe === classFilter);
        }

        if (roomStudents.length === 0) return;

        doc.addPage();
        pageAdded = true;

        // Header - Centered Logo
        if (db.config.logo) {
            const logoWidth = 100;
            const logoHeight = 15;
            try { 
                doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
            } catch(e){
                try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e2){}
            }
        }

        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(db.config.schoolName, pageWidth / 2, 38, { align: 'center' });
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 43, { align: 'center' });
        
        doc.setFontSize(16);
        doc.setFont("helvetica", "bold");
        doc.text(`Émargement - ${exam.name}`, 20, 65);
        doc.setFontSize(14);
        doc.text(`Salle ${room.nom}`, 20, 75);
        
        doc.setFontSize(10);
        doc.setFont("helvetica", "normal");
        doc.text(`Date : ${new Date(exam.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`, 20, 85);
        
        const type = room.isTT ? 'tt' : 'std';
        const slots = (exam.slots as any)[type] || [];
        const duration = room.isTT ? exam.durTT : exam.durStd;
        const startTime = room.isTT ? exam.timeTT : exam.time;
        
        const getEndTime = (start: string, durationMin: number) => {
            const [h, m] = start.split(':').map(Number);
            const date = new Date();
            date.setHours(h, m + durationMin);
            return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        };

        const slot = slots[0] || { start: startTime, end: getEndTime(startTime, duration) };
        
        const sortedStudents = roomStudents.sort((a,b) => {
            const rankA = getLevelRank(a.classe);
            const rankB = getLevelRank(b.classe);
            if (rankA !== rankB) return rankA - rankB;
            return a.nom.localeCompare(b.nom);
        });

        doc.setFont("helvetica", "bold");
        doc.text(`Horaire : ${slot.start} - ${slot.end}`, 20, 93);
        doc.text(`Effectif Salle : ${sortedStudents.length} élèves`, pageWidth - 20, 93, { align: 'right' });

        const head = [['#', 'Nom & Prénom', 'Classe', 'Spécialité', 'T.T.', 'Émargement']];

        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
        const dayIdx = dates.indexOf(exam.date);

        const getResolutionSpec = (s: any) => {
            const choice = s.specialtyChoice?.[exam.name] || 
                           Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1];
            if (choice) return choice;
            if (exam.specialty) return exam.specialty;
            if (dayIdx === 0 && s.specialty1) return s.specialty1;
            if (dayIdx === 1 && s.specialty2) return s.specialty2;
            return s.specialty || "-";
        };

        const body = sortedStudents.map((s, i) => {
            return [
              i + 1,
              `${s.nom.toUpperCase()} ${s.prenom}`,
              s.classe.replace('2nde', '2nd').replace('1ere', '1ère').replace('Terminale', 'Term'),
              getResolutionSpec(s),
              s.tt ? 'OUI' : 'NON',
              ''
            ];
        });

        autoTable(doc, {
            startY: 100,
            head: head,
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
            styles: { fontSize: 8.5, cellPadding: 3.5, valign: 'middle' },
            columnStyles: {
                0: { cellWidth: 10, halign: 'center' },
                2: { cellWidth: 20, halign: 'center' },
                3: { cellWidth: 35 },
                4: { cellWidth: 15, halign: 'center' },
                5: { cellWidth: 45, minCellHeight: 12 }
            }
        });

        // Visa footer
        const finalY = (doc as any).lastAutoTable.finalY + 10;
        if (!db.config.hideVisa && finalY < doc.internal.pageSize.getHeight() - 40) {
            const visaLabel = db.config.visaLabel || `VISA DE/DU ${db.config.director.civ.toUpperCase()} :`;
            doc.setFontSize(8);
            doc.setFont("helvetica", "bold");
            doc.text(visaLabel, pageWidth - 45, finalY, { align: 'center' });
            if (db.config.signatureImage) {
                try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, finalY + 2, 30, 15); } catch(e){}
            }
            doc.text(db.config.director.name, pageWidth - 45, finalY + 25, { align: 'center' });
        }
      });
    });

    if (pageAdded) {
        doc.deletePage(1);
        doc.save(`Emargements_${db.config.examType}.pdf`);
    } else {
        alert("Aucune donnée disponible pour générer ce document.");
    }
  };

  const generateEmergementSpecialites = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    let pageAdded = false;
    const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();

    db.exams.forEach((exam, eIdx) => {
      if (examFilter !== 'ALL' && exam.name !== examFilter) return;

      const dayIdx = dates.indexOf(exam.date);
      const activeRooms = Object.keys(db.distribution).filter(rName => db.distribution[rName]?.length > 0);
      
      activeRooms.forEach((roomName) => {
        const room = db.rooms.find(r => r.nom === roomName) || { nom: roomName, isTT: false } as any;
        
        let studentsInRoom = [...(db.distribution[roomName] || [])];
        if (classFilter !== 'ALL') {
          studentsInRoom = studentsInRoom.filter(s => s.classe === classFilter);
        }

        const getStudentSpec = (s: any) => {
            const choice = s.specialtyChoice?.[exam.name] || 
                           Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1];
            if (choice) return choice;
            if (exam.specialty) return exam.specialty;
            if (dayIdx === 0 && s.specialty1) return s.specialty1;
            if (dayIdx === 1 && s.specialty2) return s.specialty2;
            return s.specialty || s.mef || "-";
        };

        // Filter students for THIS exam if exam filter is on
        // Actually, for specialty emargement, we usually want everyone in the room who takes an EDS
        const relevantStudents = studentsInRoom.filter(student => {
            if (examFilter === 'ALL') return true;
            if (getLevelRank(student.classe) < 30) return true;
            
            const spec = getStudentSpec(student);
            // If the exam has a specific specialty, only show matching students
            if (exam.specialty && spec.toUpperCase() !== exam.specialty.toUpperCase()) return false;
            
            // If the student has a choice for this exam, they should be here
            if (student.specialtyChoice?.[exam.name]) return true;
            
            return true;
        }).sort((a,b) => {
            const specA = getStudentSpec(a);
            const specB = getStudentSpec(b);
            return specA.localeCompare(specB) || a.nom.localeCompare(b.nom);
        });

        if (relevantStudents.length === 0) return;

        doc.addPage();
        pageAdded = true;

        // 1. Header Logos (Centered)
        if (db.config.logo) {
          const logoWidth = 100;
          const logoHeight = 15;
          try {
            doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight);
          } catch (e) {
            try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch (e2) {}
          }
        }

        // 2. Main Title Box
        doc.setDrawColor(0);
        doc.setLineWidth(0.5);
        
        doc.setFillColor(245, 245, 245);
        doc.rect(15, 35, pageWidth - 30, 12, 'F');
        doc.rect(15, 35, pageWidth - 30, 12, 'D');
        doc.setFontSize(16);
        doc.setFont("helvetica", "bold");
        doc.text(`LISTE D'ÉMARGEMENT PAR SPÉCIALITÉ`, pageWidth / 2, 43, { align: 'center' });

        doc.rect(15, 47, pageWidth - 30, 10, 'D');
        doc.setFontSize(12);
        doc.text(`${db.config.examType} ${db.config.year} - ${exam.name}`, pageWidth / 2, 53, { align: 'center' });

        // Room and Date row
        doc.setFillColor(255, 230, 150); 
        doc.rect(15, 57, 40, 12, 'F');
        doc.rect(15, 57, 40, 12, 'D');
        doc.setFontSize(14);
        doc.text("SALLE", 35, 65, { align: 'center' });

        doc.rect(55, 57, 60, 12, 'D');
        doc.setFontSize(18);
        doc.text(room.nom, 85, 66, { align: 'center' });

        doc.rect(115, 57, pageWidth - 130, 12, 'D');
        doc.setFontSize(10);
        doc.text(`Date : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, 120, 62);
        doc.text(`Horaire : ${exam.time} (Std) / ${exam.timeTT} (TT)`, 120, 67);

        // 3. Table of Students
        const tableBody: any[] = relevantStudents.map(s => [
            `${s.nom.toUpperCase()} ${s.prenom}`,
            s.tt ?'OUI' : 'NON',
            "", // Empty for signature
            getStudentSpec(s).toUpperCase()
        ]);

        autoTable(doc, {
            startY: 75,
            head: [['NOM ET PRÉNOM DU CANDIDAT', 'AMÉN.', 'SIGNATURE', 'EDS']],
            body: tableBody,
            theme: 'grid',
            headStyles: { 
                fillColor: [40, 40, 40], 
                textColor: 255, 
                fontStyle: 'bold', 
                halign: 'center',
                fontSize: 9
            },
            styles: { 
                fontSize: 10, 
                cellPadding: 6, 
                lineColor: [0, 0, 0], 
                lineWidth: 0.3,
                valign: 'middle'
            },
            columnStyles: {
                0: { cellWidth: 75 }, 
                1: { cellWidth: 15, fontSize: 8, halign: 'center' },
                2: { cellWidth: 55 }, 
                3: { cellWidth: 35, halign: 'center', fontStyle: 'bold', fillColor: [240, 255, 240] } 
            },
            margin: { left: 15, right: 15 },
            didParseCell: (data) => {
                if (data.section === 'body' && data.column.index === 3) {
                    const rowIndex = data.row.index;
                    const specialty = tableBody[rowIndex][3];
                    const count = tableBody.filter(row => row[3] === specialty).length;
                    const firstIndex = tableBody.findIndex(row => row[3] === specialty);

                    if (rowIndex === firstIndex) {
                        data.cell.rowSpan = count;
                    } else {
                        data.cell.text = [];
                    }
                }
            }
        });

        // 4. Professor Signature Block
        const finalTableY = (doc as any).lastAutoTable.finalY;
        const footerY = Math.max(finalTableY + 10, pageHeight - 60);

        if (footerY < pageHeight - 20) {
            autoTable(doc, {
                startY: footerY,
                head: [['Professeurs surveillants', 'Émargement']],
                body: [['', ''], ['', '']],
                theme: 'grid',
                headStyles: { fillColor: [230, 230, 230], textColor: 0, halign: 'center' },
                styles: { cellPadding: 8, lineColor: [0, 0, 0], lineWidth: 0.5 },
                margin: { left: 15 },
                tableWidth: 90
            });

            // Visa du Chef
            if (!db.config.hideVisa) {
                const visaLabel = db.config.visaLabel || `${db.config.director.civ.toUpperCase()} :`;
                const visaX = pageWidth - 70;
                doc.setFontSize(10);
                doc.setFont("helvetica", "bold");
                doc.text(visaLabel, visaX, footerY + 5);
                if (db.config.signatureImage) {
                    try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 5, footerY + 8, 40, 20); } catch(e){}
                }
                doc.text(db.config.director.name, visaX + 20, footerY + 35, { align: 'center' });
            }
        }
      });
    });

    if (pageAdded) {
        doc.deletePage(1);
        doc.save(`Emargement_Specialites_${db.config.year}.pdf`);
    } else {
        alert("Aucune donnée disponible pour générer ce document. Vérifiez vos filtres (Classe / Matière) et assurez-vous que les élèves sont répartis.");
    }
  };

  const generateEtiquettesSalles = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Configuration des étiquettes (ex: 2 colonnes x 4 lignes = 8 par page)
    const cols = 2;
    const rows = 4;
    const labelWidth = pageWidth / cols;
    const labelHeight = pageHeight / rows;

    db.exams.forEach((exam) => {
        if (examFilter !== 'ALL' && exam.name !== examFilter) return;

        const activeRooms = Object.keys(db.distribution).filter(rName => db.distribution[rName]?.length > 0);
        
        activeRooms.forEach((roomName) => {
            if (roomFilter !== 'ALL' && roomName !== roomFilter) return;
            
            let students = [...(db.distribution[roomName] || [])].sort((a, b) => a.nom.localeCompare(b.nom));
            
            if (classFilter !== 'ALL') {
                students = students.filter(s => s.classe === classFilter);
            }

            // If an exam filter is set, we must check if students in this room are actually taking this exam
            // especially for specialty exams where only some students from a generic class might be present.
            if (examFilter !== 'ALL') {
                students = students.filter(student => {
                    if (getLevelRank(student.classe) === 30) {
                        const choice = student.specialtyChoice?.[exam.name] || 
                                       Object.entries(student.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1];
                        if (choice) return true;
                        
                        // Fallback session-based check
                        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
                        const dayIdx = dates.indexOf(exam.date);
                        const expectedSpec = exam.specialty?.toUpperCase();
                        if (!expectedSpec) return true; // if exam has no specific specialty set, we keep everyone

                        const sSpec = (dayIdx === 0 ? student.specialty1 : (dayIdx === 1 ? student.specialty2 : student.specialty))?.toUpperCase();
                        return sSpec === expectedSpec;
                    }
                    return true; // For other levels, we assume they take all exams
                });
            }

            if (students.length === 0) return;

            let currentLabel = 0;
            students.forEach((student) => {
                if (currentLabel % (cols * rows) === 0) {
                    doc.addPage();
                }

                const colIdx = currentLabel % cols;
                const rowIdx = Math.floor(currentLabel / cols) % rows;
                const x = colIdx * labelWidth;
                const y = rowIdx * labelHeight;

                // Border for cutting
                doc.setDrawColor(220);
                doc.setLineWidth(0.1);
                doc.rect(x, y, labelWidth, labelHeight);

                // Logo small
                if (db.config.logo) {
                    try {
                        doc.addImage(db.config.logo, 'PNG', x + 5, y + 5, 40, 6);
                    } catch (e) {}
                }

                // School Name
                doc.setFontSize(8);
                doc.setFont("helvetica", "normal");
                doc.text(db.config.schoolName, x + labelWidth - 5, y + 10, { align: 'right' });

                // Student Info
                doc.setFontSize(14);
                doc.setFont("helvetica", "bold");
                doc.text(student.nom.toUpperCase(), x + labelWidth / 2, y + labelHeight / 2 - 8, { align: 'center' });
                doc.text(student.prenom, x + labelWidth / 2, y + labelHeight / 2, { align: 'center' });

                doc.setFontSize(10);
                doc.setFont("helvetica", "normal");
                const studentLabel = getLevelRank(student.classe) === 30 ? `Terminale (${student.classe})` : `Classe : ${student.classe}`;
                doc.text(studentLabel, x + labelWidth / 2, y + labelHeight / 2 + 10, { align: 'center' });

                // Specialty
                let spec = student.specialty || "";
                if (getLevelRank(student.classe) === 30) {
                    const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
                    const dayIdx = dates.indexOf(exam.date);
                    const choice = student.specialtyChoice?.[exam.name] || 
                                   Object.entries(student.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1];
                    if (choice) {
                        spec = choice;
                    } else if (exam.specialty) {
                        spec = exam.specialty;
                    } else if (dayIdx === 0) {
                        spec = student.specialty1 || "";
                    } else if (dayIdx === 1) {
                        spec = student.specialty2 || "";
                    } else {
                        spec = student.specialty || "";
                    }
                }
                
                if (spec) {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(11);
                    doc.text(spec, x + labelWidth / 2, y + labelHeight / 2 + 18, { align: 'center' });
                }

                // Room info bottom
                doc.setFontSize(8);
                doc.setFont("helvetica", "normal");
                doc.text(`Salle : ${roomName} - ${exam.name}`, x + labelWidth / 2, y + labelHeight - 8, { align: 'center' });

                currentLabel++;
            });
        });
    });

    const pageCount = doc.internal.pages.length;
    if (pageCount > 1) {
        doc.deletePage(1);
        doc.save(`Etiquettes_Salles_${db.config.year}.pdf`);
    } else {
        alert("Aucune donnée disponible pour générer ce document.");
    }
  };

  const generateCorridorLists = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    
    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
        doc.addPage();
        
        // Logo - Format 604x91 respecté
        if (db.config.logo) {
            const logoWidth = 100;
            const logoHeight = 15;
            try { 
                doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
            } catch(e){
                try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e2){}
            }
        }
        
        doc.setFontSize(14);
        doc.setFont("helvetica", "bold");
        doc.text(db.config.schoolName, pageWidth / 2, 42, { align: 'center' });
        doc.setFontSize(9);
        doc.setFont("helvetica", "normal");
        doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 48, { align: 'center' }); // Centered subtitle

        doc.setFontSize(18);
        doc.setFont("helvetica", "bold");
        doc.text(`Liste d'affichage - Salle ${room.nom}`, 20, 75);
        
        doc.setFontSize(12);
        doc.text(room.isTT ? "Tiers-Temps" : "Standard", 20, 85);
        doc.text(`Effectif : ${db.distribution[room.nom]?.length} élèves`, pageWidth - 20, 85, { align: 'right' });

        const students = [...(db.distribution[room.nom] || [])].sort((a,b) => {
            const rankA = getLevelRank(a.classe);
            const rankB = getLevelRank(b.classe);
            if (rankA !== rankB) return rankA - rankB;
            return a.nom.localeCompare(b.nom);
        });

        const getSpecialtyForCorridor = (s: any) => {
            if (getLevelRank(s.classe) !== 30) return "";
            
            // Search all exams on this specific day to see what specialty this student is taking in this room
            // Since corridor lists are usually per "Exam", but the generator here maps rooms
            // Let's use the active exam filter if possible, or try to detect it
            const activeExam = db.exams.find(e => e.name === examFilter) || db.exams[0];
            const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
            const dayIdx = activeExam ? dates.indexOf(activeExam.date) : 0;

            const choice = activeExam ? s.specialtyChoice?.[activeExam.name] : null;
            if (choice) return choice;
            if (activeExam?.specialty) return activeExam.specialty;
            if (dayIdx === 0) return s.specialty1 || s.specialty || "";
            if (dayIdx === 1) return s.specialty2 || "";
            return s.specialty || "";
        };

        const body = students.map(s => [
            s.nom.toUpperCase(), 
            s.prenom, 
            s.classe, 
            getSpecialtyForCorridor(s).toUpperCase(),
            s.anonymat || '', 
            s.tt ? 'OUI' : ''
        ]);

        autoTable(doc, {
            startY: 90,
            head: [['Nom', 'Prénom', 'Classe', 'Spécialité', 'Anonymat', 'TT']],
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55], textColor: 255 },
            styles: { fontSize: 9, cellPadding: 2.5, fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 40 },
                1: { cellWidth: 35 },
                2: { cellWidth: 20 },
                3: { cellWidth: 40 },
                4: { cellWidth: 25 },
                5: { cellWidth: 15 }
            }
        });

        // Chef Signature
        const finalY = (doc as any).lastAutoTable.finalY + 15;
        const pageHeight = doc.internal.pageSize.getHeight();
        if (!db.config.hideVisa && finalY < pageHeight - 40) {
            const visaLabel = db.config.visaLabel || db.config.director.civ;
            const visaX = pageWidth - 60;
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text(visaLabel, visaX, finalY);
            if (db.config.signatureImage) {
                try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 10, finalY + 2, 35, 18); } catch(e){}
            }
            doc.text(db.config.director.name, visaX + 10, finalY + 25, { align: 'center' });
        }
    });

    doc.deletePage(1);
    doc.save(`Listes_Affichage_Salles_${db.config.examType}.pdf`);
  };

  const generateStatsSalles = () => {
      const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();

      if (db.config.logo) {
          const logoWidth = 100;
          const logoHeight = 15;
          try { 
              doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
          } catch(e){
              try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e2){}
          }
      }

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("Récapitulatif des Effectifs par Salle", pageWidth / 2, 45, { align: 'center' });

      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");
      doc.text(`Établissement : ${db.config.schoolName}`, 20, 75);
      doc.text(`Examen : ${db.config.examType}   Session : ${db.config.year}`, 20, 83);

      const tableData = db.rooms.filter(r => db.distribution[r.nom]?.length > 0).map(room => {
          const students = db.distribution[room.nom] || [];
          const ttCount = students.filter(s => s.tt).length;
          const stdCount = students.length - ttCount;
          return [room.nom, stdCount, ttCount, students.length];
      });

      const totalStudents = Object.values(db.distribution).flat().length;

      autoTable(doc, {
          startY: 95,
          head: [['Nom de la Salle', 'Élèves Standards', 'Tiers-Temps', 'Total Salle']],
          body: tableData,
          theme: 'grid',
          headStyles: { fillColor: [31, 41, 55], halign: 'center' },
          styles: { halign: 'center' },
          foot: [['TOTAL GÉNÉRAL', '', '', totalStudents]],
          footStyles: { fillColor: [239, 68, 68], textColor: 255, fontStyle: 'bold' }
      });

      const finalY = (doc as any).lastAutoTable.finalY + 20;
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, 20, finalY);

      // Signature Chef
      if (!db.config.hideVisa) {
        const visaLabel = db.config.visaLabel || db.config.director.civ;
        const visaX = pageWidth - 60;
        doc.setFont("helvetica", "bold");
        doc.text(visaLabel, visaX, finalY + 5);
        if (db.config.signatureImage) {
            try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 10, finalY + 10, 40, 20); } catch(e){}
        }
        doc.text(db.config.director.name, visaX + 10, finalY + 35, { align: 'center' });
      }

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

            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-sky-500 mb-6">
                    <Users size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Étiquettes Tables</h4>
                
                <div className="grid grid-cols-1 gap-4 mb-4 w-full px-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 text-left">Classe</label>
                      <select 
                        value={classFilter}
                        onChange={(e) => setClassFilter(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-sky-500 outline-none"
                      >
                        <option value="ALL">TOUTES</option>
                        {classes.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 text-left">Matière</label>
                      <select 
                        value={examFilter}
                        onChange={(e) => setExamFilter(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-sky-500 outline-none"
                      >
                        <option value="ALL">TOUTES</option>
                        {examNames.map(ex => (
                          <option key={ex} value={ex}>{ex}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 text-left">Salle d'examen</label>
                    <select 
                      value={roomFilter}
                      onChange={(e) => setRoomFilter(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-sky-500 outline-none"
                    >
                      <option value="ALL">TOUTES LES SALLES</option>
                      {rooms.map(r => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Étiquettes individuelles par élève (Nom, Classe, Spécialité) pour placement sur les tables.
                </p>
                <button 
                   onClick={generateEtiquettesSalles}
                   className="w-full flex items-center justify-center gap-3 py-4 bg-sky-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-sky-700 transition-all shadow-lg shadow-sky-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Étiquettes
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
