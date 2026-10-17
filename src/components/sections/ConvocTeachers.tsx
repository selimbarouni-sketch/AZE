import React, { useState } from 'react';
// Import corrected for React 18/19 compatibility
import { DB } from '../../types';
import { markGenerated } from '../../lib/reports';
import { Mail, GraduationCap, Printer, AlertCircle, ClipboardCheck } from 'lucide-react';
import { cn, getComputedSlots, toMin, DEFAULT_TEACHER_INFO, renderRichText, getLevelRank } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ReactQuill from 'react-quill-new';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ConvocTeachers({ db, updateDb }: SectionProps) {
  const handleInfoChange = (val: string) => {
    updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocProfsInfo: val } }));
  };

  const currentTeacherInfo = db.config.txtConvocProfsInfo || DEFAULT_TEACHER_INFO;

  const quillModules = {
    toolbar: [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'color': [] }, { 'background': [] }],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      [{ 'align': [] }],
      ['clean']
    ],
  };

  const generateOralPDF = () => {
    if (!db.oralConfig || db.oralConfig.juries.length === 0) {
      alert("Aucun jury configuré pour les oraux. Veuillez d'abord les configurer dans l'onglet 'Épreuves Orales'.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    let pageAdded = false;

    const teachersList = Array.from(new Set((db.oralConfig.juries || []).flatMap(j => (j.teachers || []))));

    teachersList.forEach((prof) => {
      if (pageAdded) doc.addPage();
      pageAdded = true;
      
      if (db.config.logo) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(20);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION JURY ORAL", pageWidth / 2, 45, { align: 'center' });

      doc.setFontSize(14);
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 20);
      doc.text(`M / Mme ${prof.toUpperCase()}`, pageWidth / 2, 68, { align: 'center' });

      doc.setFontSize(12);
      doc.text(`Vous êtes convoqué(e) au titre de membre du jury pour l'épreuve :`, 15, 85);
      doc.setFont("helvetica", "bold");
      doc.text(`${db.oralConfig.type.toUpperCase()}`, 15, 92);

      doc.setFont("helvetica", "normal");
      doc.text("DÉTAIL DE VOTRE MISSION :", 15, 105);
      doc.line(15, 107, 75, 107);

      const profJuries = db.oralConfig.juries.filter(j => j.teachers.includes(prof));
      let currentY = 115;

      profJuries.forEach(jury => {
          doc.setFont("helvetica", "bold");
          doc.text(`Commission : ${jury.name} (Salle ${jury.room})`, 20, currentY);
          currentY += 7;
          
          doc.setFont("helvetica", "italic");
          doc.setFontSize(10);
          doc.text(`Membres du jury : ${jury.teachers.join(' / ')}`, 20, currentY);
          currentY += 8;
          
          doc.setFont("helvetica", "normal");
          doc.setFontSize(12);
          
          const dates = Array.from(new Set(jury.slots.map(s => s.date))).sort();
          dates.forEach(d => {
             const daySlots = jury.slots.filter(s => s.date === d);
             if (daySlots.length > 0) {
               doc.text(`• ${new Date(d).toLocaleDateString('fr-FR')} : ${daySlots[0].start} à ${daySlots[daySlots.length-1].end}`, 25, currentY);
               currentY += 7;
             }
          });
          currentY += 5;
      });

      doc.setFontSize(10);
      doc.text("Merci de vous présenter 15 minutes avant le début des épreuves.", 15, currentY + 10);

      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigY + 5, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigY + 29, { align: 'right' });
    });

    if (!pageAdded) {
      alert("Aucune convocation à générer.");
      return;
    }
    doc.save(`Convocations_Jurys_Orales.pdf`);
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
      const slotDurations: Record<string, number> = {};

      Object.entries(db.planning).forEach(([key, name]) => {
        if (name === fullName) {
          const parts = key.split('_');
          const isVolant = parts[1] === 'VOLANT';
          const eIdx = parseInt(parts[0]);
          const exam = db.exams[eIdx];
          
          if (!exam) return;
          
          // Filter [BAC] PHILOSOPHIE for specific teachers
          const isPhiloBAC = (exam.category === 'BAC' && exam.name.toUpperCase().includes('PHILOSOPHIE'));
          if (isPhiloBAC) {
            const tNom = (teacher.nom || "").toUpperCase().trim();
            if (tNom !== 'ADDAD' && tNom !== 'HAJ YEDDER') return;
          }

          // Skip "Dictée" for DNB convocations as requested
          if (exam.category === 'DNB' && exam.name.toLowerCase().includes('dictée')) return;
          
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
            if (isVolant) return; // Skip "volant" slots in convocation table as requested

            const slotKey = `${eIdx}_${slot.originalIdx ?? 0}`;
            slotDurations[slotKey] = Math.max(slotDurations[slotKey] || 0, duration);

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

      // --- NEW: Add "Prof Répétiteur" sessions ---
      const repetitiveFor = db.students.filter(s => {
        const repName = (s.profRepetiteur || "").trim().toUpperCase();
        return repName === fullName.toUpperCase();
      });

      repetitiveFor.forEach(student => {
        db.exams.forEach((exam, examIdx) => {
          const studentLevel = getLevelRank(student.classe);
          const exCat = (exam.category || "").toUpperCase();
          const isDNB = exCat === 'DNB';
          const isEAF = exCat === 'EAF';
          const isBAC = exCat === 'BAC';

          let takesExam = false;
          if (studentLevel === 10 && isDNB) takesExam = true;
          if (studentLevel === 20 && isEAF) takesExam = true;
          if (studentLevel === 30 && isBAC) {
            if (!exam.specialty) takesExam = true;
            else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
          }

          if (takesExam) {
            const type = student.tt ? 'tt' : 'std';
            const slots = getComputedSlots(exam, type);
            slots.forEach(slot => {
              const dur = toMin(slot.end) - toMin(slot.start);
              const slotIdx = slot.originalIdx ?? 0;
              const slotKey = `${examIdx}_${slotIdx}`;
              slotDurations[slotKey] = Math.max(slotDurations[slotKey] || 0, dur);
              
              tableData.push([
                new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
                slot.start,
                slot.end,
                `ACC. ${student.nom.toUpperCase()} ${student.prenom}`,
                `SALLE ${exam.forcedRoom || 'À CONF.'}`
              ]);
            });
          }
        });
      });
      // --- END NEW ---
      const totalMins = Object.values(slotDurations).reduce((a, b) => a + b, 0);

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
      
      const format = db.config.convocProfsInfoFormat || {};
      let nextY = renderRichText(doc, currentTeacherInfo, 15, finalY + 7, pageWidth - 30, {
          baseFontSize: format.fontSize || 10,
          baseFontName: format.fontName || "helvetica",
          baseColor: format.fontColor || "#000000"
      });

      if (db.config.txtConvocProfsFooter) {
          const footerFormat = db.config.convocProfsFooterFormat || {};
          nextY = renderRichText(doc, db.config.txtConvocProfsFooter, 15, nextY + 10, pageWidth - 30, {
              baseFontSize: footerFormat.fontSize || 9,
              baseFontName: footerFormat.fontName || "helvetica",
              baseColor: footerFormat.fontColor || "#475569"
          });
      }

      const sigY = Math.max(nextY + 20, pageHeight - 55);
      const printDate = db.config.printDate || new Date().toLocaleDateString('fr-FR');
      doc.setFontSize(10);
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${printDate}`, pageWidth - 15, sigY, { align: 'right' });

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
    updateDb(markGenerated('convocations-surveillants'));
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
          <div className="flex items-center justify-between ml-1">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
              Instructions Spécifiques Surveillants
            </label>
            <div className="flex gap-2">
              <select 
                value={db.config.convocProfsInfoFormat?.fontName || "helvetica"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, fontName: e.target.value } } }))}
                className="text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold outline-none shadow-sm"
              >
                <option value="helvetica">Sans-serif</option>
                <option value="times">Serif</option>
                <option value="courier">Monospace</option>
              </select>
              <input 
                type="number"
                value={db.config.convocProfsInfoFormat?.fontSize || 10}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, fontSize: parseInt(e.target.value) } } }))}
                className="w-12 text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-center outline-none shadow-sm"
                min="6" max="30"
              />
              <input 
                type="color"
                value={db.config.convocProfsInfoFormat?.fontColor || "#000000"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, fontColor: e.target.value } } }))}
                className="w-8 h-8 bg-transparent border-none rounded cursor-pointer overflow-hidden"
              />
              <select 
                value={db.config.convocProfsInfoFormat?.align || "left"}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, align: e.target.value as any } } }))}
                className="text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold outline-none shadow-sm"
              >
                <option value="left">Gauche</option>
                <option value="center">Centre</option>
                <option value="right">Droite</option>
                <option value="justify">Justifié</option>
              </select>
            </div>
          </div>
          
          <div className="relative group editor-container">
            <ReactQuill 
              theme="snow"
              value={currentTeacherInfo}
              onChange={handleInfoChange}
              modules={quillModules}
              className="bg-white rounded-2xl overflow-hidden border-none shadow-inner"
              style={{
                fontFamily: (db.config.convocProfsInfoFormat?.fontName === 'times' ? 'serif' : db.config.convocProfsInfoFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                fontSize: `${db.config.convocProfsInfoFormat?.fontSize || 14}px`,
                textAlign: (db.config.convocProfsInfoFormat?.align || 'left') as any
              }}
              placeholder="Saisissez ici les instructions pour le personnel..."
            />
            <div className="absolute top-2 right-2 text-[10px] font-bold text-indigo-300 group-focus-within:text-indigo-500 transition-colors uppercase tracking-widest z-10">
              Corps du Message
            </div>
          </div>

          {/* Footer Editor Section */}
          <div className="mt-8 flex flex-col gap-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-500">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-800 uppercase tracking-tighter">Personnalisation du Pied de Page</h4>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Message de clôture et contacts</p>
                </div>
              </div>
              
              <div className="flex items-center gap-2">
                <select 
                  value={db.config.convocProfsFooterFormat?.fontName || "helvetica"}
                  onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsFooterFormat: { ...prev.config.convocProfsFooterFormat, fontName: e.target.value } } }))}
                  className="text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold outline-none shadow-sm"
                >
                  <option value="helvetica">Sans-serif</option>
                  <option value="times">Serif</option>
                  <option value="courier">Monospace</option>
                </select>
                <input 
                  type="number"
                  value={db.config.convocProfsFooterFormat?.fontSize || 9}
                  onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsFooterFormat: { ...prev.config.convocProfsFooterFormat, fontSize: parseInt(e.target.value) } } }))}
                  className="w-12 text-[10px] bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-center outline-none shadow-sm"
                  min="6" max="30"
                />
                <input 
                  type="color"
                  value={db.config.convocProfsFooterFormat?.fontColor || "#475569"}
                  onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsFooterFormat: { ...prev.config.convocProfsFooterFormat, fontColor: e.target.value } } }))}
                  className="w-8 h-8 bg-transparent border-none rounded cursor-pointer overflow-hidden"
                />
              </div>
            </div>

            <div className="relative group editor-container">
              <ReactQuill 
                theme="snow"
                value={db.config.txtConvocProfsFooter || ""}
                onChange={(val) => updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocProfsFooter: val } }))}
                modules={quillModules}
                className="bg-white rounded-2xl overflow-hidden border-none shadow-inner"
                style={{
                  fontFamily: (db.config.convocProfsFooterFormat?.fontName === 'times' ? 'serif' : db.config.convocProfsFooterFormat?.fontName === 'courier' ? 'monospace' : 'sans-serif'),
                  fontSize: `${db.config.convocProfsFooterFormat?.fontSize || 12}px`,
                  textAlign: (db.config.convocProfsFooterFormat?.align || 'left') as any
                }}
                placeholder="Saisissez ici le pied de page (contact, remerciements...)"
              />
              <div className="absolute top-2 right-2 text-[10px] font-bold text-slate-300 group-focus-within:text-slate-500 transition-colors uppercase tracking-widest z-10">
                Pied de Page
              </div>
            </div>
          </div>
        </div>
        
        <div className="p-10 bg-slate-50/50 border border-slate-100 rounded-[3rem] text-center flex flex-col md:flex-row gap-6 justify-center items-center">
            <button 
              onClick={generatePDF}
              className="flex items-center justify-center gap-4 py-5 bg-slate-800 text-white px-12 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-slate-900 transition-all shadow-xl shadow-slate-200 active:scale-95 group"
            >
              <div className="p-2 bg-white/10 rounded-xl group-hover:rotate-12 transition-transform">
                <Printer size={20} />
              </div>
              Convocations Surveillance
            </button>

            <button 
              onClick={generateOralPDF}
              className="flex items-center justify-center gap-4 py-5 bg-indigo-600 text-white px-12 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-95 group"
            >
              <div className="p-2 bg-white/10 rounded-xl group-hover:rotate-12 transition-transform">
                <ClipboardCheck size={20} />
              </div>
              Convocations Orales
            </button>
        </div>
      </div>
    </div>
  );
}
