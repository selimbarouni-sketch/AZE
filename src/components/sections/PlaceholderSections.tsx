import React from 'react';
import { DB, Student } from '../../types';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ClipboardList, BookOpen, Package, Printer, FileText, UserCheck, Calendar, Users, LayoutGrid } from 'lucide-react';
import { getComputedSlots, getLevelRank, toMin, cn } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SecretariatDailyRecap({ db }: SectionProps) {
  const generatePDF = () => {
      const doc = new jsPDF({ orientation: 'landscape' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // Group exams by date
      const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();

      dates.forEach((date, dIdx) => {
          if (dIdx > 0) doc.addPage();

          // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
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
          doc.text("RÉCAPITULATIF JOURNALIER DES SURVEILLANCES", pageWidth / 2, 45, { align: 'center' });
          doc.setFontSize(14);
          doc.text(new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase(), pageWidth / 2, 75, { align: 'center' });

          const dailyExamsIdx = db.exams.map((e, i) => e.date === date ? i : -1).filter(i => i !== -1);
          
          const monitoringTeachers = new Set<string>();
          const tableData: any[] = [];

          // 1. Collecting currently monitoring teachers for this day
          Object.entries(db.planning).forEach(([key, teacherName]) => {
              if (!teacherName) return;
              const [eIdx, roomNom, type, slotIdx] = key.split('_');
              const examIdx = parseInt(eIdx);
              if (dailyExamsIdx.includes(examIdx)) {
                  monitoringTeachers.add(teacherName);
                  const exam = db.exams[examIdx];
                  const slots = getComputedSlots(exam, (type === 'VOLANT' ? 'std' : type) as 'std' | 'tt');
                  const slot = slots.find(s => s.originalIdx === parseInt(slotIdx));
                  if (slot) {
                      tableData.push([
                          teacherName.toUpperCase(),
                          exam.name,
                          roomNom === 'VOLANT' ? 'COULOIRS (VOLANT)' : roomNom,
                          `${slot.start} - ${slot.end}`
                      ]);
                  }
              }
          });

          autoTable(doc, {
              startY: 85,
              head: [['Surveillant', 'Épreuve', 'Salle', 'Horaire']],
              body: tableData.sort((a,b) => a[0].localeCompare(b[0])),
              theme: 'grid',
              headStyles: { fillColor: [31, 41, 55] },
              styles: { fontSize: 9, cellPadding: 3 }
          });

          // 2. Listing Available Teachers (Not monitoring today)
          const availableTeachers = db.teachers
            .filter(t => !monitoringTeachers.has(`${t.nom} ${t.prenom}`))
            .map(t => [ `${t.nom.toUpperCase()} ${t.prenom}`, t.matiere.toUpperCase(), "DISPONIBLE" ]);

          if (availableTeachers.length > 0) {
              const currentY = (doc as any).lastAutoTable.finalY + 15;
              doc.setFontSize(14);
              doc.setFont("helvetica", "bold");
              doc.setTextColor(13, 148, 136); // Emerald
              doc.text("ENSEIGNANTS DISPONIBLES (SANS SURVEILLANCE CE JOUR)", 15, currentY);
              doc.setTextColor(0);

              autoTable(doc, {
                  startY: currentY + 5,
                  head: [['Nom et Prénom', 'Matière', 'Statut']],
                  body: availableTeachers.sort((a,b) => a[0].localeCompare(b[0])),
                  theme: 'striped',
                  headStyles: { fillColor: [13, 148, 136] },
                  styles: { fontSize: 8, cellPadding: 2 }
              });
          }

          doc.setFontSize(8);
          doc.setTextColor(150);
          doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 15, pageHeight - 10);

          // Name + Signature
          if (db.config.signatureImage) {
            try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 45, 40, 20); } catch(e){}
          }
          doc.setFontSize(10);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(0);
          doc.text(db.config.director.name, pageWidth - 40, pageHeight - 20, { align: 'center' });
          doc.setFont("helvetica", "normal");
          doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 15, { align: 'center' });
      });

      doc.save(`Recap_Journalier_Surveillants_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-teal-50 rounded-full text-teal-600">
          <Calendar size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Récapitulatif Surveillances</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Résumé des surveillants par jour et liste des enseignants disponibles en renfort.</p>
      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-teal-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-teal-700 transition-all shadow-lg shadow-teal-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Récapitulatif Quotidien
      </button>
    </div>
  );
}

export function SecretariatDailyRooms({ db }: SectionProps) {
    const generatePDF = () => {
        const doc = new jsPDF({ orientation: 'landscape' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
  
        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
  
        dates.forEach((date, dIdx) => {
            if (dIdx > 0) doc.addPage();
  
            // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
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
            doc.text("RÉCAPITULATIF JOURNALIER DES SALLES", pageWidth / 2, 45, { align: 'center' });
            doc.setFontSize(14);
            doc.text(new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase(), pageWidth / 2, 75, { align: 'center' });
  
            const dailyExams = db.exams.filter(e => e.date === date);
            const tableData: any[] = [];

            // For each room, what's happening today
            db.rooms.filter(r => !r.isSpecial).forEach(room => {
                dailyExams.forEach(exam => {
                    const roomName = room.nom;
                    const studentsCount = (db.distribution[roomName] || []).filter(s => {
                        const studentLevel = getLevelRank(s.classe);
                        const examCategory = exam.category;
                        if (studentLevel === 10 && examCategory !== 'DNB') return false;
                        if (studentLevel === 20 && examCategory !== 'EAF') return false;
                        if (studentLevel === 30 && examCategory !== 'BAC') return false;
                        return true;
                    }).length;

                if (studentsCount > 0 || (exam.forcedRoom && exam.forcedRoom === roomName)) {
                        const type = room.isTT ? 'tt' : 'std';
                        const slots = getComputedSlots(exam, type);
                        const actualCount = exam.forcedRoom === roomName 
                            ? db.students.filter(s => {
                                const rank = getLevelRank(s.classe);
                                return (exam.category === 'DNB' && rank === 10) || (exam.category === 'EAF' && rank === 20) || (exam.category === 'BAC' && rank === 30);
                              }).length
                            : studentsCount;

                        // Specialty details
                        const roomStudents = (db.distribution[roomName] || []);
                        const specialtiesCount: Record<string, number> = {};
                        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
                        const dayIdx = dates.indexOf(exam.date);

                        roomStudents.forEach(s => {
                            if (getLevelRank(s.classe) === 30) {
                                const spec = (s.specialtyChoice?.[exam.name] || 
                                               Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1] || 
                                               exam.specialty ||
                                               (dayIdx === 0 ? s.specialty1 : (dayIdx === 1 ? s.specialty2 : s.specialty)) ||
                                               "-").toUpperCase();
                                specialtiesCount[spec] = (specialtiesCount[spec] || 0) + 1;
                            }
                        });
                        const specsStr = Object.entries(specialtiesCount).map(([name, count]) => `${name} (${count})`).join(', ');

                        tableData.push([
                            roomName,
                            exam.name,
                            `${slots[0].start} - ${slots[slots.length-1].end}`,
                            actualCount,
                            room.isTT ? "OUI" : "NON",
                            specsStr || "-"
                        ]);
                    }
                });
            });
  
            autoTable(doc, {
                startY: 85,
                head: [['Salle', 'Épreuve', 'Horaire', 'Effectif', 'Tiers-Temps', 'Détail Spécialités']],
                body: tableData.sort((a,b) => a[0].localeCompare(b[0])),
                theme: 'grid',
                headStyles: { fillColor: [51, 65, 85] },
                styles: { fontSize: 8, cellPadding: 3 },
                columnStyles: {
                    3: { halign: 'center', fontStyle: 'bold' },
                    4: { halign: 'center' }
                }
            });

            doc.setFontSize(8);
            doc.setTextColor(150);
            doc.text(`Généré le ${new Date().toLocaleDateString('fr-FR')} - Page ${doc.getNumberOfPages()}`, 15, pageHeight - 10);
  
            if (db.config.signatureImage) {
              try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 45, 40, 20); } catch(e){}
            }
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(0);
            doc.text(db.config.director.name, pageWidth - 40, pageHeight - 20, { align: 'center' });
            doc.setFont("helvetica", "normal");
            doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 15, { align: 'center' });
        });
  
        doc.save(`Recap_Journalier_Salles_${db.config.examType}.pdf`);
    };
  
    return (
      <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
        <div className="flex justify-center mb-6">
          <div className="p-4 bg-sky-50 rounded-full text-sky-600">
            <Users size={40} />
          </div>
        </div>
        <h3 className="text-xl font-bold text-slate-800 tracking-tight">Récapitulatif Salles</h3>
        <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Résumé des occupations des salles par jour et par épreuve.</p>
        <button 
          onClick={generatePDF}
          className="flex items-center justify-center gap-3 py-4 px-10 bg-sky-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-sky-700 transition-all shadow-lg shadow-sky-100 active:scale-95 mx-auto"
        >
          <Printer size={16} />
          Générer Récapitulatif Salles
        </button>
      </div>
    );
  }

export function SecretariatSeatingPlans({ db }: SectionProps) {
    const getHash = (str: string) => {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash) + str.charCodeAt(i);
            hash |= 0;
        }
        return hash;
    };

    const generatePDF = () => {
        const doc = new jsPDF({ orientation: 'portrait' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
  
        db.exams.forEach((exam, eIdx) => {
            const examRooms = Object.keys(db.distribution);
            
            examRooms.forEach((roomName) => {
                const rawStudents = (db.distribution[roomName] || []).filter(s => {
                    const studentLevel = getLevelRank(s.classe);
                    const examCategory = exam.category;
                    if (studentLevel === 10 && examCategory !== 'DNB') return false;
                    if (studentLevel === 20 && examCategory !== 'EAF') return false;
                    if (studentLevel === 30 && examCategory !== 'BAC') return false;
                    
                    if (studentLevel === 30 && exam.specialty) {
                        const s1 = (s.specialty1 || "").toUpperCase().trim();
                        const s2 = (s.specialty2 || "").toUpperCase().trim();
                        const exSpec = exam.specialty.toUpperCase().trim();
                        if (exSpec && exSpec !== s1 && exSpec !== s2) return false;
                    }
                    return true;
                });

                if (rawStudents.length === 0) return;

                // VARIABILITÉ : Mélange déterministe par séance
                const seed = exam.name + exam.date + roomName;
                const students = [...rawStudents].sort((a, b) => getHash(a.id + seed) - getHash(b.id + seed));

                doc.addPage();

                // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
                if (db.config.logo) {
                    const logoWidth = 100;
                    const logoHeight = 15;
                    try { 
                        doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); 
                    } catch(e){
                        try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e2){}
                    }
                }

                doc.setFontSize(24);
                doc.setFont("helvetica", "bold");
                doc.text("PLAN DE SALLE", pageWidth / 2, 45, { align: 'center' });
                
                doc.setFontSize(14);
                doc.text(`${db.config.schoolName} - ${db.config.examType}`, pageWidth / 2, 55, { align: 'center' });
                doc.text(`${exam.name} - ${new Date(exam.date).toLocaleDateString('fr-FR')}`, pageWidth / 2, 63, { align: 'center' });
                
                const roomObj = db.rooms.find(r => r.nom === roomName);
                const cols = roomObj?.layoutCols || 3;
                doc.text(`SALLE : ${roomName.toUpperCase()} (${cols} RANGÉES)`, pageWidth / 2, 71, { align: 'center' });

                // Grid Visualization (Seating)
                const rowsCount = Math.ceil(students.length / cols);
                const startY = 80;
                const availableHeight = pageHeight - startY - 50; 
                const cellWidth = (pageWidth - 40) / cols;
                const cellHeight = Math.min(30, availableHeight / rowsCount);

                students.forEach((student, sIdx) => {
                    const col = sIdx % cols;
                    const row = Math.floor(sIdx / cols);
                    const x = 20 + (col * cellWidth);
                    const y = startY + (row * cellHeight);

                    doc.setDrawColor(31, 41, 55);
                    doc.setLineWidth(0.4);
                    doc.rect(x + 3, y + 3, cellWidth - 6, cellHeight - 6);
                    
                    // Adaptation de la taille de police si les cases sont petites
                    const fontSize = Math.min(10, cellHeight / 2.5);
                    doc.setFontSize(fontSize);
                    doc.setFont("helvetica", "bold");
                    doc.text(student.nom.toUpperCase(), x + cellWidth/2, y + (cellHeight/2) - (fontSize/4), { align: 'center' });
                    
                    doc.setFontSize(fontSize - 2);
                    doc.setFont("helvetica", "normal");
                    let subText = `${student.prenom} (${student.classe})`;
                    if (getLevelRank(student.classe) === 30 && student.specialtyChoice && student.specialtyChoice[exam.name]) {
                        subText += ` - ${student.specialtyChoice[exam.name]}`;
                    }
                    doc.text(subText, x + cellWidth/2, y + (cellHeight/2) + (fontSize/1.5), { align: 'center' });
                });

                // Signature
                if (db.config.signatureImage) {
                    try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 45, 40, 20); } catch(e){}
                }
                doc.setFontSize(10);
                doc.setFont("helvetica", "bold");
                doc.text(db.config.director.name, pageWidth - 40, pageHeight - 20, { align: 'center' });
                doc.setFont("helvetica", "normal");
                doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 15, { align: 'center' });
            });
        });

        doc.deletePage(1);
        doc.save(`Plans_de_salle_3_Rangees_${db.config.examType}.pdf`);
    };

    const generateLabels = () => {
        // Format A4 Portrait pour regrouper tous les candidats d'une salle sur la même page
        const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();

        db.exams.forEach((exam) => {
            const examRooms = Object.keys(db.distribution);
            
            examRooms.forEach((roomName) => {
                const students = (db.distribution[roomName] || []).filter(s => {
                    const studentLevel = getLevelRank(s.classe);
                    if (studentLevel === 10 && exam.category !== 'DNB') return false;
                    if (studentLevel === 20 && exam.category !== 'EAF') return false;
                    if (studentLevel === 30 && exam.category !== 'BAC') return false;
                    return true;
                });

                if (students.length === 0) return;

                // Tri par le mélange du plan de salle pour la cohérence physique
                const seed = exam.name + exam.date + roomName;
                const placedStudents = [...students].sort((a, b) => getHash(a.id + seed) - getHash(b.id + seed));

                doc.addPage();

                // Titre discret en haut de page pour le secrétariat
                doc.setFontSize(9);
                doc.setFont("helvetica", "bold");
                doc.setTextColor(120);
                doc.text(`PLANCHE D'ÉTIQUETTES - SALLE : ${roomName.toUpperCase()} - ${exam.name.toUpperCase()}`, pageWidth / 2, 10, { align: 'center' });
                doc.setTextColor(0);

                const roomObj = db.rooms.find(r => r.nom === roomName);
                const cols = roomObj?.layoutCols || 3;
                const margin = 10;
                const topOffset = 15;
                const labelWidth = (pageWidth - (2 * margin)) / cols;
                
                const totalStudents = placedStudents.length;
                const rows = Math.ceil(totalStudents / cols);
                const availableHeight = pageHeight - topOffset - margin;
                
                // La hauteur s'adapte pour que tout tienne sur la page
                const labelHeight = Math.min(availableHeight / rows, 40);

                placedStudents.forEach((student, i) => {
                    const col = i % cols;
                    const row = Math.floor(i / cols);
                    const x = margin + (col * labelWidth);
                    const y = topOffset + (row * labelHeight);

                    // Cadre de découpe léger
                    doc.setDrawColor(200);
                    doc.setLineWidth(0.1);
                    doc.rect(x, y, labelWidth, labelHeight);

                    // Contenu : Uniquement Nom et Classe (visibilité maximale)
                    const fontSize = Math.min(14, labelHeight / 3);
                    doc.setFontSize(fontSize);
                    doc.setFont("helvetica", "bold");

                    const fullName = `${student.nom.toUpperCase()} ${student.prenom}`;
                    const splitName = doc.splitTextToSize(fullName, labelWidth - 4);
                    
                    // Calcul de la position verticale pour le nom (centrage dynamique selon le nombre de lignes)
                    const nameHeight = splitName.length * (fontSize * 0.4); 
                    const nameY = y + (labelHeight / 2) - (fontSize / 4) - (splitName.length > 1 ? (fontSize / 4) : 0);

                    doc.text(splitName, x + labelWidth / 2, nameY, { align: 'center' });
                    
                    doc.setFontSize(fontSize - 3);
                    doc.setFont("helvetica", "normal");
                    const classeY = nameY + (splitName.length * (fontSize * 0.4)) + 2;
                    doc.text(student.classe, x + labelWidth / 2, classeY, { align: 'center' });
                });
            });
        });

        doc.deletePage(1);
        doc.save(`Etiquettes_Par_Salle_${db.config.examType}.pdf`);
    };

    return (
        <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex justify-center mb-6">
            <div className="p-4 bg-orange-50 rounded-full text-orange-600">
              <LayoutGrid size={40} />
            </div>
          </div>
          <h3 className="text-xl font-bold text-slate-800 tracking-tight">Plans & Étiquettes</h3>
          <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Disposition variable par salle selon le nombre de rangées configuré et étiquettes de table.</p>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button 
                onClick={generatePDF}
                className="flex items-center justify-center gap-3 py-4 px-10 bg-orange-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-orange-700 transition-all shadow-lg shadow-orange-100 active:scale-95"
            >
                <Printer size={16} />
                Plans de Salle
            </button>
            <button 
                onClick={generateLabels}
                className="flex items-center justify-center gap-3 py-4 px-10 bg-slate-800 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg shadow-slate-100 active:scale-95"
            >
                <Printer size={16} />
                Étiquettes Tables
            </button>
          </div>
        </div>
      );
}

