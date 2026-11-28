import { drawImageFit } from '../../lib/pdfImage';
import React, { useState } from 'react';
import { DB, Teacher, Student } from '../../types';
import { Briefcase, Users, Plus, Trash2, Zap, LayoutGrid, FileSpreadsheet, Package } from 'lucide-react';
import { cn } from '../../lib/utils';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function Corrections({ db, updateDb }: SectionProps) {
  const [selectedSubject, setSelectedSubject] = useState('fr');
  const [distributionMode, setDistributionMode] = useState<'auto' | 'one_to_one'>('auto');

  const subjectNames: Record<string, string> = {
    'fr': 'Français',
    'math': 'Mathématiques',
    'hg': 'Hist-Géo / EMC',
    'svt': 'SVT',
    'pc': 'Physique-Chimie',
    'tech': 'Technologie'
  };

  const addCorrector = (teacherId: string | number) => {
    updateDb(prev => {
        const settings = prev.corrections.settings[selectedSubject] || { mode: 'auto', teachers: [], manualMap: {} };
        if (settings.teachers.some(t => t.id === teacherId)) return prev;

        return {
            ...prev,
            corrections: {
                ...prev.corrections,
                settings: {
                    ...prev.corrections.settings,
                    [selectedSubject]: {
                        ...settings,
                        teachers: [...settings.teachers, { id: teacherId, classes: [], allowOwn: false, quota: 0 }]
                    }
                }
            }
        };
    });
  };

  const generateLots = () => {
    const settings = db.corrections.settings[selectedSubject];
    if (!settings || settings.teachers.length === 0) {
      alert("Veuillez d'abord ajouter des correcteurs pour cette discipline.");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    
    doc.setFontSize(16);
    doc.setFont("helvetica", "bold");
    doc.text(`BORDEREAUX DE CORRECTION - ${subjectNames[selectedSubject].toUpperCase()}`, pageWidth / 2, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`${db.config.schoolName} - Session ${db.config.year}`, pageWidth / 2, 27, { align: 'center' });

    settings.teachers.forEach((ct, idx) => {
      if (idx > 0) doc.addPage();
      const teacher = db.teachers.find(t => t.id === ct.id);
      const name = teacher ? `${teacher.nom} ${teacher.prenom}` : "Inconnu";

      doc.setFontSize(14);
      doc.text(`LOT DE COPIES : ${name}`, 20, 45);
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.text(`Discipline : ${subjectNames[selectedSubject]}`, 20, 52);
      
      // Dummy data for example
      const data = [
        ["Total copies", db.students.length.toString()],
        ["Numéros d'anonymat", `De ${db.students[0]?.anonymat || '...'} à ${db.students[db.students.length-1]?.anonymat || '...'}`],
        ["Date de rendu souhaitée", "Sous 48h"]
      ];

      (doc as any).autoTable({
        startY: 60,
        head: [['Information', 'Valeur']],
        body: data,
        theme: 'striped',
        headStyles: { fillColor: [79, 70, 229] }
      });

      const finalY = (doc as any).lastAutoTable.finalY + 20;
      doc.setFont("helvetica", "italic");
      doc.text("Signature du correcteur pour réception : ...............................................", 20, finalY);

      // Signature Chef
      const sigY = finalY + 15;
      if (sigY < doc.internal.pageSize.getHeight() - 40) {
          const visaX = pageWidth - 60;
          doc.setFontSize(10);
          doc.setFont("helvetica", "bold");
          doc.text(db.config.director.civ, visaX, sigY);
          if (db.config.signatureImage) {
              try { drawImageFit(doc, db.config.signatureImage, { x: visaX - 10, y: sigY + 5, w: 35, h: 18 }, 'left', 'top'); } catch(e){}
          }
          doc.text(db.config.director.name, visaX + 10, sigY + 30, { align: 'center' });
      }
    });

    doc.save(`Bordereaux_Correction_${selectedSubject}.pdf`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Briefcase size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Portails de Correction</h3>
          </div>
          
          <div className="relative group">
            <select 
              value={selectedSubject} 
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="pl-6 pr-12 py-3.5 bg-slate-50 border-none rounded-2xl font-black text-[10px] uppercase tracking-widest text-indigo-600 appearance-none focus:ring-2 focus:ring-indigo-500/20 transition-all outline-none cursor-pointer"
            >
              {Object.entries(subjectNames).map(([id, name]) => (
                  <option key={id} value={id}>{name.toUpperCase()}</option>
              ))}
            </select>
            <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-indigo-300">
               <Plus size={14} className="rotate-45" />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
            <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
                <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-50">
                    <h4 className="font-black text-slate-800 flex items-center gap-2 uppercase tracking-tighter text-lg">
                        <Users size={20} className="text-indigo-600" />
                        Équipe de correction
                    </h4>
                    <button 
                        onClick={() => alert("Ouvrir sélecteur profs")}
                        className="bg-indigo-50 text-indigo-600 px-6 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-100 transition-all active:scale-95"
                    >
                        Ajouter Correcteur
                    </button>
                </div>
                
                <div className="space-y-4">
                    <div className="p-20 text-center flex flex-col items-center gap-4 bg-slate-50/50 rounded-[2rem] border border-dashed border-slate-100">
                        <div className="p-4 bg-white rounded-full shadow-sm text-slate-200">
                          <Users size={48} />
                        </div>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest max-w-xs">Aucun correcteur affecté à la discipline {subjectNames[selectedSubject].toUpperCase()}</p>
                    </div>
                </div>
            </div>

            <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
                <h4 className="font-black text-slate-800 mb-8 flex items-center gap-2 uppercase tracking-tighter text-lg">
                    <Package size={20} className="text-rose-500" />
                    Répartition & Logistique
                </h4>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <button 
                        onClick={() => setDistributionMode('auto')}
                        className={cn(
                            "p-8 rounded-[2rem] text-left transition-all border-4 flex flex-col gap-3 group relative overflow-hidden",
                            distributionMode === 'auto' ? "border-indigo-600 bg-white shadow-xl shadow-indigo-100" : "border-slate-50 bg-slate-50 hover:border-slate-100"
                        )}
                    >
                        <div className={cn("font-black uppercase tracking-tighter text-lg transition-colors", distributionMode === 'auto' ? "text-indigo-600" : "text-slate-400")}>Calcul Équitable</div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-relaxed">Rééquilibrage automatique des volumes de copies par personnel.</div>
                        {distributionMode === 'auto' && <div className="absolute right-6 top-6 h-3 w-3 bg-indigo-600 rounded-full animate-ping"></div>}
                    </button>
                    
                    <button 
                        onClick={() => setDistributionMode('one_to_one')}
                        className={cn(
                            "p-8 rounded-[2rem] text-left transition-all border-4 flex flex-col gap-3 group relative overflow-hidden",
                            distributionMode === 'one_to_one' ? "border-indigo-600 bg-white shadow-xl shadow-indigo-100" : "border-slate-50 bg-slate-50 hover:border-slate-100"
                        )}
                    >
                        <div className={cn("font-black uppercase tracking-tighter text-lg transition-colors", distributionMode === 'one_to_one' ? "text-indigo-600" : "text-slate-400")}>Unité Division</div>
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-relaxed">Attribution par classe entière (lot indivisible) pour chaque agent.</div>
                        {distributionMode === 'one_to_one' && <div className="absolute right-6 top-6 h-3 w-3 bg-indigo-600 rounded-full animate-ping"></div>}
                    </button>
                </div>

                <button 
                    onClick={generateLots}
                    className="w-full mt-10 flex items-center justify-center gap-4 py-5 bg-indigo-600 text-white rounded-[2rem] font-black uppercase tracking-[0.2em] text-[10px] hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-95 group"
                >
                    <div className="p-2 bg-white/10 rounded-xl group-hover:rotate-12 transition-transform">
                      <Zap size={20} />
                    </div>
                    Générer les Bordereaux de Livraison
                </button>
            </div>
        </div>

        <div className="space-y-8">
            <div className="bg-indigo-900 text-white p-10 rounded-[3rem] shadow-xl shadow-indigo-100 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-800 rounded-full -mr-16 -mt-16"></div>
                <h4 className="font-black mb-10 uppercase tracking-[0.2em] text-[10px] text-indigo-300 relative z-10">Métriques de Volume</h4>
                <div className="space-y-8 relative z-10">
                    <div className="space-y-2">
                        <div className="text-xs font-bold text-indigo-400 uppercase tracking-widest">Effectif Global</div>
                        <div className="text-5xl font-black tracking-tighter">{db.students.length}</div>
                    </div>
                    <div className="space-y-2">
                        <div className="text-xs font-bold text-indigo-400 uppercase tracking-widest">Couverture Anonymat</div>
                        <div className="text-5xl font-black tracking-tighter text-amber-400">
                            {db.students.filter(s => s.anonymat).length}
                        </div>
                    </div>
                </div>
            </div>
            
            <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
                <h4 className="font-black text-slate-800 mb-6 flex items-center gap-2 uppercase tracking-tighter">
                    <FileSpreadsheet size={18} className="text-indigo-300" />
                    Extraction
                </h4>
                <div className="space-y-3">
                    <button className="w-full p-4 bg-slate-50 hover:bg-white hover:shadow-lg hover:shadow-slate-100 text-slate-800 rounded-2xl text-left text-[10px] font-black uppercase tracking-widest border border-slate-50 transition-all flex justify-between items-center group">
                        Bordereaux PDF
                        <LayoutGrid size={14} className="text-slate-200 group-hover:text-indigo-400 transition-colors" />
                    </button>
                    <button className="w-full p-4 bg-slate-50 hover:bg-white hover:shadow-lg hover:shadow-slate-100 text-slate-800 rounded-2xl text-left text-[10px] font-black uppercase tracking-widest border border-slate-50 transition-all flex justify-between items-center group">
                        Fichier de Saisie
                        <FileSpreadsheet size={14} className="text-slate-200 group-hover:text-emerald-400 transition-colors" />
                    </button>
                </div>
            </div>
        </div>
      </div>
    </div>
  );
}
