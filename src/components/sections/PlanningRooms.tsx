import React, { useState, useMemo } from 'react';
import { DB, Teacher, Exam, Slot } from '../../types';
import { Calendar, HelpCircle, UserCheck, Trash2, FileText, LayoutGrid, Wand2, AlertTriangle, Printer, Search } from 'lucide-react';
import { cn, getComputedSlots, toMin, addMinutes, DEFAULT_TEACHER_INFO, renderRichText, getLevelRank } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import ReactQuill from 'react-quill-new';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function PlanningRooms({ db, updateDb }: SectionProps) {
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

  const [nbSurveillants, setNbSurveillants] = useState(db.config.nbSurv);
  const [nbVolants, setNbVolants] = useState(2);
  const [showAllDays, setShowAllDays] = useState(false);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | 'DNB' | 'EAF' | 'BAC'>('ALL');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const toTime = (m: number) => {
    const h = Math.floor(m / 60) % 24;
    const min = m % 60;
    return `${h.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
  };

  const filteredTeachers = useMemo(() => {
    if (!teacherSearch) return db.teachers;
    const s = teacherSearch.toLowerCase();
    return db.teachers.filter(t => 
      t.nom.toLowerCase().includes(s) || t.prenom.toLowerCase().includes(s)
    );
  }, [db.teachers, teacherSearch]);

  const getTeacherTasks = (teacher: Teacher, db: DB) => {
    const fullName = `${teacher.nom} ${teacher.prenom}`.toUpperCase();
    const tasks: any[] = [];
    const dailyIntervals: Record<string, { start: number, end: number }[]> = {};

    const add = (date: string, start: number, end: number, label: string, room: string) => {
      if (!dailyIntervals[date]) dailyIntervals[date] = [];
      dailyIntervals[date].push({ start, end });
      tasks.push({ date, start: toTime(start), end: toTime(end), label, room, startMin: start });
    };

    // 1. From planning table
    Object.entries(db.planning).forEach(([key, name]) => {
      if (!name || name.toString().toUpperCase() !== fullName) return;
      if (key.includes('VOLANT')) return;

      const parts = key.split('_');
      const eIdx = parseInt(parts[0]);
      const exam = db.exams[eIdx];
      if (!exam) return;

      const rNom = parts[1];
      const type = parts[2];
      const sIdx = parseInt(parts[3]);
      const slots = getComputedSlots(exam, type as 'std' | 'tt');
      const slot = slots.find(s => s.originalIdx === sIdx);

      if (slot) {
        // Filter [BAC] PHILOSOPHIE as requested before
        const isPhiloBAC = (exam.category === 'BAC' && (exam.name || "").toUpperCase().includes('PHILOSOPHIE'));
        if (isPhiloBAC) {
            const tNom = (teacher.nom || "").toUpperCase().trim();
            if (tNom !== 'ADDAD' && tNom !== 'HAJ YEDDER') return;
        }

        add(
          exam.date, 
          toMin(slot.start), 
          toMin(slot.end), 
          exam.category ? `[${exam.category}] ${exam.name}` : exam.name, 
          rNom
        );
      }
    });

    // 2. From "Accompagnateur" (profRepetiteur) settings
    db.students.filter(s => (s.profRepetiteur || "").trim().toUpperCase() === fullName).forEach(student => {
      db.exams.forEach(exam => {
        const studentLevel = getLevelRank(student.classe);
        const exCat = (exam.category || "").toUpperCase();
        let takesExam = false;

        if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
        else if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
        else if (studentLevel === 30 && exCat === 'BAC') {
          if (!exam.specialty) takesExam = true;
          else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
        }

        if (takesExam) {
          const type = student.tt ? 'tt' : 'std';
          getComputedSlots(exam, type).forEach(slot => {
            // Check if already added via planning to avoid duplicates in the table
            const exists = tasks.some(t => t.date === exam.date && t.start === slot.start && t.end === slot.end && t.room.includes(exam.forcedRoom || ""));
            if (!exists) {
              add(
                exam.date,
                toMin(slot.start),
                toMin(slot.end),
                `ACC. ${student.nom.toUpperCase()} ${student.prenom}`,
                `SALLE ${exam.forcedRoom || 'À CONF.'}`
              );
            }
          });
        }
      });
    });

    // Calculate total merged durations
    let totalMins = 0;
    Object.keys(dailyIntervals).forEach(date => {
      const intervals = dailyIntervals[date];
      if (intervals.length === 0) return;
      intervals.sort((a,b) => a.start - b.start);
      const merged = [];
      let curr = { ...intervals[0] };
      for(let i=1; i<intervals.length; i++) {
        const next = intervals[i];
        if (next.start <= curr.end) {
          curr.end = Math.max(curr.end, next.end);
        } else {
          merged.push(curr);
          curr = { ...next };
        }
      }
      merged.push(curr);
      totalMins += merged.reduce((acc, itv) => acc + (itv.end - itv.start), 0);
    });

    // Sort tasks by date then time
    tasks.sort((a,b) => {
      const dComp = a.date.localeCompare(b.date);
      if (dComp !== 0) return dComp;
      return a.start.localeCompare(b.start);
    });

    return { tasks, totalMins };
  };

  const teachersWorkload = useMemo(() => {
    const workload: Record<string, number> = {};
    db.teachers.forEach(t => {
      const { totalMins } = getTeacherTasks(t, db);
      workload[`${t.nom} ${t.prenom}`] = totalMins;
    });
    return workload;
  }, [db.planning, db.exams, db.teachers, db.students]);

  const sortedDates = useMemo(() => [...new Set(db.exams.map(e => e.date))].sort(), [db.exams]);
  const firstDay = sortedDates[0];

  const filteredExams = useMemo(() => {
    let base = db.exams.map((e, i) => ({ ...e, originalIdx: i }));
    if (!showAllDays) {
      const day = selectedDate || firstDay;
      base = base.filter(e => e.date === day);
    }
    if (catFilter !== 'ALL') {
      base = base.filter(e => (e.category || "").toUpperCase().includes(catFilter));
    }
    return base;
  }, [db.exams, showAllDays, firstDay, catFilter, selectedDate]);

  const generatePDF = (format: 'a4' | 'a3' = 'a4', allDays: boolean = false) => {
    const doc = new jsPDF({ orientation: 'landscape', format: format });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const getGradeRank = (cat: string) => {
      const c = (cat || "").toUpperCase();
      if (c.includes('DNB')) return 1;
      if (c.includes('EAF')) return 2;
      if (c.includes('BAC')) return 3;
      return 4;
    };

    const examsToExport = (allDays 
      ? db.exams.map((e, i) => ({ ...e, originalIdx: i })) 
      : filteredExams).sort((a, b) => {
        const rA = getGradeRank(a.category || "");
        const rB = getGradeRank(b.category || "");
        if (rA !== rB) return rA - rB;
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return toMin(a.time) - toMin(b.time);
      });

    if (examsToExport.length === 0) {
      alert("Aucune épreuve à exporter.");
      return;
    }

    // --- PAGE 1: PLANNING MATRICIEL ---
    
    let currentY = 35;

    examsToExport.forEach((exam, idx) => {
      if (idx > 0) doc.addPage();
      currentY = 35;

      // Repeat Header on each page
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
        const logoW = format === 'a3' ? 100 : 60;
        const logoH = logoW * (91 / 604);
        try { 
          doc.addImage(db.config.logo, 'JPEG', 15, 8, logoW, logoH); 
        } catch(e){
          try { doc.addImage(db.config.logo, 'PNG', 15, 8, logoW, logoH); } catch(e2){}
        }
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(format === 'a3' ? 22 : 16);
      doc.text("PLANNING MATRICIEL DES SURVEILLANCES", pageWidth / 2, 20, { align: 'center' });
      
      doc.setFontSize(format === 'a3' ? 14 : 10);
      doc.setFont("helvetica", "normal");
      const dateRange = allDays ? "Session Complète" : `Journée du ${new Date(firstDay).toLocaleDateString('fr-FR')}`;
      doc.text(`${db.config.examType} - ${db.config.schoolName} - ${dateRange}`, pageWidth / 2, 28, { align: 'center' });

      const examIdx = (exam as any).originalIdx;
      
      const slotsStd = getComputedSlots(exam, 'std');
      const slotsTT = getComputedSlots(exam, 'tt');
      const allPoints = new Set<string>();
      [...slotsStd, ...slotsTT].forEach(s => { allPoints.add(s.start); allPoints.add(s.end); });
      const sortedPoints = Array.from(allPoints).sort((a, b) => toMin(a) - toMin(b));
      const gridCols: Slot[] = [];
      for (let i = 0; i < sortedPoints.length - 1; i++) {
        gridCols.push({ start: sortedPoints[i], end: sortedPoints[i + 1] });
      }

      // No need for logic checking here as we use one page per exam session

      doc.setFillColor(240, 242, 245);
      doc.rect(10, currentY, pageWidth - 20, 10, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(format === 'a3' ? 14 : 11);
      doc.setTextColor(30, 41, 59);
      doc.text(`Épreuve: ${exam.name} | Date: ${new Date(exam.date).toLocaleDateString('fr-FR')} | Horaire: ${exam.time} - ${toTime(toMin(exam.time) + (exam.durStd || 0))}`, 15, currentY + 7);
      currentY += 12;

      const tableHead = [['Salle / Poste', ...gridCols.map(c => `${c.start}\n${c.end}`)]];
      const tableBody = sortedRooms.filter(r => !exam.forcedRoom || r.nom === exam.forcedRoom).map(room => {
        const isRoomTT = room.isTT;
        const roomSlots = isRoomTT ? slotsTT : slotsStd;
        const roomType = isRoomTT ? 'tt' : 'std';
        
        const row = [room.nom + (isRoomTT ? ' (TT)' : '')];
        gridCols.forEach(col => {
            let activeSlot = roomSlots.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
            if (activeSlot) {
                const sIdx = activeSlot.originalIdx || 0;
                const roomSurvLimit = room.nbSurv || nbSurveillants;
                const names = [];
                for(let i=0; i<roomSurvLimit; i++) {
                    const val = db.planning[`${examIdx}_${room.nom}_${roomType}_${sIdx}_${i}`];
                    if (val) names.push(val.toUpperCase());
                }
                row.push(names.length > 0 ? names.join('\n') : " ");
            } else {
                row.push("-");
            }
        });
        return row;
      });

      // Volants
      for (let vIdx = 0; vIdx < nbVolants; vIdx++) {
          const row = [`VOLANT ${vIdx + 1}`];
          gridCols.forEach(col => {
              const slot = slotsStd.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
              if (slot) {
                  const name = db.planning[`${examIdx}_VOLANT_std_${slot.originalIdx}_${vIdx}`];
                  row.push(name ? name.toUpperCase() : " ");
              } else {
                  row.push("-");
              }
          });
          tableBody.push(row);
      }

      autoTable(doc, {
        startY: currentY,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        headStyles: { fillColor: [31, 41, 55], halign: 'center', fontSize: format === 'a3' ? 11 : 8, fontStyle: 'bold', minCellHeight: 12 },
        styles: { fontSize: format === 'a3' ? 10 : 7, cellPadding: format === 'a3' ? 3 : 1.5, halign: 'center', valign: 'middle', textColor: [31, 41, 55] },
        columnStyles: { 0: { halign: 'left', fontStyle: 'bold', cellWidth: format === 'a3' ? 45 : 25, fillColor: [249, 250, 251] } },
        didParseCell: (data: any) => {
            if (data.section === 'body' && data.column.index > 0) {
                const content = data.cell.text.join('\n').trim();
                const isVolant = data.row.raw[0].toString().startsWith('VOLANT');
                const isEmpty = content === "" || content === "-";
                if (isEmpty) {
                    data.cell.styles.fillColor = [245, 245, 245];
                    data.cell.styles.textColor = [180, 180, 180];
                } else {
                    data.cell.styles.fontStyle = 'bold';
                    data.cell.styles.fillColor = [240, 253, 244]; 
                }
            }
        },
        margin: { left: 10, right: 10 }
      });

      currentY = (doc as any).lastAutoTable.finalY + 12;
    });

    // --- PAGE 2: TEACHER WORKLOAD / DISPONIBILITÉS ---
    doc.addPage();
    const workload: Record<string, { assigned: number; matiere: string }> = {};
    const teacherDailyIntervals: Record<string, Record<string, { start: number, end: number }[]>> = {};

    db.teachers.forEach(t => {
      const name = `${t.nom} ${t.prenom}`;
      workload[name] = { assigned: 0, matiere: t.matiere };
      teacherDailyIntervals[name] = {};
    });

    const addInterval = (teacherName: string, date: string, start: number, end: number) => {
      if (!teacherDailyIntervals[teacherName]) return;
      if (!teacherDailyIntervals[teacherName][date]) teacherDailyIntervals[teacherName][date] = [];
      teacherDailyIntervals[teacherName][date].push({ start, end });
    };

    Object.entries(db.planning).forEach(([key, name]) => {
      if (!name || key.includes('VOLANT')) return;
      const parts = key.split('_');
      const exIdx = parseInt(parts[0]);
      const exam = db.exams[exIdx];
      if (!exam) return;
      
      const type = parts[2] as 'std' | 'tt';
      const sIdx = parseInt(parts[3]);
      const slot = getComputedSlots(exam, type).find(s => s.originalIdx === sIdx);
      if (slot && workload[name]) {
        addInterval(name, exam.date, toMin(slot.start), toMin(slot.end));
      }
    });

    // --- ADD: Repetitive sessions ---
    db.students.filter(s => s.profRepetiteur).forEach(student => {
      const fullName = student.profRepetiteur?.trim().toUpperCase();
      if (!fullName) return;
      const tName = Object.keys(teacherDailyIntervals).find(k => k.toUpperCase() === fullName);
      if (!tName) return;

      db.exams.forEach((exam) => {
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
            const type = student.tt ? 'tt' : 'std';
            getComputedSlots(exam, type).forEach(slot => {
                addInterval(tName, exam.date, toMin(slot.start), toMin(slot.end));
            });
        }
      });
    });

    // Sum up the merged durations for each teacher
    Object.keys(workload).forEach(tn => {
      const daily = teacherDailyIntervals[tn];
      let total = 0;
      Object.keys(daily).forEach(d => {
        const intervals = daily[d];
        if (intervals.length === 0) return;
        intervals.sort((a,b) => a.start - b.start);
        const merged = [];
        let curr = { ...intervals[0] };
        for(let i=1; i<intervals.length; i++) {
          const next = intervals[i];
          if (next.start <= curr.end) {
            curr.end = Math.max(curr.end, next.end);
          } else {
            merged.push(curr);
            curr = { ...next };
          }
        }
        merged.push(curr);
        total += merged.reduce((acc, itv) => acc + (itv.end - itv.start), 0);
      });
      workload[tn].assigned = total;
    });

    const getAvails = (name: string) => {
      const teacher = db.teachers.find(t => `${t.nom} ${t.prenom}` === name);
      return teacher?.availabilitySlots && teacher.availabilitySlots.length > 0 
        ? teacher.availabilitySlots.map(s => 
            `${new Date(s.date).toLocaleDateString('fr-FR', {day:'2-digit', month:'2-digit'})}: ${s.start}-${s.end}`
          ).join(' | ')
        : "Sans contrainte";
    };

    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(31, 41, 55);
    doc.text("BILAN DES CHARGES ET DISPONIBILITÉS", pageWidth / 2, 25, { align: 'center' });

    // 1. Table for Mobilized Teachers
    const mobilizedData = Object.entries(workload)
      .filter(([_, d]) => d.assigned > 0)
      .sort((a,b) => b[1].assigned - a[1].assigned)
      .map(([name, data]) => {
        const h = Math.floor(data.assigned / 60);
        const m = data.assigned % 60;
        return [
          name.toUpperCase(),
          data.matiere,
          `${h}h${m.toString().padStart(2, '0')}`,
          getAvails(name)
        ];
      });

    doc.setFontSize(14);
    doc.text("Personnel Mobilisé (Surveillances Effectives)", 15, 38);

    autoTable(doc, {
      startY: 42,
      head: [['Nom Prénom', 'Discipline', 'Charge Planifiée', 'Plages de Disp.']],
      body: mobilizedData,
      theme: 'grid',
      headStyles: { fillColor: [79, 70, 229], halign: 'center', fontSize: 11 },
      styles: { fontSize: 10, cellPadding: 3, valign: 'middle' },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: format === 'a3' ? 60 : 40 },
        2: { halign: 'center', fontStyle: 'bold' },
        3: { fontSize: 9 }
      }
    });

    // 2. Table for NOT Mobilized (Available)
    const availableData = Object.entries(workload)
      .filter(([_, d]) => d.assigned === 0)
      .sort((a,b) => a[0].localeCompare(b[0]))
      .map(([name, data]) => [
        name.toUpperCase(),
        data.matiere,
        getAvails(name)
      ]);

    const nextY = (doc as any).lastAutoTable.finalY + 15;
    if (nextY + 40 > pageHeight) {
      doc.addPage();
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text("Personnel Disponible (Non Mobilisé)", 15, 20);
    } else {
      doc.setFontSize(14);
      doc.text("Personnel Disponible (Non Mobilisé)", 15, nextY);
    }

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 15 > pageHeight ? 25 : (doc as any).lastAutoTable.finalY + 20,
      head: [['Nom Prénom', 'Discipline', 'Plages de Disponibilité Déclarées']],
      body: availableData,
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105], halign: 'center', fontSize: 11 },
      styles: { fontSize: 10, cellPadding: 3, valign: 'middle' },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: format === 'a3' ? 60 : 40 },
        2: { fontSize: 9 }
      }
    });

    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(`Document généré par AIS - Planning Matriciel - Page 1 & 2`, 15, footerY);

    doc.save(`Planning_Matriciel_${format.toUpperCase()}_${db.config.examType}.pdf`);
  };

  const generateTeacherPlanningPDF = () => {
    const teachersWithPlanning = db.teachers.filter(t => {
      const name = `${t.nom} ${t.prenom}`.toUpperCase();
      const hasStandard = Object.values(db.planning).some(v => v && v.toString().toUpperCase() === name);
      const isRepetiteur = db.students.some(s => (s.profRepetiteur || "").trim().toUpperCase() === name);
      return hasStandard || isRepetiteur;
    });

    if (teachersWithPlanning.length === 0) {
      alert("Aucun professeur n'est encore affecté au planning.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    teachersWithPlanning.filter(t => t && t.nom).sort((a,b) => (a.nom || "").localeCompare(b.nom || "")).forEach((teacher, idx) => {
      if (idx > 0) doc.addPage();
      
      const { tasks, totalMins } = getTeacherTasks(teacher, db);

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

      if (tasks.length === 0) return;

      const finalRows = tasks.map(t => [
        new Date(t.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        t.start,
        t.end,
        t.label,
        t.room
      ]);

      autoTable(doc, {
        startY: 110,
        head: [['Date', 'Début', 'Fin', 'Épreuve', 'Salle']],
        body: finalRows,
        theme: 'grid',
        headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
        styles: { fontSize: 10, cellPadding: 5, halign: 'center' },
        columnStyles: { 0: { halign: 'left', cellWidth: 50 }, 3: { halign: 'left' } }
      });

      const tableFinalY = (doc as any).lastAutoTable.finalY;

      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(`Total heures de surveillance : ${h}h${m.toString().padStart(2, '0')}`, pageWidth - 15, tableFinalY + 10, { align: 'right' });

      const finalY = tableFinalY + 20;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("CONSIGNES :", 15, finalY);
      
      const format = db.config.convocProfsInfoFormat || {};
      let nextY = renderRichText(doc, db.config.txtConvocProfsInfo || DEFAULT_TEACHER_INFO, 15, finalY + 7, pageWidth - 30, {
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

      doc.setTextColor(0);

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
  };

  const generateSynthesisPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    if (db.config.logo) {
      const logoW = 100;
      const logoH = 15; // Exact 604x91
      try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoW) / 2, 10, logoW, logoH); } catch(e){}
    }

    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("SYNTHÈSE HORAIRE DES SURVEILLANCES", pageWidth / 2, 40, { align: 'center' });
    
    doc.setFontSize(12);
    doc.setFont("helvetica", "normal");
    doc.text(`${db.config.examType} - Session ${db.config.year}`, pageWidth / 2, 48, { align: 'center' });

    const stats = db.teachers.map(t => {
      const { totalMins } = getTeacherTasks(t, db);
      return {
        name: `${t.nom} ${t.prenom}`,
        totalMins
      };
    }).sort((a,b) => b.totalMins - a.totalMins);

    const formatH = (mins: number) => {
      const h = Math.floor(mins / 60);
      const m = Math.round(mins % 60);
      return `${h}h${m.toString().padStart(2, '0')}`;
    };

    const tableData = stats.map(s => [
      s.name.toUpperCase(),
      formatH(s.totalMins),
      s.totalMins > 0 ? "Assigné" : "Non assigné"
    ]);

    autoTable(doc, {
      startY: 60,
      head: [['NOM ET PRÉNOM', 'TEMPS TOTAL', 'ÉTAT']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [31, 41, 55], halign: 'center' },
      styles: { fontSize: 10, cellPadding: 4 },
      columnStyles: {
        1: { halign: 'center', fontStyle: 'bold' },
        2: { halign: 'center' }
      }
    });

    const pageHeight = doc.internal.pageSize.getHeight();
    if (db.config.signatureImage) {
      try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 60, pageHeight - 50, 40, 20); } catch(e){}
    }
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.text(db.config.director.name, pageWidth - 40, pageHeight - 25, { align: 'center' });
    doc.setFont("helvetica", "normal");
    doc.text(db.config.director.civ, pageWidth - 40, pageHeight - 20, { align: 'center' });

    doc.save(`Synthese_Heures_Professeurs_${db.config.examType}.pdf`);
  };

  const generateVerticalRoomPlanning = () => {
      const doc = new jsPDF({ orientation: 'portrait' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      db.rooms.filter(r => r.isSpecial || (db.distribution[r.nom] && db.distribution[r.nom].length > 0)).forEach((room, rIdx) => {
          doc.addPage();
          
          if (db.config.logo) {
              const logoW = 100;
              const logoH = 15;
              try { doc.addImage(db.config.logo, 'PNG', (pageWidth - logoW) / 2, 10, logoW, logoH); } catch(e){}
          }

          doc.setFontSize(22);
          doc.setFont("helvetica", "bold");
          doc.text("Planning de Surveillance", pageWidth / 2, 45, { align: 'center' });
          doc.setFontSize(18);
          doc.text(`Salle : ${room.nom}`, pageWidth / 2, 55, { align: 'center' });
          doc.setFontSize(12);
          doc.text(room.isTT ? "TEMPS MAJORÉ (TIERS-TEMPS)" : "DUREE STANDARD", pageWidth / 2, 63, { align: 'center' });

          const type = room.isTT ? 'tt' : 'std';
          const tableData: any[] = [];

          db.exams.forEach((exam, eIdx) => {
              // Respect forcedRoom
              if (exam.forcedRoom && room.nom !== exam.forcedRoom) return;

              const slots = getComputedSlots(exam, type);
              slots.forEach(slot => {
                  const sIdx = slot.originalIdx || 0;
                  const roomSurvLimit = room.nbSurv || db.config.nbSurv;
                  const names = [];
                  for(let i=0; i<roomSurvLimit; i++) {
                      const name = db.planning[`${eIdx}_${room.nom}_${type}_${sIdx}_${i}`];
                      if (name) names.push(name.toUpperCase());
                  }
                  if (names.length > 0) {
                      tableData.push([
                          new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
                          `${slot.start} - ${slot.end}`,
                          exam.name,
                          names.join('\n')
                      ]);
                  }
              });
          });

          autoTable(doc, {
              startY: 80,
              head: [['Date', 'Horaire', 'Épreuve', 'Surveillant(s)']],
              body: tableData,
              theme: 'grid',
              headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', halign: 'center' },
              styles: { fontSize: 10, cellPadding: 5, valign: 'middle' },
              columnStyles: {
                  0: { cellWidth: 40 },
                  1: { cellWidth: 30, halign: 'center', fontStyle: 'bold' },
                  3: { fontStyle: 'bold' }
              }
          });

          doc.setFontSize(8);
          doc.setTextColor(150);
          doc.text(`${db.config.examType} ${db.config.year} - Planning Salle`, 15, pageHeight - 10);
          doc.text(`Page ${doc.getNumberOfPages()}`, pageWidth - 20, pageHeight - 10);

          // Signature
          if (db.config.signatureImage) {
            try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 55, pageHeight - 45, 40, 20); } catch(e){}
          }
          doc.setFontSize(10);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(0);
          doc.text(db.config.director.name, pageWidth - 35, pageHeight - 20, { align: 'center' });
          doc.setFont("helvetica", "normal");
          doc.text(db.config.director.civ, pageWidth - 35, pageHeight - 15, { align: 'center' });
      });

      doc.deletePage(1);
      doc.save(`Planning_Vertical_Salles_${db.config.examType}.pdf`);
  };

  const handleSurvChange = (key: string, teacherName: string) => {
    updateDb(prev => ({
      ...prev,
      planning: {
        ...prev.planning,
        [key]: teacherName
      }
    }));
  };

  const getFilteredTeachersForChoice = (exam: Exam, type: 'std' | 'tt', slotIdx: number, currentKey: string, currentVal: string) => {
    const exName = (exam.name || "").toUpperCase();
    const isEAF = exName.includes('EAF');
    const isOral = exName.includes('ORAL');
    const isGrandOral = exam.name.toUpperCase().includes('GRAND ORAL');

    return filteredTeachers.filter(t => {
      const name = `${t.nom} ${t.prenom}`;
      if (name === currentVal) return true;
      
      // 1. Conflict Check (already assigned elsewhere)
      if (getTeacherConflict(name, (exam as any).originalIdx, type, slotIdx, currentKey)) return false;

      const mat = (t.matiere || "").toUpperCase();

      // 2. EAF Oral Rule: Only French teachers
      if (isEAF && isOral) {
        if (!mat.includes('FRANÇAIS') && !mat.includes('FRANCAIS') && !mat.includes('LETTRES')) return false;
      }

      // 3. Grand Oral Rule: Matching Specialty
      if (isGrandOral) {
        const keywords = ['MATH', 'NSI', 'SVT', 'PHYSIQUE', 'CHIMIE', 'HGGSP', 'SES', 'PHILO', 'HLP', 'ANGLAIS', 'ESPAGNOL', 'ARA', 'ART'];
        const foundKeywordsInExam = keywords.filter(k => exName.includes(k));
        if (foundKeywordsInExam.length > 0) {
          if (!foundKeywordsInExam.some(k => mat.includes(k))) return false;
        }
      }

      return true;
    });
  };

  const getTeacherConflict = (teacherName: string, examIdx: number, roomType: 'std' | 'tt', slotIdx: number, currentKey: string, customPlanning?: Record<string, string>) => {
    if (!teacherName) return null;
    
    const planningToUse = customPlanning || db.planning;
    const exam = db.exams[examIdx];
    const currentSlots = getComputedSlots(exam, roomType);
    const currentSlot = currentSlots[slotIdx];
    if (!currentSlot) return null;

    const cStart = toMin(currentSlot.start);
    const cEnd = toMin(currentSlot.end);

    const teacher = db.teachers.find(t => `${t.nom} ${t.prenom}` === teacherName);

    // 0. MANDATORY SUBJECT CHECKS (EAF and Grand Oral)
    const exName = exam.name.toUpperCase();
    const mat = teacher?.matiere?.toUpperCase() || "";
    const isEAFOral = exName.includes('EAF') && exName.includes('ORAL');
    const isGrandOral = exam.name.toUpperCase().includes('GRAND ORAL');

    if (isEAFOral) {
        if (!mat.includes('FRANÇAIS') && !mat.includes('FRANCAIS') && !mat.includes('LETTRES')) {
            return "Seuls les professeurs de Français/Lettres peuvent être jurys EAF";
        }
    }

    if (isGrandOral) {
        const keywords = ['MATH', 'NSI', 'SVT', 'PHYSIQUE', 'CHIMIE', 'HGGSP', 'SES', 'PHILO', 'HLP', 'ANGLAIS', 'ESPAGNOL', 'ARA', 'ART'];
        const foundKeywordsInExam = keywords.filter(k => exName.includes(k));
        if (foundKeywordsInExam.length > 0) {
            if (!foundKeywordsInExam.some(k => mat.includes(k))) {
                return "Le professeur ne correspond pas aux spécialités du Grand Oral";
            }
        }
    }

    // 0. Subject Matter Conflict Check: A teacher should not supervise their own subject (except for Orals where they ARE the jury)
    if (teacher && !isEAFOral && !isGrandOral) {
        const mat = teacher.matiere.toUpperCase();
        const ex = exam.name.toUpperCase();
        
        const subjects = [
            { id: 'MATH', keywords: ['MATH'] },
            { id: 'FR', keywords: ['FRANÇAIS', 'FRANCAIS', 'LETTRES'] },
            { id: 'HG', keywords: ['HISTOIRE', 'GÉO', 'GEO', 'EMC'] },
            { id: 'SCI', keywords: ['SVT', 'PHYSIQUE', 'CHIMIE', 'SCIENCES'] },
            { id: 'TECH', keywords: ['TECHNO'] },
            { id: 'ANG', keywords: ['ANGLAIS', 'ENGLISH'] },
            { id: 'ESP', keywords: ['ESPAGNOL', 'SPANISH'] },
            { id: 'ARA', keywords: ['ARABE', 'ARABIC'] },
            { id: 'PHILO', keywords: ['PHILO'] }
        ];

        const conflict = subjects.some(s => 
            s.keywords.some(k => ex.includes(k)) && s.keywords.some(k => mat.includes(k))
        );

        if (conflict) {
            return `CONFLIT DE MATIÈRE : Professeur de ${teacher.matiere} pour ${exam.name}`;
        }
    }

    // 0. DNB French Rule: Professors of 'FRANÇAIS' or 'LETTRES' should not monitor DNB French (dictation)
    const isDNBFrench = (exam.category === 'DNB' || (exam.category === 'Autre' && exam.name.includes('DNB'))) && 
                       (exam.name.toLowerCase().includes('français') || exam.name.toLowerCase().includes('francais'));
                       
    if (isDNBFrench && teacher) {
        const mat = teacher.matiere.toUpperCase();
        if (mat.includes('FRANÇAIS') || mat.includes('FRANCAIS') || mat.includes('LETTRES')) {
            return "Professeur de Français/Lettres (DNB Français - Dictée)";
        }
    }

    // 1. Cross-Exam Dataset Conflict Check (A teacher can only be in one exam at a time)
    const datasetsToSearch = (db as any).datasets ? Object.entries((db as any).datasets) : [[db.config.examType, { planning: planningToUse, exams: db.exams }]];

    for (const [datasetName, dataset] of datasetsToSearch) {
        const d: any = dataset;
        const currentDataName = db.uiState.activeDataset;
        const plan = (datasetName === currentDataName) ? planningToUse : (d.planning || {});

        for (const [key, name] of Object.entries(plan)) {
          // If it's the current active dataset AND the same key, skip it
          if (datasetName === currentDataName && key === currentKey) continue;
          
          if (name === teacherName) {
            const [otherExamIdx, rNom, type, sIdx] = key.split('_');
            const otherExam = d.exams?.[parseInt(otherExamIdx)];
            if (!otherExam) continue;
    
            // Check if same date
            if (otherExam.date !== exam.date) continue;
    
            const otherSlots = getComputedSlots(otherExam, type as 'std' | 'tt');
            const otherSlot = otherSlots[parseInt(sIdx)];
            if (!otherSlot) continue;
    
            const oStart = toMin(otherSlot.start);
            const oEnd = toMin(otherSlot.end);
    
            // Overlap check
            if (Math.max(cStart, oStart) < Math.min(cEnd, oEnd)) {
              return `DÉJÀ EN SURVEILLANCE : ${datasetName} - Salle ${rNom} (${otherExam.name})`;
            }
          }
        }
    }

    // 2. Precise Availability Slots Check
    if (teacher && teacher.availabilitySlots && teacher.availabilitySlots.length > 0) {
        // Find if any slot covers THIS specific exam date
        const relevantSlots = teacher.availabilitySlots.filter(s => s.date === exam.date);
        
        if (relevantSlots.length === 0) {
            return "Indisponible ce jour (pas de plage définie)";
        }

        // Check if CURRENT exam time is WITHIN any of the teacher's available slots
        const isOk = relevantSlots.some(slot => {
            const sTime = toMin(slot.start);
            const eTime = toMin(slot.end);
            return (cStart >= sTime && cEnd <= eTime);
        });

        if (!isOk) {
            return "Hors plages de disponibilité définies";
        }
    } else if (teacher && teacher.availability && teacher.availability !== 'full') {
        // Fallback to old simple availability if no slots
        const morningLimit = 13 * 60; // 13:00
        if (teacher.availability === 'morning' && cEnd > morningLimit) {
            return "Indisponible l'après-midi";
        }
        if (teacher.availability === 'afternoon' && cStart < morningLimit) {
            return "Indisponible le matin";
        }
    }

    // 2. Accompagnement (Répétiteur) Conflict Check
    // If THIS teacher is an accompagnateur for ANY student who is taking an exam right now
    const accompanyingStudent = db.students.find(s => {
       const repName = (s.profRepetiteur || "").trim().toUpperCase();
       return repName === teacherName.toUpperCase();
    });

    if (accompanyingStudent) {
       // Check if this student takes any exam at this overlapping time
       const conflictingRepExam = db.exams.find((ex, exIdx) => {
          if (ex.date !== exam.date) return false;
          
          const studentLevel = getLevelRank(accompanyingStudent.classe);
          const exCat = (ex.category || "").toUpperCase();
          let takesExam = false;
          if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
          if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
          if (studentLevel === 30 && exCat === 'BAC') {
             if (!ex.specialty) takesExam = true;
             else if (accompanyingStudent.specialty1 === ex.specialty || accompanyingStudent.specialty2 === ex.specialty) takesExam = true;
          }
          if (!takesExam) return false;

          const type = accompanyingStudent.tt ? 'tt' : 'std';
          const slots = getComputedSlots(ex, type);
          return slots.some(s => {
             const oStart = toMin(s.start);
             const oEnd = toMin(s.end);
             return Math.max(cStart, oStart) < Math.min(cEnd, oEnd);
          });
       });

       if (conflictingRepExam) {
          return `ACCOMPAGNEMENT : Doit accompagner ${accompanyingStudent.nom.toUpperCase()} pour ${conflictingRepExam.name}`;
       }
    }

    return null;
  };

  const activeRooms = db.rooms.filter(r => r.isSpecial || (db.distribution[r.nom] && db.distribution[r.nom].length > 0));
  
  // Sort: Specialists (TT/Amen) first, then Alpha, then Specials (Corridors etc) last
  const sortedRooms = [...activeRooms].sort((a,b) => {
      if (a.isSpecial && !b.isSpecial) return 1;
      if (!a.isSpecial && b.isSpecial) return -1;
      const scoreA = (a.isTT ? 2 : 0) + (a.isAmen ? 1 : 0);
      const scoreB = (b.isTT ? 2 : 0) + (b.isAmen ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a.nom.localeCompare(b.nom);
  });

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-6 pb-6 border-b border-slate-50 mb-8">
          <div className="flex items-center gap-3">
             <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
               <Calendar size={24} />
             </div>
             <h3 className="text-xl font-bold text-slate-800 tracking-tight">Planning de Surveillance</h3>
          </div>
          
          <div className="flex flex-wrap items-center gap-4">
             <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner">
                {[1, 2].map(n => (
                  <button 
                    key={n}
                    onClick={() => {
                        setNbSurveillants(n);
                        updateDb(prev => ({ ...prev, config: { ...prev.config, nbSurv: n } }));
                    }}
                    className={cn(
                      "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      nbSurveillants === n ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-500"
                    )}
                  >
                    {n} Surveillant{n > 1 && 's'}
                  </button>
                ))}
             </div>

             <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-3 italic">Volants :</span>
                {[1, 2, 3, 4].map(n => (
                  <button 
                    key={n}
                    onClick={() => setNbVolants(n)}
                    className={cn(
                      "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      nbVolants === n ? "bg-white text-emerald-600 shadow-sm border border-emerald-50" : "text-slate-400 hover:text-slate-500"
                    )}
                  >
                    {n}
                  </button>
                ))}
             </div>
             
             <button 
                onClick={() => generatePDF('a4', false)}
                className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2.5 rounded-xl font-bold hover:bg-slate-900 transition-all shadow-md shadow-slate-100 active:scale-95 text-xs"
              >
                <Printer size={16} />
                PDF Jour Visible (A4)
             </button>

             <button 
                onClick={() => generatePDF('a4', true)}
                className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95 text-xs"
              >
                <Printer size={16} />
                Exporter TOUT (A4)
             </button>

             <button 
                onClick={() => generatePDF('a3', true)}
                className="flex items-center gap-2 bg-indigo-50 text-indigo-700 px-4 py-2.5 rounded-xl font-bold hover:bg-indigo-100 transition-all text-xs border border-indigo-100 shadow-sm"
              >
                <Printer size={16} />
                Planning Matriciel A3
             </button>

              <button 
                 onClick={generateSynthesisPDF}
                 className="flex items-center gap-2 bg-white text-slate-700 px-4 py-2.5 rounded-xl font-bold hover:bg-slate-100 transition-all text-xs border border-slate-200 shadow-sm"
              >
                <Printer size={16} />
                Récap Heures Profs
             </button>

             <button 
                onClick={generateTeacherPlanningPDF}
                className="flex items-center gap-2 bg-white text-emerald-700 px-4 py-2.5 rounded-xl font-bold hover:bg-emerald-50 transition-all text-xs border border-emerald-100 shadow-sm"
              >
                <Printer size={16} />
                Convocations Profs (1/page)
             </button>

             <button 
                onClick={generateVerticalRoomPlanning}
                className="flex items-center gap-2 bg-white text-rose-700 px-4 py-2.5 rounded-xl font-bold hover:bg-rose-50 transition-all text-xs border border-rose-100 shadow-sm"
              >
                <Printer size={16} />
                Planning / Salle (Vertical)
             </button>

             <button 
                onClick={() => {
                  const teachers = [...db.teachers].sort(() => Math.random() - 0.5);
                  if (teachers.length === 0) {
                    alert("Veuillez d'abord ajouter des professeurs.");
                    return;
                  }

                  updateDb(prev => {
                    const newPlanning = { ...prev.planning };
                    
                    // 1. Clean assignments for Mme ADDAD and Mme HAJ YEDDER from non-Philosophy exams
                    // (Unless the user specifically manually assigned them, but the request was to 'correct' them)
                    Object.entries(newPlanning).forEach(([key, name]) => {
                      if (name) {
                        const n = (name as string).toUpperCase();
                        if (n.includes('ADDAD') || n.includes('HAJ YEDDER')) {
                          const [examIdxStr] = key.split('_');
                          const exam = prev.exams[parseInt(examIdxStr)];
                          if (exam && !exam.excludeFromAutoPlanning) {
                            delete newPlanning[key];
                          }
                        }
                      }
                    });

                    // 2. We need a workload that INCLUDES volants for balancing purposes during auto-planning
                    const balancingWorkload: Record<string, number> = {};
                    prev.teachers.forEach(t => balancingWorkload[`${t.nom} ${t.prenom}`] = 0);
                    
                    // Initial calculation from existing/cleaned planning
                    Object.entries(newPlanning).forEach(([key, name]) => {
                      if (!name) return;
                      const parts = key.split('_');
                      const examIdx = parseInt(parts[0]);
                      const exam = prev.exams[examIdx];
                      if (!exam) return;
                      
                      let type: string;
                      let sIdx: number;
                      const isVolant = parts[1] === 'VOLANT';
                      if (isVolant) return; // Don't count volants in balancing as requested

                      if (parts.length === 5) {
                        type = parts[2];
                        sIdx = parseInt(parts[3]);
                      } else {
                        type = parts[2];
                        sIdx = parseInt(parts[3]);
                      }
                      
                      const slots = getComputedSlots(exam, type as 'std' | 'tt');
                      const slot = slots.find(s => s.originalIdx === sIdx);
                      if (slot) {
                         balancingWorkload[name as string] = (balancingWorkload[name as string] || 0) + (toMin(slot.end) - toMin(slot.start));
                      }
                    });
                    
                    // Identify the first day of exams
                    const sortedDates = [...new Set(prev.exams.map(e => e.date))].sort();
                    const firstDay = sortedDates[0];

                    prev.exams.forEach((exam, examIdx) => {
                      if (exam.excludeFromAutoPlanning) return;
                      
                      const exCat = (exam.category || "").toUpperCase();

                      const rooms = sortedRooms.filter(room => {
                        if (room.isSpecial) return false;
                        
                        // Restrict rooms based on exam level
                        const students = prev.distribution[room.nom] || [];
                        const has3eme = students.some(s => (s.classe || "").includes('3'));
                        const hasTerm = students.some(s => (s.classe || "").includes('T') || (s.classe || "").includes('TERM'));
                        const has1ere = students.some(s => (s.classe || "").includes('1'));

                        if (exCat === 'DNB') return has3eme;
                        if (exCat === 'BAC') return hasTerm;
                        if (exCat === 'EAF') return has1ere;
                        
                        // If no students and no specific category, we avoid using it automatically
                        // to prevent assigning teachers to empty rooms of other levels
                        return false; 
                      });

                      ['std', 'tt'].forEach(type => {
                        const slots = getComputedSlots(exam, type as 'std' | 'tt');
                        slots.forEach((slot, sIdx) => {
                          const originalSlotIdx = slot.originalIdx || 0;
                          
                          rooms.filter(r => (type === 'tt' && (r.isTT || r.isAmen)) || (type === 'std' && !r.isTT && !r.isAmen)).forEach(room => {
                            const roomSurvLimit = room.nbSurv || prev.config.nbSurv;
                            for (let survIdx = 0; survIdx < roomSurvLimit; survIdx++) {
                              const key = `${examIdx}_${room.nom}_${type}_${originalSlotIdx}_${survIdx}`;
                              if (newPlanning[key]) continue; 

                              const getTeacherScore = (teacher: Teacher, exam: Exam) => {
                                let score = 0;
                                const mat = (teacher.matiere || "").toUpperCase();
                                const exName = (exam.name || "").toUpperCase();
                                const exCat = (exam.category || "").toUpperCase();
                            
                                // Level matching preference (Vastly increased score)
                                if (exCat === 'DNB' || exName.includes('3EME') || exName.includes('3E') || exName.includes('3°')) {
                                    if (mat.includes('3EME') || mat.includes('3E') || mat.includes('3°')) score += 100;
                                }
                                if (exCat === 'BAC' || exName.includes('TLE') || exName.includes('TERM')) {
                                    if (mat.includes('TLE') || mat.includes('TERM') || mat.includes('T°')) score += 100;
                                }
                                if (exCat === 'EAF' || exName.includes('1ERE') || exName.includes('PREMIERE')) {
                                    if (mat.includes('1ERE') || mat.includes('1E') || mat.includes('1°')) score += 100;
                                }
                            
                                // Subject matching preference
                                const subjects = ['FRANCAIS', 'MATH', 'HISTOIRE', 'GEO', 'SCIENCES', 'ANGLAIS', 'ESPAGNOL', 'ARABE', 'PHILO', 'SVT', 'PHYSIQUE', 'CHIMIE', 'EPS', 'MUSIQUE', 'ARTS'];
                                subjects.forEach(s => {
                                    if (exName.includes(s) && mat.includes(s)) score += 50;
                                });
                            
                                return score;
                              };

                              const sortedTeachers = [...teachers]
                                .filter(t => {
                                    const tName = `${t.nom} ${t.prenom}`.toUpperCase();
                                    // Exclude them from auto-planning so user can manage them manually as requested
                                    return !tName.includes('ADDAD') && !tName.includes('HAJ YEDDER');
                                })
                                .sort((a, b) => {
                                    const nameA = `${a.nom} ${a.prenom}`;
                                    const nameB = `${b.nom} ${b.prenom}`;

                                    const conflictA = getTeacherConflict(nameA, examIdx, type as 'std' | 'tt', originalSlotIdx, key, newPlanning);
                                    const conflictB = getTeacherConflict(nameB, examIdx, type as 'std' | 'tt', originalSlotIdx, key, newPlanning);
                                    
                                    if (conflictA && !conflictB) return 1;
                                    if (!conflictA && conflictB) return -1;
                                    
                                    const scoreA = getTeacherScore(a, exam);
                                    const scoreB = getTeacherScore(b, exam);
                                    if (scoreA !== scoreB) return scoreB - scoreA;
                                    
                                    return (balancingWorkload[nameA] || 0) - (balancingWorkload[nameB] || 0);
                                });

                      const selected = sortedTeachers[0];
                      if (selected) {
                        const selectedName = `${selected.nom} ${selected.prenom}`;
                        if (!getTeacherConflict(selectedName, examIdx, type as 'std' | 'tt', originalSlotIdx, key, newPlanning)) {
                          newPlanning[key] = selectedName;
                          balancingWorkload[selectedName] = (balancingWorkload[selectedName] || 0) + (toMin(slot.end) - toMin(slot.start));
                        }
                      }
                    }
                  });

                          // Auto-assign Volants (Skip if exam should not have volants like Philosophy)
                          if (!exam.excludeFromAutoPlanning) {
                            for (let vIdx = 0; vIdx < nbVolants; vIdx++) {
                               const vKey = `${examIdx}_VOLANT_${originalSlotIdx}_${vIdx}`;
                               if (newPlanning[vKey]) continue;
                               const sortedTeachers = [...teachers]
                                  .filter(t => {
                                      const tName = `${t.nom} ${t.prenom}`.toUpperCase();
                                      return !tName.includes('ADDAD') && !tName.includes('HAJ YEDDER');
                                  })
                                  .sort((a, b) => {
                                  const nameA = `${a.nom} ${a.prenom}`;
                                  const nameB = `${b.nom} ${b.prenom}`;
                                  const conflictA = getTeacherConflict(nameA, examIdx, 'std', originalSlotIdx, vKey, newPlanning);
                                  const conflictB = getTeacherConflict(nameB, examIdx, 'std', originalSlotIdx, vKey, newPlanning);
                                  
                                  if (conflictA && !conflictB) return 1;
                                  if (!conflictA && conflictB) return -1;
                                  
                                  return (balancingWorkload[nameA] || 0) - (balancingWorkload[nameB] || 0);
                               });
                               const selected = sortedTeachers[0];
                               if (selected) {
                                 const selectedName = `${selected.nom} ${selected.prenom}`;
                                 if (!getTeacherConflict(selectedName, examIdx, 'std', originalSlotIdx, vKey, newPlanning)) {
                                   newPlanning[vKey] = selectedName;
                                   // Volants do not count in total surveillance hours as per user request
                                 }
                               }
                            }
                          }
                        });
                      });
                    });
                    return { ...prev, planning: newPlanning };
                  });
                  alert("Auto-Planning généré avec succès !");
                }}
                className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95 text-xs"
              >
                <Wand2 size={16} />
                Auto-Planning
             </button>

             <button 
                onClick={() => {
                  updateDb(prev => {
                     const newPlanning = { ...prev.planning };
                     
                     // Helper to calculate workload specifically for this session
                     const getWorkload = (plan: Record<string, string>) => {
                        const wl: Record<string, number> = {};
                        const teacherSlotsDurations: Record<string, Record<string, number>> = {};

                        prev.teachers.forEach(t => {
                           const name = `${t.nom} ${t.prenom}`;
                           wl[name] = 0;
                            teacherSlotsDurations[name] = {};
                        });

                        Object.entries(plan).forEach(([key, name]) => {
                           if (!name || key.includes('VOLANT')) return;
                           const parts = key.split('_');
                           const eIdx = parseInt(parts[0]);
                           const exam = prev.exams[eIdx];
                           if (!exam || exam.excludeFromAutoPlanning) return;
                           const type = parts[2] as 'std' | 'tt';
                           const sIdx = parseInt(parts[3]);
                           const slots = getComputedSlots(exam, type);
                           const slot = slots.find(s => s.originalIdx === sIdx);
                           if (slot && teacherSlotsDurations[name]) {
                             const slotKey = `${exam.date}_${slot.start}`;
                             const duration = toMin(slot.end) - toMin(slot.start);
                             teacherSlotsDurations[name][slotKey] = Math.max(teacherSlotsDurations[name][slotKey] || 0, duration);
                           }
                        });

                        // Add repetitive workload to balancing
                        prev.students.filter(s => s.profRepetiteur).forEach(student => {
                           const fullName = student.profRepetiteur?.trim().toUpperCase();
                           if (!fullName) return;
                            const tKey = Object.keys(teacherSlotsDurations).find(k => k.toUpperCase() === fullName);
                           if (!tKey) return;

                           prev.exams.forEach((exam, examIdx) => {
                              const studentLevel = getLevelRank(student.classe);
                              const exCat = (exam.category || "").toUpperCase();
                              let takesExam = false;
                              if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
                              if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
                              if (studentLevel === 30 && exCat === 'BAC') {
                                 if (!exam.specialty) takesExam = true;
                                 else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
                              }
                              if (!takesExam) return;

                              const type = student.tt ? 'tt' : 'std';
                              const slots = getComputedSlots(exam, type);
                              slots.forEach(slot => {
                                const slotIdx = slot.originalIdx ?? 0;
                                const slotKey = `${exam.date}_${slot.start}`;
                                
                                const duration = toMin(slot.end) - toMin(slot.start);
                                teacherSlotsDurations[tKey][slotKey] = Math.max(teacherSlotsDurations[tKey][slotKey] || 0, duration);
                              });
                           });
                        });

                         Object.keys(wl).forEach(name => {
                            wl[name] = Object.values(teacherSlotsDurations[name]).reduce((a, b) => a + b, 0);
                         });
                         return wl;
                     };

                     let wl = getWorkload(newPlanning);
                     let totalMin = Object.values(wl).reduce((a: number, b: number) => a + b, 0);
                     let avgMin = totalMin / (prev.teachers.length || 1);
                     
                     let changes = 0;
                     const maxIterations = 200;
                     
                     for(let iter=0; iter < maxIterations; iter++) {
                        const sorted = Object.entries(wl).sort((a, b) => b[1] - a[1]);
                        let madeChange = false;
                        
                        // Try to swap from most overworked to most underworked
                        for(let i=0; i < sorted.length; i++) {
                           const [overworkedName, overDur] = sorted[i];
                           if (overDur < avgMin + 30) break; // If current top is close to average, stop

                           // Find an assignment to swap
                           const assignments = Object.entries(newPlanning).filter(([k, v]) => v === overworkedName && !k.includes('VOLANT'));
                           for(const [key, name] of assignments) {
                              const parts = key.split('_');
                              const eIdx = parseInt(parts[0]);
                              const type = parts[2] as 'std' | 'tt';
                              const sIdx = parseInt(parts[3]);
                              const slots = getComputedSlots(prev.exams[eIdx], type);
                              const slot = slots.find(s => s.originalIdx === sIdx);
                              if (!slot) continue;
                              const dur = toMin(slot.end) - toMin(slot.start);

                              // Find someone underworked who can take THIS slot
                              const candidates = Object.entries(wl).sort((a, b) => a[1] - b[1]);
                              for(const [candName, candDur] of candidates) {
                                 if (candName === overworkedName) continue;
                                 if (candDur + dur > overDur - 15) continue; // Not worth the swap

                                 if (!getTeacherConflict(candName, eIdx, type, sIdx, key, newPlanning)) {
                                    newPlanning[key] = candName;
                                    wl[overworkedName] -= dur;
                                    wl[candName] += dur;
                                    changes++;
                                    madeChange = true;
                                    break;
                                 }
                              }
                              if (madeChange) break;
                           }
                           if (madeChange) break;
                        }
                        if (!madeChange) break;
                     }

                     if (changes > 0) alert(`${changes} ajustements effectués pour équilibrer les heures.`);
                     else alert("Le planning est déjà équilibré ou aucun ajustement supplémentaire n'est possible.");
                     return { ...prev, planning: newPlanning };
                  });
                }}
                className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-emerald-700 transition-all shadow-md shadow-emerald-100 active:scale-95 text-xs text-nowrap"
              >
                <LayoutGrid size={16} />
                Équilibrer
             </button>
             
             <button 
                onClick={() => { if(confirm("Vider le planning ?")) updateDb(prev => ({...prev, planning: {}})) }}
                className="p-2.5 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all"
                title="Tout effacer"
             >
                <Trash2 size={20} />
             </button>
          </div>

              <div className="flex items-center gap-3 px-4 py-2 bg-white border border-slate-200 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-indigo-500 transition-all">
                <Search size={16} className="text-slate-400" />
                <input 
                  type="text"
                  placeholder="Filtrer les professeurs..."
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  className="bg-transparent border-none outline-none text-xs font-bold text-slate-700 w-48 placeholder:text-slate-300 placeholder:font-normal"
                />
              </div>
          </div>

        <div className="flex flex-wrap items-center gap-8 mb-8">
           <div className="flex flex-col gap-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Catégorie d'Épreuve</span>
              <select 
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as any)}
                className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-[10px] font-black uppercase tracking-widest focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm"
              >
                <option value="ALL">TOUTES LES CATÉGORIES</option>
                <option value="DNB">DNB (3ème)</option>
                <option value="EAF">EAF (1ère)</option>
                <option value="BAC">BAC (Terminale)</option>
              </select>
           </div>

           <div className="flex flex-col gap-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Affichage Chronologique</span>
              <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner w-fit">
                <button 
                  onClick={() => setShowAllDays(false)}
                  className={cn(
                    "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                    !showAllDays ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-500"
                  )}
                >
                  Un seul jour
                </button>
                <button 
                  onClick={() => setShowAllDays(true)}
                  className={cn(
                    "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                    showAllDays ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-500"
                  )}
                >
                  Toute la session
                </button>
              </div>
           </div>

           {!showAllDays && sortedDates.length > 1 && (
             <div className="flex flex-col gap-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Date Sélectionnée</span>
                <select 
                  value={selectedDate || firstDay}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-white border border-slate-200 rounded-xl py-2 px-3 text-[10px] font-black uppercase tracking-widest focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm"
                >
                  {sortedDates.map(date => (
                    <option key={date} value={date}>
                      {new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                    </option>
                  ))}
                </select>
             </div>
           )}
           
           <div className="flex flex-col gap-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Surveillants / Salle</span>
              <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner w-fit">
                {[1, 2, 3].map(n => (
                  <button 
                    key={n}
                    onClick={() => {
                        setNbSurveillants(n);
                        updateDb(prev => ({ ...prev, config: { ...prev.config, nbSurv: n } }));
                    }}
                    className={cn(
                      "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      nbSurveillants === n ? "bg-white text-indigo-600 shadow-sm border border-indigo-50" : "text-slate-400 hover:text-slate-500"
                    )}
                  >
                    {n} Poste{n > 1 && 's'}
                  </button>
                ))}
              </div>
           </div>

           <div className="flex flex-col gap-2">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Professeurs Volants / Séance</span>
              <div className="flex items-center bg-slate-50 rounded-2xl p-1.5 border border-slate-100 shadow-inner w-fit">
                {[0, 1, 2, 3, 4].map(n => (
                  <button 
                    key={n}
                    onClick={() => setNbVolants(n)}
                    className={cn(
                      "px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      nbVolants === n ? "bg-white text-emerald-600 shadow-sm border border-emerald-50" : "text-slate-400 hover:text-slate-500"
                    )}
                  >
                    {n} Volant{n > 1 && 's'}
                  </button>
                ))}
              </div>
           </div>
        </div>

        <div className="mt-4 p-4 bg-amber-50 rounded-2xl border border-amber-100/50 flex items-center gap-3">
          <HelpCircle size={18} className="text-amber-600 shrink-0" />
          <p className="text-[10px] font-bold text-amber-700 uppercase tracking-widest leading-relaxed">
            Utilisez l'auto-planning pour une répartition équitable basée sur la discipline et le volontariat HSE.
          </p>
        </div>
      </div>

      <div className="bg-indigo-50/50 border border-indigo-100 rounded-[2rem] p-8 mb-8 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white rounded-xl text-indigo-600 shadow-sm">
              <FileText size={20} />
            </div>
            <h4 className="text-sm font-black text-indigo-900 uppercase tracking-widest">Consignes Générales & Personnalisation</h4>
          </div>
          
          <div className="flex gap-2">
            <select 
              value={db.config.convocProfsInfoFormat?.fontName || "helvetica"}
              onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, fontName: e.target.value } } }))}
              className="text-[10px] bg-white border border-indigo-100 rounded-lg p-1.5 font-bold outline-none shadow-sm"
            >
              <option value="helvetica">Sans-serif</option>
              <option value="times">Serif</option>
              <option value="courier">Monospace</option>
            </select>
            <input 
              type="number"
              value={db.config.convocProfsInfoFormat?.fontSize || 10}
              onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsInfoFormat: { ...prev.config.convocProfsInfoFormat, fontSize: parseInt(e.target.value) } } }))}
              className="w-12 text-[10px] bg-white border border-indigo-100 rounded-lg p-1.5 font-bold text-center outline-none shadow-sm"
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
              className="text-[10px] bg-white border border-indigo-100 rounded-lg p-1.5 font-bold outline-none shadow-sm"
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
              value={db.config.txtConvocProfsInfo || DEFAULT_TEACHER_INFO}
              onChange={(val) => updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocProfsInfo: val } }))}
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
                <LayoutGrid className="h-5 w-5" />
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
                className="text-[10px] bg-white border border-indigo-100 rounded-lg p-1.5 font-bold outline-none shadow-sm"
              >
                <option value="helvetica">Sans-serif</option>
                <option value="times">Serif</option>
                <option value="courier">Monospace</option>
              </select>
              <input 
                type="number"
                value={db.config.convocProfsFooterFormat?.fontSize || 9}
                onChange={(e) => updateDb(prev => ({ ...prev, config: { ...prev.config, convocProfsFooterFormat: { ...prev.config.convocProfsFooterFormat, fontSize: parseInt(e.target.value) } } }))}
                className="w-12 text-[10px] bg-white border border-indigo-100 rounded-lg p-1.5 font-bold text-center outline-none shadow-sm"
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

      {filteredExams.map((exam, listIdx) => {
        const examIdx = (exam as any).originalIdx;
        const slotsStd = getComputedSlots(exam, 'std');
        const slotsTT = getComputedSlots(exam, 'tt');
        
        const allPoints = new Set<string>();
        [...slotsStd, ...slotsTT].forEach(s => { 
          allPoints.add(s.start); 
          allPoints.add(s.end); 
        });
        const sortedPoints = Array.from(allPoints).sort((a, b) => toMin(a) - toMin(b));
        const gridCols: Slot[] = [];
        for (let i = 0; i < sortedPoints.length - 1; i++) {
          gridCols.push({ start: sortedPoints[i], end: sortedPoints[i + 1] });
        }

        return (
          <div key={examIdx} className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
            <h4 className="flex items-center gap-3 text-lg font-black text-slate-800 mb-8 uppercase tracking-tighter">
              <span className="h-8 w-1 bg-indigo-600 rounded-full"></span>
              {exam.name}
              {exam.category && (
                <span className={cn(
                  "ml-3 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-widest border",
                  exam.category === 'BAC' ? "bg-amber-100 text-amber-700 border-amber-200" :
                  exam.category === 'DNB' ? "bg-sky-100 text-sky-700 border-sky-200" :
                  exam.category === 'EAF' ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                  "bg-slate-100 text-slate-500 border-slate-200"
                )}>
                  {exam.category}
                </span>
              )}
              <span className="text-[10px] font-bold text-slate-300 uppercase tracking-widest ml-4">{new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </h4>
            
            <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 text-slate-400">
                    <th className="py-5 px-6 text-left text-[10px] uppercase font-black tracking-[0.2em] w-[200px]">Salle d'examen</th>
                    {gridCols.map((col, i) => (
                      <th key={i} className="py-5 px-6 text-center text-[10px] uppercase font-black tracking-widest font-mono border-l border-slate-100/50">
                        {col.start} <span className="mx-1 text-slate-300">→</span> {col.end}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedRooms.map(room => {
                    const isRoomTT = room.isTT;
                    const roomSlots = isRoomTT ? slotsTT : slotsStd;
                    const roomType = isRoomTT ? 'tt' : 'std';
                    let skipCount = 0;

                    return (
                      <tr key={room.id} className="group hover:bg-slate-50/30 transition-all duration-200">
                        <td className="py-5 px-6 bg-slate-50/50">
                          <div className="font-black text-slate-800 uppercase tracking-tighter text-sm mb-1">{room.nom}</div>
                          <div className="flex flex-wrap gap-1">
                            {room.isTT && <span className="bg-indigo-600 text-white text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase">TT</span>}
                            {room.isAmen && <span className="bg-amber-500 text-white text-[8px] px-1.5 py-0.5 rounded-full font-black uppercase">AMÉN</span>}
                          </div>
                        </td>

                        {gridCols.map((col, colIdx) => {
                          if (skipCount > 0) {
                            skipCount--;
                            return null;
                          }

                          let activeSlot = roomSlots.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
                          
                          // If forcedRoom is set, only show in that specific room
                          if (exam.forcedRoom && room.nom !== exam.forcedRoom) {
                            activeSlot = undefined;
                          }

                          if (activeSlot) {
                            let span = 1;
                            const slotEndVal = toMin(activeSlot.end);
                            for (let k = colIdx + 1; k < gridCols.length; k++) {
                              if (slotEndVal >= toMin(gridCols[k].end)) span++;
                              else break;
                            }
                            skipCount = span - 1;

                            const sIdx = activeSlot.originalIdx || 0;
                            const roomSurvLimit = room.nbSurv || nbSurveillants;

                            return (
                              <td key={colIdx} colSpan={span} className="p-3 border-l border-slate-100/50 align-top group-hover:bg-white transition-colors">
                                <div className="space-y-2">
                                  {Array.from({ length: roomSurvLimit }).map((_, survIdx) => {
                                    const key = `${examIdx}_${room.nom}_${roomType}_${sIdx}_${survIdx}`;
                                    const currentVal = db.planning[key] || "";
                                    const conflict = getTeacherConflict(currentVal, examIdx, roomType, sIdx, key);
                                    
                                    return (
                                      <div key={survIdx} className="relative group/surv">
                                        <select
                                          value={currentVal}
                                          onChange={(e) => handleSurvChange(key, e.target.value)}
                                          className={cn(
                                            "w-full py-2 px-3 bg-slate-50 border-none rounded-xl text-[10px] font-black focus:ring-1 focus:ring-indigo-500 transition-all outline-none appearance-none cursor-pointer uppercase tracking-tighter",
                                            currentVal ? "bg-indigo-50 text-indigo-700 shadow-sm" : "text-slate-300 italic font-normal",
                                            conflict && "bg-rose-50 text-rose-700 border border-rose-200 ring-2 ring-rose-100"
                                          )}
                                        >
                                          <option value="">Poste {survIdx + 1}</option>
                                          {getFilteredTeachersForChoice(exam, roomType, sIdx, key, currentVal).map(t => (
                                            <option key={t.id} value={`${t.nom} ${t.prenom}`}>
                                              {t.nom} {t.prenom}
                                            </option>
                                          ))}
                                          {currentVal && !filteredTeachers.find(t => `${t.nom} ${t.prenom}` === currentVal) && (
                                            <option value={currentVal}>{currentVal}</option>
                                          )}
                                        </select>
                                        {conflict && (
                                          <div className="absolute -top-1 -right-1 z-10 p-0.5 bg-rose-500 text-white rounded-full shadow-sm animate-bounce">
                                            <AlertTriangle size={10} />
                                          </div>
                                        )}
                                        {conflict && (
                                          <div className="hidden group-hover/surv:block absolute bottom-full left-0 mb-2 w-max bg-rose-900 text-white text-[8px] p-2 rounded-lg shadow-xl z-50 font-black uppercase tracking-widest">
                                            {conflict}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            );
                          } else {
                            return <td key={colIdx} className="p-2 border-l border-slate-100/30 bg-slate-50/20 text-center text-slate-100 font-black text-xl select-none align-middle opacity-20">/</td>;
                          }
                        })}
                      </tr>
                    );
                  })}

                  {/* Volants row */}
                  {nbVolants > 0 && (
                    <tr className="bg-emerald-50/20">
                      <td className="py-5 px-6">
                        <div className="font-black text-emerald-700 uppercase tracking-tighter text-sm mb-1">PROFS VOLANTS</div>
                        <div className="text-[8px] text-emerald-500 font-bold uppercase tracking-widest">Soutien & Absences</div>
                      </td>
                      {gridCols.map((col, colIdx) => {
                        const slot = slotsStd.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
                        if (slot) {
                          const sIdx = slot.originalIdx || 0;
                          return (
                            <td key={colIdx} className="p-3 border-l border-slate-100/50 align-top">
                              <div className="space-y-2">
                                {Array.from({ length: nbVolants }).map((_, vIdx) => {
                                  const key = `${examIdx}_VOLANT_std_${sIdx}_${vIdx}`;
                                  const currentVal = db.planning[key] || "";
                                  const conflict = getTeacherConflict(currentVal, examIdx, 'std', sIdx, key);
                                  return (
                                    <div key={vIdx} className="relative group/surv">
                                      <select
                                        value={currentVal}
                                        onChange={(e) => handleSurvChange(key, e.target.value)}
                                        className={cn(
                                          "w-full py-2 px-3 bg-white border border-emerald-100 rounded-xl text-[10px] font-black focus:ring-1 focus:ring-emerald-500 transition-all outline-none appearance-none cursor-pointer uppercase tracking-tighter",
                                          currentVal ? "text-emerald-700 shadow-sm" : "text-slate-300 italic font-normal"
                                        )}
                                      >
                                        <option value="">Volant {vIdx + 1}</option>
                                        {getFilteredTeachersForChoice(exam, 'std', slot.originalIdx!, key, currentVal).map(t => (
                                          <option key={t.id} value={`${t.nom} ${t.prenom}`}>
                                            {t.nom} {t.prenom}
                                          </option>
                                        ))}
                                        {currentVal && !filteredTeachers.find(t => `${t.nom} ${t.prenom}` === currentVal) && (
                                          <option value={currentVal}>{currentVal}</option>
                                        )}
                                      </select>
                                      {conflict && (
                                        <div className="absolute -top-1 -right-1 z-10 p-0.5 bg-rose-500 text-white rounded-full shadow-sm animate-bounce">
                                          <AlertTriangle size={10} />
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        }
                        return <td key={colIdx} className="border-l border-slate-100/30"></td>;
                      })}
                    </tr>
                  )}

                  {/* Accompagnateurs row */}
                  <tr className="bg-indigo-50/10">
                    <td className="py-5 px-6">
                      <div className="font-black text-indigo-700 uppercase tracking-tighter text-sm mb-1">Accompagnateurs</div>
                      <div className="text-[8px] text-indigo-500 font-bold uppercase tracking-widest">Profs Répétiteurs</div>
                    </td>
                    {gridCols.map((col, colIdx) => {
                      // Check which teachers are busy accompanying students in this matching slot
                      const accompanyingProfNames: string[] = [];
                      db.students.filter(s => s.profRepetiteur).forEach(student => {
                        const takesSlot = db.exams.some((exam, exIdx) => {
                          if (exIdx !== examIdx) return false;
                          const studentLevel = getLevelRank(student.classe);
                          const exCat = (exam.category || "").toUpperCase();
                          let takesExam = false;
                          if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
                          if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
                          if (studentLevel === 30 && exCat === 'BAC') {
                             if (!exam.specialty) takesExam = true;
                             else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
                          }
                          if (!takesExam) return false;
                          
                          const type = student.tt ? 'tt' : 'std';
                          const slots = getComputedSlots(exam, type);
                          return slots.some(s => (toMin(s.start) <= toMin(col.start) && toMin(s.end) >= toMin(col.end)));
                        });

                        if (takesSlot) {
                          accompanyingProfNames.push(`${student.profRepetiteur?.toUpperCase()} (Pour ${student.nom.toUpperCase()})`);
                        }
                      });

                      const uniqueProfNames = Array.from(new Set(accompanyingProfNames));

                      return (
                        <td key={colIdx} className="p-3 border-l border-slate-100/50 align-top">
                          <div className="flex flex-col gap-1">
                            {uniqueProfNames.map((name, i) => (
                              <div key={i} className="text-[9px] font-bold text-indigo-600 bg-indigo-50 py-1 px-2 rounded-lg truncate">
                                {name}
                              </div>
                            ))}
                            {uniqueProfNames.length === 0 && <span className="text-[9px] text-slate-200">-</span>}
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Available Teachers row */}
                  <tr className="bg-slate-50/10">
                    <td className="py-5 px-6">
                      <div className="font-black text-slate-500 uppercase tracking-tighter text-sm mb-1">PROFS DISPONIBLES</div>
                      <div className="text-[8px] text-slate-400 font-bold uppercase tracking-widest">Non assignés (Tri par charge)</div>
                    </td>
                    {gridCols.map((col, colIdx) => {
                      const slot = slotsStd.find(rs => (toMin(rs.start) <= toMin(col.start) && toMin(rs.end) >= toMin(col.end)));
                      if (slot) {
                        const sIdx = slot.originalIdx || 0;
                        
                        // Find all assigned teachers in this slot (any room, any type, including volants)
                        const assignedNames = new Set<string>();
                        Object.entries(db.planning).forEach(([key, name]) => {
                          if (!name) return;
                          const parts = key.split('_');
                          if (parseInt(parts[0]) === examIdx && parts[parts.length-2] === String(sIdx)) {
                            assignedNames.add(name);
                          }
                        });

                        // AND Find accompanying teachers for THIS SLOT specifically
                        db.students.filter(s => s.profRepetiteur).forEach(student => {
                           const takesSlot = db.exams.some((exam, exIdx) => {
                              if (exIdx !== examIdx) return false;
                              const studentLevel = getLevelRank(student.classe);
                              const exCat = (exam.category || "").toUpperCase();
                              let takesExam = false;
                              if (studentLevel === 10 && exCat === 'DNB') takesExam = true;
                              if (studentLevel === 20 && exCat === 'EAF') takesExam = true;
                              if (studentLevel === 30 && exCat === 'BAC') {
                                 if (!exam.specialty) takesExam = true;
                                 else if (student.specialty1 === exam.specialty || student.specialty2 === exam.specialty) takesExam = true;
                              }
                              if (!takesExam) return false;
                              const type = student.tt ? 'tt' : 'std';
                              const s = getComputedSlots(exam, type).find(s => (toMin(s.start) <= toMin(col.start) && toMin(s.end) >= toMin(col.end)));
                              return !!s;
                           });
                           if (takesSlot && student.profRepetiteur) {
                              const profKey = Object.keys(teachersWorkload).find(k => k.toUpperCase() === student.profRepetiteur?.toUpperCase());
                              if (profKey) assignedNames.add(profKey);
                           }
                        });

                        const available = filteredTeachers
                          .map(t => `${t.nom} ${t.prenom}`)
                          .filter(name => !assignedNames.has(name))
                          .sort((a,b) => (teachersWorkload[a] || 0) - (teachersWorkload[b] || 0) || a.localeCompare(b));

                        return (
                          <td key={colIdx} className="p-3 border-l border-slate-100/50 align-top">
                            <div className="flex flex-col gap-1 max-h-[150px] overflow-y-auto pr-1 customize-scrollbar">
                              {available.map((name, i) => (
                                <div key={i} className="flex items-center justify-between gap-2 bg-white px-2 py-1 rounded-lg border border-slate-100 shadow-sm">
                                  <span className="text-[9px] font-bold text-slate-600 truncate uppercase tracking-tighter">{name}</span>
                                  <span className="text-[8px] text-indigo-500 font-mono font-bold whitespace-nowrap">
                                    {Math.floor((teachersWorkload[name] || 0) / 60)}h{((teachersWorkload[name] || 0) % 60).toString().padStart(2, '0')}
                                  </span>
                                </div>
                              ))}
                              {available.length === 0 && <span className="text-[9px] text-slate-300 italic">Aucun prof dispo</span>}
                            </div>
                          </td>
                        );
                      }
                      return <td key={colIdx} className="border-l border-slate-100/30"></td>;
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
