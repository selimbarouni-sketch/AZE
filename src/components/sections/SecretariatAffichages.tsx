import { drawImageFit } from '../../lib/pdfImage';
import React from 'react';
import { DB } from '../../types';
import { roomActiveFor, roomsInUse } from '../../domain/examDistribution';
import { contextFromDb } from '../../domain/context';
import { buildNeeds } from '../../domain/surveillance';
import { listesAffichage, longDate, proceVerbaux, listesEmargementParSalle } from '../../lib/officialDocs';
import { LayoutGrid, Printer, Users, ClipboardCheck, BarChart3, FileText, Calendar } from 'lucide-react';
import { getLevelRank, getComputedSlots, toMin, addMinutes, shuffleArray, cn } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { NIVEAUX, NIVEAU_LABELS, Niveau, distributionFor, takesExam, examWindows, overlaps } from '../../domain/enrollment';
import { exportEmargements, exportEtiquettes } from '../../lib/listesNiveau';
import { buildSpeEmargement, buildSpeRoomRecap, buildSpeCounts, buildExamEffectifs, buildSujetsParSalle, sujetsParSalle, SujetSalleRow } from '../../lib/specialites';
import { studentSpecialtyFor } from '../../domain/disciplines';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SecretariatAffichages({ db }: SectionProps) {
  const [classFilter, setClassFilter] = React.useState<string>('ALL');
  const [examFilter, setExamFilter] = React.useState<string>('ALL');
  const [roomFilter, setRoomFilter] = React.useState<string>('ALL');
  const [dayFilter, setDayFilter] = React.useState<string>('ALL');
  const [listExam, setListExam] = React.useState<string>('ALL');
  const [listRoom, setListRoom] = React.useState<string>('ALL');
  const [sujetRows, setSujetRows] = React.useState<SujetSalleRow[] | null>(null);
  const [sujetsValides, setSujetsValides] = React.useState<Set<string>>(new Set());

  const classes = Array.from(new Set(db.students.map(s => s.classe).filter(Boolean))).sort();
  const examNames = Array.from(new Set(db.exams.map(e => e.name).filter(Boolean))).sort();
  const rooms = Array.from(new Set(db.rooms.map(r => r.nom).filter(Boolean))).sort();
  const days = Array.from(new Set(db.exams.map(e => e.date).filter(Boolean))).sort();
  
  const generateListesEmargement = () => {
    // Procès-verbaux officiels (src/lib/officialDocs.ts) : une page par salle et par épreuve,
    // uniquement les candidats qui passent l'épreuve, signatures des surveillants et visa de la direction
    proceVerbaux(db, { examName: examFilter !== 'ALL' ? examFilter : undefined, classe: classFilter !== 'ALL' ? classFilter : undefined }, `PV_presence_${db.session?.label || db.config.examType}.pdf`);
  };

  const generateEmargementReference = () => {
    listesEmargementParSalle(db, `Emargement_Par_Salle_${db.session?.label || db.config.examType}.pdf`);
  };

  const generateEmargementNiveau = (n: Niveau) => {
    if (!exportEmargements(db, n, `Emargement_${NIVEAU_LABELS[n]}_${db.config.year}.pdf`)) {
      alert(`Aucun candidat de niveau ${NIVEAU_LABELS[n]} dans les épreuves de cette session.`);
    }
  };

  const generateEtiquettesNiveau = (n: Niveau) => {
    if (!exportEtiquettes(db, n, `Etiquettes_${NIVEAU_LABELS[n]}_${db.config.year}.pdf`)) {
      alert(`Aucun candidat de niveau ${NIVEAU_LABELS[n]} dans les épreuves de cette session.`);
    }
  };

  const preparerTableauSujets = () => {
    const rows = sujetsParSalle(db);
    if (!rows.length) { alert("Aucune épreuve avec des candidats affectés ou à affecter."); return; }
    setSujetRows(rows);
    setSujetsValides(new Set());
  };

  const validerSujet = (id: string, checked: boolean) => {
    setSujetsValides(previous => {
      const next = new Set(previous);
      if (checked) next.add(id); else next.delete(id);
      return next;
    });
  };

  const imprimerTableauSujets = () => {
    if (!sujetRows?.length) return;
    const latest = sujetsParSalle(db);
    if (JSON.stringify(latest.map(r => [r.id, r.total, r.tt])) !== JSON.stringify(sujetRows.map(r => [r.id, r.total, r.tt]))) {
      alert("Les données des candidats ou des salles ont changé. Recrée le tableau avant de le valider.");
      setSujetRows(latest);
      setSujetsValides(new Set());
      return;
    }
    if (sujetRows.some(r => !sujetsValides.has(r.id))) {
      alert("Valide chaque ligne du tableau avant de produire le PDF.");
      return;
    }
    const doc = buildSujetsParSalle(db, sujetRows);
    if (!doc) { alert("Aucun sujet à préparer."); return; }
    doc.save(`Sujets_Specialites_${db.config.year}.pdf`);
  };

  const generateSpe = (build: (d: typeof db) => ReturnType<typeof buildSpeEmargement>, name: string) => {
    const doc = build(db);
    if (!doc) { alert("Aucune épreuve de spécialité avec des candidats. Vérifiez « Épreuves et horaires » et « Spécialités de Terminale »."); return; }
    doc.save(`${name}_${db.config.year}.pdf`);
  };

  /** Effectifs des candidats de Terminale par spécialité, séparés par épreuve/journée. */
  const generateTerminaleSpecialtyCounts = () => {
    const doc = buildSpeCounts(db);
    if (!doc) {
      alert("Aucun effectif de spécialité de Terminale à exporter. Vérifiez les choix de spécialités et les inscriptions aux épreuves.");
      return;
    }
    doc.save(`Effectifs_Terminale_Par_Specialite_${db.config.year}.pdf`);
  };



  /** Listes de portes : une page par jour, par épreuve et par salle (src/lib/officialDocs.ts). */
  const generateCorridorLists = () => {
    const hasDistribution = roomsInUse(db.distribution, db.distributionParEpreuve).size > 0;
    if (!hasDistribution) {
      alert("Erreur : Aucune répartition d'élèves par salle. Vous devez répartir les élèves avant d'imprimer les listes d'affichage.");
      return;
    }
    const suffix = [dayFilter !== 'ALL' && dayFilter, listExam !== 'ALL' && listExam, listRoom !== 'ALL' && `salle ${listRoom}`].filter(Boolean).join('_');
    listesAffichage(db, {
      date: dayFilter !== 'ALL' ? dayFilter : undefined,
      examName: listExam !== 'ALL' ? listExam : undefined,
      room: listRoom !== 'ALL' ? listRoom : undefined,
    }, `Listes_Affichage_Salles_${db.session?.label || db.config.examType}${suffix ? `_${suffix}` : ''}.pdf`);
  };

  const generateStatsSalles = () => {
    const doc = buildExamEffectifs(db);
    if (!doc) { alert("Aucune épreuve avec des candidats à récapituler."); return; }
    doc.save(`Recapitulatif_Effectifs_${db.session?.label || db.config.examType}.pdf`);
  };

  const generateDailySurvRecapByRoom = () => {
      const ctx = contextFromDb(db);
      const needs = buildNeeds(ctx, ctx);
      const dates = Array.from(new Set(db.exams.map(e => e.date).filter(Boolean))).sort();
      const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const inUse = roomsInUse(db.distribution, db.distributionParEpreuve);
      let pageCount = 0;

      dates.forEach(date => {
          const rows: string[][] = [];
          db.rooms.filter(room => inUse.has(room.nom)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })).forEach(room => {
              db.exams.filter(exam => exam.date === date && roomActiveFor(exam, room, db.distributionParEpreuve)).forEach(exam => {
                  const candidates = distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam)[room.nom] || [];
                  if (!candidates.some(student => takesExam(student, exam))) return;
                  const windows = [...examWindows(exam, 'std'), ...examWindows(exam, 'tt')];
                  const assigned = [...new Set(needs
                      .filter(need => need.room === room.nom && windows.some(window => overlaps(window, need)))
                      .map(need => ctx.planning[need.key])
                      .filter((name): name is string => !!name))];
                  rows.push([
                      room.nom,
                      exam.name,
                      exam.time || windows.map(w => w.start).map(m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`).join(', '),
                      assigned.length ? assigned.join('\n') : 'AFFECTATION À COMPLÉTER'
                  ]);
              });
          });
          if (!rows.length) return;
          if (pageCount > 0) doc.addPage();
          pageCount++;
          doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
          doc.text('RÉCAPITULATIF JOURNALIER DES SURVEILLANTS PAR SALLE', pageWidth / 2, 18, { align: 'center' });
          doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
          const dateLabel = new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
          doc.text(dateLabel.toLocaleUpperCase('fr-FR'), pageWidth / 2, 26, { align: 'center' });
          if (db.config.logo) {
              try { drawImageFit(doc, db.config.logo, { x: 14, y: 8, w: 35, h: 13 }, 'left', 'top'); } catch { /* logo facultatif */ }
          }
          autoTable(doc, {
              startY: 34,
              head: [['Salle', 'Épreuve', 'Horaire', 'Surveillant(s) affecté(s)']],
              body: rows,
              theme: 'grid',
              headStyles: { fillColor: [31, 41, 55], halign: 'center' },
              styles: { fontSize: 9, cellPadding: 3, overflow: 'linebreak', valign: 'middle' },
              columnStyles: { 0: { cellWidth: 28, fontStyle: 'bold', halign: 'center' }, 1: { cellWidth: 58 }, 2: { cellWidth: 30, halign: 'center' }, 3: { cellWidth: 'auto' } }
          });
      });
      if (!pageCount) {
          alert("Aucune affectation de surveillance exploitable pour les dates et salles de cette session. Vérifiez le planning et les répartitions par épreuve.");
          return;
      }
      doc.save(`Recap_Journalier_Surveillants_Par_Salle_${db.config.examType}.pdf`);
  };


  const generateSeatingPlans = () => {
    const hasDistribution = roomsInUse(db.distribution, db.distributionParEpreuve).size > 0;
    if (!hasDistribution) {
        alert("Erreur : Aucune répartition d'élèves. Impossible de générer les plans de salle.");
        return;
    }

    const doc = new jsPDF({ orientation: 'portrait' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam) => {
        // Répartition propre à l'épreuve si elle en a une, sinon salles habituelles
        const dist = distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam);
        Object.keys(dist).forEach((roomName) => {
            const rawStudents = (dist[roomName] || []).filter(s => {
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


  const generatePVSallesA3 = () => {
        if (db.exams.length === 0) {
            alert("Erreur : Aucune épreuve n'est configurée dans la base de données.");
            return;
        } else if (db.students.length === 0) {
            alert("Erreur : Aucun élève n'est présent dans la base de données.");
            return;
        }
        
        const hasDistribution = roomsInUse(db.distribution, db.distributionParEpreuve).size > 0;
        if (!hasDistribution) {
            alert("Erreur : Aucune répartition d'élèves n'a été trouvée. Veuillez effectuer la répartition des élèves par salle avant de générer les Procès-Verbaux.");
            return;
        }

        const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const halfWidth = pageWidth / 2;

        const dates = Array.from(new Set(db.exams.map(e => e.date))).sort();

        // Spécialité réellement passée à cette séance : jamais une spécialité choisie au hasard.
        // La philosophie ne porte pas de spécialité sur le PV.
        const getResSpec = (s: any, exam: any) => {
            if (getLevelRank(s.classe) !== 30 || /philo(sophie)?/i.test(`${exam.name} ${exam.discipline || ''}`)) return "";
            const explicit = studentSpecialtyFor(s, exam);
            if (explicit) return explicit;
            const examName = String(exam.name || '').toLowerCase();
            if (/spécialité\s*1|spé\s*1/.test(examName)) return s.specialty1 || s.specialty || "";
            if (/spécialité\s*2|spé\s*2/.test(examName)) return s.specialty2 || "";
            if (exam.specialty) return exam.specialty;
            const choices = [s.specialty1, s.specialty2, s.specialty].filter(Boolean);
            return choices.find((spec: string) => examName.includes(String(spec).toLowerCase())) || "";
        };

        db.exams.forEach((exam) => {
            // Répartition propre à l'épreuve si elle en a une, sinon salles habituelles
            const dist = distributionFor(db.students, db.distribution, db.distributionParEpreuve, exam);
            if (examFilter !== 'ALL' && exam.name !== examFilter) return;
            if (exam.name.toLowerCase().includes('dictée')) return; 
            const dayIdx = dates.indexOf(exam.date);

            db.rooms.filter(r => dist[r.nom]?.length > 0).forEach((room) => {
                if (roomFilter !== 'ALL' && room.nom !== roomFilter) return;

                // La liste de la salle est filtrée sur l'inscription réelle à CETTE épreuve.
                // Ne jamais filtrer sur exam.specialty seul : les choix de spécialité peuvent être individuels.
                let students = [...(dist[room.nom] || [])].filter(student => takesExam(student, exam));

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
                    try { drawImageFit(doc, db.config.logo, { x: halfWidth + (halfWidth - 80)/2, y: 25, w: 80, h: 12 }, 'center', 'top'); } catch(e){}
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
                
                doc.setFont("helvetica", "bold");
                doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                const rawRoomNom = room.nom.replace(/SALLE/gi, "").trim().toUpperCase();
                const roomLabel = `SALLE ${rawRoomNom}`;
                // Ajuster automatiquement la police à la largeur intérieure du cadre (notamment salle polyvalente).
                const roomBoxWidth = halfWidth - 80;
                let roomFontSize = 42;
                doc.setFontSize(roomFontSize);
                while (roomFontSize > 16 && doc.getTextWidth(roomLabel) > roomBoxWidth - 12) {
                    roomFontSize -= 2;
                    doc.setFontSize(roomFontSize);
                }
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



            });
        });

        doc.deletePage(1);
        doc.save(`PV_SALLES_A3_STYLED_${db.config.examType}.pdf`);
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

            {/* Spécialités de Terminale */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-amber-500 mb-6">
                    <LayoutGrid size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Spécialités et sujets par salle</h4>
                <p className="text-sm text-slate-500 mb-8 max-w-xs">Proposition de regroupement des spécialités de Terminale et tableau des quantités de sujets pour le DNB, la 2nde, la 1re et la Terminale.</p>
                <div className="w-full space-y-2">
                  <button onClick={() => generateSpe(buildSpeEmargement, 'Emargement_Specialites')} className="w-full flex items-center justify-center gap-3 py-3 bg-amber-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-700">
                    <Printer size={16} />Émargement par spécialité
                  </button>
                  <button onClick={() => generateSpe(buildSpeRoomRecap, 'Recap_Salle_Specialite')} className="w-full flex items-center justify-center gap-3 py-3 bg-amber-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-amber-700">
                    <Printer size={16} />Récap intelligent salle × spécialité
                  </button>
                  <button onClick={generateTerminaleSpecialtyCounts} className="w-full flex items-center justify-center gap-3 py-3 bg-indigo-700 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-800">
                    <BarChart3 size={16} />Effectifs Terminale par spécialité
                  </button>
                  <button onClick={preparerTableauSujets} className="w-full flex items-center justify-center gap-3 py-3 bg-slate-800 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900">
                    <ClipboardCheck size={16} />Préparer et valider les sujets par salle
                  </button>
                </div>
            </div>

            {sujetRows && (
              <div className="col-span-full bg-white border border-amber-200 rounded-2xl p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h4 className="font-black text-slate-800 uppercase tracking-tight">Validation des sujets à préparer</h4>
                    <p className="text-xs text-slate-500 mt-1">Vérifie chaque quantité par épreuve, niveau, matière et salle. Le PDF reste bloqué tant que toutes les lignes ne sont pas validées.</p>
                  </div>
                  <div className="text-xs font-bold text-slate-600">{sujetsValides.size} / {sujetRows.length} lignes validées</div>
                </div>
                <div className="max-h-[28rem] overflow-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-100 text-slate-600">
                      <tr>
                        <th className="p-2 text-left">Date / Épreuve</th><th className="p-2">Niveau</th><th className="p-2">Salle</th>
                        <th className="p-2 text-left">Matière / spécialité</th><th className="p-2">Sujets</th><th className="p-2">Dont TT</th><th className="p-2">Valider</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sujetRows.map(row => (
                        <tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50">
                          <td className="p-2"><div className="font-bold">{longDate(row.exam.date)}</div><div className="text-slate-500">{row.exam.name}</div></td>
                          <td className="p-2 text-center">{row.level}</td><td className="p-2 text-center font-bold">{row.room}</td>
                          <td className="p-2">{row.subject}</td><td className="p-2 text-center font-black">{row.total}</td><td className="p-2 text-center">{row.tt}</td>
                          <td className="p-2 text-center"><input aria-label={`Valider ${row.exam.name}, ${row.level}, salle ${row.room}, ${row.subject}`} type="checkbox" checked={sujetsValides.has(row.id)} onChange={e => validerSujet(row.id, e.target.checked)} className="h-4 w-4 accent-emerald-600" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap justify-end gap-2 mt-4">
                  <button onClick={() => { setSujetRows(null); setSujetsValides(new Set()); }} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold">Fermer</button>
                  <button disabled={sujetsValides.size !== sujetRows.length} onClick={imprimerTableauSujets} className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-black disabled:opacity-40 disabled:cursor-not-allowed"><Printer size={14} className="inline mr-2" />Valider et produire le PDF</button>
                </div>
              </div>
            )}

            {/* Recap Effectifs */}
            {/* Effectifs par matière */}
            <div className="p-6 bg-white rounded-2xl border border-slate-200 flex flex-col items-center text-center">
                <div className="p-3 bg-emerald-50 rounded-xl text-emerald-700 mb-4"><BarChart3 size={28} /></div>
                <h4 className="font-bold text-slate-800 text-base mb-2">Effectifs par matière</h4>
                <p className="text-sm text-slate-500 mb-5 max-w-xs">Nombre de candidats par épreuve, salle et classe, avec le total et les tiers-temps.</p>
                <button onClick={generateStatsSalles} className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-700 text-white rounded-xl font-bold text-sm hover:bg-emerald-800"><Printer size={16} /> Imprimer le récapitulatif</button>
            </div>

            {/* Listes Affichage */}
            <div className="p-8 bg-slate-50 rounded-[2.5rem] border border-slate-100 flex flex-col items-center text-center">
                <div className="p-4 bg-white rounded-full shadow-sm text-indigo-500 mb-6">
                    <Users size={32} />
                </div>
                <h4 className="font-black text-slate-800 uppercase tracking-tighter text-lg mb-2">Listes Affichage</h4>
                <p className="text-sm text-slate-500 mb-4 max-w-xs">
                    Une page par jour, par épreuve et par salle : seuls les candidats de l'épreuve, avec leur horaire (tiers-temps compris).
                </p>
                <div className="w-full mb-6 text-left space-y-2">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Jour</label>
                    <select aria-label="Jour des listes d'affichage" value={dayFilter} onChange={e => setDayFilter(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-indigo-500 outline-none">
                        <option value="ALL">TOUS LES JOURS</option>
                        {days.map(d => <option key={d} value={d}>{longDate(d)}</option>)}
                    </select>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Épreuve</label>
                    <select aria-label="Épreuve des listes d'affichage" value={listExam} onChange={e => setListExam(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-indigo-500 outline-none">
                        <option value="ALL">TOUTES LES ÉPREUVES</option>
                        {Array.from(new Set(db.exams.filter(e => dayFilter === 'ALL' || e.date === dayFilter).map(e => e.name))).sort().map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest">Salle</label>
                    <select aria-label="Salle des listes d'affichage" value={listRoom} onChange={e => setListRoom(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold focus:ring-2 focus:ring-indigo-500 outline-none">
                        <option value="ALL">TOUTES LES SALLES</option>
                        {rooms.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                </div>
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
                    PV de présence et émargement
                </button>
                <button
                  onClick={generateEmargementReference}
                  className="w-full mt-3 flex items-center justify-center gap-3 py-4 bg-blue-800 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-900 transition-all shadow-lg active:scale-95"
                >
                  <Printer size={16} />
                  Listes par journée et par salle (modèle officiel)
                </button>
                {/* Modèles de l'établissement, par niveau : émargement en paysage, étiquettes de table 2 × 4 */}
                <div className="grid grid-cols-3 gap-2 w-full mt-4">
                  {NIVEAUX.map(n => (
                    <div key={n} className="flex flex-col gap-2">
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">{NIVEAU_LABELS[n]}</span>
                      <button onClick={() => generateEmargementNiveau(n)} className="py-2.5 bg-white text-rose-600 border border-rose-100 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-rose-50 transition-all active:scale-95">Émargements</button>
                      <button onClick={() => generateEtiquettesNiveau(n)} className="py-2.5 bg-white text-sky-700 border border-sky-100 rounded-xl font-bold uppercase tracking-widest text-[8px] hover:bg-sky-50 transition-all active:scale-95">Étiquettes</button>
                    </div>
                  ))}
                </div>
            </div>
        </div>
      </div>
    </div>
  );
}