export function StudentConvocations({ db }: SectionProps) {
  const [levelFilter, setLevelFilter] = React.useState<'all' | '3' | '1' | 't'>('all');

  const generatePDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const students = db.students.filter(s => {
        const rank = getLevelRank(s.classe);
        if (levelFilter === '3') return rank === 10;
        if (levelFilter === '1') return rank === 20;
        if (levelFilter === 't') return rank === 30;
        return true;
    }).sort((a,b) => a.nom.localeCompare(b.nom));

    if (students.length === 0) {
        alert("Aucun élève trouvé pour ce filtre.");
        return;
    }

    students.forEach((student, sIdx) => {
        if (sIdx > 0) doc.addPage();

        // Border
        doc.setDrawColor(200);
        doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

        // LOGO CENTRÉ ET CLAIR (Taille réelle optimisée)
        if (db.config.logo) {
            const logoWidth = 60;
            const logoHeight = 45;
            try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 10, logoWidth, logoHeight); } catch(e){}
        }

        doc.setFontSize(22);
        doc.setFont("helvetica", "bold");
        doc.text("CONVOCATION AUX ÉPREUVES", pageWidth / 2, 65, { align: 'center' });
        doc.setFontSize(14);
        doc.text(`${db.config.schoolName} - Session ${db.config.year}`, pageWidth / 2, 75, { align: 'center' });

        // Student Info
        doc.setDrawColor(51, 65, 85);
        doc.setLineWidth(0.5);
        doc.line(20, 85, pageWidth - 20, 85);

        doc.setFontSize(16);
        doc.text(`${student.nom.toUpperCase()} ${student.prenom}`, 20, 100);
        doc.setFontSize(12);
        doc.setFont("helvetica", "normal");
        doc.text(`Classe : ${student.classe}`, 20, 108);
        if (student.tt) {
            doc.setTextColor(147, 51, 234);
            doc.setFont("helvetica", "bold");
            doc.text("BÉNÉFICIE DU TIERS-TEMPS", 20, 116);
            doc.setTextColor(0);
        }

        // Exam Table
        const examRows: any[] = [];
        db.exams.forEach(exam => {
            // Find room
            const roomName = Object.entries(db.distribution).find(([_, list]) => list.some(s => s.id === student.id))?.[0];
            const room = db.rooms.find(r => r.nom === roomName);
            if (room) {
                const type = student.tt ? 'tt' : 'std';
                const slots = getComputedSlots(exam, type);
                examRows.push([
                    new Date(exam.date).toLocaleDateString('fr-FR'),
                    `${slots[0].start} - ${slots[slots.length-1].end}`,
                    exam.name,
                    roomName || 'Non assigné'
                ]);
            }
        });

        autoTable(doc, {
            startY: 125,
            head: [['Date', 'Horaire', 'Épreuve', 'Salle']],
            body: examRows,
            theme: 'grid',
            headStyles: { fillColor: [31, 41, 55] },
            styles: { fontSize: 10 }
        });

        // Instructions
        const instructionsY = (doc as any).lastAutoTable.finalY + 15;
        doc.setFontSize(12);
        doc.setFont("helvetica", "bold");
        doc.text("CONSIGNES IMPORTANTES :", 20, instructionsY);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        const instructions = (db.config.txtConvocInfo || "Présentez-vous 15 minutes avant le début des épreuves muni d'une pièce d'identité.").split('\n');
        let iY = instructionsY + 8;
        instructions.forEach(line => {
            const split = doc.splitTextToSize(line, pageWidth - 40);
            doc.text(split, 20, iY);
            iY += (split.length * 5);
        });

        // Signature
        if (db.config.signatureImage) {
            try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 45, 40, 20); } catch(e){}
        }
        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(0);
        doc.text(db.config.director.name, pageWidth - 40, pageHeight - 20, { align: 'center' });
        doc.setFont("helvetica", "normal");
        doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 15, { align: 'center' });
    });

    const levelName = levelFilter === '3' ? 'DNB' : levelFilter === '1' ? 'EAF' : levelFilter === 't' ? 'BAC' : 'TOUS';
    doc.save(`Convocations_${levelName}_${db.config.year}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-indigo-50 rounded-full text-indigo-600">
          <FileText size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Convocations Élèves</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-6">Impression des convocations individuelles par niveau d'examen.</p>
      
      <div className="flex justify-center gap-2 mb-8">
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
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border",
                    levelFilter === l.id ? "bg-indigo-600 text-white border-indigo-600 shadow-md" : "bg-slate-50 text-slate-400 border-slate-100 hover:bg-slate-100"
                )}
            >
                {l.label}
            </button>
        ))}
      </div>

      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Imprimer Convocations
      </button>
    </div>
  );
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
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // PAGE 1: TITLE & LOGISTICS
    doc.setLineWidth(1.5);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
    if (db.config.logo && db.config.logo.startsWith('data:image')) {
        const logoWidth = 80;
        const logoHeight = 12;
        try { 
            doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); 
        } catch(e){
            try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); } catch(e2){}
        }
    }

    doc.setFontSize(28);
    doc.setFont("helvetica", "bold");
    doc.text("POCHETTE D'ORGANISATION", pageWidth / 2, 45, { align: 'center' });
    doc.setFontSize(18);
    doc.text(db.config.schoolName, pageWidth / 2, 80, { align: 'center' });
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 90, { align: 'center' });

    const body = [
        ["Effectif Total Élèves", db.students.length.toString()],
        ["Nombre de Salles", db.rooms.length.toString()],
        ["Équipe Enseignante", db.teachers.length.toString()],
        ["Ratio Surveillants / Salle", db.config.nbSurv.toString()],
        ["Date de génération", new Date().toLocaleDateString('fr-FR')]
    ];

    autoTable(doc, {
        startY: 105,
        head: [['Indicateur de pilotage', 'Valeur session']],
        body: body,
        theme: 'striped',
        headStyles: { fillColor: [31, 41, 55], fontSize: 11 },
        styles: { fontSize: 10, cellPadding: 6 },
        margin: { left: 15, right: 15 }
    });

    // PAGE 2: RÉCAP PAR SALLE
    doc.addPage();
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("RÉCAPITULATIF DES EFFECTIFS PAR SALLE", pageWidth / 2, 30, { align: 'center' });

    const roomData = db.rooms.filter(r => !r.isSpecial).map(r => {
        const students = (db.distribution[r.nom] || []);
        const ttCount = students.filter(s => s.tt).length;
        const stdCount = students.length - ttCount;
        return [r.nom, r.capacite, stdCount, ttCount, students.length];
    });

    autoTable(doc, {
        startY: 45,
        head: [['Salle', 'Capacité', 'Standard', 'Tiers-Temps', 'Total']],
        body: roomData.sort((a,b) => a[0].toString().localeCompare(b[0].toString())),
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85] },
        styles: { fontSize: 10, halign: 'center' },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } }
    });

    // PAGE 3: CONSIGNES
    doc.addPage();
    doc.setLineWidth(1);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("CONSIGNES D'ORGANISATION GÉNÉRALE", pageWidth / 2, 30, { align: 'center' });
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    const lines = (db.config.txtPochetteOrga || "Aucune consigne spécifique.").split('\n');
    let currentY = 45;
    lines.forEach(line => {
        const splitLine = doc.splitTextToSize(line, pageWidth - 40);
        doc.text(splitLine, 20, currentY);
        currentY += (splitLine.length * 6) + 2;
    });

    // Signature
    const sigY = pageHeight - 50;
    if (db.config.signatureImage) {
      try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, sigY + 5, 35, 18); } catch(e){}
    }
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text(db.config.director.name, pageWidth - 42.5, sigY + 28, { align: 'center' });
    doc.setFont("helvetica", "normal");
    doc.text(db.config.director.civ, pageWidth - 42.5, sigY + 33, { align: 'center' });

    doc.save(`Organisation_Generale_${db.config.examType}.pdf`);
  };

  const generateFullOrgaPDF = () => {
    const doc = new jsPDF({ orientation: 'portrait', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // PAGE 1: TITLE & LOGISTICS
    doc.setLineWidth(1.5);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
    if (db.config.logo && db.config.logo.startsWith('data:image')) {
        const logoWidth = 90;
        const logoHeight = 14;
        try { 
            doc.addImage(db.config.logo, 'JPEG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); 
        } catch(e){
            try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoWidth) / 2, 15, logoWidth, logoHeight); } catch(e2){}
        }
    }

    doc.setFontSize(28);
    doc.setFont("helvetica", "bold");
    doc.text("POCHETTE D'ORGANISATION GÉNERALE", pageWidth / 2, 50, { align: 'center' });
    doc.setFontSize(18);
    doc.text(db.config.schoolName, pageWidth / 2, 85, { align: 'center' });
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 95, { align: 'center' });

    const pilotData = [
        ["Effectif Total Élèves", db.students.length.toString()],
        ["Nombre de Salles", db.rooms.length.toString()],
        ["Équipe Enseignante", db.teachers.length.toString()],
        ["Ratio Surveillants / Salle", db.config.nbSurv.toString()],
        ["Date de génération", new Date().toLocaleDateString('fr-FR')]
    ];

    autoTable(doc, {
        startY: 110,
        head: [['Indicateur de pilotage', 'Valeur session']],
        body: pilotData,
        theme: 'striped',
        headStyles: { fillColor: [31, 41, 55], fontSize: 11 },
        styles: { fontSize: 10, cellPadding: 6 },
        margin: { left: 20, right: 20 }
    });

    // PAGE 2: RECAP ELEVES / SALLES
    doc.addPage();
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.text("RÉCAPITULATIF ÉLÈVES PAR SALLE", pageWidth / 2, 30, { align: 'center' });
    
    const roomRecap = Object.entries(db.distribution)
        .sort((a,b) => a[0].localeCompare(b[0]))
        .map(([roomName, students]) => {
            const levelCounts: Record<string, number> = {};
            const specCounts: Record<string, number> = {};
            
            students.forEach(s => {
                levelCounts[s.classe] = (levelCounts[s.classe] || 0) + 1;
                const spec = (s.specialty || s.mef || "T.C.").toUpperCase();
                specCounts[spec] = (specCounts[spec] || 0) + 1;
            });

            const levelStr = Object.entries(levelCounts).map(([c, n]) => `${c}:${n}`).join(' | ');
            const specStr = Object.entries(specCounts).map(([s, n]) => `${s}:${n}`).join(' | ');

            return [
                roomName,
                students.length,
                levelStr,
                specStr.length > 80 ? specStr.substring(0, 77) + '...' : specStr,
                db.rooms.find(r => r.nom === roomName)?.isTT ? 'OUI' : 'NON'
            ];
        });

    autoTable(doc, {
        startY: 50,
        head: [['Salle', 'Total', 'Effectif / Classe', 'Détail Spécialités / MEP', 'T.T.']],
        body: roomRecap,
        theme: 'grid',
        headStyles: { fillColor: [41, 128, 185], fontSize: 9 },
        styles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
            2: { cellWidth: 40 },
            3: { cellWidth: 70 }
        },
        margin: { left: 15, right: 15 }
    });

    // PAGE 3: RECAP PROFS / HEURES / SALLES
    doc.addPage();
    doc.setFontSize(22);
    doc.text("RÉCAPITULATIF SURVEILLANCES", pageWidth / 2, 30, { align: 'center' });

    const teacherPlanning: Record<string, { mins: number, rooms: Set<string> }> = {};
    db.teachers.forEach(t => teacherPlanning[`${t.nom} ${t.prenom}`] = { mins: 0, rooms: new Set() });

    Object.entries(db.planning).forEach(([key, name]) => {
        if (!name || !teacherPlanning[name]) return;
        const [eIdx, rNom, type, sIdx] = key.split('_');
        const exam = db.exams[parseInt(eIdx)];
        if (!exam) return;
        const slots = getComputedSlots(exam, (type === 'VOLANT' ? 'std' : type) as 'std' | 'tt');
        const slot = slots.find(s => s.originalIdx === parseInt(sIdx));
        if (slot) {
            teacherPlanning[name].mins += (toMin(slot.end) - toMin(slot.start));
            teacherPlanning[name].rooms.add(rNom === "VOLANT" ? "Couloirs (Volant)" : rNom);
        }
    });

    const teacherData = Object.entries(teacherPlanning)
        .filter(([_, stats]) => stats.mins > 0)
        .sort((a,b) => a[0].localeCompare(b[0]))
        .map(([name, stats]) => [
            name.toUpperCase(),
            `${Math.floor(stats.mins / 60)}h${(stats.mins % 60).toString().padStart(2, '0')}`,
            Array.from(stats.rooms).join(', ')
        ]);

    autoTable(doc, {
        startY: 50,
        head: [['Nom du Professeur', 'Temps Total', 'Salles Assignées']],
        body: teacherData,
        theme: 'grid',
        headStyles: { fillColor: [13, 148, 136] },
        styles: { fontSize: 11, cellPadding: 5 },
        margin: { left: 20, right: 20 }
    });

    // PAGE 4: CONSIGNES
    doc.addPage();
    doc.setFontSize(22);
    doc.text("CONSIGNES D'ORGANISATION GÉNERALE", pageWidth / 2, 30, { align: 'center' });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(14);
    const lines = (db.config.txtPochetteOrga || "Aucune consigne spécifique.").split('\n');
    let currentY = 50;
    lines.forEach(line => {
        const splitLine = doc.splitTextToSize(line, pageWidth - 80);
        doc.text(splitLine, 40, currentY);
        currentY += (splitLine.length * 8) + 4;
    });

    // Validation Page
    doc.addPage();
    doc.setFontSize(22);
    doc.text("VALIDATION ET SIGNATURES", pageWidth / 2, 30, { align: 'center' });
    doc.setFontSize(14);
    doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, 40, 60);

    if (db.config.signatureImage) {
        try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 100, 100, 60, 30); } catch(e){}
    }
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text(db.config.director.name, pageWidth - 70, 140, { align: 'center' });
    doc.setFont("helvetica", "normal");
    doc.text(db.config.director.civ, pageWidth - 70, 150, { align: 'center' });

    doc.save(`Organisation_Generale_A4_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-indigo-50 rounded-full text-indigo-600">
          <ClipboardList size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes d'Organisation (A4)</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Génération du document de pilotage général au format A4.</p>
      <button 
        onClick={generateFullOrgaPDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Document A4
      </button>
    </div>
  ); 
}

