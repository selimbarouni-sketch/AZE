import React from 'react';
import { DB, Student } from '../../types';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ClipboardList, BookOpen, Package, Printer, FileText } from 'lucide-react';
import { getComputedSlots, getLevelRank } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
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
    const doc = new jsPDF({ orientation: 'portrait', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // PAGE 1: TITLE & LOGISTICS
    doc.setLineWidth(2);
    doc.setDrawColor(51, 65, 85);
    doc.rect(15, 15, pageWidth - 30, pageHeight - 30);

    if (db.config.logo && db.config.logo.startsWith('data:image')) {
        try { doc.addImage(db.config.logo, 'JPEG', pageWidth / 2 - 15, 20, 30, 30); } catch(e){}
    }

    doc.setFontSize(28);
    doc.setFont("helvetica", "bold");
    doc.text("POCHETTE D'ORGANISATION", pageWidth / 2, 65, { align: 'center' });
    doc.setFontSize(20);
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
        startY: 110,
        head: [['Indicateur de pilotage', 'Valeur session']],
        body: body,
        theme: 'striped',
        headStyles: { fillColor: [31, 41, 55], fontSize: 12 },
        styles: { fontSize: 11, cellPadding: 8 },
        margin: { left: 20, right: 20 }
    });

    // PAGE 2: CONSIGNES
    doc.addPage();
    doc.setLineWidth(1.5);
    doc.setDrawColor(51, 65, 85);
    doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text("CONSIGNES D'ORGANISATION GÉNÉRALE", pageWidth / 2, 30, { align: 'center' });
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    const lines = (db.config.txtPochetteOrga || "Aucune consigne spécifique.").split('\n');
    let currentY = 50;
    lines.forEach(line => {
        const splitLine = doc.splitTextToSize(line, pageWidth - 40);
        doc.text(splitLine, 20, currentY);
        currentY += (splitLine.length * 6) + 2;
    });

    doc.save(`Organisation_Generale_${db.config.examType}.pdf`);
  };

  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex justify-center mb-6">
        <div className="p-4 bg-indigo-50 rounded-full text-indigo-600">
          <ClipboardList size={40} />
        </div>
      </div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes d'Organisation (A3)</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto mb-8">Génération du document de pilotage général au format A3.</p>
      <button 
        onClick={generatePDF}
        className="flex items-center justify-center gap-3 py-4 px-10 bg-indigo-600 text-white rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 active:scale-95 mx-auto"
      >
        <Printer size={16} />
        Générer Document A3
      </button>
    </div>
  ); 
}

