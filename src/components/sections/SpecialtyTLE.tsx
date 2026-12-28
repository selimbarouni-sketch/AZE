import { saveFile } from '../../lib/examFolder';
import React from 'react';
import { DB } from '../../types';
import { GraduationCap, AlertCircle, CheckCircle2, Search, Download, FileText } from 'lucide-react';
import { cn, getLevelRank } from '../../lib/utils';
import { planSpecialtyDays } from '../../domain/specialtyPlan';
import { studentSpecialtyFor } from '../../domain/disciplines';
import { isCned, roomIndex, seatFor, takesExam } from '../../domain/enrollment';
import { pdfTable } from '../../lib/reports';
import { withAudit } from '../../domain/store';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function SpecialtyTLE({ db, updateDb }: SectionProps) {
  const terminales = db.students.filter(s => getLevelRank(s.classe) === 30);
  
  // Inclure toutes les épreuves de catégorie BAC pour permettre une affectation précise
  // Exclure PHILOSOPHIE car c'est une matière commune (tout le monde passe la même chose)
  const bacExams = db.exams
    .filter(e => e.category === 'BAC' && !e.name.toUpperCase().includes('PHILOSOPHIE'))
    .sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  
  const [searchTerm, setSearchTerm] = React.useState("");
  const [roomFilter, setRoomFilter] = React.useState("ALL");

  const getStudentRoom = (studentId: string) => {
    for (const [roomName, students] of Object.entries(db.distribution)) {
      if (students.find(s => s.id === studentId)) return roomName;
    }
    return "-";
  };

  const filteredStudents = terminales.filter(s => {
    const matchesSearch = s.nom.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         s.prenom.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         s.classe.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (roomFilter === "ALL") return matchesSearch;
    return matchesSearch && getStudentRoom(s.id) === roomFilter;
  }).sort((a,b) => (a.nom + a.prenom).localeCompare(b.nom + b.prenom));

  const rooms = Array.from(new Set(Object.keys(db.distribution))).sort();
  const specialtyExams = bacExams.filter(e => e.specialtySlot === 1 || e.specialtySlot === 2);
  const hasImportedChoiceColumns = terminales.some(s => !!(s.specialtyChoice1 || s.specialtyChoice2));
  const day1Exam = specialtyExams.find(e => e.specialtySlot === 1);
  const day2Exam = specialtyExams.find(e => e.specialtySlot === 2);
  const roomLookup = roomIndex(db.distribution, db.distributionParEpreuve);
  const choiceFor = (student: typeof terminales[number], exam: typeof specialtyExams[number]) =>
    studentSpecialtyFor(student, exam) || '';
  const getExamChoice = (student: typeof terminales[number], exam: typeof bacExams[number]) =>
    exam.specialtySlot ? studentSpecialtyFor(student, exam) || '' : student.specialtyChoice?.[exam.name] || '';
  const summarizeDay = (exam?: typeof specialtyExams[number]) => {
    if (!exam) return [];
    const counts = new Map<string, number>();
    terminales.forEach(student => {
      const choice = choiceFor(student, exam);
      if (choice) counts.set(choice, (counts.get(choice) || 0) + 1);
    });
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  };
  const day1Summary = summarizeDay(day1Exam);
  const day2Summary = summarizeDay(day2Exam);
  const missingChoices = terminales.filter(s =>
    (day1Exam && !choiceFor(s, day1Exam)) || (day2Exam && !choiceFor(s, day2Exam))
  );
  const cnedStudents = terminales.filter(s =>
    (day1Exam && isCned(choiceFor(s, day1Exam))) || (day2Exam && isCned(choiceFor(s, day2Exam)))
  );
  const roomIssues = specialtyExams.flatMap(exam => terminales.filter(s => {
    const choice = choiceFor(s, exam);
    return !!choice && !isCned(choice) && takesExam(s, exam) && !seatFor(s.id, exam, roomLookup);
  }).map(s => ({ student: s, exam })));
  const convocationIssues = specialtyExams.flatMap(exam => terminales.filter(s => {
    const choice = choiceFor(s, exam);
    if (!choice || isCned(choice) || s.dispenses?.includes(exam.id || '')) return false;
    return !takesExam(s, exam);
  }).map(s => ({ student: s, exam })));
  const choiceTotal = terminales.reduce((n, s) =>
    n + (day1Exam && choiceFor(s, day1Exam) ? 1 : 0) + (day2Exam && choiceFor(s, day2Exam) ? 1 : 0), 0);


  const handleChoice = (studentId: string, examName: string, specialty: string) => {
    updateDb(prev => withAudit({
      ...prev,
      students: prev.students.map(s => s.id === studentId ? {
        ...s,
        specialtyChoice: { ...s.specialtyChoice, [examName]: specialty }
      } : s)
    }, 'Modification d’un choix de spécialité', examName + ' — ' + (prev.students.find(s => s.id === studentId)?.nom || studentId) + ' : ' + specialty));
  };

  /** Spécialités de l'élève passées en salle (hors celles suivies au CNED). */
  const salleSpecialties = (s: { specialty1?: string; specialty2?: string; cnedSpecialties?: string[] }) =>
    [s.specialty1, s.specialty2].filter((v): v is string => !!v && !(s.cnedSpecialties || []).includes(v));

  /** Spécialité suivie au CNED : elle n'est pas passée en salle, et ses choix éventuels sont retirés. */
  const toggleCned = (studentId: string, specialty: string) => {
    updateDb(prev => withAudit({
      ...prev,
      students: prev.students.map(s => {
        if (s.id !== studentId) return s;
        const cur = s.cnedSpecialties || [];
        if (cur.includes(specialty)) return { ...s, cnedSpecialties: cur.filter(x => x !== specialty) };
        const choices = Object.fromEntries(Object.entries(s.specialtyChoice || {}).filter(([, v]) => v !== specialty));
        return { ...s, cnedSpecialties: [...cur, specialty], specialtyChoice: choices };
      })
    }, 'Modification du statut CNED', (prev.students.find(s => s.id === studentId)?.nom || studentId) + ' — ' + specialty));
  };

  /** Chaque élève passe ses deux spécialités, une par jour : on choisit l'orientation qui minimise le nombre de sujets. */
  const autoAssign = () => {
    const [jour1, jour2] = bacExams;
    if (!jour1 || !jour2) {
      alert("Il faut deux épreuves de spécialité (jour 1 et jour 2) dans « Épreuves et horaires ».");
      return;
    }
    const plan = planSpecialtyDays(terminales.map(s => { const [a, b] = salleSpecialties(s); return { id: s.id, a, b }; }));
    if (!plan) {
      alert("Trop de spécialités différentes pour calculer une affectation minimisant les sujets. Vérifiez les intitulés des spécialités.");
      return;
    }
    const msg = [
      'Affecter les spécialités par jour pour tous les élèves de Terminale, en minimisant le nombre de sujets ?',
      '',
      `${jour1.name} : ${plan.subjects1.length} sujet(s) (${plan.subjects1.join(', ') || '—'})`,
      `${jour2.name} : ${plan.subjects2.length} sujet(s) (${plan.subjects2.join(', ') || '—'})`,
      '',
      'Les choix déjà saisis pour ces épreuves seront remplacés.',
    ].join('\n');
    if (!confirm(msg)) return;
    updateDb(prev => withAudit({
      ...prev,
      students: prev.students.map(s => {
        if (getLevelRank(s.classe) !== 30) return s;
        const choices: Record<string, string> = { ...s.specialtyChoice };
        delete choices[jour1.name];
        delete choices[jour2.name];
        if (plan.day1[s.id]) choices[jour1.name] = plan.day1[s.id];
        if (plan.day2[s.id]) choices[jour2.name] = plan.day2[s.id];
        return { ...s, specialtyChoice: choices };
      })
    }, 'Affectation automatique des spécialités', 'Terminale — ' + terminales.length + ' élève(s)'));
  };


  const exportSummaryPdf = () => {
    const groups = specialtyExams.map(exam => {
      const grouped = new Map<string, typeof terminales>();
      terminales.forEach(student => {
        const specialty = choiceFor(student, exam);
        if (!specialty) return;
        const room = isCned(specialty) ? 'CNED / Hors salle' : seatFor(student.id, exam, roomLookup) || 'SANS SALLE';
        const key = specialty + '||' + room;
        grouped.set(key, [...(grouped.get(key) || []), student]);
      });
      const body = [...grouped.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr')).map(([key, list]) => {
        const [specialty, room] = key.split('||');
        return [specialty, room, list.length, list.map(s => s.nom.toUpperCase() + ' ' + s.prenom).join(', ')];
      });
      return { title: exam.name + ' — ' + exam.date, body };
    });
    const body = groups.flatMap(g => g.body);
    pdfTable(db, 'Répartition Terminale par spécialité et salle',
      ['Spécialité', 'Salle', 'Effectif', 'Liste des candidats'], body,
      { landscape: true, filename: 'Repartition_Terminale_Specialites_' + (db.config.year || 'session') + '.pdf', groups });
  };

  const exportToCSV = () => {
    const headers = ["Nom", "Prénom", "Classe", "Spécialité 1", "Spécialité 2"];
    bacExams.forEach(exam => {
        headers.push(`Choix ${exam.name}`);
    });

    const rows = filteredStudents.map(s => {
        const row = [
            s.nom,
            s.prenom,
            s.classe,
            s.specialty1 || "",
            s.specialty2 || ""
        ];
        bacExams.forEach(exam => {
            row.push(getExamChoice(s, exam));
        });
        return row.join(";"); // Semi-colon for European Excel compatibility
    });

    const csvContent = [headers.join(";"), ...rows].join("\n");
    const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
    void saveFile(blob, `Affectations_Specialites_TLE_${db.config.year}.csv`);
  };

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300 pb-20">
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-800">Tableau de pilotage — spécialités Terminale</h2>
            <p className="text-xs text-slate-500 mt-1">Contrôle des choix importés, des affectations en salle et des convocations.</p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Source : Choix Spécialité 1 / 2</span>
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Terminales</div><div className="text-3xl font-black text-slate-800 mt-1">{terminales.length}</div><div className="text-xs text-slate-500 mt-1">élèves dans la session</div></div>
          <div className={cn("rounded-2xl border p-4", missingChoices.length ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50")}><div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Choix manquants</div><div className="text-3xl font-black text-slate-800 mt-1">{missingChoices.length}</div><div className="text-xs text-slate-500 mt-1">élèves à compléter</div></div>
          <div className={cn("rounded-2xl border p-4", roomIssues.length ? "border-amber-200 bg-amber-50" : "border-emerald-200 bg-emerald-50")}><div className="text-[10px] font-black uppercase tracking-widest text-slate-500">Sans salle</div><div className="text-3xl font-black text-slate-800 mt-1">{roomIssues.length}</div><div className="text-xs text-slate-500 mt-1">affectations à vérifier</div></div>
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4"><div className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Choix renseignés</div><div className="text-3xl font-black text-indigo-800 mt-1">{choiceTotal}<span className="text-base text-indigo-400"> / {terminales.length * specialtyExams.length}</span></div><div className="text-xs text-indigo-600 mt-1">{cnedStudents.length} élève(s) avec au moins un choix CNED</div></div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[{exam: day1Exam, title: 'Jour 1 — Choix Spécialité 1', rows: day1Summary}, {exam: day2Exam, title: 'Jour 2 — Choix Spécialité 2', rows: day2Summary}].map((day, index) => (
            <div key={index} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2 mb-3"><h3 className="text-sm font-black text-slate-800">{day.title}</h3><span className="text-[10px] font-bold text-slate-400">{day.exam ? day.exam.date : 'Épreuve non configurée'}</span></div>
              {day.exam ? <div className="space-y-2">
                {day.rows.map(([name, count]) => <div key={name} className="flex items-center gap-3"><span className="w-32 truncate text-xs font-semibold text-slate-600">{name}</span><div className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-indigo-500" style={{width: (terminales.length ? count / terminales.length * 100 : 0) + '%'}} /></div><span className="w-8 text-right text-sm font-black tabular-nums text-slate-800">{count}</span></div>)}
                <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-400">{day.rows.reduce((n, row) => n + row[1], 0)} choix renseignés sur {terminales.length} élèves</div>
              </div> : <p className="text-xs text-amber-700">Configurez l'épreuve de spécialité correspondante dans « Épreuves et horaires ».</p>}
            </div>
          ))}
        </div>
        {(missingChoices.length > 0 || roomIssues.length > 0 || convocationIssues.length > 0) && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-sm font-black text-amber-800"><AlertCircle size={16}/> Points à vérifier avant publication</div>
          <div className="mt-2 grid grid-cols-1 md:grid-cols-3 gap-2 text-xs text-amber-900"><div><b>{missingChoices.length}</b> élève(s) avec au moins un choix de jour manquant.</div><div><b>{roomIssues.length}</b> affectation(s) de spécialité sans salle.</div><div><b>{convocationIssues.length}</b> choix présent(s) sans inscription à l'épreuve correspondante.</div></div>
          {roomIssues.slice(0, 5).map((issue, i) => <div key={'room-' + i} className="mt-1 text-[11px] text-amber-800">{issue.student.nom} {issue.student.prenom} — {issue.exam.name} : aucune salle.</div>)}
          {convocationIssues.slice(0, 5).map((issue, i) => <div key={'convoc-' + i} className="mt-1 text-[11px] text-amber-800">{issue.student.nom} {issue.student.prenom} — {issue.exam.name} : choix renseigné mais candidat non convoqué.</div>)}
        </div>}
        {specialtyExams.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">Les deux épreuves « Spécialité 1 » et « Spécialité 2 » ne sont pas encore configurées avec leurs créneaux dédiés.</div>}
      </section>

      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-indigo-50 rounded-2xl text-indigo-600">
              <GraduationCap size={28} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800 tracking-tight">Affectation des Spécialités</h3>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-0.5">Terminales - Session {db.config.year}</p>
            </div>
          </div>
          
          <div className="flex gap-3">
             <button
               onClick={exportSummaryPdf}
               disabled={specialtyExams.length === 0}
               className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-all active:scale-95 disabled:opacity-40"
             >
               <FileText size={14} />
               PDF spécialités / salles
             </button>
             <button 
               onClick={exportToCSV}
               className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-100 transition-all active:scale-95"
             >
               <Download size={14} />
               Exporter CSV
             </button>
             <div className="flex bg-slate-100 p-1 rounded-xl">
                 <select 
                   value={roomFilter}
                   onChange={(e) => setRoomFilter(e.target.value)}
                   className="bg-transparent border-none text-[10px] font-black uppercase tracking-widest text-slate-500 focus:ring-0 outline-none px-2"
                 >
                   <option value="ALL">TOUTES LES SALLES</option>
                   {rooms.map(r => <option key={r} value={r}>{r}</option>)}
                 </select>
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl">
               <button
                 onClick={autoAssign}
                 disabled={hasImportedChoiceColumns}
                 title={hasImportedChoiceColumns ? "Les choix importés sont prioritaires et ne peuvent pas être remplacés par l'affectation automatique." : "Calculer une répartition automatique pour les anciennes sessions."}
                 className="px-4 py-2 bg-white text-indigo-600 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-sm hover:bg-slate-50 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
               >
                 {hasImportedChoiceColumns ? "Choix importés prioritaires" : "Combiner (moins de sujets)"}
               </button>
             </div>
             <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                <input 
                  type="text" 
                  placeholder="Rechercher un élève..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-4 py-2.5 bg-slate-50 border-none rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 w-64 outline-none"
                />
             </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {filteredStudents.length === 0 ? (
            <div className="py-20 text-center bg-slate-50 rounded-[2rem] border-2 border-dashed border-slate-100">
              <AlertCircle className="mx-auto text-slate-300 mb-4" size={48} />
              <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Aucun élève de Terminale trouvé</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
                    <th className="pb-4 px-4 w-48">Élève & Classe</th>
                    <th className="pb-4 px-4 w-16 text-center">Salle</th>
                    <th className="pb-4 px-4 w-40 text-center">Spécialités (Base)</th>
                    {bacExams.map(exam => (
                      <th key={exam.name} className="pb-4 px-4 text-center border-l border-slate-50">
                        {exam.name}
                        <div className="text-[8px] font-bold text-indigo-400 normal-case mt-1">
                          {new Date(exam.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} à {exam.time}
                        </div>
                      </th>
                    ))}
                    <th className="pb-4 px-4 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredStudents.map(student => {
                    const attendus = Math.min(salleSpecialties(student).length, bacExams.length);
                    const isComplete = bacExams.filter(e => getExamChoice(student, e)).length >= attendus;
                    const cned = student.cnedSpecialties || [];
                    const roomName = getStudentRoom(student.id);
                    return (
                      <tr key={student.id} className="group hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-4">
                          <div className="font-bold text-slate-700 text-sm whitespace-nowrap">{student.nom.toUpperCase()} {student.prenom}</div>
                          <div className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">{student.classe}</div>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className={cn(
                            "text-[10px] font-black px-2 py-0.5 rounded border",
                            roomName !== "-" ? "bg-indigo-50 border-indigo-100 text-indigo-600" : "bg-slate-50 border-slate-100 text-slate-400"
                          )}>
                            {roomName}
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1">
                            {[student.specialty1, student.specialty2].map((sp, i) => (
                              <div key={i} className="flex items-center gap-2">
                                <div
                                  className={cn("flex-1 min-w-0 text-[9px] font-bold uppercase bg-slate-100 px-2 rounded truncate", sp && cned.includes(sp) ? "text-amber-700 line-through" : "text-slate-500")}
                                  title={sp}
                                >{sp || "-"}</div>
                                {sp && (
                                  <label className="flex items-center gap-1 text-[9px] font-black text-slate-400 uppercase whitespace-nowrap cursor-pointer">
                                    <input type="checkbox" checked={cned.includes(sp)} onChange={() => toggleCned(student.id, sp)} className="w-3 h-3 rounded" />
                                    CNED
                                  </label>
                                )}
                              </div>
                            ))}
                          </div>
                        </td>
                        {bacExams.map(exam => (
                          <td key={exam.name} className="py-4 px-4 border-l border-slate-50">
                            <select 
                              value={getExamChoice(student, exam)}
                              disabled={!!(student.specialtyChoice1 || student.specialtyChoice2)}
                              onChange={(e) => handleChoice(student.id, exam.name, e.target.value)}
                              className={cn(
                                "w-full py-2 px-3 rounded-xl text-xs font-bold border-2 transition-all appearance-none cursor-pointer text-center whitespace-nowrap overflow-hidden text-ellipsis",
                                student.specialtyChoice?.[exam.name] 
                                  ? "bg-white border-emerald-100 text-emerald-700 hover:border-emerald-200" 
                                  : "bg-amber-50 border-amber-100 text-amber-700 hover:border-amber-200"
                              )}
                            >
                              <option value="">Sélection...</option>
                              {salleSpecialties(student).map(spec => (
                                <option key={spec} value={spec}>{spec}</option>
                              ))}
                            </select>
                          </td>
                        ))}
                        <td className="py-4 px-4 text-right">
                          {isComplete ? (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-600 rounded-full text-[10px] font-black uppercase tracking-tighter">
                              <CheckCircle2 size={12} />
                              Prêt
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-600 rounded-full text-[10px] font-black uppercase tracking-tighter">
                              <AlertCircle size={12} />
                              Incomplet
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      
      <div className="p-8 bg-indigo-900 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:opacity-20 transition-opacity">
            <GraduationCap size={120} />
          </div>
          <h4 className="text-lg font-bold mb-4 tracking-tight">Utilisation du paramétrage</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10">
              <div className="space-y-4">
                  <div className="flex gap-4">
                      <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center font-bold text-sm shrink-0">1</div>
                      <p className="text-sm text-indigo-100 leading-relaxed">Affectez manuellement ou automatiquement les spécialités aux journées d'examen (Jour 1 / Jour 2).</p>
                  </div>
                  <div className="flex gap-4">
                      <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center font-bold text-sm shrink-0">2</div>
                      <p className="text-sm text-indigo-100 leading-relaxed">Le système mettra à jour automatiquement les <b>Plans de salle</b> pour inclure la matière de chaque élève.</p>
                  </div>
              </div>
              <div className="space-y-4">
                  <div className="flex gap-4">
                      <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center font-bold text-sm shrink-0">3</div>
                      <p className="text-sm text-indigo-100 leading-relaxed">Les <b>Convocations</b> afficheront le nom exact de la spécialité pour chaque créneau horaire.</p>
                  </div>
                  <div className="flex gap-4">
                      <div className="h-8 w-8 rounded-full bg-white/10 flex items-center justify-center font-bold text-sm shrink-0">4</div>
                      <p className="text-sm text-indigo-100 leading-relaxed">Cela permet aux surveillants de distribuer les bons sujets sans erreur lors du passage simultané de plusieurs matières.</p>
                  </div>
              </div>
          </div>
      </div>
    </div>
  );
}