export function SecretariatMatieres({ db }: SectionProps) { 
  const generatePDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const allStudents = db.students;

    db.exams.forEach((exam, eIdx) => {
        // If there's a forced room, we generate one big pochette for it
        const finalRooms = exam.forcedRoom ? [exam.forcedRoom] : Object.keys(db.distribution);

        finalRooms.forEach((roomName) => {
            let examStudents: Student[] = [];
            
            if (exam.forcedRoom) {
                // If forced room, take all students of the level
                const targetLevel = exam.category === 'DNB' ? 10 : exam.category === 'EAF' ? 20 : exam.category === 'BAC' ? 30 : -1;
                examStudents = allStudents.filter(s => getLevelRank(s.classe) === targetLevel);
            } else {
                // Otherwise take students from this room matching the level/specialty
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

            const room = db.rooms.find(r => r.nom === roomName) || { nom: roomName, isTT: false, nbSurv: db.config.nbSurv, capacite: 0 };
            const examFullName = `${exam.category ? `[${exam.category}] ` : ""}${exam.name}`;

            // SIDE 1: [PV | COVER]
            doc.addPage();
            doc.setDrawColor(220);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);

            // LOGO ITERATION (Format 604x91 respecté)
            if (db.config.logo) {
                const logoW = 100;
                const logoH = 15;
                try { 
                    doc.addImage(db.config.logo, 'PNG', pageWidth/4 - logoW/2, 10, logoW, logoH); 
                    doc.addImage(db.config.logo, 'PNG', pageWidth*0.75 - logoW/2, 10, logoW, logoH);
                } catch(e){}
            }

            // LEFT HALF: PV
            const leftX = 15;
            doc.setFontSize(22);
            doc.setFont("helvetica", "bold");
            doc.text("PROCÈS-VERBAL DE SALLE", pageWidth / 4, 60, { align: 'center' });
            doc.setFontSize(10);
            doc.text(`${db.config.examType} - ${examFullName}`, leftX, 70);
            doc.text(`Salle: ${room.nom} | Date: ${new Date(exam.date).toLocaleDateString('fr-FR')}`, leftX, 76);

            autoTable(doc, {
                startY: 85,
                head: [['#', 'Nom & Prénom', 'Classe', 'Spécialité', 'T.T.', 'Émargement']],
                body: examStudents.sort((a, b) => {
                    const rankA = getLevelRank(a.classe);
                    const rankB = getLevelRank(b.classe);
                    if (rankA !== rankB) return rankA - rankB;
                    return a.nom.localeCompare(b.nom);
                }).map((s, i) => {
                    const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();
                    const dayIdx = dates.indexOf(exam.date);
                    
                    let specStr = (s.specialty || s.mef || "-").toUpperCase();
                    if (getLevelRank(s.classe) === 30) {
                        const choice = s.specialtyChoice?.[exam.name] || 
                                       Object.entries(s.specialtyChoice || {}).find(([k]) => k.toLowerCase() === exam.name.toLowerCase())?.[1];
                        if (choice) {
                            specStr = choice.toUpperCase();
                        } else if (exam.specialty) {
                            specStr = exam.specialty.toUpperCase();
                        } else {
                            specStr = (dayIdx === 0 ? (s.specialty1 || "") : (dayIdx === 1 ? (s.specialty2 || "") : (s.specialty || ""))).toUpperCase() || "-";
                        }
                    }
                    return [
                        i+1, 
                        `${s.nom.toUpperCase()} ${s.prenom}`, 
                        getLevelRank(s.classe) === 30 ? "Term" : s.classe,
                        specStr,
                        (s.tt || s.tiersTemps) ? 'OUI' : 'NON', 
                        ''
                    ];
                }),
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55], fontSize: 8 },
                styles: { 
                    fontSize: examStudents.length > 35 ? 6 : (examStudents.length > 25 ? 7 : 8), 
                    cellPadding: examStudents.length > 25 ? 0.8 : 1.5
                },
                columnStyles: {
                    0: { cellWidth: 8 },
                    2: { cellWidth: 12 },
                    3: { cellWidth: 40 }, // Specialty description
                    4: { cellWidth: 10 },
                    5: { cellWidth: 30 } // Signature
                },
                margin: { left: leftX },
                tableWidth: (pageWidth / 2) - 30
            });

            const incidentsY = (doc as any).lastAutoTable.finalY + 8;
            const incidentRows = examStudents.length > 35 ? 1 : (examStudents.length > 25 ? 2 : 4);
            autoTable(doc, {
                startY: incidentsY,
                head: [['RELEVÉ DES INCIDENTS / ABSENCES']],
                body: Array.from({ length: incidentRows }).map(() => ['', '']),
                theme: 'grid',
                styles: { fontSize: 7 },
                headStyles: { fillColor: [13, 148, 136] },
                margin: { left: leftX },
                tableWidth: (pageWidth / 2) - 30
            });

            const signaturesY = (doc as any).lastAutoTable.finalY + 10;
            doc.setFontSize(8);
            doc.setFont("helvetica", "bold");
            doc.text("SIGNATURE(S) DES SURVEILLANT(S) :", leftX, signaturesY);
            doc.setFont("helvetica", "normal");
            doc.rect(leftX, signaturesY + 4, (pageWidth / 4) - 20, 15);

            // VISA DU CHEF - User requested Chef Signature on A3 Pouches
            const visaX = leftX + (pageWidth / 4);
            doc.setFont("helvetica", "bold");
            doc.text(`VISA DE/DU ${db.config.director.civ.toUpperCase()} :`, visaX, signaturesY);
            if (db.config.signatureImage) {
                try { doc.addImage(db.config.signatureImage, 'PNG', visaX, signaturesY + 2, 35, 18); } catch(e){}
            }
            doc.setFontSize(10);
            doc.text(db.config.director.name, visaX + 17.5, signaturesY + 22, { align: 'center' });

            // RIGHT HALF: COVER / ROOM INFO
            const rightX = pageWidth / 2 + 15;
            doc.setFontSize(28);
            doc.setFont("helvetica", "bold");
            doc.text(`${db.config.examType} ${db.config.year}`, pageWidth * 0.75, 60, { align: 'center' });
            
            doc.setFontSize(16);
            doc.text("POCHETTE D'ORGANISATION (COPIES)", pageWidth * 0.75, 73, { align: 'center' });

            doc.setDrawColor(0);
            doc.setLineWidth(1);
            doc.rect(rightX, 85, (pageWidth / 2) - 30, 42);
            doc.setFontSize(14);
            doc.text(`ÉPREUVE : ${examFullName.toUpperCase()}`, rightX + 10, 99);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, rightX + 10, 109);
            doc.setFontSize(18);
            doc.text(`SALLE : ${room.nom}`, rightX + 10, 121);

            if (room.isTT) {
                doc.setDrawColor(147, 51, 234);
                doc.rect(pageWidth - 65, 90, 50, 12);
                doc.setTextColor(147, 51, 234);
                doc.setFontSize(12);
                doc.text("TIERS-TEMPS", pageWidth - 40, 98, { align: 'center' });
                doc.setTextColor(0);
            }

            const type = room.isTT ? 'tt' : 'std';
            const slots = getComputedSlots(exam, type);
            const schedule = slots.map(s => {
                const names = [];
                for(let i=0; i<(room.nbSurv || db.config.nbSurv); i++) {
                    const n = db.planning[`${eIdx}_${room.nom}_${type}_${s.originalIdx || 0}_${i}`];
                    if (n) names.push(n);
                }
                return [`${s.start} - ${s.end}`, names.join(' / ') || '...'];
            });

            autoTable(doc, {
                startY: 138,
                head: [['Horaire', 'Surveillants', 'Émargement']],
                body: schedule,
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55] },
                styles: { fontSize: 10, cellPadding: 5 },
                columnStyles: {
                    2: { cellWidth: 30 } // Column for signature
                },
                margin: { left: rightX },
                tableWidth: (pageWidth / 2) - 30
            });

            const retourY = (doc as any).lastAutoTable.finalY + 15;
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text("RETOURS SECRÉTARIAT (Signature Surveillant) :", rightX, retourY);
            doc.setFont("helvetica", "normal");
            doc.rect(rightX, retourY + 5, (pageWidth / 2) - 30, 20);

            // Side 2 (BACK) - Logo (Format 604x91 respecté)
            doc.addPage();
            doc.setDrawColor(220);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);

            if (db.config.logo) {
                const logoW = 100;
                const logoH = 15;
                try { 
                    doc.addImage(db.config.logo, 'JPEG', pageWidth/4 - logoW/2, 10, logoW, logoH); 
                    doc.addImage(db.config.logo, 'JPEG', pageWidth*0.75 - logoW/2, 10, logoW, logoH); 
                } catch(e){
                    try { doc.addImage(db.config.logo, 'PNG', pageWidth/4 - logoW/2, 10, logoW, logoH); } catch(e2){}
                }
            }

            // LEFT HALF of BACK: TAF
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.text("TRAVAIL À FAIRE (TAF)", pageWidth / 4, 35, { align: 'center' });
            
            const tafRows = [
                ["Arrivée", "Se présenter 15 min avant"],
                ["Présence", "Vérifier identité & Appel PV"],
                ["Aide", "Aider au remplissage cartouche"],
                ["Sorties", "Interdites sauf 10min(3e) / 30min(Lycée) avant fin"],
                ["Émargement", "Faire signer tous les candidats"],
                ["Fin d'épreuve", "Déposer pochette au secrétariat"]
            ];
            autoTable(doc, {
                startY: 45,
                head: [['Action', 'Consigne / Détail']],
                body: tafRows,
                theme: 'grid',
                styles: { fontSize: 10, cellPadding: 6 },
                headStyles: { fillColor: [13, 148, 136] },
                margin: { left: 15, right: pageWidth / 2 + 15 },
                tableWidth: pageWidth / 2 - 30
            });

            // RIGHT HALF of BACK: CONSIGNES
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(41, 128, 185);
            doc.text("CONSIGNES SURVEILLANCE", pageWidth * 0.75, 35, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(9);
            doc.setFont("helvetica", "normal");
            
            const consSurv = [
                "- Se présenter en salle au moins 15 minutes avant le début de l’épreuve.",
                "- Vérifier l’identité de chaque candidat.",
                "- Accompagner les élèves dans le remplissage de la cartouche.",
                "- Faire signer la feuille d’émargement à tous les candidats.",
                "- Déposer la pochette d’examen au secrétariat des examens immédiatement après l’épreuve."
            ];
            doc.text(consSurv, pageWidth / 2 + 20, 45);

            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(211, 84, 0);
            doc.text("CONSIGNES CANDIDATS", pageWidth * 0.75, 85, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");

            const consCandRaw = [
                "1. Observer un silence strict dès l’entrée dans la salle.",
                "2. Utiliser exclusivement les brouillons fournis par l’établissement.",
                "3. Aucun échange de matériel n’est autorisé.",
                "4. Les téléphones doivent être éteints et rangés dans les sacs, déposés au fond de la salle.",
                "5. Aucune sortie anticipée n’est autorisée : les candidats doivent rester en salle, dans le calme, jusqu’à 10 minutes avant la fin de l’épreuve pour les élèves de 3è, et 30 minutes pour les élèves de 1re et de terminale."
            ];

            let candY = 95;
            consCandRaw.forEach(line => {
                const splitLine = doc.splitTextToSize(line, (pageWidth / 2) - 40);
                doc.text(splitLine, pageWidth / 2 + 20, candY);
                candY += (splitLine.length * 4) + 2;
            });

            if (db.config.signatureImage) {
                try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 50, 40, 20); } catch(e){}
            }
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text(db.config.director.name, pageWidth - 40, pageHeight - 25, { align: 'center' });
            doc.setFont("helvetica", "normal");
            doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 20, { align: 'center' });
        });
    });

    doc.deletePage(1);
    doc.save(`Pochettes_Matiere_RectoVerso_${db.config.examType}.pdf`);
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
     const pageHeight = doc.internal.pageSize.getHeight();

     // LOGO CENTRÉ ET CLAIR (Format 604x91 respecté)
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
     doc.text("LOTS DE COPIES POUR CORRECTION", pageWidth / 2, 40, { align: 'center' });
     
     doc.setFontSize(12);
     doc.setFont("helvetica", "normal");
     doc.text(`${db.config.examType} - ${db.config.year}`, pageWidth / 2, 75, { align: 'center' });

     autoTable(doc, {
         startY: 90,
         head: [['Lot ID', 'Nombre de Copies', 'Statut']],
         body: Object.entries(db.corrections.lots).map(([subj, lots]) => [
             subj,
             lots.reduce((acc, lot) => acc + lot.copies.length, 0),
             "Prêt pour distribution"
         ]),
         theme: 'grid',
         headStyles: { fillColor: [16, 185, 129] }
     });

     // Signature
     if (db.config.signatureImage) {
        try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 50, 40, 20); } catch(e){}
     }
     doc.setFontSize(10);
     doc.setFont("helvetica", "bold");
     doc.text(db.config.director.name, pageWidth - 40, pageHeight - 25, { align: 'center' });
     doc.setFont("helvetica", "normal");
     doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 20, { align: 'center' });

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
