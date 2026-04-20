import React, { useState } from 'react';
import { DB } from '../../types';
import { Mail, FileText, Printer, AlertTriangle, ClipboardCheck } from 'lucide-react';
import { cn, getComputedSlots } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ConvocStudents({ db, updateDb }: SectionProps) {
  const [convocInfo, setConvocInfo] = useState(db.config.txtConvocInfo || `- Attention : Les aménagements accordés pour cet examen ne préjugent pas de la décision finale qui sera rendue par les services du Rectorat pour l'examen officiel.
- Présence obligatoire 15 minutes avant le début des épreuves.
- Pièce d'identité ou carnet de correspondance obligatoire.
- Sacs et téléphones portables éteints à déposer à l'entrée.
- Toute tentative de fraude sera sanctionnée.
- Le silence est exigé dès l'entrée en salle d'examen.
- La calculatrice est autorisée sauf mention contraire sur le sujet.
- Les sorties anticipées ne sont pas autorisées.`);

  const handleInfoChange = (val: string) => {
    setConvocInfo(val);
    updateDb(prev => ({ ...prev, config: { ...prev.config, txtConvocInfo: val } }));
  };

  const generatePDF = () => {
    if (db.students.length === 0) {
      alert("Aucun élève dans la base.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.students.filter(s => s && s.nom && s.prenom).sort((a,b) => (a.classe || "").localeCompare(b.classe || "") || (a.nom || "").localeCompare(b.nom || "")).forEach((student, idx) => {
      if (idx > 0) doc.addPage();

      // Header - Logo(s)
      if (db.config.logo && db.config.logo.startsWith('data:image')) {
        try {
          doc.addImage(db.config.logo, 'JPEG', 15, 10, 20, 20); 
        } catch (e) {
          try { doc.addImage(db.config.logo, 'PNG', 15, 10, 20, 20); } catch (e2) {}
        }
      }

      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      doc.text(db.config.schoolName || "LFI Victor Hugo Djerba TUNISIE", pageWidth / 2, 20, { align: 'center' });
      
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.examType || "DNB BLANC", pageWidth - 15, 18, { align: 'right' });
      doc.text(`Session ${db.config.year}`, pageWidth - 15, 23, { align: 'right' });

      doc.setFontSize(22);
      doc.setFont("helvetica", "bold");
      doc.text("CONVOCATION", pageWidth / 2, 45, { align: 'center' });

      // Student info box
      doc.setDrawColor(0);
      doc.setLineWidth(0.5);
      doc.rect(15, 55, pageWidth - 30, 25);
      
      doc.setFontSize(14);
      doc.setFont("helvetica", "bold");
      const studentName = `${student.nom.toUpperCase()} ${student.prenom}`;
      doc.text(`Candidat(e) : ${studentName}`, 20, 63);
      doc.text(`Classe : ${student.classe}`, pageWidth / 2 + 30, 63);
      
      const studentRoom = Object.keys(db.distribution).find(room => 
        db.distribution[room] && db.distribution[room].some(s => s.id === student.id)
      ) || "À définir";
      doc.text(`Salle : ${studentRoom}`, pageWidth / 2 + 30, 73);

      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text("Veuillez vous présenter aux épreuves selon le planning ci-dessous :", 15, 90);

      // Exam Table
      const tableData = db.exams.map(exam => {
        const type = student.tt ? 'tt' : 'std';
        const slots = getComputedSlots(exam, type);
        const startTime = slots[0].start;
        const endTime = slots[0].end;
        return [
          new Date(exam.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
          exam.name + (exam.specialty ? ` (${exam.specialty})` : ""),
          startTime,
          endTime
        ];
      });

      (doc as any).autoTable({
        startY: 95,
        head: [['Date', 'Épreuve', 'Début', 'Fin']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [51, 65, 85], textColor: 255 },
        styles: { fontSize: 10, cellPadding: 4 }
      });

      let nextY = (doc as any).lastAutoTable.finalY + 15;

      // Instructions
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("INFORMATIONS :", 15, nextY);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      
      const infoList = convocInfo.split('\n');
      let currentY = nextY + 7;
      infoList.forEach(line => {
          const splitLine = doc.splitTextToSize(line, pageWidth - 35);
          doc.text(splitLine, 20, currentY);
          currentY += (splitLine.length * 5);
      });

      // Special labels
      if (student.labels && student.labels.length > 0) {
          doc.setDrawColor(255, 230, 150);
          doc.setFillColor(255, 250, 230);
          doc.rect(15, Math.min(currentY + 5, pageHeight - 60), pageWidth - 100, 15, 'FD');
          doc.setFont("helvetica", "bold");
          doc.text("Aménagement(s) mis en œuvre :", 20, Math.min(currentY + 11, pageHeight - 54));
          doc.setFont("helvetica", "normal");
          doc.text(`• ${student.labels.join(', ')}`, 20, Math.min(currentY + 17, pageHeight - 48));
      }

      // Signature
      const sigY = pageHeight - 45;
      doc.setFontSize(11);
      doc.text(`Fait à ${db.config.city || "TUNISIE"}, le ${new Date().toLocaleDateString('fr-FR')}`, pageWidth - 20, sigY, { align: 'right' });
      doc.setFont("helvetica", "bold");
      doc.text(`${db.config.director.civ}`, pageWidth - 20, sigY + 8, { align: 'right' });
      doc.text(`${db.config.director.name}`, pageWidth - 20, sigY + 16, { align: 'right' });
    });

    doc.save(`Convocations_Eleves_${db.config.examType}.pdf`);
  };

  const generatePVs = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // Generate one PV per room per exam
    db.exams.forEach((exam, eIdx) => {
        db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, rIdx) => {
            if (eIdx !== 0 || rIdx !== 0) doc.addPage();

            // Divider line for center-fold illusion (dotted)
            doc.setDrawColor(200);
            doc.setLineDashPattern([2, 5], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // LEFT SIDE: Procès-Verbal de Salle
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.text("PROCÈS-VERBAL DE SALLE", 15, 20);
            doc.setFontSize(10);
            doc.text(`${db.config.examType} ${db.config.year}`, 15, 27);

            doc.setDrawColor(0);
            doc.rect(15, 35, (pageWidth / 2) - 30, 20);
            doc.text(`ÉPREUVE : ${exam.name}`, 20, 43);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, 20, 50);
            doc.text(`SALLE : ${room.nom}`, (pageWidth / 4) + 10, 43);

            const inscrits = db.distribution[room.nom]?.length || 0;
            doc.text(`INSCRITS : ${inscrits}`, 15, 70);
            doc.text("PRÉSENTS : .......", 45, 70);
            doc.text("ABSENTS : .......", 75, 70);
            doc.text("RETARDS : .......", 105, 70);

            doc.setFillColor(51, 65, 85);
            doc.rect(15, 78, (pageWidth / 2) - 30, 6, 'F');
            doc.setTextColor(255);
            doc.setFontSize(8);
            doc.text("RELEVÉ NOMINATIF (Absences, Retards, Incidents)", pageWidth / 4, 82, { align: 'center' });
            doc.setTextColor(0);

            (doc as any).autoTable({
                startY: 84,
                head: [['Nom / Prénom du candidat', 'Nature (Abs, Retard) & Motif']],
                body: Array.from({ length: 15 }).map(() => ['', '']),
                theme: 'grid',
                styles: { fontSize: 7, cellPadding: 2 },
                margin: { left: 15, right: pageWidth / 2 + 15 },
                tableWidth: (pageWidth / 2) - 30
            });

            doc.text("Noms et Signatures des Examinateurs / Surveillants :", 15, pageHeight - 45);
            doc.rect(15, pageHeight - 40, (pageWidth / 2) - 30, 25);

            // RIGHT SIDE: Actions & Plannings
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.text(`${db.config.examType} ${db.config.year}`, pageWidth / 2 + 40, 25);
            
            doc.setFontSize(10);
            doc.text(`ÉPREUVE :  ${exam.name.toUpperCase()}`, pageWidth / 2 + 15, 43);
            doc.text(`DATE :  ${new Date(exam.date).toLocaleDateString('fr-FR')}`, pageWidth / 2 + 15, 50);
            doc.text(`SALLE :  ${room.nom}`, pageWidth / 2 + 15, 57);

            if (room.isTT || room.isAmen) {
                doc.setFillColor(142, 68, 173);
                doc.roundedRect(pageWidth - 65, 40, 45, 8, 2, 2, 'F');
                doc.setTextColor(255);
                doc.text("TIERS-TEMPS", pageWidth - 55, 45.5);
                doc.setTextColor(0);
            }

            // Surveillants list
            const type = room.isTT ? 'tt' : 'std';
            const slots = getComputedSlots(exam, type);
            const slot = slots[0]; // Assuming first slot for simplicity in header table
            const plannings = Object.entries(db.planning)
                .filter(([k, v]) => k.startsWith(`${eIdx}_${room.nom}_${type}`))
                .map(([k, v]) => v)
                .join(' / ');
            
            (doc as any).autoTable({
                startY: 65,
                head: [[`Horaires (${type.toUpperCase()})`, 'Surveillants']],
                body: [[`${slot.start} - ${slot.end}`, plannings || "..."]],
                theme: 'grid',
                headStyles: { fillColor: [51, 65, 85] },
                margin: { left: pageWidth / 2 + 15 }
            });

            doc.setFont("helvetica", "bold");
            doc.setTextColor(39, 174, 96);
            doc.text("ACTIONS À RÉALISER :", pageWidth / 2 + 15, 100);
            doc.setTextColor(0);

            const actions = [
                ["Fait", "Description de l'action"],
                ["", "Installation des élèves"],
                ["", "PV de séance"],
                ["", "Vérification du nombre de sujets"],
                ["", "Lecture des consignes à l'attention des candidats"],
                ["", "Règles spécifiques (matériel, téléphone, pagination, etc.)"],
                ["", "Récupération des copies et émargement"],
                ["", "Vérification de la pagination"],
                ["", "Tri des copies dans l'ordre de la liste d'émargement"],
                ["", "Dépôt des copies au secrétariat dès la fin de l'épreuve"]
            ];

            (doc as any).autoTable({
                startY: 105,
                body: actions.slice(1),
                head: [actions[0]],
                theme: 'grid',
                styles: { fontSize: 8 },
                columnStyles: { 0: { cellWidth: 10 } },
                margin: { left: pageWidth / 2 + 15 }
            });

            // NEW PAGE FOR CONSIGNES (Images 2/4/6/8 show them on back)
            doc.addPage();
            doc.setDrawColor(200);
            doc.setLineDashPattern([2, 5], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // Back Page Left: Consignes Surveillants
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(41, 128, 185);
            doc.text("CONSIGNES SURVEILLANTS", pageWidth / 4, 15, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            const consSurv = [
                "1. ACCUEIL ET INSTALLATION",
                "- Les surveillants installent les élèves.",
                "- Les surveillants de salle procèdent à l'appel sur Pronote et notent également sur le PV le nom des absents.",
                "- Le surveillant lit le document intitulé « consignes à l'attention des candidats » et vérifie les pièces d'identité et convocations.",
                "- En cas de non-présentation de la pièce d'identité, le surveillant inscrit le nom de l'élève sur le procès-verbal.",
                "",
                "2. PENDANT L'ÉPREUVE",
                "- Les élèves ne tiennent pas compte des sonneries mais des horaires prévus et inscrits sur leur convocation.",
                "- Les élèves et les surveillants de salle doivent être présents dans les salles 5 minutes avant l'horaire prévu (15 min pour la 1ère épreuve).",
                "- Les sujets seront dans les casiers des surveillants ou remis en mains propres.",
                "",
                "3. FIN D'ÉPREUVE ET COPIES",
                "- Les élèves émargent avant de sortir.",
                "- Les copies classées dans l'ordre de la liste d'émargement sont à ramener au secrétariat dès la fin des épreuves."
            ];
            doc.text(consSurv, 15, 30);

            // Back Page Right: Consignes Candidats
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(211, 84, 0);
            doc.text("CONSIGNES AUX CANDIDATS", (3 * pageWidth / 4), 15, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(8);
            doc.setFont("helvetica", "italic");
            doc.text("(À lire à haute voix)", (3 * pageWidth / 4), 22, { align: 'center' });
            doc.setFont("helvetica", "normal");
            
            const consCand = [
                "NOTE À LIRE AUX CANDIDATS AVANT LE DÉBUT DE CHAQUE ÉPREUVE :",
                "",
                "\"Toute communication entre candidats pendant les épreuves, toute utilisation d'informations ou de",
                "documents non autorisés, ainsi que toute substitution d'identité seront considérées comme des éléments",
                "constitutifs de fraude.",
                "",
                "Pendant les épreuves :",
                "- Les téléphones portables doivent être ÉTEINTS et placés au fond du cartable.",
                "- Le cartable est placé au fond de la salle ou à l'entrée.",
                "- Aucun échange de matériel n'est autorisé.",
                "",
                "Aucune sortie anticipée n'est autorisée. Vous devez rester assis et silencieux jusqu'à la fin de l'épreuve",
                "par respect pour vos camarades.\""
            ];
            doc.text(consCand, pageWidth / 2 + 15, 35);
        });
    });

    doc.save(`PV_Salles_${db.config.examType}.pdf`);
  };

  const generatePochettes = () => {
    const doc = new jsPDF({
      orientation: 'landscape',
      format: 'a3'
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    
    db.rooms.filter(r => db.distribution[r.nom]?.length > 0).forEach((room, idx) => {
      if (idx > 0) doc.addPage();
      
      // Border
      doc.setLineWidth(1.5);
      doc.setDrawColor(51, 65, 85);
      doc.rect(15, 15, pageWidth - 30, pageHeight - 30);
      
      // Logo
      if (db.config.logo) {
         try { doc.addImage(db.config.logo, 'PNG', pageWidth/2 - 20, 25, 40, 40); } catch(e){}
      }

      doc.setFontSize(14);
      doc.setFont("helvetica", "normal");
      doc.text(db.config.schoolName, pageWidth / 2, 75, { align: 'center' });
      
      doc.setFontSize(60);
      doc.setFont("helvetica", "bold");
      doc.text(room.nom, pageWidth / 2, 110, { align: 'center' });
      
      doc.setFontSize(24);
      doc.text(`${db.config.examType} ${db.config.year}`, pageWidth / 2, 130, { align: 'center' });
      
      doc.setFontSize(20);
      doc.text(`EFFECTIF : ${db.distribution[room.nom]?.length} ÉLÈVES`, pageWidth / 2, 150, { align: 'center' });
      
      if (room.isTT || room.isAmen) {
        doc.setFillColor(243, 244, 246);
        doc.roundedRect(pageWidth / 2 - 60, 160, 120, 20, 5, 5, 'F');
        doc.setFont("helvetica", "bold");
        doc.text("SALLE AMÉNAGÉE / T.T", pageWidth / 2, 174, { align: 'center' });
      }

      // Student list for that room in 2 columns if many
      const students = [...(db.distribution[room.nom] || [])].sort((a,b) => a.nom.localeCompare(b.nom));
      const studentData = students.map((s, i) => [i + 1, s.nom.toUpperCase(), s.prenom, s.classe, '']);
      
      (doc as any).autoTable({
        startY: 190,
        head: [['N°', 'NOM', 'PRÉNOM', 'CLASSE', 'ÉMARGEMENT']],
        body: studentData,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], fontSize: 12, halign: 'center' },
        styles: { fontSize: 11, cellPadding: 4, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 20, halign: 'center' },
          4: { cellWidth: 60 }
        },
        margin: { left: 40, right: 40 }
      });
    });
    
    doc.save(`Pochettes_A3_${db.config.examType}.pdf`);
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
          <label className="block text-xs font-black text-slate-400 uppercase tracking-[0.2em] ml-1">
            Consignes & Mentions Légales
          </label>
          
          <div className="relative group">
            <textarea 
              value={convocInfo}
              onChange={(e) => handleInfoChange(e.target.value)}
              className="w-full h-96 p-6 bg-slate-50 border-none rounded-[2rem] font-sans text-sm leading-relaxed text-slate-600 focus:ring-2 focus:ring-indigo-500/20 outline-none transition-all shadow-inner placeholder:text-slate-300"
              placeholder="Saisissez ici les consignes officielles..."
            />
            <div className="absolute top-4 right-4 text-[10px] font-bold text-slate-300 group-focus-within:text-indigo-400 transition-colors uppercase tracking-widest">
              Édition active
            </div>
          </div>
        </div>
        
        <div className="p-10 bg-indigo-50/30 rounded-[3rem] border border-indigo-100/50 text-center">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto mb-8">
                <button 
                  onClick={generatePochettes}
                  className="flex items-center justify-center gap-4 py-5 bg-white text-slate-800 border border-slate-200 rounded-[2rem] font-black uppercase tracking-tighter text-sm hover:shadow-xl hover:shadow-indigo-200/40 hover:border-indigo-200 active:scale-95 transition-all group"
                >
                  <div className="p-2 bg-slate-100 rounded-xl text-slate-400 group-hover:text-indigo-600 group-hover:bg-indigo-50 transition-colors">
                      <FileText size={20} />
                  </div>
                  Impression Pochettes
                </button>

                <button 
                  onClick={generatePVs}
                  className="flex items-center justify-center gap-4 py-5 bg-white text-slate-800 border border-slate-200 rounded-[2rem] font-black uppercase tracking-tighter text-sm hover:shadow-xl hover:shadow-indigo-200/40 hover:border-indigo-200 active:scale-95 transition-all group"
                >
                  <div className="p-2 bg-slate-100 rounded-xl text-slate-400 group-hover:text-rose-600 group-hover:bg-rose-50 transition-colors">
                      <ClipboardCheck size={20} />
                  </div>
                  Générer PV de Salle
                </button>
                
                <button 
                  onClick={generatePDF}
                  className="flex items-center justify-center gap-4 py-5 bg-indigo-600 text-white rounded-[2rem] font-black uppercase tracking-tighter text-sm hover:bg-indigo-700 hover:shadow-xl hover:shadow-indigo-500/30 active:scale-95 transition-all group shadow-lg shadow-indigo-100"
                >
                  <div className="p-2 bg-white/10 rounded-xl group-hover:scale-110 transition-transform">
                      <Printer size={20} />
                  </div>
                  Générer Convocations
                </button>
            </div>
            
            <div className="inline-flex items-center gap-3 text-amber-600 font-black text-[10px] uppercase tracking-widest bg-amber-50 px-6 py-3 rounded-2xl border border-amber-100/50">
              <AlertTriangle size={14} className="animate-pulse" />
              Impression Recto-Verso (Bords longs) recommandée
            </div>
        </div>
      </div>
    </div>
  );
}
