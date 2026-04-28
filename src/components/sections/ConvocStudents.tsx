import React, { useState } from 'react';
import { DB } from '../../types';
import { Mail, FileText, Printer, AlertTriangle, ClipboardCheck } from 'lucide-react';
import { cn, getComputedSlots, getLevelRank, shuffleArray, DEFAULT_STUDENT_INFO } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ConvocStudents({ db, updateDb }: SectionProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | '3' | '1' | 't'>('all');

  const handleInfoChange = (val: string) => {
    updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocInfo: val } }));
  };

  const currentConvocInfo = db.config.txtConvocInfo || DEFAULT_STUDENT_INFO;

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
        const examName = (exam.name || "").toLowerCase();
        if (examName.includes('philo')) return "";

        const fullName = `${s.nom.trim().toUpperCase()} ${s.prenom.trim().toUpperCase()}`;
        const mapping = TLE_MAPPING[fullName];
        
        // Priority 1: Direct mapping if it's a numbered specialty exam
        if (examName.includes('spécialité 1') || examName.includes('spé 1')) {
            return mapping ? mapping[0] : (s.specialty1 || s.specialty || "-");
        }
        if (examName.includes('spécialité 2') || examName.includes('spé 2')) {
            return mapping ? mapping[1] : (s.specialty2 || "-");
        }

        // Priority 2: Student's explicit choice for this exam
        let choice = s.specialtyChoice?.[exam.name];
        if (choice) return choice;

        // Priority 3: Fuzzy match mapping to exam name
        if (mapping) {
            if (examName.includes(mapping[0].toLowerCase())) return mapping[0];
            if (mapping[1] && examName.includes(mapping[1].toLowerCase())) return mapping[1];
        }

        // Default: Specialty 1 for Tle
        return mapping ? mapping[0] : (s.specialty1 || s.specialty || "-");
    };

  const generatePDF = () => {
    const students = db.students.filter(s => {
        if (!s || !s.nom || !s.prenom) return false;
        const rank = getLevelRank(s.classe);
        if (levelFilter === '3') return rank === 10;
        if (levelFilter === '1') return rank === 20;
        if (levelFilter === 't') return rank === 30;
        return true;
    }).sort((a,b) => (a.classe || "").localeCompare(b.classe || "") || (a.nom || "").localeCompare(b.nom || ""));

    if (students.length === 0) {
      alert("Aucun élève correspondant au filtre.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    students.forEach((student, idx) => {
      if (idx > 0) doc.addPage();

      // Header - Logo(s) - Centered (Format 604x91 respecté)
      if (db.config.logo) {
        const logoWidth = 100;
        const logoHeight = 15;
        try {
          doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
        } catch (e) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch (e2) {}
        }
      }

      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.schoolName || "", pageWidth / 2, 42, { align: 'center' });
      
      doc.setFontSize(9);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.examType || "EXAMEN", pageWidth - 15, 30, { align: 'right' });
      doc.text(`Session ${db.config.year}`, pageWidth - 15, 34, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION", pageWidth / 2, 55, { align: 'center' });

      // Student info box
      doc.setDrawColor(0);
      doc.setLineWidth(0.5);
      doc.rect(15, 70, pageWidth - 30, 25);
      
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      const studentName = `${student.nom.toUpperCase()} ${student.prenom}`;
      doc.text(`Candidat(e) : ${studentName}`, 20, 78);
      doc.text(`Classe : ${student.classe}`, pageWidth / 2 + 30, 78);
      
      const studentRoom = Object.keys(db.distribution).find(room => 
        db.distribution[room] && db.distribution[room].some(s => s.id === student.id)
      ) || "À définir";
      doc.text(`Salle : ${studentRoom}`, pageWidth / 2 + 30, 88);

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Veuillez vous présenter aux épreuves selon le planning ci-dessous :", 15, 105);

      // Exam Table
      const studentLevel = getLevelRank(student.classe);
      const studentExams = db.exams.filter(exam => {
        if (studentLevel === 10 && exam.category !== 'DNB') return false;
        if (studentLevel === 20 && exam.category !== 'EAF') return false;
        if (studentLevel === 30 && exam.category !== 'BAC') return false;
        
        // Custom choice for Terminales
        if (studentLevel === 30 && student.specialtyChoice && student.specialtyChoice[exam.name]) {
             return true; 
        }

        if (studentLevel === 30 && exam.specialty) {
            const s1 = (student.specialty1 || "").toUpperCase().trim();
            const s2 = (student.specialty2 || "").toUpperCase().trim();
            const exSpec = exam.specialty.toUpperCase().trim();
            if (exSpec && exSpec !== s1 && exSpec !== s2) return false;
        }
        return true;
      });

      const tableData = studentExams.map(exam => {
        const type = student.tt ? 'tt' : 'std';
        
        let durationOverride: number | undefined = undefined;
        if (studentLevel === 30 && student.specialtyChoice && student.specialtyChoice[exam.name]) {
             const chosenSpec = student.specialtyChoice[exam.name].toLowerCase().trim();
             if (chosenSpec.includes('svt') || chosenSpec.includes('pc') || chosenSpec.includes('physique') || chosenSpec.includes('chimie') || chosenSpec.includes('nsi')) {
                 durationOverride = 210;
             } else if (chosenSpec.includes('math') || chosenSpec.includes('philo') || chosenSpec.includes('hggsp') || chosenSpec.includes('ses') || chosenSpec.includes('llce')) {
                 durationOverride = 240;
             }
        }
        
        const finalDur = durationOverride !== undefined ? (student.tt ? Math.round(durationOverride * 1.333) : durationOverride) : undefined;
        const slots = getComputedSlots(exam, type, finalDur);
        const startTime = slots[0].start;
        const endTime = slots[0].end;
        
        const spec = getResSpec(student, exam);

        return [
          new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
          exam.name,
          spec.toUpperCase(),
          exam.forcedRoom || studentRoom,
          startTime,
          endTime
        ];
      });

      autoTable(doc, {
        startY: 110,
        head: [['Date', 'Épreuve', 'Spécialité', 'Salle', 'Début', 'Fin']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [51, 65, 85], textColor: 255 },
        styles: { fontSize: 9, cellPadding: 3 },
        columnStyles: {
            2: { halign: 'center', fontStyle: 'bold' },
            3: { halign: 'center' }
        }
      });

      let nextY = (doc as any).lastAutoTable.finalY + 15;

      // Instructions
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("INFORMATIONS :", 15, nextY);
      const format = db.config.convocInfoFormat || {};
      const fSize = format.fontSize || 10;
      const fName = format.fontName || "helvetica";
      const fColor = format.fontColor || "#000000";
      const fAlign = format.align || "left";

      doc.setFont(fName, "normal");
      doc.setFontSize(fSize);
      if (fColor.startsWith('#')) {
          doc.setTextColor(fColor);
      }
      
      const infoList = currentConvocInfo.split('\n');
      let currentY = nextY + 7;
      
      infoList.forEach(line => {
          const splitLine = doc.splitTextToSize(line, pageWidth - 35);
          splitLine.forEach((l: string) => {
              let xPos = 20;
              if (fAlign === 'center') xPos = pageWidth / 2;
              if (fAlign === 'right') xPos = pageWidth - 15;
              
              doc.text(l, xPos, currentY, { 
                align: fAlign as any,
                ...(fAlign === 'justify' ? { maxWidth: pageWidth - 35 } : {})
              });
              currentY += (fSize * 0.5);
          });
          currentY += 2;
      });

      doc.setTextColor(0); // Reset

      // Special labels
      if (student.labels && student.labels.length > 0) {
          doc.setDrawColor(255, 230, 150);
          doc.setFillColor(255, 250, 230);
          doc.rect(15, Math.min(currentY + 5, pageHeight - 75), pageWidth - 100, 15, 'FD');
          doc.setFont("helvetica", "bold");
          doc.text("Aménagement(s) mis en œuvre :", 20, Math.min(currentY + 11, pageHeight - 69));
          doc.setFont("helvetica", "normal");
          doc.text(`• ${student.labels.join(', ')}`, 20, Math.min(currentY + 17, pageHeight - 63));
      }

      // Signature
      const sigY = pageHeight - 55;
      const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
      doc.setFontSize(11);
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, pageWidth - 20, sigY, { align: 'right' });
      doc.setFont("helvetica", "bold");
      doc.text(`${db.config.director.civ}`, pageWidth - 20, sigY + 8, { align: 'right' });
      
      if (db.config.signatureImage) {
          try {
              doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigY + 12, 30, 15);
          } catch(e) {}
      }
      
      doc.text(`${db.config.director.name}`, pageWidth - 20, sigY + 32, { align: 'right' });
    });

    doc.save(`Convocations_Eleves_${db.config.examType}.pdf`);
  };

  const generateOralConvocations = () => {
    const oralPlanning = db.oralPlanning;
    if (!oralPlanning || Object.keys(oralPlanning).length === 0) {
      alert("Aucun planning oral n'a été généré. Veuillez d'abord le configurer dans l'onglet 'Épreuves Orales'.");
      return;
    }
    
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let pageAdded = false;

    Object.values(oralPlanning).forEach((plan: any) => {
      const s = db.students.find(x => x.id === plan.studentId);
      if (!s) return;
      
      const rank = getLevelRank(s.classe);
      if (levelFilter === '3' && rank !== 10) return;
      if (levelFilter === '1' && rank !== 20) return;
      if (levelFilter === 't' && rank !== 30) return;

      if (pageAdded) doc.addPage();
      pageAdded = true;

      if (db.config.logo) {
        try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(10);
      doc.text(db.config.schoolName, pageWidth / 2, 35, { align: 'center' });
      doc.text(`${plan.type || 'ORAL'} - Session ${db.config.year}`, pageWidth - 15, 15, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION ORAL", pageWidth / 2, 45, { align: 'center' });
      
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 25);
      doc.setFontSize(14);
      doc.text(`CANDIDAT(E) : ${s.nom.toUpperCase()} ${s.prenom}`, 20, 65);
      doc.text(`Classe : ${s.classe}`, 20, 75);

      doc.setFontSize(12);
      doc.text("DÉTAIL DU PASSAGE", 15, 95);
      doc.line(15, 97, 100, 97);

      doc.setFont("helvetica", "normal");
      const dateStr = plan.date ? new Date(plan.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : "???";
      doc.text(`Date : ${dateStr}`, 20, 110);
      doc.text(`Lieu : ${db.config.schoolName}`, 20, 120);
      
      doc.setFillColor(245, 247, 250);
      doc.rect(15, 130, pageWidth - 30, 40, 'F');
      doc.rect(15, 130, pageWidth - 30, 40);
      
      doc.setFont("helvetica", "bold");
      doc.text(`Heure de passage : ${plan.time}`, 25, 145);
      doc.text(`Salle de passage : ${plan.room}`, 25, 160);

      doc.text("Membres du Jury :", 15, 185);
      doc.setFont("helvetica", "normal");
      (plan.jury || []).forEach((j: string, i: number) => {
          doc.text(`• ${j}`, 20, 195 + i * 8);
      });

      doc.setFontSize(10);
      doc.setFont("helvetica", "italic");
      doc.text([
        "Veuillez vous munir d'une pièce d'identité.",
        "Présentation 15 minutes avant l'heure indiquée."
      ], 15, 230);

      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      if (db.config.signatureImage) {
        try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigY + 5, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigY + 29, { align: 'right' });
    });

    if (!pageAdded) {
      alert("Aucun élève trouvé pour ce niveau dans le planning oral.");
      return;
    }
    doc.save(`Convocations_Orales_Eleves.pdf`);
  };

  const generatePVs = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam, eIdx) => {
        const finalRooms = exam.forcedRoom ? [exam.forcedRoom] : Object.keys(db.distribution);

        finalRooms.forEach((roomName) => {
            const room = db.rooms.find(r => r.nom === roomName) || { nom: roomName, isTT: false, nbSurv: db.config.nbSurv, isAmen: false };
            
            let examStudents = [];
            if (exam.forcedRoom) {
                const targetLevel = exam.category === 'DNB' ? 10 : exam.category === 'EAF' ? 20 : exam.category === 'BAC' ? 30 : -1;
                examStudents = db.students.filter(s => getLevelRank(s.classe) === targetLevel);
            } else {
                examStudents = (db.distribution[roomName] || []).filter(s => {
                    const studentLevel = getLevelRank(s.classe);
                    if (studentLevel === 10 && exam.category !== 'DNB') return false;
                    if (studentLevel === 20 && exam.category !== 'EAF') return false;
                    if (studentLevel === 30 && exam.category !== 'BAC') return false;
                    
                    if (studentLevel === 30 && exam.specialty) {
                        const s1 = (s.specialty1 || "").toUpperCase().trim();
                        const s2 = (s.specialty2 || "").toUpperCase().trim();
                        const exSpec = exam.specialty.toUpperCase().trim();
                        if (exSpec && exSpec !== s1 && exSpec !== s2) return false;
                    }
                    return true;
                });
            }

            if (examStudents.length === 0) return;

            // --- SHUFFLING FOR DAILY SEAT VARIETY ---
            const sessionSeed = `${exam.date}_${exam.name}_${roomName}`;
            const shuffledStudents = shuffleArray(examStudents, sessionSeed);

            // --- PAGE 1: RECTO (PV & ROADMAP) ---
            doc.addPage();

            // Vertical divider line (dotted)
            doc.setDrawColor(220);
            doc.setLineDashPattern([2, 2], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // LEFT SIDE: PROCÈS-VERBAL DE SALLE
            if (db.config.logo) {
                const logoW = 50;
                const logoH = 8;
                try { doc.addImage(db.config.logo, 'PNG', 15, 10, logoW, logoH); } catch(e){}
            }

            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            // Center in the left half (0 to pageWidth/2)
            doc.text("PROCÈS-VERBAL DE SALLE", pageWidth / 4, 28, { align: 'center' });
            
            doc.setFontSize(10);
            doc.text(`${db.config.examType} ${db.config.year}`, pageWidth / 4, 34, { align: 'center' });
            doc.text(`Salle : ${room.nom} | Épreuve : ${exam.name}`, pageWidth / 4, 40, { align: 'center' });
            doc.text(`Effectif : ${shuffledStudents.length}`, pageWidth / 4, 46, { align: 'center' });

            doc.setDrawColor(0);
            doc.setLineWidth(0.5);
            doc.rect(15, 40, (pageWidth / 2) - 30, 22);
            doc.setFontSize(10);
            
            // Dynamic exam name logic for mixed/specialty rooms
            const specialtyChoicesInRoom = examStudents
                .map(s => {
                    const choice = s.specialtyChoice?.[exam.name];
                    const loose = !choice ? Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase().includes(exam.name.toLowerCase()))?.[1] : null;
                    return choice || loose;
                })
                .filter(Boolean);
            const uniqueRoomSpecs = Array.from(new Set(specialtyChoicesInRoom));
            let displayExamName = exam.name;
            if (uniqueRoomSpecs.length === 1 && (exam.name.toLowerCase().includes('spécialité') || exam.name.toLowerCase().includes('épreuve'))) {
                displayExamName = `${exam.name} - ${uniqueRoomSpecs[0]}`;
            } else if (exam.specialty && !exam.name.includes(exam.specialty)) {
                displayExamName = `${exam.name} (${exam.specialty})`;
            }

            doc.text(`ÉPREUVE : ${displayExamName.toUpperCase()}`, 20, 48);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, 20, 57);
            doc.text(`SALLE : ${room.nom}`, (pageWidth / 4) + 20, 48);

            const statsY = 70;
            const inscrits = examStudents.length;
            doc.setFontSize(8);
            doc.text(`INSCRITS : ${inscrits}`, 15, statsY);
            doc.text("PRÉSENTS : .......", 45, statsY);
            doc.text("ABSENTS : .......", 75, statsY);
            doc.text("RETARDS : .......", 105, statsY);

            const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
            const dayIdx = dates.indexOf(exam.date);

            const pvTableBody = shuffledStudents.map(s => {
                const spec = getResSpec(s, exam);
                const rank = getLevelRank(s.classe);
                let finalSpec = spec;
                if (rank === 20) finalSpec = "EAF";
                else if (rank === 10) finalSpec = "DNB";

                return [
                    `${s.nom.toUpperCase()} ${s.prenom}`, 
                    (finalSpec || "-").toUpperCase(), 
                    s.classe || "-", 
                    ''
                ];
            });

            // FILL WITH EMPTY ROWS IF NECESSARY
            while (pvTableBody.length < 12) {
                pvTableBody.push(['', '', '', '']);
            }

            autoTable(doc, {
                startY: 75,
                head: [['Nom / Prénom du candidat', 'Spécialité', 'Classe', 'Obs.']],
                body: pvTableBody,
                theme: 'grid',
                styles: { 
                    fontSize: shuffledStudents.length > 35 ? 4.5 : (shuffledStudents.length > 25 ? 5.5 : 7), 
                    cellPadding: shuffledStudents.length > 35 ? 0.6 : (shuffledStudents.length > 25 ? 1.2 : 2) 
                },
                headStyles: { 
                    fillColor: [45, 212, 191], 
                    textColor: 0, 
                    halign: 'center', 
                    fontSize: shuffledStudents.length > 25 ? 6 : 7 
                },
                columnStyles: {
                    0: { cellWidth: 35 },
                    1: { cellWidth: 25, fontStyle: 'bold' },
                    2: { cellWidth: 15 },
                    3: { cellWidth: 20 }
                },
                margin: { left: 15, right: pageWidth / 2 + 15 },
                tableWidth: (pageWidth / 2) - 30
            });

            const nextY = Math.min((doc as any).lastAutoTable.finalY + 10, pageHeight - 40);
            doc.setFontSize(9);
            doc.setFont("helvetica", "bold");
            doc.text("Noms et Signatures des Examinateurs / Surveillants :", 15, nextY);
            doc.rect(15, nextY + 3, (pageWidth / 2) - 30, 20);

            // RIGHT SIDE: ROADMAP
            const rightStartX = pageWidth / 2 + 15;
            if (db.config.logo) {
                const logoW = 50;
                const logoH = 8;
                try { doc.addImage(db.config.logo, 'PNG', rightStartX, 10, logoW, logoH); } catch(e){}
            }
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(31, 41, 55);
            doc.text(`${db.config.examType} ${db.config.year}`, rightStartX + 20, 25);
            
            doc.setTextColor(0);
            const roadmapBoxY = 40;
            doc.setFontSize(11);
            doc.text(`ÉPREUVE : `, rightStartX, roadmapBoxY);
            doc.setFont("helvetica", "normal");
            doc.text(displayExamName.toUpperCase(), rightStartX + 25, roadmapBoxY);
            
            doc.setFont("helvetica", "bold");
            doc.text(`DATE : `, rightStartX, roadmapBoxY + 10);
            doc.setFont("helvetica", "normal");
            doc.text(new Date(exam.date).toLocaleDateString('fr-FR'), rightStartX + 25, roadmapBoxY + 10);
            
            doc.setFont("helvetica", "bold");
            doc.text(`SALLE : `, rightStartX, roadmapBoxY + 20);
            doc.setFont("helvetica", "normal");
            doc.text(room.nom, rightStartX + 25, roadmapBoxY + 20);

            if (room.isTT || (room as any).isAmen) {
                doc.setFillColor(147, 51, 234);
                doc.roundedRect(pageWidth - 60, roadmapBoxY + 14, 45, 8, 2, 2, 'F');
                doc.setTextColor(255);
                doc.setFont("helvetica", "bold");
                doc.text("TIERS-TEMPS", pageWidth - 52, roadmapBoxY + 19.5);
                doc.setTextColor(0);
            }

            const type = room.isTT ? 'tt' : 'std';
            const slots = getComputedSlots(exam, type);
            const scheduleBody = slots.map(s => {
                const names = [];
                const roomSurvLimit = room.nbSurv || db.config.nbSurv;
                for(let i=0; i<roomSurvLimit; i++) {
                    const name = db.planning[`${eIdx}_${room.nom}_${type}_${s.originalIdx || 0}_${i}`];
                    if (name) names.push(name);
                }
                return [`${s.start} - ${s.end}`, names.join(' / ') || '...'];
            });
            
            autoTable(doc, {
                startY: roadmapBoxY + 30,
                head: [[`Horaires (${type.toUpperCase()})`, 'Surveillants']],
                body: scheduleBody,
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55], halign: 'center' },
                styles: { fontSize: 9 },
                margin: { left: rightStartX }
            });

            doc.setFont("helvetica", "bold");
            doc.setTextColor(13, 148, 136);
            doc.text("ACTIONS À RÉALISER :", rightStartX, (doc as any).lastAutoTable.finalY + 12);
            doc.setTextColor(0);

            const actions = [
                ["Fait", "Description de l'action"],
                ["", "Installation des élèves"],
                ["", "PV de séance"],
                ["", "Vérification du nombre de sujets"],
                ["", "Lecture des consignes à l'attention des candidats"],
                ["", "Sacs et téléphones déposés"],
                ["", "Récupération des copies et émargement"],
                ["", "Tri des copies (ordre alphabétique)"],
                ["", "Dépôt au secrétariat"]
            ];

            autoTable(doc, {
                startY: (doc as any).lastAutoTable.finalY + 15,
                body: actions.slice(1),
                head: [actions[0]],
                theme: 'grid',
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [240, 253, 250], textColor: 0 },
                columnStyles: { 0: { cellWidth: 10, halign: 'center' } },
                margin: { left: rightStartX }
            });

            // Signature Chef
            const sigFinalY = (doc as any).lastAutoTable.finalY + 12;
            if (!db.config.hideVisa && sigFinalY < pageHeight - 45) {
                const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
                doc.setFontSize(9);
                doc.setFont("helvetica", "normal");
                doc.text(`Fait le ${printDate}`, pageWidth - 45, sigFinalY - 5, { align: 'center' });
                
                const visaLabel = db.config.visaLabel || `VISA DE/DU ${db.config.director.civ.toUpperCase()} :`;
                doc.setFont("helvetica", "bold");
                doc.text(visaLabel, pageWidth - 45, sigFinalY, { align: 'center' });
                if (db.config.signatureImage) {
                    try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 65, sigFinalY + 2, 40, 20); } catch(e){}
                }
                doc.text(db.config.director.name, pageWidth - 45, sigFinalY + 30, { align: 'center' });
            }

            // --- PAGE 2: VERSO (CONSIGNES) ---
            doc.addPage();
            
            // Re-draw divider
            doc.setDrawColor(220);
            doc.setLineDashPattern([2, 2], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // Left Verso: Consignes Surveillants
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(41, 128, 185);
            doc.text("CONSIGNES SURVEILLANTS", pageWidth / 4, 30, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(11);
            doc.setFont("helvetica", "normal");
            const consSurv = [
                "- Se présenter en salle au moins 15 minutes avant le début de l’épreuve.",
                "- Vérifier l’identité de chaque candidat.",
                "- Accompagner les élèves dans le remplissage de la cartouche.",
                "- Faire signer la feuille d’émargement à tous les candidats.",
                "- Déposer la pochette d’examen au secrétariat des examens immédiatement après l’épreuve."
            ];
            doc.text(consSurv, 25, 50);

            // Right Verso: Consignes Candidats
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(211, 84, 0);
            doc.text("CONSIGNES AUX CANDIDATS", (3 * pageWidth / 4), 30, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(10);
            doc.setFont("helvetica", "italic");
            doc.text("(À lire à haute voix avant le début de l'épreuve)", (3 * pageWidth / 4), 38, { align: 'center' });
            doc.setFont("helvetica", "normal");
            doc.setFontSize(11);
            const consCandRaw = [
                "1. Observer un silence strict dès l’entrée dans la salle.",
                "2. Utiliser exclusivement les brouillons fournis par l’établissement.",
                "3. Aucun échange de matériel n’est autorisé.",
                "4. Les téléphones doivent être éteints et rangés dans les sacs, déposés au fond de la salle.",
                "5. Aucune sortie anticipée n’est autorisée : les candidats doivent rester en salle, dans le calme, jusqu’à 10 minutes avant la fin de l’épreuve pour les élèves de 3è, et 30 minutes pour les élèves de 1re et de terminale."
            ];
            
            let candY = 50;
            consCandRaw.forEach(line => {
                const splitLine = doc.splitTextToSize(line, (pageWidth / 2) - 40);
                doc.text(splitLine, pageWidth / 2 + 20, candY);
                candY += (splitLine.length * 6) + 2;
            });
        });
    });

    doc.save(`PV_Salles_RectoVerso_A3_${db.config.examType}.pdf`);
  };

  const generateInstructions = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setDrawColor(220);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(pageWidth / 2, 0, pageWidth / 2, doc.internal.pageSize.getHeight());
    doc.setLineDashPattern([], 0);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(41, 128, 185);
    doc.text("CONSIGNES SURVEILLANTS", pageWidth / 4, 15, { align: 'center' });
    doc.setTextColor(0);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    const consSurv = [
        "- Se présenter en salle au moins 15 minutes avant le début de l’épreuve.",
        "- Vérifier l’identité de chaque candidat.",
        "- Accompagner les élèves dans le remplissage de la cartouche.",
        "- Faire signer la feuille d’émargement à tous les candidats.",
        "- Déposer la pochette d’examen au secrétariat des examens immédiatement après l’épreuve."
    ];
    doc.text(consSurv, 15, 30);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(211, 84, 0);
    doc.text("CONSIGNES AUX CANDIDATS", (3 * pageWidth / 4), 15, { align: 'center' });
    doc.setTextColor(0);
    doc.setFontSize(8);
    doc.setFont("helvetica", "italic");
    doc.text("(À lire à haute voix)", (3 * pageWidth / 4), 22, { align: 'center' });
    doc.setFont("helvetica", "normal");
    const consCandRaw = [
        "1. Observer un silence strict dès l’entrée dans la salle.",
        "2. Utiliser exclusivement les brouillons fournis par l’établissement.",
        "3. Aucun échange de matériel n’est autorisé.",
        "4. Les téléphones doivent être éteints et rangés dans les sacs, déposés au fond de la salle.",
        "5. Aucune sortie anticipée n’est autorisée : les candidats doivent rester en salle, dans le calme, jusqu’à 10 minutes avant la fin de l’épreuve pour les élèves de 3è, et 30 minutes pour les élèves de 1re et de terminale."
    ];
    
    let candY = 30;
    consCandRaw.forEach(line => {
        const splitLine = doc.splitTextToSize(line, (pageWidth / 2) - 30);
        doc.text(splitLine, pageWidth / 2 + 15, candY);
        candY += (splitLine.length * 5) + 2;
    });
    doc.save(`Consignes_Impression_${db.config.examType}.pdf`);
  };

  const generatePochettes = () => {
    const doc = new jsPDF({
      orientation: 'portrait',
      format: 'a4'
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room) => {
      // PAGE 1: Front Cover / Label
      doc.addPage();
      doc.setLineWidth(1.5);
      doc.setDrawColor(51, 65, 85);
      doc.rect(10, 10, pageWidth - 20, pageHeight - 20);
      
      if (db.config.logo) {
         const logoW = 80;
         const logoH = 12;
         try { doc.addImage(db.config.logo, 'PNG', pageWidth/2 - logoW/2, 20, logoW, logoH); } catch(e){}
      }

      doc.setFontSize(12);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.schoolName, pageWidth / 2, 60, { align: 'center' });
      
      doc.setFontSize(80);
      doc.setFont("helvetica", "bold");
      doc.text(room.nom, pageWidth / 2, 110, { align: 'center' });
      
      doc.setFontSize(28);
      doc.text(db.config.examType, pageWidth / 2, 135, { align: 'center' });
      doc.setFontSize(20);
      doc.text(`SESSION ${db.config.year}`, pageWidth / 2, 145, { align: 'center' });
      
      doc.setFontSize(24);
      doc.text(`EFFECTIF : ${db.distribution[room.nom]?.length} ÉLÈVES`, pageWidth / 2, 175, { align: 'center' });
      
      if (room.isTT || room.isAmen) {
        doc.setFillColor(243, 244, 246);
        doc.roundedRect(pageWidth / 2 - 60, 200, 120, 20, 5, 5, 'F');
        doc.setFont("helvetica", "bold");
        doc.setFontSize(20);
        doc.text("SALLE AMÉNAGÉE / T.T", pageWidth / 2, 214, { align: 'center' });
      }

      // PAGE 2: Attendance / Sign-in list
      doc.addPage();
      doc.setLineWidth(1);
      doc.setDrawColor(200);
      doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

      doc.setFontSize(18);
      doc.setFont("helvetica", "bold");
      doc.text(`LISTE D'ÉMARGEMENT - SALLE ${room.nom}`, pageWidth / 2, 25, { align: 'center' });

      const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
      const studentData = students.map((s, i) => {
          let spec = s.classe;
          if (getLevelRank(s.classe) === 30) {
              // Note: Pochettes Salle are per-room, but may cover multiple exams. 
              // We'll take the student's main specialty as default or generic.
              spec = s.specialty || s.classe;
          }
          return [i + 1, s.nom.toUpperCase(), s.prenom, spec, ''];
      });
      
      autoTable(doc, {
        startY: 35,
        head: [['N°', 'NOM', 'PRÉNOM', 'SPÉCIALITÉ / CLASSE', 'ÉMARGEMENT']],
        body: studentData,
        theme: 'grid',
        headStyles: { fillColor: [31, 41, 55], fontSize: 11, halign: 'center' },
        styles: { fontSize: 9, cellPadding: 3, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          3: { cellWidth: 35, halign: 'center' },
          4: { cellWidth: 50, minCellHeight: 12 }
        },
        margin: { left: 15, right: 15 }
      });

      // Signature Chef
      const finalY = (doc as any).lastAutoTable.finalY + 15;
      const visaX = pageWidth - 60;
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.civ, visaX, finalY, { align: 'center' });
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', visaX - 15, finalY + 2, 35, 18); } catch(e){}
      }
      doc.text(db.config.director.name, visaX, finalY + 25, { align: 'center' });
    });
    
    // Remove initial empty page
    doc.deletePage(1);
    doc.save(`Pochettes_Salle_${db.config.examType}.pdf`);
  };

  const generateGlobalOrgaPochette = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    doc.setLineWidth(1.5);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    if (db.config.logo) {
      const logoW = 80;
      const logoH = 12;
      try { doc.addImage(db.config.logo, 'PNG', pageWidth/2 - logoW/2, 25, logoW, logoH); } catch(e){}
    }

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text(db.config.schoolName, pageWidth / 2, 65, { align: 'center' });
    
    doc.setFontSize(28);
    doc.text("POCHETTE D'ORGANISATION", pageWidth / 2, 95, { align: 'center' });
    doc.setFontSize(22);
    doc.text(db.config.examType, pageWidth / 2, 110, { align: 'center' });
    doc.setFontSize(18);
    doc.text(`SESSION ${db.config.year}`, pageWidth / 2, 120, { align: 'center' });

    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.text(`Nombre de candidats : ${db.students.length}`, 30, 145);
    doc.text(`Nombre de salles : ${db.rooms.filter(r => db.distribution[r.nom]?.length > 0).length}`, 30, 155);
    doc.text(`Date : ${new Date().toLocaleDateString('fr-FR')}`, 30, 165);

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("CONSIGNES GÉNÉRALES :", 30, 185);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const splitText = doc.splitTextToSize(db.config.txtPochetteOrga || "Aucune consigne spécifique.", pageWidth - 60);
    doc.text(splitText, 30, 195);

    // Signature
    doc.setFontSize(11);
    doc.text(`Fait à ${db.config.city || "Djerba"}`, pageWidth - 30, pageHeight - 45, { align: 'right' });
    
    const sigY = pageHeight - 40;
    if (db.config.signatureImage) {
        try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 55, sigY, 35, 18); } catch(e){}
    }
    
    doc.setFont("helvetica", "bold");
    doc.text(db.config.director.name, pageWidth - 30, sigY + 24, { align: 'right' });
    doc.setFont("helvetica", "normal");
    doc.text(db.config.director.civ, pageWidth - 30, sigY + 29, { align: 'right' });

    doc.save(`Pochette_Orga_Globale_${db.config.year}.pdf`);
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
          <div className="flex items-center justify-between ml-1">
            <label className="block text-xs font-black text-slate-400 uppercase tracking-[0.2em]">
              Consignes & Mentions Légales
            </label>
            <div className="flex gap-2">
              <select 
                value={db.config.convocInfoFormat?.fontName || "helvetica"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocInfoFormat: { ...prev.config.convocInfoFormat, fontName: e.target.value } } }))}
                className="text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold outline-none shadow-sm"
              >
                <option value="helvetica">Sans-serif</option>
                <option value="times">Serif</option>
                <option value="courier">Monospace</option>
              </select>
              <input 
                type="number"
                value={db.config.convocInfoFormat?.fontSize || 10}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocInfoFormat: { ...prev.config.convocInfoFormat, fontSize: parseInt(e.target.value) } } }))}
                className="w-12 text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-center outline-none shadow-sm"
                min="6" max="30"
              />
              <input 
                type="color"
                value={db.config.convocInfoFormat?.fontColor || "#000000"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocInfoFormat: { ...prev.config.convocInfoFormat, fontColor: e.target.value } } }))}
                className="w-8 h-8 bg-transparent border-none rounded cursor-pointer overflow-hidden"
              />
              <select 
                value={db.config.convocInfoFormat?.align || "left"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocInfoFormat: { ...prev.config.convocInfoFormat, align: e.target.value as any } } }))}
                className="text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold outline-none shadow-sm"
              >
                <option value="left">Gauche</option>
                <option value="center">Centre</option>
                <option value="right">Droite</option>
                <option value="justify">Justifié</option>
              </select>
            </div>
          </div>
          
          <div className="relative group">
            <textarea 
              value={currentConvocInfo}
              onChange={(e) => handleInfoChange(e.target.value)}
              className="w-full h-96 p-6 bg-slate-50 border-none rounded-[2rem] font-sans text-sm leading-relaxed text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all shadow-inner placeholder:text-slate-300"
              style={{
                fontFamily: (db.config.convocInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocInfoFormat?.fontSize || 14}px`,
                color: db.config.convocInfoFormat?.fontColor || '#475569',
                textAlign: (db.config.convocInfoFormat?.align || 'left') as any
              }}
              placeholder="Saisissez ici les consignes officielles..."
            />
            <div className="absolute top-4 right-4 text-[10px] font-bold text-slate-300 group-focus-within:text-indigo-400 transition-colors uppercase tracking-widest">
              Mode Édition Enrichie
            </div>
          </div>
        </div>
        
        <div className="flex flex-wrap items-center justify-center gap-2 mb-8 bg-slate-50 p-2 rounded-2xl border border-slate-100 max-w-2xl mx-auto">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2 px-3">Groupe :</span>
            {[
                { id: 'all', label: 'Tous' },
                { id: '3', label: '3ème (DNB)' },
                { id: '1', label: '1ère (EAF)' },
                { id: 't', label: 'Term (BAC)' }
            ].map(l => (
                <button
                    key={l.id}
                    onClick={() => setLevelFilter(l.id as any)}
                    className={cn(
                        "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                        levelFilter === l.id ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-600"
                    )}
                >
                    {l.label}
                </button>
            ))}
        </div>

        {levelFilter === 't' && (
            <div className="mb-10 p-8 bg-amber-50/50 rounded-[2.5rem] border border-amber-100/50 animate-in zoom-in-95 duration-500">
                <div className="flex items-center gap-3 mb-6">
                    <AlertTriangle className="text-amber-600" size={20} />
                    <h4 className="text-sm font-black text-amber-900 uppercase tracking-widest">Paramétrage des Spécialités (Terminales)</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {db.students.filter(s => getLevelRank(s.classe) === 30).sort((a,b) => (a.nom+a.prenom).localeCompare(b.nom+b.prenom)).map(s => (
                        <div key={s.id} className="bg-white p-4 rounded-2xl shadow-sm border border-amber-100">
                            <p className="font-bold text-slate-800 text-xs mb-3 truncate">{s.nom} {s.prenom} <span className="text-slate-400 font-normal italic">({s.classe})</span></p>
                            <div className="space-y-3">
                                {db.exams.filter(e => e.category === 'BAC' && e.name.toLowerCase().includes('spécialité')).map(e => (
                                    <div key={e.name} className="flex flex-col gap-1">
                                        <label className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{e.name} ({new Date(e.date).toLocaleDateString()})</label>
                                        <select 
                                            value={s.specialtyChoice?.[e.name] || ""}
                                            onChange={(ev) => updateDb(prev => ({
                                                ...prev,
                                                students: prev.students.map(std => std.id === s.id ? {
                                                    ...std,
                                                    specialtyChoice: { ...std.specialtyChoice, [e.name]: ev.target.value }
                                                } : std)
                                            }))}
                                            className="w-full bg-slate-50 border-none rounded-lg py-1.5 px-3 text-[10px] font-bold focus:ring-2 focus:ring-amber-500 outline-none appearance-none cursor-pointer"
                                        >
                                            <option value="">Choisir la matière...</option>
                                            {[s.specialty1, s.specialty2].filter(Boolean).map(spec => (
                                                <option key={spec} value={spec}>{spec}</option>
                                            ))}
                                        </select>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
                { id: 'convocs', label: 'Convocations', icon: Mail, color: 'indigo', action: generatePDF, desc: 'Individuelles par élève' },
                { id: 'pochettes', label: 'Pochettes Salles', icon: FileText, color: 'rose', action: generatePochettes, desc: 'Format A4 par salle' },
                { id: 'pochette_orga', label: 'Pochette Orga', icon: ClipboardCheck, color: 'sky', action: generateGlobalOrgaPochette, desc: 'Format A4 Global' },
                { id: 'pvs', label: 'PV Salles', icon: ClipboardCheck, color: 'emerald', action: generatePVs, desc: 'A3 Recto-Verso (Consignes)' },
                { id: 'oral_convocs', label: 'Convocations Orales', icon: Printer, color: 'indigo', action: generateOralConvocations, desc: 'Individuelles (DNB / EAF / BAC)' }
            ].map(doc => (
                <div key={doc.id} className="bg-slate-50 p-6 rounded-[2rem] border border-slate-100 flex flex-col items-center text-center group hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-300">
                    <div className={cn(
                        "p-4 rounded-full shadow-sm mb-6 transition-transform group-hover:scale-110 duration-300",
                        doc.color === 'indigo' && "bg-white text-indigo-500",
                        doc.color === 'rose' && "bg-white text-rose-500",
                        doc.color === 'sky' && "bg-white text-sky-500",
                        doc.color === 'emerald' && "bg-white text-emerald-500",
                        doc.color === 'amber' && "bg-white text-amber-500"
                    )}>
                        <doc.icon size={32} />
                    </div>
                    <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">{doc.label}</h4>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-8">{doc.desc}</p>
                    <button 
                        onClick={doc.action}
                        className={cn(
                            "w-full flex items-center justify-center gap-3 py-4 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] transition-all shadow-lg active:scale-95",
                            doc.color === 'indigo' && "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100",
                            doc.color === 'rose' && "bg-rose-600 hover:bg-rose-700 shadow-rose-100",
                            doc.color === 'sky' && "bg-sky-600 hover:bg-sky-700 shadow-sky-100",
                            doc.color === 'emerald' && "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-100",
                            doc.color === 'amber' && "bg-amber-600 hover:bg-amber-700 shadow-amber-100"
                        )}
                    >
                        <Printer size={16} />
                        Générer PDF
                    </button>
                </div>
            ))}
        </div>

        <div className="mt-10 p-6 bg-slate-50 rounded-3xl border border-slate-100 text-center">
            <div className="inline-flex items-center gap-3 text-amber-600 font-black text-[10px] uppercase tracking-widest bg-amber-50 px-6 py-3 rounded-2xl border border-amber-100/50">
               <AlertTriangle size={14} className="animate-pulse" />
               Impression Recto-Verso (Bords longs) recommandée pour les PV A3
            </div>
        </div>
      </div>
    </div>
  );
}