export function SecretariatMatieres({ db }: SectionProps) { 
  const generatePDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a3' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    db.exams.forEach((exam, eIdx) => {
        Object.keys(db.distribution).forEach((roomName) => {
            const room = db.rooms.find(r => r.nom === roomName);
            if (!room || !db.distribution[roomName]?.length) return;

            // SIDE 1: [PV | ROADMAP]
            doc.addPage();
            doc.setDrawColor(220);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);

            // LOGO ITERATION: One for each A4 half
            if (db.config.logo) {
                const logoSize = 40;
                try { doc.addImage(db.config.logo, 'PNG', pageWidth/4 - logoSize/2, 12, logoSize, logoSize * 0.75); } catch(e){}
                try { doc.addImage(db.config.logo, 'PNG', pageWidth*0.75 - logoSize/2, 12, logoSize, logoSize * 0.75); } catch(e){}
            }

            // LEFT HALF: COVER / ROOM INFO
            const leftX = 15;
            doc.setFontSize(26);
            doc.setFont("helvetica", "bold");
            doc.text(`${db.config.examType} ${db.config.year}`, pageWidth / 4, 52, { align: 'center' });
            
            doc.setFontSize(14);
            doc.text("POCHETTE D'ORGANISATION (COPIES)", pageWidth / 4, 65, { align: 'center' });

            doc.setDrawColor(0);
            doc.setLineWidth(1);
            doc.rect(leftX, 75, (pageWidth / 2) - 30, 40);
            doc.setFontSize(12);
            doc.text(`ÉPREUVE : ${exam.name.toUpperCase()}`, leftX + 10, 88);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, leftX + 10, 98);
            doc.setFontSize(18);
            doc.text(`SALLE : ${room.nom}`, leftX + 10, 110);

            if (room.isTT) {
                doc.setDrawColor(147, 51, 234);
                doc.rect(pageWidth / 2 - 65, 78, 50, 12);
                doc.setTextColor(147, 51, 234);
                doc.setFontSize(12);
                doc.text("TIERS-TEMPS", pageWidth / 2 - 40, 86, { align: 'center' });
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
                startY: 125,
                head: [['Horaire', 'Surveillants']],
                body: schedule,
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55] },
                styles: { fontSize: 10, cellPadding: 5 },
                margin: { left: leftX },
                tableWidth: (pageWidth / 2) - 30
            });

            // RIGHT HALF: PV (LISTE D'ÉMARGEMENT)
            const rightX = pageWidth / 2 + 15;
            doc.setFontSize(20);
            doc.setFont("helvetica", "bold");
            doc.text("PROCÈS-VERBAL DE SALLE", pageWidth * 0.75, 52, { align: 'center' });
            doc.setFontSize(10);
            doc.text(`${db.config.examType} - ${exam.name}`, rightX, 62);
            doc.text(`Salle: ${room.nom} | Date: ${new Date(exam.date).toLocaleDateString('fr-FR')}`, rightX, 68);

            autoTable(doc, {
                startY: 75,
                head: [['#', 'Nom & Prénom', 'T.Temps', 'Répétiteur']],
                body: (db.distribution[roomName] || []).sort((a, b) => {
                    const rankA = getLevelRank(a.classe);
                    const rankB = getLevelRank(b.classe);
                    if (rankA !== rankB) return rankA - rankB;
                    return a.nom.localeCompare(b.nom);
                }).map((s, i) => [
                    i+1, 
                    `${s.nom.toUpperCase()} ${s.prenom}`, 
                    s.tt ? 'OUI' : 'NON', 
                    s.profRepetiteur || ''
                ]),
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55], fontSize: 10 },
                styles: { fontSize: 9, cellPadding: 3 },
                margin: { left: rightX },
                tableWidth: (pageWidth / 2) - 30
            });

            autoTable(doc, {
                startY: (doc as any).lastAutoTable.finalY + 12,
                head: [['RELEVÉ DES INCIDENTS / ABSENCES']],
                body: Array.from({ length: 6 }).map(() => ['', '']),
                theme: 'grid',
                styles: { fontSize: 8 },
                headStyles: { fillColor: [13, 148, 136] },
                margin: { left: rightX },
                tableWidth: (pageWidth / 2) - 30
            });

            // SIDE 2 (BACK)
            doc.addPage();
            doc.setDrawColor(220);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);

            if (db.config.logo) {
                const logoSize = 30;
                try { doc.addImage(db.config.logo, 'PNG', pageWidth/4 - logoSize/2, 12, logoSize, logoSize * 0.75); } catch(e){}
                try { doc.addImage(db.config.logo, 'PNG', pageWidth*0.75 - logoSize/2, 12, logoSize, logoSize * 0.75); } catch(e){}
            }

            // LEFT HALF of BACK: TAF
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.text("TRAVAIL À FAIRE (TAF)", pageWidth / 4, 52, { align: 'center' });
            
            const tafRows = [
                ["Vérification présence", "Appel Pronote et PV"],
                ["Installation", "Candidats espacés (1m)"],
                ["Consignes", "Sacs fermés, portables éteints"],
                ["Sujets", "Ne pas retourner avant le signal"],
                ["Sorties", "Interdites avant 1 heure"],
                ["Fin d'épreuve", "Tri alphabétique, émargement"]
            ];
            autoTable(doc, {
                startY: 65,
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
            doc.text("CONSIGNES SURVEILLANCE", pageWidth * 0.75, 52, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(10);
            doc.setFont("helvetica", "normal");
            doc.text([
                "1. Arriver 15 minutes avant le début de l'épreuve.",
                "2. Vérifier l'identité de chaque candidat.",
                "3. Faire émarger les candidats sur la liste.",
                "4. Ne jamais laisser les élèves seuls en salle.",
                "5. Rapporter la pochette au secrétariat dès la fin.",
                "",
                "CONSIGNES CANDIDATS :",
                "• Silence absolu dès l'entrée.",
                "• Brouillons fournis obligatoires.",
                "• Cartouche interdite (encre effaçable).",
                "• Téléphones dans les sacs éteints."
            ], pageWidth / 2 + 20, 70);

            if (db.config.signatureImage) {
                try { doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 50, pageHeight - 40, 30, 15); } catch(e){}
                doc.setFontSize(9);
                doc.text(db.config.director.name, pageWidth - 35, pageHeight - 22, { align: 'center' });
            }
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

     doc.setFontSize(22);
     doc.setFont("helvetica", "bold");
     doc.text("LOTS DE COPIES POUR CORRECTION", pageWidth / 2, 40, { align: 'center' });
     
     doc.setFontSize(12);
     doc.setFont("helvetica", "normal");
     doc.text(`${db.config.examType} - ${db.config.year}`, pageWidth / 2, 50, { align: 'center' });

     autoTable(doc, {
         startY: 65,
         head: [['Lot ID', 'Nombre de Copies', 'Statut']],
         body: Object.entries(db.corrections.lots).map(([subj, lots]) => [
             subj,
             lots.reduce((acc, lot) => acc + lot.copies.length, 0),
             "Prêt pour distribution"
         ]),
         theme: 'grid',
         headStyles: { fillColor: [16, 185, 129] }
     });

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
