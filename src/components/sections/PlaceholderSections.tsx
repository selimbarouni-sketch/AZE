import React from 'react';
import { DB } from '../../types';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ClipboardList, BookOpen, Package, Printer, FileText } from 'lucide-react';
import { getComputedSlots } from '../../lib/utils';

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

            // SIDE 1: [PV | ROADMAP + TAF]
            doc.addPage();
            
            // Vertical divider
            doc.setDrawColor(230);
            doc.setLineDashPattern([2, 1], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // LEFT HALF: PV
            if (db.config.logo) {
                try { doc.addImage(db.config.logo, 'PNG', 15, 10, 20, 15); } catch(e){}
            }
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.text("PROCÈS-VERBAL DE SALLE", 40, 18);
            doc.setFontSize(10);
            doc.text(db.config.schoolName, 40, 24);
            
            doc.setDrawColor(0);
            doc.rect(15, 30, (pageWidth / 2) - 30, 22);
            doc.text(`ÉPREUVE : ${exam.name}`, 22, 38);
            doc.text(`DATE : ${new Date(exam.date).toLocaleDateString('fr-FR')}`, 22, 47);
            doc.text(`SALLE : ${room.nom}`, (pageWidth / 4) + 20, 38);

            const statY = 60;
            doc.text(`INSCRITS : ${db.distribution[roomName].length}`, 15, statY);
            doc.text(`PRÉSENTS : ......`, 45, statY);
            doc.text(`ABSENTS : ......`, 75, statY);
            doc.text(`RETARDS : ......`, 105, statY);

            autoTable(doc, {
                startY: 65,
                head: [['RELEVÉ NOMINATIF (Absences, Retards, Incidents)']],
                body: [],
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55], halign: 'center', fontSize: 9 },
                margin: { left: 15, right: pageWidth / 2 + 15 },
                tableWidth: (pageWidth / 2) - 30
            });
            autoTable(doc, {
                startY: (doc as any).lastAutoTable.finalY,
                head: [['Nom / Prénom du candidat', 'Nature (Abs, Retard) & Motif']],
                body: Array.from({ length: 10 }).map(() => ['', '']),
                theme: 'grid',
                styles: { fontSize: 7, cellPadding: 2 },
                headStyles: { fillColor: [45, 212, 191], textColor: 0 },
                margin: { left: 15, right: pageWidth / 2 + 15 },
                tableWidth: (pageWidth / 2) - 30
            });
            doc.setFontSize(9);
            doc.setFont("helvetica", "bold");
            doc.text("Noms et Signatures des Examinateurs / Surveillants :", 15, (doc as any).lastAutoTable.finalY + 10);
            doc.rect(15, (doc as any).lastAutoTable.finalY + 12, (pageWidth / 2) - 30, 25);


            // RIGHT HALF: ROADMAP + TAF
            const rightX = pageWidth / 2 + 15;
            if (db.config.logo) {
                const logoSize = 30;
                try { doc.addImage(db.config.logo, 'JPEG', pageWidth * 0.75 - logoSize / 2, 10, logoSize, logoSize * 0.75); } catch(e){}
            }
            doc.setFontSize(18);
            doc.setFont("helvetica", "bold");
            doc.text(`${db.config.examType} ${db.config.year}`, pageWidth * 0.75, 42, { align: 'center' });

            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text("ÉPREUVE :", rightX, 55);
            doc.setFont("helvetica", "normal");
            doc.text(exam.name.toUpperCase(), rightX + 25, 55);

            doc.setFont("helvetica", "bold");
            doc.text("DATE :", rightX, 63);
            doc.setFont("helvetica", "normal");
            doc.text(new Date(exam.date).toLocaleDateString('fr-FR'), rightX + 25, 63);

            doc.setFont("helvetica", "bold");
            doc.text("SALLE :", rightX, 71);
            doc.setFont("helvetica", "normal");
            doc.text(room.nom, rightX + 25, 71);

            if (room.isTT) {
                doc.setFillColor(147, 51, 234);
                doc.roundedRect(pageWidth - 60, 52, 45, 8, 2, 2, 'F');
                doc.setTextColor(255);
                doc.text("TIERS-TEMPS", pageWidth - 52, 57.5);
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
                startY: 78,
                head: [['Horaires', 'Surveillants']],
                body: schedule,
                theme: 'grid',
                headStyles: { fillColor: [31, 41, 55] },
                styles: { fontSize: 8 },
                margin: { left: rightX }
            });

            // SIDE 2 (BACK): CONSIGNES & TAF
            doc.addPage();
            doc.setDrawColor(230);
            doc.setLineDashPattern([2, 1], 0);
            doc.line(pageWidth / 2, 0, pageWidth / 2, pageHeight);
            doc.setLineDashPattern([], 0);

            // LEFT HALF: Consignes Surveillants + TAF (Travail à Faire)
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(41, 128, 185);
            doc.text("CONSIGNES SURVEILLANTS", pageWidth / 4, 15, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(8);
            doc.setFont("helvetica", "normal");
            const txtSurv = [
                "1. ACCUEIL ET INSTALLATION", "- Installation calme.", "- Appel Pronote + PV.", "- Pièces identité.", "",
                "2. PENDANT L'ÉPREUVE", "- Respect des horaires.", "- Présence 5/15 min avant.", "",
                "3. FIN D'ÉPREUVE", "- Émargement candidat.", "- Tri alphabétique.", "- Retour au secrétariat."
            ];
            doc.text(txtSurv, 20, 25);

            doc.setFont("helvetica", "bold");
            doc.setTextColor(13, 148, 136);
            doc.setFontSize(12);
            doc.text("TRAVAIL À FAIRE (TAF) :", 15, 75);
            doc.setTextColor(0);

            const taf = [
                ["Installation des élèves"], ["PV de séance"], ["Nombre de sujets"], 
                ["Consignes candidats"], ["Sacs et téléphones"], ["Copies et émargement"], 
                ["Pagination"], ["Tri (alphabetique)"], ["Dépôt secrétariat"]
            ].map(a => ["", a[0]]);

            autoTable(doc, {
                startY: 80,
                head: [['Fait', 'Description de l\'action']],
                body: taf,
                theme: 'grid',
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [240, 253, 250], textColor: 0 },
                columnStyles: { 0: { cellWidth: 10, halign: 'center' } },
                margin: { left: 15, right: (pageWidth / 2) + 15 },
                tableWidth: (pageWidth / 2) - 30
            });

            // RIGHT HALF: Consignes Candidats
            doc.setFontSize(14);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(211, 84, 0);
            doc.text("CONSIGNES AUX CANDIDATS", pageWidth * 0.75, 15, { align: 'center' });
            doc.setTextColor(0);
            doc.setFontSize(8);
            doc.setFont("helvetica", "italic");
            doc.text("(À lire à haute voix)", pageWidth * 0.75, 21, { align: 'center' });
            doc.setFont("helvetica", "normal");
            const txtCand = [
                "NOTE AUX CANDIDATS :", "", "- Toute communication interdite.", "- Portables éteints dans sacs.",
                "- Aucun échange matériel.", "", "Sortie après fin d'épreuve."
            ];
            doc.text(txtCand, pageWidth / 2 + 20, 30);

            // Signature at bottom right of SIDE 2
            if (db.config.signatureImage) {
                try {
                    doc.addImage(db.config.signatureImage, 'PNG', pageWidth - 45, pageHeight - 35, 24, 12);
                } catch(e) {}
                doc.setFontSize(8);
                doc.text(db.config.director.name, pageWidth - 33, pageHeight - 20, { align: 'center' });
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
