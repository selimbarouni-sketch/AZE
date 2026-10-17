import React, { useState, useMemo } from 'react';
import { DB, Student, Teacher, Jury, OralConfig } from '../../types';
import { Zap, Clock, Users, MapPin, Wand2, Trash2, Printer, Plus, Trash, UserCheck, Calendar, ChevronUp, ChevronDown } from 'lucide-react';
import { cn, getLevelRank, renderRichText } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function OralExams({ db, updateDb }: SectionProps) {
  const [activeTab, setActiveTab] = useState<'config' | 'jurys' | 'planning'>('config');
  
  const defaultOralConfig: OralConfig = {
    type: 'DNB',
    dates: [],
    startTime: '08:00',
    endTime: '17:30',
    durationPrep: 20,
    durationPassage: 20,
    breakTime: 5,
    juries: []
  };

  const oralConfig: OralConfig = useMemo(() => {
    if (!db.oralConfig) return defaultOralConfig;
    
    // Filter out unwanted legacy dates if requested (e.g. 15/06/2026)
    const filteredDates = (db.oralConfig.dates || []).filter(d => d !== "2026-06-15");

    return {
      ...defaultOralConfig,
      ...db.oralConfig,
      dates: filteredDates.length > 0 ? filteredDates : [],
      juries: db.oralConfig.juries || []
    };
  }, [db.oralConfig]);

  const updateOralConfig = (changes: Partial<OralConfig>) => {
    updateDb(prev => ({
      ...prev,
      oralConfig: { ...(prev.oralConfig || oralConfig), ...changes }
    }));
  };

  const addJury = () => {
    const newJury: Jury = {
      id: Math.random().toString(36).substr(2, 9),
      name: `Jury ${(oralConfig.juries || []).length + 1}`,
      room: "",
      teachers: [],
      slots: []
    };
    updateOralConfig({ juries: [...(oralConfig.juries || []), newJury] });
  };

  const removeJury = (id: string) => {
    updateOralConfig({ juries: (oralConfig.juries || []).filter(j => j.id !== id) });
  };

  const updateJury = (id: string, charges: Partial<Jury>) => {
    updateOralConfig({
      juries: (oralConfig.juries || []).map(j => j.id === id ? { ...j, ...charges } : j)
    });
  };

  const moveSlot = (juryId: string, fromIndex: number, toIndex: number) => {
    const juries = oralConfig.juries.map(j => ({ ...j, slots: j.slots.map(s => ({ ...s })) }));
    const jury = juries.find(j => j.id === juryId);
    if (!jury || !jury.slots[fromIndex] || !jury.slots[toIndex]) return;
    
    // Recalculate times based on order? Or just swap studentIds?
    // User wants to change "order of passage", so swapping studentIds is safer if times are fixed.
    // Or if times should stay the same, just swap the studentIds/content.
    
    // Let's swap specifically the studentId/content while keeping start/end fixed to the slot position
    const fromStudentId = jury.slots[fromIndex].studentId;
    const toStudentId = jury.slots[toIndex].studentId;
    
    jury.slots[fromIndex].studentId = toStudentId;
    jury.slots[toIndex].studentId = fromStudentId;

    updateOralConfig({ juries });
    syncOralPlanning(juries);
  };

  const syncOralPlanning = (juries: Jury[]) => {
    const oralPlanning: Record<string, any> = {};
    juries.forEach(jury => {
        jury.slots.forEach(slot => {
            if (slot.studentId) {
                oralPlanning[slot.studentId] = {
                    studentId: slot.studentId,
                    time: slot.start,
                    room: jury.room,
                    jury: jury.teachers,
                    type: oralConfig.type,
                    date: slot.date
                };
            }
        });
    });
    // Reconstruit entièrement : un candidat retiré d'un créneau ne garde pas d'entrée obsolète
    updateDb(prev => ({ ...prev, oralPlanning }));
  };

  const addSlot = (juryId: string) => {
    const juries = oralConfig.juries.map(j => ({ ...j, teachers: [...j.teachers], slots: j.slots.map(s => ({ ...s })) }));
    const jury = juries.find(j => j.id === juryId);
    if (!jury) return;

    const lastSlot = jury.slots[jury.slots.length - 1];
    let nextStart = oralConfig.startTime;
    let nextEnd = "09:00";
    let nextDate = oralConfig.dates[0];

    if (lastSlot) {
        nextDate = lastSlot.date;
        const [h, m] = lastSlot.end.split(':').map(Number);
        const total = h * 60 + m + oralConfig.breakTime;
        nextStart = `${Math.floor(total/60).toString().padStart(2, '0')}:${(total%60).toString().padStart(2, '0')}`;
        const endTotal = total + oralConfig.durationPassage;
        nextEnd = `${Math.floor(endTotal/60).toString().padStart(2, '0')}:${(endTotal%60).toString().padStart(2, '0')}`;
    }

    jury.slots.push({
        date: nextDate,
        start: nextStart,
        end: nextEnd,
        studentId: undefined
    });
    updateOralConfig({ juries });
  };

  const removeSlot = (juryId: string, idx: number) => {
    const juries = oralConfig.juries.map(j => ({ ...j, teachers: [...j.teachers], slots: j.slots.map(s => ({ ...s })) }));
    const jury = juries.find(j => j.id === juryId);
    if (!jury) return;
    jury.slots.splice(idx, 1);
    updateOralConfig({ juries });
    syncOralPlanning(juries);
  };

  const updateSlot = (juryId: string, idx: number, changes: any) => {
    const juries = oralConfig.juries.map(j => ({ ...j, teachers: [...j.teachers], slots: j.slots.map(s => ({ ...s })) }));
    
    // Exclusive allocation: if student is already in another slot, remove them from there
    if (changes.studentId) {
      juries.forEach(j => {
        j.slots.forEach(s => {
          if (s.studentId === changes.studentId) {
            s.studentId = undefined;
          }
        });
      });
    }

    const jury = juries.find(j => j.id === juryId);
    if (!jury) return;
    jury.slots[idx] = { ...jury.slots[idx], ...changes };
    updateOralConfig({ juries });
    syncOralPlanning(juries);
  };

  const updateDate = (oldDate: string, newDate: string) => {
    if (!newDate || oralConfig.dates.includes(newDate)) return;
    
    const newDates = oralConfig.dates.map(d => d === oldDate ? newDate : d).sort();
    const newJuries = oralConfig.juries.map(jury => ({
      ...jury,
      slots: (jury.slots || []).map(slot => slot.date === oldDate ? { ...slot, date: newDate } : slot)
    }));
    
    updateOralConfig({ dates: newDates, juries: newJuries });
    syncOralPlanning(newJuries);
  };

  const clearAllPlanning = () => {
    if (window.confirm("Voulez-vous vraiment vider tout le planning (jurys et créneaux) ?")) {
      updateOralConfig({ juries: [] });
      updateDb(prev => ({ ...prev, oralPlanning: {} }));
    }
  };

  const autoAssignStudents = () => {
    const juries = oralConfig.juries.map(j => ({ ...j, teachers: [...j.teachers], slots: j.slots.map(s => ({ ...s })) }));
    // Get students matching the level
    const students = db.students.filter(std => {
       const level = getLevelRank(std.classe);
       if (oralConfig.type === 'Français' && level !== 20) return false;
       if (oralConfig.type === 'DNB' && level !== 10) return false;
       if (oralConfig.type === 'Grand Oral' && level !== 30) return false;
       return true;
    }).sort(() => Math.random() - 0.5); // SHUFFLE: Mélanger les élèves

    // Get all free slots across all juries
    let availableSlots: { jIdx: number, sIdx: number }[] = [];
    juries.forEach((j, jIdx) => {
      j.slots.forEach((s, sIdx) => {
        if (!s.studentId) {
          availableSlots.push({ jIdx, sIdx });
        }
      });
    });

    // Sort slots by date and time
    availableSlots.sort((a, b) => {
      const sA = juries[a.jIdx].slots[a.sIdx];
      const sB = juries[b.jIdx].slots[b.sIdx];
      const dComp = sA.date.localeCompare(sB.date);
      if (dComp !== 0) return dComp;
      return sA.start.localeCompare(sB.start);
    });

    // Assign students to slots
    let assignedCount = 0;
    students.forEach(student => {
      // Check if student already assigned to ANY slot in this oral config
      const alreadyAssigned = juries.some(j => j.slots.some(s => s.studentId === student.id));
      if (alreadyAssigned) return;

      if (assignedCount < availableSlots.length) {
        const { jIdx, sIdx } = availableSlots[assignedCount];
        juries[jIdx].slots[sIdx].studentId = student.id;
        assignedCount++;
      }
    });

    updateOralConfig({ juries });
    syncOralPlanning(juries);
  };

  const applyEAFSessionTemplate = () => {
    const eafDate = new Date().toISOString().split('T')[0];
    
    // Get appropriate students (trying 1ere then 2nde)
    let availableStudents = db.students.filter(std => getLevelRank(std.classe) === 20)
      .sort((a,b) => a.nom.localeCompare(b.nom));
    
    if (availableStudents.length === 0) {
      availableStudents = db.students.filter(std => getLevelRank(std.classe) <= 20)
        .sort((a,b) => a.nom.localeCompare(b.nom));
    }

    if (availableStudents.length === 0) {
      alert("Aucun élève de 1ère ou 2nde trouvé pour l'EAF.");
      return;
    }

    const rooms = ['202', '204', '203'];
    const timeSlots = [
      '08:30', '09:00', '09:30', '10:00', // Matin 1 (Si accueil 08:00 + 30m prep)
      '10:50', '11:20', '11:50', // Matin 2
      '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30' // Après-midi
    ];

    // Assign some teachers if available (PRIORITIZE Lettres / Français)
    const availableTeachers = [...(db.teachers || [])].sort((a, b) => {
      const aMat = a.matiere?.toLowerCase() || "";
      const bMat = b.matiere?.toLowerCase() || "";
      const aIsFav = aMat.includes('lettre') || aMat.includes('français') || aMat.includes('francais');
      const bIsFav = bMat.includes('lettre') || bMat.includes('français') || bMat.includes('francais');
      if (aIsFav && !bIsFav) return -1;
      if (!aIsFav && bIsFav) return 1;
      return Math.random() - 0.5;
    });
    let teacherPointer = 0;

    const newJuries: Jury[] = rooms.map((room, jIdx) => {
      const juryTeachers: string[] = [];
      if (teacherPointer < availableTeachers.length) {
        juryTeachers.push(`${availableTeachers[teacherPointer].nom} ${availableTeachers[teacherPointer].prenom}`);
        teacherPointer++;
      }

      return {
        id: Math.random().toString(36).substr(2, 9),
        name: `Commission ${room}`,
        room: room,
        teachers: juryTeachers,
        slots: []
      };
    });

    updateOralConfig({
      type: 'Français',
      dates: [eafDate],
      durationPrep: 30,
      durationPassage: 20,
      startTime: '08:00',
      endTime: '17:00',
      juries: newJuries
    });

    setActiveTab('jurys');
    alert("Template EAF appliqué. Utilisez 'Générer le planning automatique' pour répartir les élèves.");
  };

  const applyGrandOralTemplate = () => {
    const goDate = new Date().toISOString().split('T')[0];
    const terminalStudents = db.students.filter(std => getLevelRank(std.classe) === 30);

    if (terminalStudents.length === 0) {
      alert("Aucun élève de Terminale trouvé pour le Grand Oral.");
      return;
    }

    // Default 5 juries for Grand Oral if none exist
    let newJuries = oralConfig.juries;
    if (newJuries.length === 0) {
      newJuries = ['Salle 101', 'Salle 102', 'Salle 103', 'Salle 104', 'Salle 105'].map((room, i) => ({
        id: Math.random().toString(36).substr(2, 9),
        name: `Jury GO ${i + 1}`,
        room: room,
        teachers: [],
        slots: []
      }));
    }

    updateOralConfig({
      type: 'Grand Oral',
      dates: [goDate],
      startTime: '08:25', // Arrival 08:00 -> Prep 08:05 -> Start 08:25
      endTime: '17:30',
      durationPrep: 20, 
      durationPassage: 20,
      breakTime: 5,
      juries: newJuries
    });

    setActiveTab('jurys');
    alert("Template Grand Oral appliqué avec début à 08:00. Configurez vos jurys puis générez le planning.");
  };

  const generateOralPlanning = () => {
    if (db.students.length === 0) {
      alert("Aucun élève trouvé.");
      return;
    }
    if (oralConfig.juries.length === 0) {
        alert("Veuillez créer au moins un jury.");
        return;
    }

    // Adjust start time automatically based on prep if it's currently at exactly 08:00
    // to ensure first arrival is 08:00
    let effectiveStartTotal = 0;
    const [h, m] = oralConfig.startTime.split(':').map(Number);
    const configStartTotal = h * 60 + m;
    
    // If the user set 08:00 or it's default, we shift it to allow for prep
    // "Accueil 08:00" -> Passage = 08:00 + Prep + 5
    if (configStartTotal === 480) {
      effectiveStartTotal = 480 + (oralConfig.durationPrep || 20) + 5;
    } else {
      effectiveStartTotal = configStartTotal;
    }

    // Filter students by level based on oral type
    let filteredStudents: Student[] = [];
    if (oralConfig.type === 'Grand Oral') {
      filteredStudents = db.students.filter(s => s.classe.includes('T') || s.classe.toLowerCase().includes('terminale'));
    } else if (oralConfig.type === 'Français') {
      filteredStudents = db.students.filter(s => s.classe.includes('1') || s.classe.toLowerCase().includes('premiere'));
    } else if (oralConfig.type === 'DNB') {
      filteredStudents = db.students.filter(s => s.classe.includes('3') || s.classe.toLowerCase().includes('troisieme'));
    } else {
      filteredStudents = [...db.students];
    }

    if (filteredStudents.length === 0) {
      alert(`Aucun élève de niveau correspondant trouvé pour l'épreuve : ${oralConfig.type}`);
      return;
    }

    const studentsByJury: Record<string, Student[]> = {};
    const students = [...filteredStudents].sort((a,b) => a.nom.localeCompare(b.nom));
    const juries = oralConfig.juries.map(j => ({ ...j, teachers: [...j.teachers], slots: j.slots.map(s => ({ ...s })) }));
    
    // Reset slots
    juries.forEach(j => j.slots = []);

    const [endH, endM] = oralConfig.endTime.split(':').map(Number);
    const endTotal = endH * 60 + endM;

    // Equitable distribution: iterate through time and juries to ensure balance
    let studentPointer = 0;
    (oralConfig.dates || []).forEach(day => {
      let currentTotal = effectiveStartTotal;
      while (studentPointer < students.length && currentTotal + oralConfig.durationPassage <= endTotal) {
        // Distribute 1 student per jury at this time slot
        for (let jIdx = 0; jIdx < juries.length; jIdx++) {
           if (studentPointer >= students.length) break;
           
           const jury = juries[jIdx];
           const student = students[studentPointer];
           
           // Special logic for Grand Oral specialty match if provided
           if (oralConfig.type === 'Grand Oral' && jury.specialty) {
             const specs = db.specialtyTLE?.[student.id] || [];
             if (!specs.includes(jury.specialty)) {
               // If it doesn't match and it's Grand Oral, skip THIS jury for THIS student
               // but we need to stay equitable. Find next matching jury or skip student for now?
               // Simplified: if specialty is set but doesn't match, we still move to next jury
               continue; 
             }
           }

           const startTimeStr = `${Math.floor(currentTotal / 60).toString().padStart(2, '0')}:${(currentTotal % 60).toString().padStart(2, '0')}`;
           const endTimeStr = `${Math.floor((currentTotal + oralConfig.durationPassage) / 60).toString().padStart(2, '0')}:${((currentTotal + oralConfig.durationPassage) % 60).toString().padStart(2, '0')}`;
           
           jury.slots.push({
             date: day,
             start: startTimeStr,
             end: endTimeStr,
             studentId: student.id
           });
           studentPointer++;
        }
        currentTotal += oralConfig.durationPassage + oralConfig.breakTime;
        // Standard Breaks: no arrivals between 09:55-10:20 and 12:15-13:30
        const prepPlusBuffer = (oralConfig.durationPrep || 20) + 5;
        // Pause 09h55-10h20: next arrival 10h20 -> passage 10h20 + prep + 5
        if (currentTotal >= 595 && currentTotal < 620 + prepPlusBuffer) currentTotal = 620 + prepPlusBuffer;
        // Pause 12h15-13h30: next arrival 13h30 -> passage 13h30 + prep + 5
        if (currentTotal >= 735 && currentTotal < 810 + prepPlusBuffer) currentTotal = 810 + prepPlusBuffer;
      }
    });

    updateOralConfig({ juries });
    
    // Sync with oralPlanning flat record
    const oralPlanning: Record<string, any> = {};
    juries.forEach(jury => {
        jury.slots.forEach(slot => {
            if (slot.studentId) {
                oralPlanning[slot.studentId] = {
                    studentId: slot.studentId,
                    time: slot.start,
                    room: jury.room,
                    jury: jury.teachers,
                    type: oralConfig.type,
                    date: slot.date
                };
            }
        });
    });
    // Reconstruit entièrement : un candidat retiré d'un créneau ne garde pas d'entrée obsolète
    updateDb(prev => ({ ...prev, oralPlanning }));

    alert(`Planning généré.`);
  };

  const generatePDFConvocation = () => {
    if (!db.oralPlanning) {
       alert("Aucun planning généré.");
       return;
    }
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Student Convocations
    Object.values(db.oralPlanning).forEach((plan: any, idx) => {
      // Filter for current exam type only
      if (plan.type !== oralConfig.type) return;

      const s = db.students.find(x => x.id === plan.studentId);
      if (!s) return;
      if (idx > 0) doc.addPage();

      if (db.config.logo) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(10);
      doc.text(db.config.schoolName, pageWidth / 2, 35, { align: 'center' });
      doc.text(`${oralConfig.type} - Session ${db.config.year}`, pageWidth - 15, 15, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION CANDIDAT", pageWidth / 2, 45, { align: 'center' });
      
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 25);
      doc.setFontSize(14);
      doc.text(`CANDIDAT(E) : ${s.nom.toUpperCase()} ${s.prenom}`, 20, 65);
      doc.text(`Classe : ${s.classe}`, 20, 75);

      doc.setFontSize(12);
      doc.text("ORGANISATION DU PASSAGE", 15, 95);
      doc.line(15, 97, 100, 97);

      doc.setFont("helvetica", "normal");
      const dateStr = plan.date ? new Date(plan.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : "???";
      doc.text(`DATE : ${dateStr.toUpperCase()}`, 20, 110);
      doc.text(`LIEU : SALLE ${plan.room}`, 20, 120);
      
      doc.setFillColor(245, 247, 250);
      doc.rect(15, 130, pageWidth - 30, 55, 'F');
      doc.rect(15, 130, pageWidth - 30, 55);
      
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      const [h, m] = plan.time.split(':').map(Number);
      const total = h * 60 + m;
      const formatTime = (mins: number) => {
        const hh = Math.floor(mins/60);
        const mm = mins % 60;
        return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
      };

      const prepDuration = oralConfig.durationPrep || 20;
      const accueilTime = formatTime(total - prepDuration - 5);
      const prepStart = formatTime(total - prepDuration);
      const prepEnd = plan.time;
      const passageEnd = formatTime(total + (oralConfig.durationPassage || 20));

      doc.text(`CRÉNEAUX HORAIRES :`, 25, 142);
      doc.setFont("helvetica", "normal");
      doc.text(`• HEURE D'ACCUEIL : ${accueilTime}`, 30, 152);
      doc.text(`• HEURE DE DÉBUT DE PRÉPARATION : ${prepStart} à ${prepEnd}`, 30, 162);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(`• HEURE DE PASSAGE : ${plan.time} à ${passageEnd}`, 30, 175);
      
      const format = db.config.convocInfoFormat || {};
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("INFORMATIONS & CONSIGNES :", 15, 205);
      
      renderRichText(doc, db.config.txtConvocInfo || "", 20, 212, pageWidth - 35, {
          baseFontSize: format.fontSize || 10,
          baseFontName: format.fontName || "helvetica",
          baseColor: format.fontColor || "#000000"
      });

      doc.setTextColor(0);
      doc.setFont("helvetica", "normal");
      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      
      const sigBlockY = sigY + 5;
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigBlockY, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
    });

    doc.save(`Convocations_Eleves_${oralConfig.type}.pdf`);
  };

  const generatePDFProfConvocation = () => {
    if (oralConfig.juries.length === 0) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Unique list of teachers
    const teachersList = Array.from(new Set((oralConfig.juries || []).flatMap(j => (j.teachers || []))));

    teachersList.forEach((prof, idx) => {
      if (idx > 0) doc.addPage();
      
      if (db.config.logo) {
          try { doc.addImage(db.config.logo, 'PNG', (pageWidth - 100) / 2, 10, 100, 15); } catch(e){}
      }

      doc.setFontSize(20);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION EXAMINATEUR", pageWidth / 2, 45, { align: 'center' });

      doc.setFontSize(14);
      doc.setDrawColor(0);
      doc.rect(15, 55, pageWidth - 30, 20);
      doc.text(`M / Mme ${prof.toUpperCase()}`, pageWidth / 2, 68, { align: 'center' });

      doc.setFontSize(12);
      doc.text(`Vous êtes convoqué(e) au titre de membre du jury pour l'épreuve :`, 15, 85);
      doc.setFont("helvetica", "bold");
      doc.text(`${oralConfig.type.toUpperCase()}`, 15, 92);

      doc.setFont("helvetica", "normal");
      doc.text("DÉTAIL DE VOTRE MISSION :", 15, 105);
      doc.line(15, 107, 75, 107);

      const profJuries = oralConfig.juries.filter(j => j.teachers.includes(prof));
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
          
          // Group slots by date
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

      doc.setFontSize(11);
      doc.text("Nous vous remercions de bien vouloir vous présenter à 08h00 pour la mise en place et d'éventuelles consignes de dernière minute.", 15, currentY + 10, { maxWidth: pageWidth - 30 });

      const sigY = pageHeight - 45;
      doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, sigY, { align: 'right' });
      
      const sigBlockY = sigY + 5;
      if (db.config.signatureImage) {
          try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, sigBlockY, 35, 18); } catch(e){}
      }
      doc.setFont("helvetica", "bold");
      doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
      doc.setFont("helvetica", "normal");
      doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
    });

    doc.save(`Convocations_Profs_${oralConfig.type}.pdf`);
  };

  const generatePDFGlobalPlanning = () => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text(`PLANNING GLOBAL : ${oralConfig.type.toUpperCase()}`, pageWidth / 2, 25, { align: 'center' });
    
    if (db.config.logo) {
      try { doc.addImage(db.config.logo, 'PNG', 15, 10, 30, 15); } catch(e){}
    }

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text(`SESSION ${db.config.year} - ${db.config.schoolName}`, pageWidth / 2, 32, { align: 'center' });

    let currentY = 45;

    (oralConfig.dates || []).forEach((date, dIdx) => {
       if (dIdx > 0) {
         doc.addPage();
         currentY = 25;
       }
       
       doc.setFontSize(14);
       doc.setFont("helvetica", "bold");
       const dateStr = new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
       doc.text(`DATE : ${dateStr.toUpperCase()}`, 15, currentY);
       currentY += 10;

       oralConfig.juries.forEach((jury, jIdx) => {
         const daySlots = (jury.slots || []).filter(s => s.date === date).sort((a, b) => a.start.localeCompare(b.start));
         if (daySlots.length === 0) return;

         // If jury starts too low on page, move to next page
         if (currentY > pageHeight - 60) {
           doc.addPage();
           currentY = 25;
           doc.setFontSize(14);
           doc.setFont("helvetica", "bold");
           doc.text(`DATE : ${dateStr.toUpperCase()} (suite)`, 15, currentY);
           currentY += 10;
         }

         doc.setFontSize(11);
         doc.setFont("helvetica", "bold");
         doc.setFillColor(51, 65, 85);
         doc.setTextColor(255);
         doc.rect(15, currentY, pageWidth - 30, 8, 'F');
         doc.text(`${jury.name} - SALLE ${jury.room} | JURY : ${jury.teachers.join(' / ')}`, pageWidth / 2, currentY + 5.5, { align: 'center' });
         doc.setTextColor(0);
         currentY += 8;

         const tableData: any[] = [];
         daySlots.forEach((slot, sIdx) => {
            const student = db.students.find(s => s.id === slot.studentId);
            const [h, m] = slot.start.split(':').map(Number);
            const total = h * 60 + m;
            const formatTime = (mins: number) => {
                const hh = Math.floor(mins/60);
                const mm = mins % 60;
                return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
            };

            const prepDuration = oralConfig.durationPrep || 20;
            const accueilVal = formatTime(total - prepDuration - 5);

            // Add Pauses
            if (accueilVal === '10:20') {
              tableData.push([{ content: 'PAUSE (09:55 à 10:20)', colSpan: 6, styles: { fillColor: [240, 240, 240], fontStyle: 'bold', halign: 'center' } }]);
            }
            if (accueilVal === '13:30') {
              tableData.push([{ content: 'PAUSE DÉJEUNER (12:15 à 13:30)', colSpan: 6, styles: { fillColor: [240, 240, 240], fontStyle: 'bold', halign: 'center' } }]);
            }
            const prepRange = `${formatTime(total - prepDuration)} à ${slot.start}`;

            tableData.push([
              student?.nom.toUpperCase() || "---",
              student?.prenom || "---",
              student?.classe || "---",
              accueilVal,
              prepRange,
              `${slot.start} à ${slot.end}`,
            ]);
         });

         autoTable(doc, {
            startY: currentY,
            head: [['Nom', 'Prénom', 'Classe', 'Accueil', 'Préparation', 'Passage']],
            body: tableData,
            theme: 'grid',
            headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontSize: 8, fontStyle: 'bold' },
            styles: { fontSize: 8, cellPadding: 2 },
            margin: { left: 15, right: 15 }
         });

         currentY = (doc as any).lastAutoTable.finalY + 15;
       });

       // Signature at end of day
       if (currentY > pageHeight - 50) {
         doc.addPage();
         currentY = 25;
       }
       doc.setFontSize(10);
       doc.setFont("helvetica", "normal");
       doc.text(`Fait à ${db.config.city || "Djerba"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 15, currentY, { align: 'right' });
       
       const sigBlockY = currentY + 5;
       if (db.config.signatureImage) {
           try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 55, sigBlockY, 35, 18); } catch(e){}
       }
       doc.setFont("helvetica", "bold");
       doc.text(db.config.director.name, pageWidth - 15, sigBlockY + 24, { align: 'right' });
       doc.setFont("helvetica", "normal");
       doc.text(db.config.director.civ, pageWidth - 15, sigBlockY + 29, { align: 'right' });
    });

    doc.save(`Planning_Global_${oralConfig.type}.pdf`);
  };

  const [planningView, setPlanningView] = useState<'jury' | 'global'>('jury');

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-6 mb-10 pb-6 border-b border-slate-50">
           <div className="flex items-center gap-3">
              <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
                <Calendar size={28} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-800 tracking-tight">Organisation des Épreuves Orales</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">Grand Oral, Oral DNB, Français</p>
              </div>
           </div>
           
           <div className="flex bg-slate-100 p-1.5 rounded-2xl gap-1">
             {(['config', 'jurys', 'planning'] as const).map(tab => (
               <button
                 key={tab}
                 onClick={() => setActiveTab(tab)}
                 className={cn(
                   "px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                   activeTab === tab ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                 )}
               >
                 {tab === 'config' ? 'Paramètres' : tab === 'jurys' ? 'Jurys' : 'Planning'}
               </button>
             ))}
           </div>
        </div>

        {activeTab === 'config' && (
          <div className="max-w-4xl mx-auto space-y-10 py-4">
             <div className="flex justify-center mb-8">
               <button 
                 onClick={applyEAFSessionTemplate}
                 className="flex items-center gap-3 bg-rose-500 text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-rose-600 transition-all shadow-lg active:scale-95 group"
               >
                 <Zap size={20} className="group-hover:animate-pulse" />
                 Template Oral Français
               </button>
             </div>
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                   <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Type d'épreuve</label>
                   <select 
                     value={oralConfig.type} 
                     onChange={e => updateOralConfig({ type: e.target.value as any })}
                     className="w-full bg-slate-50 border-none rounded-2xl py-3.5 px-6 font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500/20"
                   >
                     <option value="DNB">Oral DNB</option>
                     <option value="Français">Oral de Français (EAF)</option>
                     <option value="Grand Oral">Grand Oral du Bac</option>
                   </select>
                </div>
                <div className="space-y-4">
                   <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Date(s) des épreuves</label>
                   <div className="flex flex-wrap gap-2">
                      <input 
                        type="date" 
                        id="new-date-input"
                        className="bg-slate-50 border-none rounded-xl py-2 px-4 font-bold text-slate-700 text-xs" 
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = (e.target as HTMLInputElement).value;
                            if (val && !oralConfig.dates.includes(val)) {
                              updateOralConfig({ dates: [...oralConfig.dates, val].sort() });
                            }
                          }
                        }}
                      />
                      <button 
                        onClick={() => {
                          const input = document.getElementById('new-date-input') as HTMLInputElement;
                          const val = input.value;
                          if (val && !oralConfig.dates.includes(val)) {
                            updateOralConfig({ dates: [...oralConfig.dates, val].sort() });
                          }
                        }}
                        className="bg-slate-800 text-white p-2 rounded-xl"
                      >
                        <Plus size={16} />
                      </button>
                   </div>
                   <div className="flex flex-wrap gap-2 mt-2">
                      {oralConfig.dates.map(d => (
                         <div key={d} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-100 text-[10px] font-bold text-slate-600">
                            <input 
                               type="date"
                               value={d}
                               onChange={(e) => updateDate(d, e.target.value)}
                               className="bg-transparent border-none p-0 focus:ring-0 text-[10px] font-bold text-slate-600 w-24 cursor-pointer"
                            />
                            <button onClick={() => updateOralConfig({ dates: oralConfig.dates.filter(x => x !== d) })} className="text-rose-500 hover:text-rose-600 transition-colors">
                               <Trash2 size={12} />
                            </button>
                         </div>
                      ))}
                   </div>
                </div>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Début (Matin)</label>
                    <input type="time" value={oralConfig.startTime} onChange={e => updateOralConfig({ startTime: e.target.value })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-mono font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Fin (Après-midi)</label>
                    <input type="time" value={oralConfig.endTime} onChange={e => updateOralConfig({ endTime: e.target.value })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-mono font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Préparation (min)</label>
                    <input type="number" value={oralConfig.durationPrep} onChange={e => updateOralConfig({ durationPrep: parseInt(e.target.value) })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-bold" />
                </div>
                <div>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 px-1">Passage (min)</label>
                    <input type="number" value={oralConfig.durationPassage} onChange={e => updateOralConfig({ durationPassage: parseInt(e.target.value) })} className="w-full bg-slate-50 border-none rounded-2xl py-3 px-4 font-bold" />
                </div>
             </div>

             <div className="p-8 bg-indigo-50/30 rounded-[2.5rem] border border-indigo-100/50 flex flex-col items-center text-center space-y-4">
                <div className="p-4 bg-white rounded-2xl shadow-sm text-indigo-500">
                    <Zap size={32} />
                </div>
                <h4 className="font-bold text-slate-800 tracking-tight">Configuration Automatique</h4>
                <p className="text-sm text-slate-400 max-w-sm">Générez un planning équilibré et optimisé pour vos examens (08h00, pauses incluses).</p>
                <div className="flex flex-wrap justify-center gap-4">
                   <button onClick={applyGrandOralTemplate} className="mt-2 bg-indigo-600 text-white px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg active:scale-95">
                     Appliquer Grand Oral
                   </button>
                   <button onClick={applyEAFSessionTemplate} className="mt-2 bg-rose-500 text-white px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-rose-600 transition-all shadow-lg active:scale-95">
                     Appliquer Oral Français
                   </button>
                   <button onClick={() => setActiveTab('jurys')} className="mt-2 bg-white text-slate-600 border border-slate-200 px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-50 transition-all shadow-sm">
                     Gérer les Jurys
                   </button>
                   <button onClick={clearAllPlanning} className="mt-2 bg-rose-50 text-rose-600 border border-rose-100 px-8 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-rose-100 transition-all shadow-sm flex items-center gap-2">
                     <Trash2 size={14} /> Vider le planning
                   </button>
                </div>
             </div>
          </div>
        )}

        {activeTab === 'jurys' && (
          <div className="space-y-6">
             <div className="flex justify-between items-center px-2">
                <div className="flex items-center gap-4">
                   <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{(oralConfig.juries || []).length} Jury(s) configuré(s)</div>
                   {oralConfig.type === 'Français' && oralConfig.juries.length === 0 && (
                     <button 
                       onClick={() => {
                         const teachers = ["Mme NOEL", "MME ELManaa", "Mme ADDAD"];
                         const newJuries = teachers.map((name, i) => ({
                           id: Math.random().toString(36).substr(2, 9),
                           name: `Commission ${i + 1}`,
                           room: "",
                           teachers: [name],
                           slots: []
                         }));
                         updateOralConfig({ juries: newJuries });
                       }}
                       className="flex items-center gap-2 bg-indigo-50 text-indigo-600 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-all border border-indigo-100 shadow-sm"
                     >
                       <Zap size={14} /> Setup EAF (3 Groupes)
                     </button>
                   )}
                </div>
                <button onClick={addJury} className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-900 transition-all shadow-md">
                   <Plus size={16} /> Ajouter un Jury
                </button>
             </div>

             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {(oralConfig.juries || []).map(jury => (
                  <div key={jury.id} className="p-6 bg-slate-50 rounded-[2rem] border border-slate-100 hover:bg-white hover:shadow-xl hover:shadow-slate-200/40 transition-all group">
                     <div className="flex justify-between items-start mb-6">
                        <input 
                           value={jury.name} 
                           onChange={e => updateJury(jury.id, { name: e.target.value })}
                           className="font-black text-slate-800 uppercase tracking-tighter bg-transparent border-none p-0 focus:ring-0 text-lg w-2/3"
                        />
                        <button onClick={() => removeJury(jury.id)} className="p-2 text-slate-300 hover:text-rose-500 transition-colors">
                           <Trash2 size={18} />
                        </button>
                     </div>
                     
                     <div className="space-y-4">
                        <div className="flex items-center gap-3 bg-white p-3 rounded-2xl shadow-sm border border-slate-50">
                           <MapPin size={16} className="text-slate-400" />
                           <input 
                             placeholder="Numéro de Salle..."
                             value={jury.room}
                             onChange={e => updateJury(jury.id, { room: e.target.value })}
                             className="text-xs font-bold text-slate-700 border-none p-0 focus:ring-0 w-full"
                           />
                        </div>

                        {oralConfig.type === 'Grand Oral' && (
                           <div className="flex items-center gap-3 bg-indigo-50/50 p-3 rounded-2xl border border-indigo-100">
                              <Zap size={14} className="text-indigo-500" />
                              <select
                                value={jury.specialty || ""}
                                onChange={e => updateJury(jury.id, { specialty: e.target.value })}
                                className="text-[10px] font-black uppercase tracking-widest text-indigo-700 bg-transparent border-none p-0 focus:ring-0 w-full italic"
                              >
                                <option value="">Spécialité du Jury...</option>
                                {Array.from(new Set(Object.values(db.specialtyTLE || {}).flat())).map(spec => (
                                  <option key={spec} value={spec}>{spec}</option>
                                ))}
                              </select>
                           </div>
                        )}
                        
                        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-50 space-y-3">
                           <div className="text-[9px] font-black text-slate-300 uppercase tracking-widest border-b border-slate-100 pb-2">
                             Examinateurs ({oralConfig.type === 'Français' ? 'Individuel (1 prof)' : (oralConfig.type === 'DNB' ? 'Binôme (2 profs)' : 'Binôme (2 profs, dont 1 de spécialité)')})
                           </div>
                           <div className="flex gap-2">
                             <div className="relative flex-1">
                               <input 
                                 type="text" 
                                 id={`manual-input-${jury.id}`}
                                 placeholder="Saisie manuelle..."
                                 className="w-full text-[10px] font-bold bg-slate-50 border-none rounded-lg py-2 px-3 focus:ring-1 focus:ring-indigo-400 outline-none pr-8"
                                 onKeyDown={(e) => {
                                   if (e.key === 'Enter') {
                                      const val = (e.target as HTMLInputElement).value.trim();
                                      const max = oralConfig.type === 'Français' ? 1 : 2;
                                      if (val && jury.teachers.length < max) {
                                        updateJury(jury.id, { teachers: [...jury.teachers, val] });
                                        (e.target as HTMLInputElement).value = "";
                                      }
                                   }
                                 }}
                               />
                               <button 
                                 onClick={() => {
                                    const input = document.getElementById(`manual-input-${jury.id}`) as HTMLInputElement;
                                    const val = input.value.trim();
                                    const max = oralConfig.type === 'Français' ? 1 : 2;
                                    if (val && jury.teachers.length < max) {
                                      updateJury(jury.id, { teachers: [...jury.teachers, val] });
                                      input.value = "";
                                    }
                                 }}
                                 className="absolute right-2 top-1/2 -translate-y-1/2 text-indigo-500 hover:text-indigo-600"
                               >
                                  <Plus size={14} />
                               </button>
                             </div>
                             <select 
                               className="w-32 text-[9px] font-black uppercase bg-slate-100 border-none rounded-lg py-2 px-2 focus:ring-0 cursor-pointer"
                               onChange={e => {
                                 if(!e.target.value) return;
                                 const max = oralConfig.type === 'Français' ? 1 : 2;
                                 if (jury.teachers.length < max) {
                                   updateJury(jury.id, { teachers: [...jury.teachers, e.target.value] });
                                 }
                                 e.target.value = "";
                               }}
                             >
                                <option value="">Profs DB</option>
                                {(db.teachers || []).sort((a, b) => {
                                  if (oralConfig.type !== 'Français') return 0;
                                  const aMat = a.matiere?.toLowerCase() || "";
                                  const bMat = b.matiere?.toLowerCase() || "";
                                  const aIsFav = aMat.includes('lettre') || aMat.includes('français') || aMat.includes('francais');
                                  const bIsFav = bMat.includes('lettre') || bMat.includes('français') || bMat.includes('francais');
                                  if (aIsFav && !bIsFav) return -1;
                                  if (!aIsFav && bIsFav) return 1;
                                  return 0;
                                }).map(t => (
                                  <option key={t.id} value={`${t.nom} ${t.prenom}`}>{t.matiere.substring(0,10)} - {t.nom}</option>
                                ))}
                             </select>
                           </div>
                           
                           <div className="flex flex-wrap gap-2 mt-2">
                              {(jury.teachers || []).map((t, idx) => (
                                <div key={idx} className="flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl font-bold text-[10px]">
                                   {t}
                                   <button onClick={() => {
                                     const teachers = jury.teachers.filter((_, i) => i !== idx);
                                     updateJury(jury.id, { teachers });
                                   }}><Trash size={12} /></button>
                                </div>
                              ))}
                              {jury.teachers.length === 0 && <div className="text-[10px] text-slate-300 italic">Aucun professeur affecté</div>}
                           </div>
                        </div>
                     </div>
                  </div>
                ))}
             </div>
             
             {oralConfig.juries.length > 0 && (
               <div className="flex justify-center pt-10">
                  <button onClick={generateOralPlanning} className="flex items-center gap-3 bg-indigo-600 text-white px-10 py-4 rounded-2xl font-black uppercase tracking-[0.1em] text-xs hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-95 group">
                     <Wand2 size={20} className="group-hover:rotate-12 transition-transform" />
                     Générer le planning automatique
                  </button>
               </div>
             )}
          </div>
        )}

        {activeTab === 'planning' && (
          <div className="space-y-8">
             <div className="flex flex-wrap justify-between items-center gap-6">
                <div className="space-y-1">
                   <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg">Planning de Passage</h4>
                   <div className="flex bg-slate-100 p-1 rounded-lg gap-1 w-fit mt-2">
                     <button 
                        onClick={() => setPlanningView('jury')}
                        className={cn(
                          "px-4 py-1.5 rounded-md text-[9px] font-black uppercase tracking-widest transition-all",
                          planningView === 'jury' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400"
                        )}
                     >Par Jury</button>
                     <button 
                        onClick={() => setPlanningView('global')}
                        className={cn(
                          "px-4 py-1.5 rounded-md text-[9px] font-black uppercase tracking-widest transition-all",
                          planningView === 'global' ? "bg-white text-indigo-600 shadow-sm" : "text-slate-400"
                        )}
                     >Vue Globale</button>
                   </div>
                </div>
                <div className="flex flex-wrap justify-end gap-3">
                    <button 
                      onClick={autoAssignStudents}
                      disabled={oralConfig.juries.length === 0}
                      className="flex items-center gap-3 bg-indigo-600 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-md active:scale-95 disabled:opacity-30"
                    >
                      <Wand2 size={16} /> Affectation Auto
                    </button>
                    <button 
                      onClick={generatePDFGlobalPlanning}
                      disabled={oralConfig.juries.length === 0}
                      className="flex items-center gap-3 bg-indigo-50 text-indigo-700 px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-100 transition-all border border-indigo-100 disabled:opacity-30 shadow-sm"
                    >
                      <Zap size={16} /> Planning Global
                    </button>
                    <button 
                      onClick={generatePDFProfConvocation}
                      disabled={oralConfig.juries.length === 0}
                      className="flex items-center gap-3 bg-slate-100 text-slate-700 px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-200 transition-all border border-slate-200 disabled:opacity-30 shadow-sm"
                    >
                      <Users size={16} /> Convocations Profs
                    </button>
                    <button 
                      onClick={generatePDFConvocation}
                      disabled={!db.oralPlanning}
                      className="flex items-center gap-3 bg-slate-800 text-white px-6 py-3 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all shadow-lg active:scale-95 disabled:opacity-30"
                    >
                      <Printer size={16} /> Convocations Élèves
                    </button>
                </div>
             </div>

             {oralConfig.juries && oralConfig.juries.some(j => j.slots && j.slots.length > 0) ? (
                <div className="space-y-12">
                  {planningView === 'global' ? (
                     <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm bg-white">
                        <table className="w-full text-sm">
                           <thead className="bg-slate-50/50">
                              <tr>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Heure</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Jury / Salle</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Candidat</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Classe</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-50">
                              {(oralConfig.dates || []).map(date => (
                                 <React.Fragment key={date}>
                                    <tr className="bg-slate-100/50">
                                       <td colSpan={4} className="py-2 px-6 text-[10px] font-black uppercase tracking-widest text-slate-500">
                                          {new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                                       </td>
                                    </tr>
                                    {Array.from(new Set(oralConfig.juries.flatMap(j => (j.slots || []).filter(s => s.date === date).map(s => s.start)))).sort().map(time => (
                                       <React.Fragment key={time}>
                                          {time === '10:20' && (
                                            <tr className="bg-slate-50/50">
                                              <td colSpan={4} className="py-2 px-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                — Pause : 09:55 à 10:20 —
                                              </td>
                                            </tr>
                                          )}
                                          {time === '13:30' && (
                                            <tr className="bg-slate-50/50">
                                              <td colSpan={4} className="py-2 px-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                                — Pause Déjeuner : 12:05 à 13:30 —
                                              </td>
                                            </tr>
                                          )}
                                          {oralConfig.juries.map(jury => {
                                             const slot = (jury.slots || []).find(s => s.date === date && s.start === time);
                                             if (!slot) return null;
                                             const s = db.students.find(x => x.id === slot.studentId);
                                             return (
                                                <tr key={`${jury.id}-${time}`} className="hover:bg-slate-50 transition-colors">
                                                   <td className="py-3 px-6 font-mono text-[11px] font-bold text-indigo-600">{time}</td>
                                                   <td className="py-3 px-6 text-[10px] font-bold text-slate-600">{jury.name} ({jury.room})</td>
                                                   <td className="py-3 px-6 text-xs font-black text-slate-800">
                                                     {s ? `${s.nom.toUpperCase()} ${s.prenom}` : <span className="text-slate-300 italic">Libre</span>}
                                                   </td>
                                                   <td className="py-3 px-6 text-[10px] font-bold text-slate-400 uppercase">{s?.classe || "---"}</td>
                                                </tr>
                                             );
                                          })}
                                       </React.Fragment>
                                    ))}
                                 </React.Fragment>
                              ))}
                           </tbody>
                        </table>
                     </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-12">
                      {(oralConfig.juries || []).filter(j => j.slots && j.slots.length > 0).map(jury => (
                   <div key={jury.id} className="space-y-4">
                      <div className="flex flex-wrap items-center gap-4 px-2">
                         <div className="px-5 py-2 bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-widest">{jury.name}</div>
                         <div className="text-xs font-bold text-slate-400">Salle : <span className="text-slate-700">{jury.room || "???"}</span></div>
                         <div className="text-xs font-bold text-slate-400">Jury : <span className="text-indigo-600">{jury.teachers.join(' / ') || "???"}</span></div>
                      </div>
                      
                      <div className="overflow-hidden border border-slate-100 rounded-[2.5rem] shadow-sm">
                        <table className="w-full text-sm">
                           <thead className="bg-slate-50/50">
                              <tr>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50 w-16">Ordre</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Candidat</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Accueil</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Préparation</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50">Passage</th>
                                 <th className="py-4 px-6 text-left text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-50 px-2 text-right">Actions</th>
                              </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-50 bg-white">
                              {(jury.slots || []).map((slot, sIdx) => {
                                 const s = db.students.find(x => x.id === slot.studentId);
                                 
                                 const [h, m] = slot.start.split(':').map(Number);
                                 const total = h * 60 + m;
                                 const formatHours = (mins: number) => {
                                   const hh = Math.floor(mins/60);
                                   const mm = mins % 60;
                                   return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
                                 };

                                 const accueil = formatHours(total - 35);
                                 const prepStart = formatHours(total - 30);
                                 const prepEnd = slot.start;

                                 return (
                                   <React.Fragment key={sIdx}>
                                     {slot.start === '10:20' && (
                                       <tr className="bg-slate-50/50">
                                         <td colSpan={6} className="py-2 px-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                           — Pause : 09:55 à 10:20 —
                                         </td>
                                       </tr>
                                     )}
                                     {slot.start === '13:30' && (
                                       <tr className="bg-slate-50/50">
                                         <td colSpan={6} className="py-2 px-6 text-center text-[10px] font-black uppercase tracking-widest text-slate-400">
                                           — Pause Déjeuner : 12:05 à 13:30 —
                                         </td>
                                       </tr>
                                     )}
                                     <tr key={sIdx} className="hover:bg-indigo-50/20 transition-colors">
                                      <td className="py-4 px-6">
                                         <div className="flex flex-col items-center gap-0.5">
                                            <button 
                                              disabled={sIdx === 0}
                                              onClick={() => moveSlot(jury.id, sIdx, sIdx - 1)}
                                              className="p-1 hover:bg-slate-100 rounded disabled:opacity-30 text-indigo-500"
                                            >
                                              <ChevronUp size={14} />
                                            </button>
                                            <span className="text-[10px] font-black text-slate-400 leading-none">{sIdx + 1}</span>
                                            <button 
                                              disabled={sIdx === jury.slots.length - 1}
                                              onClick={() => moveSlot(jury.id, sIdx, sIdx + 1)}
                                              className="p-1 hover:bg-slate-100 rounded disabled:opacity-30 text-indigo-500"
                                            >
                                              <ChevronDown size={14} />
                                            </button>
                                         </div>
                                      </td>
                                      <td className="py-4 px-6">
                                         <div className="flex flex-col">
                                            <select
                                              value={slot.studentId || ""}
                                              onChange={e => updateSlot(jury.id, sIdx, { studentId: e.target.value })}
                                              className={cn(
                                                "text-xs font-bold bg-transparent border-none p-0 focus:ring-0 w-full",
                                                slot.studentId ? "text-slate-800" : "text-slate-400 italic"
                                              )}
                                            >
                                               <option value="">(Libre)</option>
                                               {db.students.filter(std => {
                                                  const level = getLevelRank(std.classe);
                                                  if (oralConfig.type === 'Français' && level !== 20) return false;
                                                  if (oralConfig.type === 'DNB' && level !== 10) return false;
                                                  if (oralConfig.type === 'Grand Oral' && level !== 30) return false;
                                                  return true;
                                               }).sort((a,b) => a.nom.localeCompare(b.nom)).map(std => {
                                                 const isAssignedElseWhere = oralConfig.juries.some(j => 
                                                   j.slots.some(s => s.studentId === std.id && (j.id !== jury.id || s !== slot))
                                                 );
                                                 return (
                                                   <option key={std.id} value={std.id}>
                                                     {std.nom.toUpperCase()} {std.prenom} ({std.classe}) {isAssignedElseWhere ? '— Déjà affecté' : ''}
                                                   </option>
                                                 );
                                               })}
                                            </select>
                                            {s && <span className="text-[8px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">{s.classe}</span>}
                                         </div>
                                      </td>
                                      <td className="py-4 px-6">
                                         <span className="font-mono text-[11px] font-bold text-slate-600">{accueil}</span>
                                      </td>
                                      <td className="py-4 px-6">
                                         <span className="font-mono text-[10px] text-slate-500">{prepStart} à {prepEnd}</span>
                                      </td>
                                      <td className="py-4 px-6">
                                         <div className="flex flex-col">
                                            <input 
                                              type="time" 
                                              value={slot.start} 
                                              onChange={e => updateSlot(jury.id, sIdx, { start: e.target.value })}
                                              className="text-xs font-mono font-black text-indigo-700 bg-transparent border-none p-0 focus:ring-0"
                                            />
                                            <span className="text-[8px] text-slate-300 font-bold uppercase tracking-widest">Fin: {slot.end}</span>
                                         </div>
                                      </td>
                                      <td className="py-4 px-6 text-right">
                                         <button 
                                           onClick={() => removeSlot(jury.id, sIdx)}
                                           className="p-2 text-slate-300 hover:text-rose-500 transition-colors"
                                         >
                                            <Trash2 size={16} />
                                         </button>
                                      </td>
                                   </tr>
                                  </React.Fragment>
                                );
                              })}
                           </tbody>
                        </table>
                      </div>
                      <button 
                        onClick={() => addSlot(jury.id)}
                        className="flex items-center gap-2 mt-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
                      >
                         <Plus size={14} /> Ajouter un créneau
                      </button>
                   </div>
                 ))}
                 </div>
               )}
             </div>
             ) : (
               <div className="py-24 flex flex-col items-center gap-6 bg-slate-50/50 rounded-[3rem] border-2 border-dashed border-slate-100">
                  <div className="p-5 bg-white rounded-full shadow-sm text-slate-200">
                     <Wand2 size={48} />
                  </div>
                  <div className="text-center">
                     <h4 className="font-black text-slate-400 uppercase tracking-widest text-xs">Aucun planning actif</h4>
                     <p className="text-sm text-slate-300 mt-2">Générez un planning automatique depuis l'onglet "Jurys"</p>
                  </div>
               </div>
             )}
          </div>
        )}
      </div>
    </div>
  );
}
