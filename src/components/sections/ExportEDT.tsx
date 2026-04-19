import React from 'react';
import { DB } from '../../types';
import { ArrowRight, Users, GraduationCap, Copy, CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ExportEDT({ db, updateDb }: SectionProps) {
  const exportGroupsByRoom = async () => {
    if (db.rooms.length === 0) return alert("⚠️ Aucune salle configurée.");
    if (Object.keys(db.distribution).length === 0) return alert("⚠️ La répartition n'a pas été faite.");

    let clipboardContent = "Nom\tPrénom\tAnnée en cours - Groupe\n"; 
    let count = 0;

    db.rooms.forEach((room, index) => {
        const groupNumber = String(index + 1).padStart(2, '0'); 
        const groupName = `DNBBL-GPE${groupNumber}`;
        const studentsInRoom = db.distribution[room.nom] || [];

        studentsInRoom.forEach(student => {
            clipboardContent += `${student.nom}\t${student.prenom}\t${groupName}\n`;
            count++;
        });
    });

    try {
        await navigator.clipboard.writeText(clipboardContent);
        alert(`✅ COPIE RÉUSSIE !\n\n${count} élèves copiés avec les en-têtes.\n\n👉 Allez dans votre logiciel EDT.\n👉 Faites CTRL + V.`);
    } catch (err) {
        alert("❌ Erreur technique : Impossible d'accéder au presse-papier.");
    }
  };

  const exportExamsList = async () => {
    if (db.exams.length === 0) return alert("⚠️ Aucune épreuve définie.");

    let clipboardContent = "Code\tLibellé\n";
    const uniqueExams = new Set();
    let count = 0;

    db.exams.forEach(exam => {
        const libelle = exam.name.trim();
        if (!uniqueExams.has(libelle)) {
            uniqueExams.add(libelle);
            const cleanName = libelle.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
            const suffixe = cleanName.substring(0, 3).replace(/\s/g, "");
            const code = `DNBBLC-${suffixe}`;
            clipboardContent += `${code}\t${libelle}\n`;
            count++;
        }
    });

    try {
        await navigator.clipboard.writeText(clipboardContent);
        alert(`✅ COPIE RÉUSSIE !\n\n${count} matières copiées.\nSuivez maintenant le tutoriel en bas de page.`);
    } catch (err) {
        alert("❌ Erreur technique");
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <h2 className="text-2xl font-bold text-slate-800 mb-2 flex items-center gap-3">
            <ArrowRight className="text-indigo-600" />
            Exports vers Logiciel EDT
        </h2>
        <p className="text-slate-400 text-sm font-medium">
            Générez les fichiers d'import pour Index Éducation ou tout autre logiciel compatible avec le format tabulateur.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white border border-slate-100 rounded-[2.5rem] p-10 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 transition-all group">
            <div className="bg-indigo-50 w-20 h-20 rounded-3xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform shadow-inner">
                <Users className="text-indigo-600" size={36} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 mb-4 tracking-tight">Groupes par Salles</h3>
            <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                Exportez les listes d'élèves groupées par salle. Les noms de groupe suivent le format standard reconnu par EDT : <code className="bg-slate-100 px-1 rounded font-mono text-indigo-600">DNBBL-GPE{"{XX}"}</code>.
            </p>
            <button 
                onClick={exportGroupsByRoom}
                className="w-full flex items-center justify-center gap-3 py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 active:scale-95 transition-all shadow-lg shadow-indigo-100"
            >
                <Copy size={20} />
                Copier les données
            </button>
        </div>

        <div className="bg-white border border-slate-100 rounded-[2.5rem] p-10 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 transition-all group">
            <div className="bg-emerald-50 w-20 h-20 rounded-3xl flex items-center justify-center mb-8 group-hover:scale-110 transition-transform shadow-inner">
                <GraduationCap className="text-emerald-600" size={36} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 mb-4 tracking-tight">Matières & Épreuves</h3>
            <p className="text-slate-500 text-sm mb-8 leading-relaxed">
                Préparez votre référentiel de matières directement dans EDT. Les codes sont tronqués à 8 caractères pour une compatibilité maximale.
            </p>
            <button 
                onClick={exportExamsList}
                className="w-full flex items-center justify-center gap-3 py-4 bg-emerald-500 text-white rounded-2xl font-bold hover:bg-emerald-600 active:scale-95 transition-all shadow-lg shadow-emerald-100"
            >
                <Copy size={20} />
                Copier les données
            </button>
        </div>
      </div>

      <div className="bg-indigo-900 rounded-[2.5rem] p-12 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute -top-12 -right-12 p-12 opacity-5">
            <CheckCircle2 size={300} />
        </div>
        
        <h3 className="text-xl font-bold flex items-center gap-3 mb-10">
            <CheckCircle2 size={28} className="text-emerald-400" />
            Protocole d'Importation
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
            <div className="space-y-6">
                <div className="flex gap-4">
                    <div className="h-8 w-8 bg-indigo-800 rounded-full flex items-center justify-center shrink-0 font-black text-xs border border-indigo-700 shadow-lg">1</div>
                    <div>
                        <p className="font-bold mb-1">DANS CETTE APP</p>
                        <p className="text-sm text-indigo-200 leading-relaxed">Cliquez sur un bouton d'export ci-dessus pour copier les données structurées.</p>
                    </div>
                </div>
                <div className="flex gap-4">
                    <div className="h-8 w-8 bg-indigo-800 rounded-full flex items-center justify-center shrink-0 font-black text-xs border border-indigo-700 shadow-lg">2</div>
                    <div>
                        <p className="font-bold mb-1">DANS VOTRE LOGICIEL EDT</p>
                        <p className="text-sm text-indigo-200 leading-relaxed">Allez dans le menu <span className="bg-indigo-800 px-1.5 rounded italic">Élèves</span> &gt; <span className="underline decoration-indigo-400 decoration-2 underline-offset-4">Liste</span>.</p>
                    </div>
                </div>
            </div>
            <div className="space-y-6">
                <div className="flex gap-4">
                    <div className="h-8 w-8 bg-indigo-800 rounded-full flex items-center justify-center shrink-0 font-black text-xs border border-indigo-700 shadow-lg">3</div>
                    <div>
                        <p className="font-bold mb-1">COLLAGE INTERACTIF</p>
                        <p className="text-sm text-indigo-200 leading-relaxed">Faites <kbd className="bg-indigo-800 px-1.5 rounded border border-indigo-700 font-mono shadow-sm">CTRL + V</kbd>. EDT ouvrira son assistant d'importation.</p>
                    </div>
                </div>
                <div className="flex gap-4">
                    <div className="h-8 w-8 bg-indigo-800 rounded-full flex items-center justify-center shrink-0 font-black text-xs border border-indigo-700 shadow-lg">4</div>
                    <div>
                        <p className="font-bold mb-1">MAPPING</p>
                        <p className="text-sm text-indigo-200 leading-relaxed">Associez les colonnes (Nom, Prénom, Groupe) et validez. C'est terminé !</p>
                    </div>
                </div>
            </div>
        </div>
      </div>
    </div>
  );
}
