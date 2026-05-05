import React from 'react';
import { DB } from '../../types';
import { LayoutGrid, Printer, Users, ClipboardCheck, BarChart3, FileText, Calendar, BookOpen } from 'lucide-react';
import { getLevelRank, getComputedSlots, toMin, addMinutes, shuffleArray, cn } from '../../lib/utils';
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
    if (db.exams.length === 0) {
      alert("Erreur : Aucune épreuve configurée.");
      return;
    }
    if (db.students.length === 0) {
      alert("Erreur : Aucun élève importé.");
      return;
    }
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
      alert("Erreur : La répartition des élèves par salle n'a pas été effectuée. Allez dans l'onglet 'Répartition' pour répartir les élèves.");
      return;
    }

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
        
        const sessionSeed = `${exam.date}_${exam.name}_${room.nom}`;
        const sortedStudents = shuffleArray(roomStudents, sessionSeed);

        doc.setFont("helvetica", "bold");
        doc.text(`Horaire : ${slot.start} - ${slot.end}`, 20, 93);
        doc.text(`Effectif Salle : ${sortedStudents.length} élèves`, pageWidth - 20, 93, { align: 'right' });

        const hasTerminale = sortedStudents.some(s => getLevelRank(s.classe) === 30);
        const head = hasTerminale 
            ? [['#', 'Nom & Prénom', 'Classe', 'Affectation des Spécialités', 'T.T.', 'Émargement']]
            : [['#', 'Nom & Prénom', 'Classe', 'T.T.', 'Émargement']];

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
            const rowData = [
              i + 1,
              `${s.nom.toUpperCase()} ${s.prenom}`,
              s.classe.replace('2nde', '2nd').replace('1ere', '1ère').replace('Terminale', 'Term')
            ];
            if (hasTerminale) {
                rowData.push(getLevelRank(s.classe) === 30 ? getResolutionSpec(s) : "-");
            }
            rowData.push(s.tt ? 'OUI' : 'NON');
            rowData.push('');
            return rowData;
        });

        const columnStyles: any = hasTerminale ? {
            0: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 20, halign: 'center' },
            3: { cellWidth: 40 },
            4: { cellWidth: 15, halign: 'center' },
            5: { cellWidth: 45, minCellHeight: 12 }
        } : {
            0: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 30, halign: 'center' },
            3: { cellWidth: 20, halign: 'center' },
            4: { cellWidth: 70, minCellHeight: 12 }
        };

        autoTable(doc, {
            startY: 100,
            head: head,
            body: body,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
            styles: { fontSize: 8.5, cellPadding: 3.5, valign: 'middle' },
            columnStyles: columnStyles
        });

        // Visa footer
        const finalY = (doc as any).lastAutoTable.finalY + 10;
        if (!db.config.hideVisa && finalY < doc.internal.pageSize.getHeight() - 40) {
            const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, pageWidth - 45, finalY - 5, { align: 'center' });
            
            const visaLabel = db.config.visaLabel || `VISA DE/DU ${db.config.director.civ.toUpperCase()} :`;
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
    if (db.exams.length === 0) {
      alert("Erreur : Aucune épreuve configurée.");
      return;
    }
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
      alert("Erreur : La répartition des élèves par salle n'a pas été effectuée.");
      return;
    }
    if (!db.students.some(s => getLevelRank(s.classe) === 30)) {
      alert("Information : Ce document est spécifique aux Terminales (Spécialités). Aucun élève de Terminale n'est présent.");
      return;
    }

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
        
        let studentsInRoom = [...(db.distribution[roomName] || [])].filter(s => getLevelRank(s.classe) === 30);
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
        const rawRelevant = studentsInRoom.filter(student => {
            if (examFilter === 'ALL') return true;
            if (getLevelRank(student.classe) < 30) return true;
            
            const spec = getStudentSpec(student);
            if (exam.specialty && spec.toUpperCase() !== exam.specialty.toUpperCase()) return false;
            if (student.specialtyChoice?.[exam.name]) return true;
            return true;
        });

        // --- SHUFFLING FOR DAILY VARIETY ---
        const sessionSeed = `${exam.date}_${exam.name}_${roomName}`;
        const relevantStudents = shuffleArray(rawRelevant, sessionSeed);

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
            getLevelRank(s.classe) === 30 ? getStudentSpec(s).toUpperCase() : "-"
        ]);

        autoTable(doc, {
            startY: 75,
            head: [['NOM ET PRÉNOM DU CANDIDAT', 'AMÉN.', 'SIGNATURE', 'AFFECTATION DES SPÉCIALITÉS']],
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
                const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
                const visaLabel = db.config.visaLabel || `${db.config.director.civ.toUpperCase()} :`;
                const visaX = pageWidth - 70;
                doc.setFontSize(8);
                doc.setFont("helvetica", "normal");
                doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, visaX + 20, footerY, { align: 'center' });
                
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
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
      alert("Erreur : Aucune répartition d'élèves trouvée. Veuillez d'abord effectuer la répartition dans l'onglet 'Répartition'.");
      return;
    }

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
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
      alert("Erreur : Aucune répartition d'élèves par salle. Vous devez répartir les élèves avant d'imprimer les listes d'affichage.");
      return;
    }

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

        const activeExamSeed = db.exams.find(e => e.name === examFilter) || db.exams[0];
        // If no filter, we might need a more generic way to vary, 
        // but typically corridor lists are printed for a specific slot.
        const sessionSeed = activeExamSeed ? `${activeExamSeed.date}_${activeExamSeed.name}_${room.nom}` : room.nom; 
        const students = shuffleArray([...(db.distribution[room.nom] || [])], sessionSeed);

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

        const hasTerminaleRoom = students.some(s => getLevelRank(s.classe) === 30);
        const corridorHead = hasTerminaleRoom 
            ? [['Nom', 'Prénom', 'Classe', 'Affectation des Spécialités', 'Anonymat', 'TT']]
            : [['Nom', 'Prénom', 'Classe', 'Anonymat', 'TT']];

        // Adjust body indices if column removed
        const corridorBody = students.map(s => {
            const row = [
                s.nom.toUpperCase(), 
                s.prenom, 
                s.classe
            ];
            if (hasTerminaleRoom) {
                row.push(getSpecialtyForCorridor(s).toUpperCase());
            }
            row.push(s.anonymat || '');
            row.push(s.tt ? 'OUI' : '');
            return row;
        });

        autoTable(doc, {
            startY: 90,
            head: corridorHead,
            body: corridorBody,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55], textColor: 255 },
            styles: { fontSize: 9, cellPadding: 2.5, fontStyle: 'bold' },
            columnStyles: hasTerminaleRoom ? {
                0: { cellWidth: 40 },
                1: { cellWidth: 35 },
                2: { cellWidth: 20 },
                3: { cellWidth: 40 },
                4: { cellWidth: 25 },
                5: { cellWidth: 15 }
            } : {
                0: { cellWidth: 45 },
                1: { cellWidth: 40 },
                2: { cellWidth: 25 },
                3: { cellWidth: 35 },
                4: { cellWidth: 20 }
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
      const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
      if (!hasDistribution) {
          alert("Erreur : Aucune donnée de répartition disponible pour générer la synthèse des effectifs.");
          return;
      }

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
      const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, 20, finalY);

      // Signature Chef
      if (!db.config.hideVisa) {
        const visaLabel = db.config.visaLabel || db.config.director.civ;
        const visaX = pageWidth - 60;
        doc.setFont("helvetica", "bold");
        doc.text(visaLabel, visaX, finalY);
        if (db.config.signatureImage) {
            try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 10, finalY + 5, 40, 20); } catch(e){}
        }
        doc.text(db.config.director.name, visaX + 10, finalY + 30, { align: 'center' });
      }

      doc.save(`Recapitulatif_Effectifs_${db.config.examType}.pdf`);
  };

  const generateDailySurvRecapByRoom = () => {
      if (Object.keys(db.planning).length === 0) {
          alert("Erreur : Le planning de surveillance est vide. Veuillez affecter des professeurs aux épreuves dans l'onglet 'Planning Surveillants'.");
          return;
      }

      const doc = new jsPDF({ orientation: 'landscape' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();

      dates.forEach((date, dIdx) => {
          if (dIdx > 0) doc.addPage();

          if (db.config.logo) {
              const logoWidth = 100; const logoHeight = 15;
              try { doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e){
                try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e2){}
              }
          }

          doc.setFontSize(22);
          doc.setFont("helvetica", "bold");
          doc.text("RÉCAPITULATIF JOURNALIER DES SURVEILLANTS PAR SALLE", pageWidth / 2, 45, { align: 'center' });
          const dateStr = new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
          doc.setFontSize(14);
          doc.text(dateStr, pageWidth / 2, 75, { align: 'center' });

          const dailyExamsIdx = db.exams.map((e, i) => e.date === date ? i : -1).filter(i => i !== -1);
          const tableData: any[] = [];

          // Group by Room
          db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach(room => {
              const studentsInRoom = db.distribution[room.nom] || [];
              const roomRows: any[] = [];

              dailyExamsIdx.forEach(eIdx => {
                  const exam = db.exams[eIdx];
                  const slots = getComputedSlots(exam, room.isTT ? 'tt' : 'std');

                  slots.forEach(slot => {
                      const key = `${eIdx}_${room.nom}_${room.isTT ? 'tt' : 'std'}_${slot.originalIdx}`;
                      const surv = db.planning[key];
                      const personnels: string[] = [];
                      
                      if (surv) personnels.push(`[SURV] ${surv.toUpperCase()}`);

                      // Check for répétiteurs in this room for this exam
                      studentsInRoom.forEach(student => {
                          if (!student.profRepetiteur) return;
                          
                          const studentLevel = getLevelRank(student.classe);
                          const exCat = (exam.category || "").toUpperCase();
                          let takesExam = false;

                          if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
                          if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
                          if (studentLevel === 30 && exCat === 'BAC') {
                              if (!exam.specialty) takesExam = true;
                              else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
                          }

                          if (takesExam) {
                              personnels.push(`[ASSISTANT] ${student.profRepetiteur.toUpperCase()} (pour ${student.nom})`);
                          }
                      });

                      if (personnels.length > 0) {
                          roomRows.push({
                              exam: exam.name,
                              slot: `${slot.start} - ${slot.end}`,
                              personnels: personnels.join('\n')
                          });
                      }
                  });
              });

              if (roomRows.length > 0) {
                  roomRows.forEach((row, idx) => {
                      tableData.push([
                          idx === 0 ? room.nom : "",
                          row.exam,
                          row.slot,
                          row.personnels
                      ]);
                  });
              }
          });

          autoTable(doc, {
              startY: 85,
              head: [['Salle', 'Épreuve', 'Créneau', 'Personnels (Surveillants & Assistants)']],
              body: tableData,
              theme: 'grid',
              headStyles: { fillColor: [31, 41, 55], halign: 'center' },
              styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak', valign: 'middle' },
              columnStyles: { 
                  0: { cellWidth: 35, fontStyle: 'bold', halign: 'center' },
                  1: { cellWidth: 50 },
                  2: { cellWidth: 35, halign: 'center' },
                  3: { cellWidth: 120 }
              }
          });
          
          doc.setFontSize(8); doc.setTextColor(150);
          doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 15, pageHeight - 10);
      });

      doc.save(`Recap_Journalier_Surveillants_Par_Salle_${db.config.examType}.pdf`);
  };

  const generatePochetteOrga = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // PAGE 1: TITLE & LOGISTICS
    doc.setLineWidth(1.5);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    if (db.config.logo) {
        const logoWidth = 80; const logoHeight = 12;
        try { doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); } catch(e){
            try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); } catch(e2){}
        }
    }

    doc.setFontSize(28); doc.setFont("helvetica", "bold");
    doc.text("POCHETTE D'ORGANISATION", pageWidth / 2, 45, { align: 'center' });
    doc.setFontSize(18);
    doc.text(db.config.schoolName, pageWidth / 2, 80, { align: 'center' });
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 90, { align: 'center' });

    const body = [
        ["Effectif Total Élèves", db.students.length.toString()],
        ["Nombre de Salles", db.rooms.length.toString()],
        ["Ratio Surveillants / Salle", db.config.nbSurv.toString()],
        ["Date de génération", new Date().toLocaleDateString('fr-FR')]
    ];

    autoTable(doc, {
        startY: 105,
        head: [['Indicateur de pilotage', 'Valeur']],
        body: body,
        theme: 'striped',
        headStyles: { fillColor: [31, 41, 55], fontSize: 11 },
        styles: { fontSize: 10, cellPadding: 6 }
    });
    doc.save(`Pochette_Organisation_${db.config.examType}.pdf`);
  };

  const generateSeatingPlans = () => {
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
        alert("Erreur : Aucune répartition d'élèves. Impossible de générer les plans de salle.");
        return;
    }

    const doc = new jsPDF({ orientation: 'portrait' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam) => {
        Object.keys(db.distribution).forEach((roomName) => {
            const rawStudents = (db.distribution[roomName] || []).filter(s => {
                const rank = getLevelRank(s.classe);
                if (rank === 10 && exam.category !== 'DNB') return false;
                if (rank === 20 && exam.category !== 'EAF') return false;
                if (rank === 30 && exam.category !== 'BAC') return false;
                return true;
            });

            if (rawStudents.length === 0) return;

        const sessionSeed = `${exam.date}_${exam.name}_${roomName}`;
        const students = shuffleArray(rawStudents, sessionSeed);

            doc.addPage();
            doc.setFontSize(22); doc.setFont("helvetica", "bold");
            doc.text("PLAN DE SALLE", pageWidth / 2, 40, { align: 'center' });
            doc.setFontSize(14);
            doc.text(`${roomName.toUpperCase()} - ${exam.name}`, pageWidth / 2, 50, { align: 'center' });

            const cols = 3;
            const rowsCount = Math.ceil(students.length / cols);
            const cellWidth = (pageWidth - 40) / cols;
            const cellHeight = 25;

            students.forEach((student, sIdx) => {
                const col = sIdx % cols;
                const row = Math.floor(sIdx / cols);
                const x = 20 + (col * cellWidth);
                const y = 60 + (row * cellHeight);

                doc.rect(x + 2, y + 2, cellWidth - 4, cellHeight - 4);
                doc.setFontSize(9);
                doc.text(student.nom.toUpperCase(), x + cellWidth/2, y + 12, { align: 'center' });
                doc.setFontSize(7);
                const getResSpecLocal = (s: any) => {
                    if (getLevelRank(s.classe) !== 30) return "";
                    const choice = s.specialtyChoice?.[exam.name];
                    const looseChoice = !choice ? Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase().includes(exam.name.toLowerCase()))?.[1] : null;
                    
                    if (choice) return choice;
                    if (looseChoice) return looseChoice;
                    if (exam.name.toLowerCase().includes('spécialité 1') || exam.name.toLowerCase().includes('spé 1')) return s.specialty1 || s.specialty || "-";
                    if (exam.name.toLowerCase().includes('spécialité 2') || exam.name.toLowerCase().includes('spé 2')) return s.specialty2 || "-";
                    return exam.specialty || s.specialty || "-";
                };
                const specLabel = getLevelRank(student.classe) === 30 ? ` (${getResSpecLocal(student)})` : "";
                doc.text(`${student.prenom} (${student.classe})${specLabel}`, x + cellWidth/2, y + 18, { align: 'center' });
            });
        });
    });
    doc.deletePage(1);
    doc.save(`Plans_de_Salle_${db.config.examType}.pdf`);
  };

  const generatePochettesMatieres = () => {
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
        alert("Erreur : Aucune répartition d'élèves. Impossible de générer les pochettes matières.");
        return;
    }

    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam) => {
        db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
            const rawStudents = (db.distribution[room.nom] || []).filter(s => {
                const rank = getLevelRank(s.classe);
                if (rank === 10 && exam.category !== 'DNB') return false;
                if (rank === 20 && exam.category !== 'EAF') return false;
                if (rank === 30 && exam.category !== 'BAC') return false;
                return true;
            });

            if (rawStudents.length === 0) return;

            doc.addPage();
            
            // RECTO (Front of A3) - Right side
            doc.setFontSize(24); doc.setFont("helvetica", "bold");
            doc.text("POCHETTE SUJETS / COPIES", pageWidth * 0.75, 40, { align: 'center' });
            
            doc.setFontSize(14);
            doc.text(`${db.config.schoolName}`, pageWidth * 0.75, 60, { align: 'center' });
            doc.setFontSize(40);
            doc.text(`SALLE ${room.nom}`, pageWidth * 0.75, 100, { align: 'center' });
            doc.setFontSize(26);
            doc.text(`${exam.name}`, pageWidth * 0.75, 120, { align: 'center' });
            
            doc.setFontSize(12);
            doc.text(`Effectif attendu : ${rawStudents.length}`, pageWidth * 0.75, 140, { align: 'center' });

            // VERSO (represented alongside or on another page if needed, but here simple A3 split)
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight); // Fold line
        });
    });
    doc.deletePage(1);
    doc.save(`Pochettes_Matieres_${db.config.examType}.pdf`);
  };

  const generateLotsCopies = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    autoTable(doc, {
        startY: 50,
        head: [['Lot ID', 'Copies', 'Statut']],
        body: Object.entries(db.corrections?.lots || {}).map(([subj, lots]: [string, any[]]) => [
            subj,
            lots.reduce((acc, l) => acc + (l.copies?.length || 0), 0),
            "Prêt"
        ]),
        theme: 'grid'
    });
    doc.save(`Lots_Copies_${db.config.examType}.pdf`);
  };

  const generatePVSallesA3 = () => {
        if (db.exams.length === 0) {
            alert("Erreur : Aucune épreuve n'est configurée dans la base de données.");
            return;
        } else if (db.students.length === 0) {
            alert("Erreur : Aucun élève n'est présent dans la base de données.");
            return;
        }
        
        const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
        if (!hasDistribution) {
            alert("Erreur : Aucune répartition d'élèves n'a été trouvée. Veuillez effectuer la répartition des élèves par salle avant de générer les Procès-Verbaux.");
            return;
        }

        const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const halfWidth = pageWidth / 2;

        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();

        const TLE_MAPPING: Record<string, string[]> = {
            "ADAIEL SAFI RAHMAN": ["MATHS", "SES"],
            "ANANE DALIA": ["MATHS", "PC"],
            "BACHAR LINA": ["MATHS", "HGGSP"],
            "BANNOUR CHAHD": ["MATHS", "PC"],
            "BANNOUR FATMA": ["MATHS", "PC"],
            "BARDI HAMZA": ["HGGSP", "SES"],
            "BEN ACHOUR IMEN": ["MATHS", "SES"],
            "BEN YAHYA AMNA": ["MATHS", "SES"],
            "BENZID GHASSEN": ["MATHS", "SES"],
            "BERKAOUI ALA": ["MATHS", "SVT"],
            "BOUAOUAJA YASSINE": ["MATHS", "NSI"],
            "EL HADOUCHI HAMZA": ["MATHS", "NSI"],
            "EL KATEB BAYA": ["HGGSP", "LLCR"],
            "EL YOUNSI YOUSSEF": ["MATHS", "NSI"],
            "ERRAIS ISLEM": ["MATHS", "SES"],
            "FRANKA AMINE": ["MATHS", "SES"],
            "GABSI RINED": ["MATHS", "SES"],
            "JRAD YOUNES": ["PC", "NSI"],
            "LEHNID BARAA": ["MATHS", "PC"],
            "MAAMAR AMBRE": ["MATHS", "SVT"],
            "OUELGHABET LIANNE": ["HGGSP", "SES"],
            "RAHMANI ISSRA": ["PC", "SVT"],
            "ROJBI RAYAN": ["MATHS", "NSI"],
            "SLAMA HIBA": ["HGGSP", "SES"],
            "TLIBA SARRA": ["MATHS", "SVT"],
            "TRABELSI MALEK": ["PC", "SVT"],
            "TRABELSI YASMINE": ["PC", "SVT"],
            "ZARAA MOHAMED YOUSSEF": ["MATHS", "SES"],
            "ZLITNI AYMEN": ["MATHS", "NSI"],
            "ZRIDETTE MERYEM": ["MATHS", "SES"]
        };

        const getResSpec = (s: any, exam: any) => {
            if (getLevelRank(s.classe) !== 30) return "";
            const fullName = `${s.nom.trim().toUpperCase()} ${s.prenom.trim().toUpperCase()}`;
            const mapping = TLE_MAPPING[fullName];
            
            const examName = exam.name.toLowerCase();
            
            if (examName.includes('spécialité 1') || examName.includes('spé 1')) {
                return mapping ? mapping[0] : (s.specialty1 || s.specialty || "-");
            }
            if (examName.includes('spécialité 2') || examName.includes('spé 2')) {
                return mapping ? mapping[1] : (s.specialty2 || "-");
            }

            let choice = s.specialtyChoice?.[exam.name];
            if (choice) return choice;

            if (mapping) {
                if (examName.includes(mapping[0].toLowerCase())) return mapping[0];
                if (mapping[1] && examName.includes(mapping[1].toLowerCase())) return mapping[1];
            }

            return mapping ? mapping[0] : (s.specialty1 || s.specialty || "-");
        };

        db.exams.forEach((exam) => {
            if (examFilter !== 'ALL' && exam.name !== examFilter) return;
            if (exam.name.toLowerCase().includes('dictée')) return; 
            const dayIdx = dates.indexOf(exam.date);

            db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
                if (roomFilter !== 'ALL' && room.nom !== roomFilter) return;

                let students = [...(db.distribution[room.nom] || [])].filter(s => {
                    const rank = getLevelRank(s.classe);
                    if (exam.category === 'BAC' && rank !== 30) return false;
                    if (exam.category === 'EAF' && rank !== 20) return false;
                    if (exam.category === 'DNB' && rank !== 10) return false;

                    if (rank === 30 && exam.specialty) {
                        const spec = getResSpec(s, exam);
                        if (spec && spec.toUpperCase() !== exam.specialty.toUpperCase()) return false;
                    }
                    return true;
                });

                if (classFilter !== 'ALL') {
                    students = students.filter(s => s.classe === classFilter);
                }

                if (students.length === 0) return;

                const sessionSeed = `${exam.date}_${exam.name}_${room.nom}`;
                const sortedStudents = shuffleArray(students, sessionSeed);

                doc.addPage();

                // Colors & Styling Constants (Indigo / Teal theme)
                const primaryColor: [number, number, number] = [30, 41, 59];   // Slate-800
                const accentColor: [number, number, number] = [13, 148, 136];  // Teal-600
                const lightBg: [number, number, number] = [240, 253, 250];     // Teal-50

                // RECTO - DROITE (Page 1 - Front Cover)
                const rightX = halfWidth + halfWidth / 2;
                
                // Header decoration (Geometric Canva style)
                doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.rect(halfWidth, 0, halfWidth, 15, 'F');
                doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.rect(pageWidth - 60, 0, 60, 15, 'F');

                if (db.config.logo) {
                    try { doc.addImage(db.config.logo, 'PNG', halfWidth + (halfWidth - 80)/2, 25, 80, 12); } catch(e){}
                }

                doc.setFontSize(28); doc.setFont("helvetica", "bold");
                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.text("PROCÈS-VERBAL DE SALLE", rightX, 65, { align: 'center' });
                
                // Decorative underline
                doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]); doc.setLineWidth(1.5);
                doc.line(rightX - 60, 68, rightX + 60, 68);

                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.setFontSize(16);
                doc.text(`${db.config.schoolName}`, rightX, 85, { align: 'center' });
                doc.setFont("helvetica", "normal");
                doc.text(`${db.config.examType} - SESSION ${db.config.year}`, rightX, 95, { align: 'center' });

                // Main Hall Box
                doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]); doc.setLineWidth(0.5);
                doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
                doc.rect(halfWidth + 40, 115, halfWidth - 80, 45, 'FD');
                
                doc.setFontSize(42); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                const rawRoomNom = room.nom.replace(/SALLE/gi, "").trim().toUpperCase();
                const roomLabel = `SALLE ${rawRoomNom}`;
                doc.text(roomLabel, rightX, 147, { align: 'center' });

                const getEndTime = (start: string, durationMin: number) => {
                    const [h, m] = start.split(':').map(Number);
                    const d = new Date();
                    d.setHours(h, m + durationMin);
                    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
                };

                const endStd = getEndTime(exam.time, exam.durStd);
                const endTT = getEndTime(exam.timeTT, exam.durTT);

                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.setFontSize(14);
                const rightMarginX = halfWidth + 25;
                
                // Info Section
                doc.setFont("helvetica", "bold");
                doc.text("DÉTAILS DE L'ÉPREUVE", rightMarginX, 175);
                doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]); doc.setLineWidth(1);
                doc.line(rightMarginX, 178, pageWidth - 25, 178);
                
                doc.setFontSize(12);
                const infoLabels = [
                    { l: "ÉPREUVE :", v: exam.name.toUpperCase() },
                    { l: "DATE :", v: new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase() },
                    { l: "HORAIRE :", v: `${exam.time} - ${endStd} / ${exam.timeTT} - ${endTT} (TT)` },
                    { l: "EFFECTIF :", v: `${sortedStudents.length} élèves` }
                ];

                infoLabels.forEach((item, idx) => {
                    doc.setFont("helvetica", "normal");
                    doc.text(item.l, rightMarginX, 188 + (idx * 10));
                    doc.setFont("helvetica", "bold");
                    doc.text(item.v, rightMarginX + 35, 188 + (idx * 10));
                });

                // RECTO - GAUCHE (Page 4 - Instructions/Notes)
                const leftCenterX = halfWidth / 2;
                
                doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.rect(0, 0, halfWidth, 15, 'F');
                doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.rect(0, 0, 40, 15, 'F');

                doc.setFontSize(18); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("CONSIGNES DE SURVEILLANCE", leftCenterX, 30, { align: 'center' });
                
                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.setFontSize(10); doc.setFont("helvetica", "normal");
                const instructionsSurv = [
                    "• Vérifier l'identité des candidats (pièce d'identité ou carnet).",
                    "• Faire émarger les candidats avant le début de l'épreuve.",
                    "• Aucun candidat ne doit sortir avant la fin de la première heure.",
                    "• Ramasser les copies et les compter devant les candidats avant leur sortie.",
                    "• Signaler tout incident au secrétariat immédiatement."
                ];
                instructionsSurv.forEach((line, i) => doc.text(line, 25, 45 + (i*8)));

                doc.setFontSize(18); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("CONSIGNES CANDIDATS", leftCenterX, 95, { align: 'center' });
                
                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.setFontSize(10); doc.setFont("helvetica", "normal");
                const instructionsCand = [
                    "• Éteindre les téléphones et les ranger dans les sacs au fond de la salle.",
                    "• Ne garder sur la table que le matériel autorisé.",
                    "• Ne pas communiquer avec les autres candidats.",
                    "• Utiliser uniquement les feuilles de brouillon fournies.",
                    "• Remplir soigneusement l'en-tête de la copie."
                ];
                instructionsCand.forEach((line, i) => doc.text(line, 25, 110 + (i*8)));

                doc.setFontSize(18); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("NOTES / INCIDENTS / OBSERVATIONS", leftCenterX, 155, { align: 'center' });
                doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]); doc.setLineWidth(0.3);
                for(let i=0; i<10; i++) {
                    doc.line(25, 168 + (i*10), halfWidth - 25, 168 + (i*10));
                }

                // Fold line
                doc.setDrawColor(200); doc.setLineWidth(0.1);
                doc.line(halfWidth, 0, halfWidth, pageHeight);

                // VERSO (Page 2 & 3 - Inside)
                doc.addPage();
                
                // Header accent for verso
                doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.rect(0, 0, pageWidth, 15, 'F');
                doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.rect(halfWidth - 20, 0, 40, 15, 'F');
                
                doc.line(halfWidth, 0, halfWidth, pageHeight);

                // Page 2 (Left): Seating Plan
                doc.setFontSize(20); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("PLAN DE SALLE", halfWidth / 2, 35, { align: 'center' });
                
                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                const cols = 3; 
                const cellW = (halfWidth - 40) / cols;
                const startY_Plan = 45;
                const availableH = pageHeight - startY_Plan - 15;
                const rowsCount = Math.ceil(sortedStudents.length / cols);
                const cellH = rowsCount > 0 ? Math.min(26, availableH / rowsCount) : 26;
                
                sortedStudents.forEach((s, idx) => {
                    const cIdx = idx % cols;
                    const rIdx = Math.floor(idx / cols);
                    const px = 20 + (cIdx * cellW);
                    const py = startY_Plan + (rIdx * cellH);
                    
                    doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]); doc.setLineWidth(0.5);
                    doc.setFillColor(255, 255, 255);
                    doc.rect(px + 2, py + 2, cellW - 4, cellH - 4, 'FD');
                    
                    const nameFontSize = cellH < 15 ? 7 : (cellH < 20 ? 8 : 10);
                    doc.setFontSize(nameFontSize); doc.setFont("helvetica", "bold");
                    doc.text(s.nom.toUpperCase(), px + cellW/2, py + (cellH * 0.45), { align: 'center' });
                    
                    if (cellH > 10) {
                        doc.setFontSize(nameFontSize - 1); doc.setFont("helvetica", "normal");
                        doc.text(s.prenom, px + cellW/2, py + (cellH * 0.68), { align: 'center' });
                    }
                    
                    const spec = getResSpec(s, exam);
                    if (spec && spec !== "-" && cellH > 15) {
                        doc.setFontSize(7);
                        doc.setFont("helvetica", "italic");
                        doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                        doc.text(spec.toUpperCase(), px + cellW/2, py + (cellH * 0.88), { align: 'center' });
                        doc.setFont("helvetica", "normal"); 
                        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                    }
                });

                // Page 3 (Right): Emargement
                doc.setFontSize(20); doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                doc.text("LISTE D'ÉMARGEMENT", halfWidth + halfWidth / 2, 35, { align: 'center' });
                doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);

                const tableBody = sortedStudents.map((s, i) => {
                    const spec = getResSpec(s, exam);
                    const classLabel = s.classe.replace('Terminale', 'Term').replace('1ere', '1ère').replace('2nde', '2nd');
                    const rowLabel = getLevelRank(s.classe) === 30 ? (spec && spec !== "-" ? `${classLabel} (${spec})` : classLabel) : s.classe;
                    
                    return [
                      i+1,
                      `${s.nom.toUpperCase()} ${s.prenom}`,
                      rowLabel,
                      s.tt ? "OUI" : "NON",
                      ""
                    ];
                });

                autoTable(doc, {
                    startY: 45,
                    margin: { left: halfWidth + 10 },
                    tableWidth: halfWidth - 20,
                    head: [['#', 'NOM ET PRÉNOM', 'SPÉ / CLASSE', 'TT', 'SIGNATURE']],
                    body: tableBody,
                    theme: 'grid',
                    styles: { 
                        fontSize: sortedStudents.length > 55 ? 5 : (sortedStudents.length > 40 ? 6.5 : 8.5), 
                        cellPadding: sortedStudents.length > 55 ? 0.8 : 1.8,
                        textColor: primaryColor,
                        lineColor: [200, 200, 200],
                        lineWidth: 0.1
                    },
                    headStyles: { 
                        fillColor: accentColor, 
                        textColor: 255,
                        halign: 'center', 
                        fontSize: 8,
                        fontStyle: 'bold'
                    },
                    columnStyles: { 
                        0: { cellWidth: 8, halign: 'center' },
                        1: { cellWidth: 50 },
                        2: { cellWidth: 35, halign: 'center' },
                        3: { cellWidth: 10, halign: 'center' },
                        4: { minCellHeight: sortedStudents.length > 55 ? 5 : (sortedStudents.length > 45 ? 7 : 10) } 
                    }
                });

                doc.setFontSize(11);
                const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
                doc.setFont("helvetica", "normal");
                doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, halfWidth + 15, pageHeight - 45);

                doc.setFont("helvetica", "bold");
                doc.text("VISA SURVEILLANTS :", halfWidth + 15, pageHeight - 35);
                doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]); doc.setLineWidth(0.5);
                doc.line(halfWidth + 60, pageHeight - 35, halfWidth + 140, pageHeight - 35);

                // Signature Chef
                if (!db.config.hideVisa) {
                    const visaX = pageWidth - 60;
                    doc.setFontSize(12);
                    doc.setFont("helvetica", "bold");
                    doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                    doc.text(db.config.director.civ, visaX, pageHeight - 45, { align: 'center' });
                    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                    if (db.config.signatureImage) {
                        try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 25, pageHeight - 40, 50, 20); } catch(e){}
                    }
                    doc.text(db.config.director.name, visaX, pageHeight - 15, { align: 'center' });
                }

            });
        });

        doc.deletePage(1);
        doc.save(`PV_SALLES_A3_STYLED_${db.config.examType}.pdf`);
    };

  const generateEtiquettesSession = (cat: 'DNB' | 'BAC' | 'EAF' | 'ALL' = 'ALL') => {
    const hasDistribution = Object.values(db.distribution).some(list => list.length > 0);
    if (!hasDistribution) {
      alert("Erreur : Aucune répartition d'élèves. Veuillez d'abord effectuer la répartition.");
      return;
    }

    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const cols = 2; const rows = 4;
    const labelWidth = pageWidth / cols;
    const labelHeight = pageHeight / rows;

    let currentLabel = 0;
    let pageAdded = false;

    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
        if (roomFilter !== 'ALL' && room.nom !== roomFilter) return;

        let students = [...(db.distribution[room.nom] || [])].sort((a, b) => a.nom.localeCompare(b.nom));
        
        // Filter by category
        if (cat !== 'ALL') {
            students = students.filter(s => {
                const rank = getLevelRank(s.classe);
                if (cat === 'DNB') return rank === 10;
                if (cat === 'EAF') return rank === 20;
                if (cat === 'BAC') return rank === 30;
                return true;
            });
        }

        if (classFilter !== 'ALL') students = students.filter(s => s.classe === classFilter);

        students.forEach((student) => {
            if (currentLabel % (cols * rows) === 0) {
                doc.addPage();
                pageAdded = true;
            }

            const colIdx = currentLabel % cols;
            const rowIdx = Math.floor(currentLabel / cols) % rows;
            const x = colIdx * labelWidth;
            const y = rowIdx * labelHeight;

            doc.setDrawColor(200); doc.setLineWidth(0.1);
            doc.rect(x + 5, y + 5, labelWidth - 10, labelHeight - 10);

            if (db.config.logo) {
                try { doc.addImage(db.config.logo, 'PNG', x + 10, y + 10, 35, 6); } catch(e){}
            }
            doc.setFontSize(8); doc.text(db.config.schoolName, x + labelWidth - 10, y + 15, { align: 'right' });

            doc.setFontSize(14); doc.setFont("helvetica", "bold");
            doc.text(student.nom.toUpperCase(), x + labelWidth/2, y + labelHeight/2 - 5, { align: 'center' });
            doc.text(student.prenom, x + labelWidth/2, y + labelHeight/2 + 3, { align: 'center' });

            doc.setFontSize(10); doc.setFont("helvetica", "normal");
            doc.text(`Classe : ${student.classe}`, x + labelWidth/2, y + labelHeight/2 + 12, { align: 'center' });

            doc.setFontSize(9); doc.setFont("helvetica", "bold");
            doc.setTextColor(79, 70, 229);
            const specStr = [student.specialty1, student.specialty2].filter(Boolean).join(' / ') || student.specialty || "-";
            doc.text(specStr, x + labelWidth/2, y + labelHeight/2 + 20, { align: 'center' });
            doc.setTextColor(0);

            doc.setFontSize(10); doc.text(`SALLE : ${room.nom}`, x + labelWidth/2, y + labelHeight - 15, { align: 'center' });
            currentLabel++;
        });
    });

    if (pageAdded) {
        doc.deletePage(1);
        doc.save(`Etiquettes_Globales_${cat}_${db.config.year}.pdf`);
    } else {
        alert("Aucun élève trouvé pour cette sélection.");
    }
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
            {/* Pochette Orga */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-indigo-500 mb-6">
                    <BookOpen size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Pochette Orga</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Dossier complet d'organisation : effectifs, indicateurs de pilotage et synthèse globale.
                </p>
                <button 
                  onClick={generatePochetteOrga}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95"
                >
                    <FileText size={16} />
                    Pochette Organisation
                </button>
            </div>

            {/* PV Salles A3 */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center border-t-4 border-t-rose-500">
                <div className="p-4 bg-white rounded-full shadow-sm text-rose-500 mb-6 font-black scale-125">
                    <FileText size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-base mb-2">PV Salles A3 RT/V</h4>
                <p className="text-[10px] text-slate-500 mb-8 max-w-xs font-bold text-rose-700 leading-tight">
                    Document Recto-Verso A3 (Consignes, Plans, Emargement).
                </p>
                <button 
                  onClick={generatePVSallesA3}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-rose-600 text-white rounded-2xl font-black uppercase tracking-widest text-[9px] hover:bg-rose-700 transition-all shadow-lg shadow-rose-100 active:scale-95"
                >
                    <Printer size={16} />
                    PV Salles A3
                </button>
            </div>

            {/* Récap Surveillants Par Salle */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center border-t-4 border-t-teal-500">
                <div className="p-4 bg-white rounded-full shadow-sm text-teal-500 mb-6 font-black scale-125">
                    <Users size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Surveillants / Salle</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs font-bold text-teal-700">
                    Nouveau : Récapitulatif quotidien des surveillants groupés par salle d'examen.
                </p>
                <button 
                  onClick={generateDailySurvRecapByRoom}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-teal-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-teal-700 transition-all shadow-lg shadow-teal-100 active:scale-95"
                >
                    <Calendar size={16} />
                    Récap Surveillants
                </button>
            </div>

            {/* Plans de salle */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-orange-500 mb-6">
                    <BarChart3 size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Plans de Salle</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Plans visuels de disposition des élèves par salle (shuffle session activé).
                </p>
                <button 
                  onClick={generateSeatingPlans}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-orange-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-orange-700 transition-all shadow-lg shadow-orange-100 active:scale-95"
                >
                    <Printer size={16} />
                    Imprimer Plans
                </button>
            </div>

            {/* Pochettes Matières */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-amber-500 mb-6">
                    <BookOpen size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Pochettes Sujets</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Documents pour les enveloppes de sujets et retour de copies par salle.
                </p>
                <button 
                  onClick={generatePochettesMatieres}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-amber-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-700 transition-all shadow-lg shadow-amber-100 active:scale-95"
                >
                    <BookOpen size={16} />
                    Générer Pochettes
                </button>
            </div>

            {/* Lots Correction */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-emerald-500 mb-6 font-black">
                    <FileText size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Lots de Copies</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">
                    Feuilles de route pour la distribution des copies aux correcteurs.
                </p>
                <button 
                  onClick={generateLotsCopies}
                  className="w-full flex items-center justify-center gap-3 py-4 bg-emerald-700 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-emerald-800 transition-all shadow-lg shadow-emerald-100 active:scale-95"
                >
                    <ClipboardCheck size={16} />
                    Générer Bordereaux
                </button>
            </div>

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
                
                <div className="flex flex-col gap-3 w-full">
                  <button 
                     onClick={generateEtiquettesSalles}
                     className="w-full flex items-center justify-center gap-3 py-4 bg-sky-600 text-white rounded-2xl font-black uppercase tracking-widest text-[9px] hover:bg-sky-700 transition-all shadow-lg shadow-sky-100 active:scale-95"
                  >
                      <Printer size={16} />
                      Étiquettes par Matière
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button 
                       onClick={() => generateEtiquettesSession('DNB')}
                       className="flex items-center justify-center gap-2 py-3 bg-indigo-50 text-indigo-700 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-indigo-100 transition-all"
                    >
                        DNB
                    </button>
                    <button 
                       onClick={() => generateEtiquettesSession('BAC')}
                       className="flex items-center justify-center gap-2 py-3 bg-rose-50 text-rose-700 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-rose-100 transition-all"
                    >
                        BAC
                    </button>
                    <button 
                       onClick={() => generateEtiquettesSession('EAF')}
                       className="flex items-center justify-center gap-2 py-3 bg-amber-50 text-amber-700 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-amber-100 transition-all"
                    >
                        EAF
                    </button>
                    <button 
                       onClick={() => generateEtiquettesSession('ALL')}
                       className="flex items-center justify-center gap-2 py-3 bg-slate-100 text-slate-700 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-slate-200 transition-all"
                    >
                        TOUT
                    </button>
                  </div>
                </div>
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
