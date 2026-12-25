import React, { useEffect, useState } from 'react';
import { DB, Student, Room } from '../../types';
import { Puzzle, Lock, Unlock, Zap, Save, Trash2, FileText, CheckCircle } from 'lucide-react';
import { cn, getLevelRank } from '../../lib/utils';
import { distributeCandidates, othersOccupancy, roomsForLevel } from '../../domain/distribution';
import { contextFromDb } from '../../domain/context';
import { NIVEAUX, NIVEAU_LABELS, Niveau, candidateWindows, classesOf, isPap, levelOf, noCandidateReason, roomIndex, seatFor } from '../../domain/enrollment';
import { distributeExam, examCandidates, hasSeveralSpecialties, mergeIntoSession, occupancyAround, seatsBefore, specialtyTaken, withExamDistribution } from '../../domain/examDistribution';
import { DistributionResult } from '../../domain/distribution';
import { RoomLevels } from './RoomLevels';
import { withAudit } from '../../domain/store';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
  go?: (section: string) => void;
}

export function Organization({ db, updateDb, go }: SectionProps) {
  const [sourceRoom, setSourceRoom] = useState<string | null>(null);
  const [draggedStudent, setDraggedStudent] = useState<Student | null>(null);
  const [filterSpec, setFilterSpec] = useState<string>('ALL');
  // Répartition présentée par niveau : 3e, Première, Terminale (jamais mélangés)
  const presentLevels = NIVEAUX.filter(l => db.students.some(s => levelOf(s.classe) === l));
  // Classes hors 3e, Première et Terminale (Seconde, 4e… des examens blancs)
  const otherCount = db.students.filter(s => !levelOf(s.classe)).length;
  const [level, setLevel] = useState<Niveau | 'ALL' | 'AUTRES'>(presentLevels[0] || (otherCount ? 'AUTRES' : 'ALL'));
  const inLevel = (s: Student) => level === 'ALL' || (level === 'AUTRES' ? !levelOf(s.classe) : levelOf(s.classe) === level);
  const levelLabel = level === 'ALL' ? 'Tous les niveaux' : level === 'AUTRES' ? 'Autres classes' : NIVEAU_LABELS[level];

  // ------------------------------------------------------------ portée : toute la session ou une épreuve
  const byExam = db.distributionParEpreuve || {};
  const examsWithCandidates = db.exams.filter(e => e.id && examCandidates(db.students, e).length > 0);
  const [scope, setScope] = useState<string>('');
  const examDays = [...new Set(examsWithCandidates.map(e => e.date).filter(Boolean))].sort();
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const visibleExams = dayFilter === 'ALL' ? examsWithCandidates : examsWithCandidates.filter(e => e.date === dayFilter);
  const exam = scope ? db.exams.find(e => e.id === scope) : undefined;
  const examMode = !!exam;
  const ownDist = exam ? byExam[exam.id!] : undefined;
  const candidates = exam ? examCandidates(db.students, exam) : db.students;
  /** Répartition affichée : celle de la session, ou (épreuve) la sienne, sinon la salle où chaque candidat compose aujourd'hui. */
  const shown: Record<string, Student[]> = (() => {
    if (!exam) return db.distribution;
    const byId = new Map(db.students.map(s => [s.id, s]));
    if (ownDist) return Object.fromEntries(Object.entries(ownDist).map(([r, ids]) => [r, ids.map(id => byId.get(id)).filter((x): x is Student => !!x)]));
    const idx = roomIndex(db.distribution, byExam);
    const out: Record<string, Student[]> = {};
    candidates.forEach(s => { const r = seatFor(s.id, exam, idx); if (r) (out[r] ||= []).push(s); });
    return out;
  })();
  const examLabel = (e: typeof db.exams[number]) => {
    const d = e.date ? new Date(e.date + 'T00:00:00') : null;
    const when = d && !isNaN(d.getTime()) ? d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' }) : e.date;
    return `${e.name} – ${when} ${e.time || ''}${byExam[e.id!] ? ' · répartie à part' : ''}`;
  };
  // Salles cochées pour l'épreuve : salles déjà utilisées, sinon salles des niveaux de ses candidats
  const defaultRooms = (e: typeof exam) => {
    if (!e) return [] as string[];
    const used = Object.entries(shown).filter(([, l]) => l.length > 0).map(([r]) => r);
    if (used.length) return used;
    const lv = [...new Set(examCandidates(db.students, e).map(s => levelOf(s.classe)))];
    return [...new Set(lv.flatMap(l => roomsForLevel(db.rooms, l).map(r => r.nom)))];
  };
  const [examRooms, setExamRooms] = useState<Record<string, string[]>>({});
  const checkedRooms = exam ? (examRooms[exam.id!] ?? defaultRooms(exam)) : [];
  const toggleExamRoom = (nom: string) => { if (!exam) return; setProposal(null); setExamRooms(prev => {
    const cur = prev[exam.id!] ?? defaultRooms(exam);
    return { ...prev, [exam.id!]: cur.includes(nom) ? cur.filter(x => x !== nom) : [...cur, nom] };
  }); };
  const [groupSpe, setGroupSpe] = useState(false);
  const [proposal, setProposal] = useState<{ result: DistributionResult; examId?: string; examName: string } | null>(null);
  // Une modification des données invalide toute simulation calculée sur l'ancien état.
  useEffect(() => { setProposal(null); }, [db]);
  const speOption = !!exam && hasSeveralSpecialties(exam, candidates);
  const sortedAllRooms = [...db.rooms].sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', { numeric: true }));

  const summaryLines = (res: DistributionResult) => [
    ...res.levels.map(l => `${l.niveau ? NIVEAU_LABELS[l.niveau] : 'Autres'} : ${l.candidats} candidat(s), ${l.amenages} à aménagements${l.salleSeparee ? ' (salle séparée)' : ''}.`),
    '',
    `${res.placedCount} candidat(s) placé(s), ${res.moved.length} changement(s) de salle.`,
    res.unplaced.length ? `\n${res.unplaced.length} candidat(s) NON placé(s) :` : '',
    ...res.unplaced.slice(0, 10).map(u => `- ${u.student.nom} ${u.student.prenom} : ${u.reason}`),
    res.unplaced.length > 10 ? `… et ${res.unplaced.length - 10} autre(s).` : '',
    res.unplaced.length ? `\nSolutions : ${[...new Set(res.unplaced.flatMap(u => u.suggestions))].join(' / ')}` : '',
    res.warnings.length ? `\nÀ vérifier :\n${res.warnings.slice(0, 5).join('\n')}` : '',
  ];

  const distributeThisExam = () => {
    if (!exam) return;
    if (!checkedRooms.length) return alert("Cochez au moins une salle pour cette épreuve.");
    const ctx = contextFromDb(db);
    const around = occupancyAround(ctx, exam, othersOccupancy(ctx.others));
    const res = distributeExam(db.students, db.rooms, exam, { rooms: sortedAllRooms.map(r => r.nom).filter(n => checkedRooms.includes(n)), groupBySpecialty: speOption && groupSpe, papThreshold: db.config.papSeuilSalle ?? 4, noClassMixing: !!db.config.classesSeparees },
      around, seatsBefore(db.students, exam, db.distribution, byExam));
    const salles = Object.entries(res.distribution).sort(([a], [b]) => a.localeCompare(b, 'fr', { numeric: true })).map(([r, l]) => `${r} (${l.length})`).join(', ');
    const text = [`${res.placedCount} candidat(s) placé(s) dans ${Object.keys(res.distribution).length} salle(s) : ${salles}.`,
      res.unplaced.length ? `\n${res.unplaced.length} candidat(s) NON placé(s) : ${res.unplaced[0].reason}` : '',
      res.warnings.length ? `\nÀ vérifier :\n${res.warnings.slice(0, 5).join('\n')}` : '',
      `\nAppliquer cette répartition à « ${exam.name} » ?`].filter(Boolean).join('\n');
    if (!confirm(text)) return;
    updateDb(prev => withAudit({ ...prev, distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, exam.id!, res.distribution) },
      "Répartition de l'épreuve", `${exam.name} : ${res.placedCount} placé(s), ${res.unplaced.length} non placé(s)`));
  };

  const keepForSession = () => {
    if (!exam) return;
    if (!ownDist) return alert(`« ${exam.name} » n'a pas de répartition propre : ses candidats sont déjà dans leur salle habituelle.`);
    if (!confirm(`Garder ces salles pour toute la session ?\n\nChaque candidat de « ${exam.name} » aura cette salle pour toutes les épreuves de la session (répartition « Toute la session »). Les autres élèves ne changent pas de salle.\n\nVérifiez ensuite le contrôle avant publication (capacité, niveaux).`)) return;
    const n = Object.values(ownDist).reduce((a, l) => a + l.length, 0);
    updateDb(prev => withAudit({
      ...prev,
      distribution: mergeIntoSession(prev.distribution, (prev.distributionParEpreuve || {})[exam.id!] || {}, prev.students),
      distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, exam.id!, null),
    }, "Répartition de l'épreuve gardée pour la session", `${exam.name} : ${n} élève(s)`));
    setScope('');
    setProposal(null);
  };

  const backToHomeRoom = () => {
    if (!exam) return;
    if (!ownDist) return alert(`« ${exam.name} » suit déjà la salle habituelle de chaque élève.`);
    if (!confirm(`Supprimer la répartition propre de « ${exam.name} » ? Chaque candidat retrouvera sa salle habituelle pour cette épreuve.`)) return;
    updateDb(prev => withAudit({ ...prev, distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, exam.id!, null) }, "Répartition de l'épreuve retirée", exam.name));
    setProposal(null);
  };

  const isLocked = db.uiState.locked.distrib;

  // Get unique specialties
  const specialties = Array.from(new Set(db.students.flatMap(s => [s.specialty, s.specialty1, s.specialty2]).filter(Boolean))).sort();

  const toggleLock = () => {
    updateDb(prev => ({
      ...prev,
      uiState: {
        ...prev.uiState,
        locked: { ...prev.uiState.locked, distrib: !isLocked }
      }
    }));
  };

  const handleDragStart = (student: Student, roomName: string) => {
    if (isLocked) return;
    setDraggedStudent(student);
    setSourceRoom(roomName);
  };

  const handleDrop = (targetRoomName: string) => {
    if (isLocked || !draggedStudent || !sourceRoom || sourceRoom === targetRoomName) {
      setDraggedStudent(null);
      setSourceRoom(null);
      return;
    }
    const lv = levelOf(draggedStudent.classe);
    const others = [...new Set((shown[targetRoomName] || []).map(s => levelOf(s.classe)).filter(l => l !== lv))];
    if (targetRoomName !== 'Zone Tampon' && others.length && !confirm(`La salle ${targetRoomName} accueille déjà des élèves de ${others.map(l => (l ? NIVEAU_LABELS[l] : 'autre niveau')).join(', ')}.\nLes niveaux ne doivent jamais être mélangés au même moment (le contrôle avant publication le vérifie). Déplacer quand même ?`)) {
      setDraggedStudent(null);
      setSourceRoom(null);
      return;
    }

    if (exam) {
      // Épreuve : le déplacement ne vaut que pour cette épreuve (elle prend sa propre répartition)
      const moved = draggedStudent;
      const next: Record<string, string[]> = Object.fromEntries(Object.entries(shown).map(([r, l]) => [r, l.map(x => x.id).filter(id => id !== moved.id)]));
      if (targetRoomName !== 'Zone Tampon') (next[targetRoomName] ||= []).push(moved.id);
      updateDb(prev => withAudit({ ...prev, distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, exam.id!, next) }, "Répartition de l'épreuve",
        `${exam.name} : ${moved.nom} ${moved.prenom} ${targetRoomName === 'Zone Tampon' ? 'remis(e) en attente' : `placé(e) en ${targetRoomName}`}`));
      setDraggedStudent(null);
      setSourceRoom(null);
      return;
    }

    updateDb(prev => {
      const nextDist = { ...prev.distribution };
      
      // Remove from source
      if (nextDist[sourceRoom]) {
        nextDist[sourceRoom] = nextDist[sourceRoom].filter(s => s.id !== draggedStudent.id);
      } else if (sourceRoom === "Zone Tampon") {
        // Special logic for zone tampon if it's not in distribution object
      }

      // Add to target
      if (!nextDist[targetRoomName]) nextDist[targetRoomName] = [];
      nextDist[targetRoomName] = [...nextDist[targetRoomName], draggedStudent];

      return { ...prev, distribution: nextDist };
    });

    setDraggedStudent(null);
    setSourceRoom(null);
  };

  const resetDistribution = () => {
    if (exam) {
      if (!confirm(`Remettre tous les candidats de « ${exam.name} » en attente de répartition pour cette épreuve ?`)) return;
      setProposal(null);
      updateDb(prev => withAudit({ ...prev, distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, exam.id!, {}) }, "Répartition de l'épreuve", `${exam.name} : réinitialisée`));
      return;
    }
    if (!confirm("Voulez-vous réinitialiser la répartition ? Tous les élèves seront remis en zone tampon.")) return;
    setProposal(null);
    updateDb(prev => ({ ...prev, distribution: {} }));
  };

  /** Calcule une proposition sans toucher aux affectations enregistrées. */
  const prepareDistribution = () => {
    if (isLocked) return;
    let res: DistributionResult;
    if (exam) {
      if (!checkedRooms.length) return alert('Cochez au moins une salle pour cette épreuve.');
      const ctx = contextFromDb(db);
      const around = occupancyAround(ctx, exam, othersOccupancy(ctx.others));
      res = distributeExam(db.students, db.rooms, exam, { rooms: sortedAllRooms.map(r => r.nom).filter(n => checkedRooms.includes(n)), groupBySpecialty: speOption && groupSpe, papThreshold: db.config.papSeuilSalle ?? 4, noClassMixing: !!db.config.classesSeparees }, around, seatsBefore(db.students, exam, db.distribution, byExam));
    } else {
      res = distributeCandidates(db.students, db.rooms, db.exams, db.distribution, db.distributionLocks || {}, { mode: 'reconstruire', papThreshold: db.config.papSeuilSalle ?? 4, noClassMixing: !!db.config.classesSeparees }, othersOccupancy(contextFromDb(db).others), byExam);
      const sans = db.exams.map(e => noCandidateReason(e, db.students)).filter((x): x is string => !!x);
      res.warnings.unshift(...sans.map(x => 'Personne ne compose : ' + x));
    }
    if (res.placedCount === 0 && res.unplaced.length === 0) {
      const sans = db.exams.map(e => noCandidateReason(e, db.students)).filter((x): x is string => !!x);
      alert(sans.length ? 'Aucun élève ne compose dans les épreuves de cette session :\n\n' + sans.slice(0, 10).join('\n') : 'Aucun élève candidat : vérifiez les épreuves, les classes, les dates et les horaires.');
      return;
    }
    setProposal({ result: res, examId: exam?.id, examName: exam?.name || 'Toute la session' });
  };

  /** Applique uniquement la proposition affichée, après validation explicite. */
  const applyProposal = () => {
    if (!proposal || isLocked) return;
    const { result, examId, examName } = proposal;
    const question = result.unplaced.length
      ? result.placedCount + ' candidat(s) placé(s), ' + result.unplaced.length + ' non placé(s).\n\nAppliquer la proposition partielle ? Les candidats non placés resteront en attente.'
      : 'Appliquer l’organisation proposée pour « ' + examName + ' » ?';
    if (!confirm(question)) return;
    if (examId) updateDb(prev => withAudit({ ...prev, distributionParEpreuve: withExamDistribution(prev.distributionParEpreuve, examId, result.distribution) }, 'Répartition intelligente d’une épreuve', examName + ' : ' + result.placedCount + ' placé(s), ' + result.unplaced.length + ' non placé(s)'));
    else updateDb(prev => withAudit({ ...prev, distribution: result.distribution }, 'Répartition intelligente', result.placedCount + ' placé(s), ' + result.unplaced.length + ' non placé(s)'));
    setProposal(null);
  };

  // Helper to find students not in any room
  const getUnassignedStudents = () => {
    const assignedIds = new Set();
    Object.values(shown).forEach(list => list.forEach(s => assignedIds.add(s.id)));
    let students = candidates.filter(s => !assignedIds.has(s.id) && inLevel(s));
    if (filterSpec !== 'ALL') {
      students = students.filter(s => 
        s.specialty === filterSpec || 
        s.specialty1 === filterSpec || 
        s.specialty2 === filterSpec
      );
    }
    return students;
  };

  const unassigned = getUnassignedStudents();

  // Ligne de bilan, et explication quand des élèves de l'onglet n'apparaissent pas
  const shownIds = new Set(candidates.map(s => s.id));
  const placedN = Object.values(shown).reduce((a, l) => a + l.filter(s => shownIds.has(s.id)).length, 0);
  const tabStudents = db.students.filter(inLevel);
  let hint = '';
  if (exam) {
    const hors = tabStudents.filter(s => !shownIds.has(s.id)).length;
    if (hors) hint = `${hors} élève(s) de l'onglet « ${levelLabel} » ne passent pas « ${exam.name} » : choisissez « Toute la session » ou leur épreuve dans « Répartir : ».`;
  } else {
    const none = tabStudents.filter(s => !db.exams.some(e => candidateWindows(s, e).length > 0));
    if (none.length) hint = `${none.length} élève(s) ne passent aucune épreuve de la session (classes ${classesOf(none).slice(0, 6).join(', ')}) : la répartition automatique ne les place pas. Cochez ces classes dans « Épreuves et horaires » (colonne Classes).`;
  }
  const summary = exam
    ? `${placedN} candidat(s) placé(s) sur ${candidates.length} pour « ${exam.name} »`
    : `${placedN} élève(s) placé(s) sur ${db.students.length} · ${db.exams.length} épreuve(s)`;

  return (
    <div className="space-y-8">
      <RoomLevels db={db} updateDb={updateDb} locked={isLocked} />
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex flex-wrap justify-between items-center gap-6 mb-8 pb-6 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <Puzzle size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Répartition Interactive</h3>
          </div>
          <button 
            onClick={toggleLock}
            className={cn(
              "flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold transition-all shadow-md active:scale-95",
              isLocked 
                ? "bg-rose-500 text-white shadow-rose-100" 
                : "bg-indigo-600 text-white shadow-indigo-100"
            )}
          >
            {isLocked ? <Lock size={16} /> : <Unlock size={16} />}
            {isLocked ? "Répartition figée" : "Mode édition"}
          </button>
        </div>

        <div className="mb-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4">
          <div className="text-sm font-black text-violet-900">Répartition des spécialités de Terminale par jour</div>
          <p className="mt-1 text-xs text-slate-700">Choisissez d'abord une journée, puis l'épreuve de spécialité à organiser. Activez ensuite « Regrouper par spécialité passée » : l'algorithme essaiera de placer ensemble les candidats qui composent dans la même spécialité, dans des salles distinctes lorsque les capacités le permettent.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label htmlFor="jour-repartition-spe" className="text-sm font-bold text-slate-700">Journée :</label>
            <select id="jour-repartition-spe" value={dayFilter} onChange={e => { setDayFilter(e.target.value); setScope(''); setProposal(null); }}
              className="border border-violet-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 bg-white">
              <option value="ALL">Toutes les journées</option>
              {examDays.map(day => <option key={day} value={day}>{new Date(day + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</option>)}
            </select>
            <label htmlFor="portee-repartition" className="text-sm font-bold text-slate-700">Épreuve :</label>
            <select id="portee-repartition" aria-label="Répartition de" value={scope} onChange={e => {
                const id = e.target.value;
                setScope(id);
                setProposal(null);
                setGroupSpe(false);
                const ex = db.exams.find(x => x.id === id);
                if (ex && !examCandidates(db.students, ex).some(inLevel)) setLevel('ALL');
              }}
              title="Choisir une épreuve précise pour répartir ses candidats dans des salles différentes de leur salle habituelle"
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 bg-white min-w-[22rem]">
              <option value="">Toute la session (salle habituelle de chaque élève)</option>
              {visibleExams.map(e => <option key={e.id} value={e.id}>{examLabel(e)}</option>)}
            </select>
          </div>
        </div>

        {exam && (
          <div className="mb-4 p-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 space-y-3">
            <p className="text-sm text-slate-700">
              {ownDist
                ? `« ${exam.name} » a sa propre répartition : ses candidats composent dans les salles ci-dessous, quelle que soit leur salle habituelle.`
                : exam.forcedRoom
                  ? `« ${exam.name} » suit sa salle imposée (${exam.forcedRoom}). Répartissez-la ou déplacez un élève pour lui donner sa propre répartition.`
                  : `« ${exam.name} » suit la salle habituelle de chaque élève. Répartissez-la ou déplacez un élève pour lui donner sa propre répartition.`}
              {` ${candidates.length} candidat(s).`}
            </p>
            <div>
              <div className="text-xs font-black uppercase tracking-widest text-slate-500 mb-2">Salles de l'épreuve (dans l'ordre de remplissage)</div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {sortedAllRooms.map(r => (
                  <label key={r.id} className="flex items-center gap-1.5 text-sm text-slate-700">
                    <input type="checkbox" aria-label={`Salle pour l'épreuve ${r.nom}`} disabled={isLocked} checked={checkedRooms.includes(r.nom)} onChange={() => toggleExamRoom(r.nom)} />
                    {r.nom} ({r.capacite}{r.isTT || r.isAmen ? ', aménagée' : ''})
                  </label>
                ))}
              </div>
            </div>
            {candidates.some(s => levelOf(s.classe) === 'Tle') && (
              <div className="rounded-xl border border-violet-200 bg-white p-3">
                <label className="flex items-start gap-2 text-sm font-semibold text-violet-900">
                  <input type="checkbox" aria-label="Regrouper par spécialité passée" disabled={isLocked || !speOption} checked={groupSpe} onChange={e => { setProposal(null); setGroupSpe(e.target.checked); }} className="mt-0.5" />
                  <span>Regrouper les Terminales par spécialité passée — une spécialité par salle lorsque c'est possible.
                    {!speOption && <span className="block mt-1 text-xs font-normal text-slate-500">Cette séance ne comporte qu'une seule spécialité identifiée parmi les candidats : le regroupement n'est pas nécessaire.</span>}
                  </span>
                </label>
              </div>
            )}
            {!isLocked && (
              <div className="flex flex-wrap gap-2">
                <button onClick={prepareDistribution} className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-xl font-bold hover:bg-indigo-700"><Zap size={16} />Analyser et proposer</button>
                <button onClick={keepForSession} title="Chaque candidat de l'épreuve garde cette salle pour toutes les épreuves de la session" className="px-4 py-2 rounded-xl font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50">Garder ces salles pour toute la session</button>
                <button onClick={backToHomeRoom} className="px-4 py-2 rounded-xl font-bold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50">Revenir à la salle habituelle</button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2 mb-4" role="tablist" aria-label="Niveau">
          {presentLevels.map(l => (
            <button key={l} role="tab" aria-selected={level === l} onClick={() => setLevel(l)}
              className={cn('px-4 py-2 rounded-xl text-sm font-bold border', level === l ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50')}>
              {NIVEAU_LABELS[l]} ({db.students.filter(s => levelOf(s.classe) === l).length})
            </button>
          ))}
          {otherCount > 0 && (
            <button role="tab" aria-selected={level === 'AUTRES'} onClick={() => setLevel('AUTRES')} title="Classes hors 3e, Première et Terminale (Seconde, 4e… des examens blancs)"
              className={cn('px-4 py-2 rounded-xl text-sm font-bold border', level === 'AUTRES' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50')}>
              Autres classes ({otherCount})
            </button>
          )}
          <button role="tab" aria-selected={level === 'ALL'} onClick={() => setLevel('ALL')} className={cn('px-4 py-2 rounded-xl text-sm font-bold border', level === 'ALL' ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50')}>Tous les niveaux</button>
        </div>
        {!exam && <p className="text-sm text-slate-600 mb-4">La répartition automatique traite chaque niveau dans ses propres salles. Les élèves à aménagements (PAP, tiers-temps…) d'un niveau sont regroupés dans le moins de salles possible dès qu'ils atteignent le seuil ; en Terminale, les élèves ayant les mêmes spécialités sont placés ensemble.</p>}
        <div className="flex flex-wrap gap-3">
          {!isLocked && (
            <>
              {!exam && <button 
                onClick={prepareDistribution}
                className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 active:scale-95"
              >
                <Zap size={18} />
                Analyser et proposer une organisation
              </button>}
              <button 
                onClick={resetDistribution}
                className="flex items-center gap-2 text-slate-400 px-5 py-2.5 rounded-xl font-bold hover:text-rose-600 hover:bg-rose-50 transition-all"
              >
                <Trash2 size={18} />
                Réinitialiser
              </button>
            </>
          )}
          
          <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-xl border border-slate-100 shadow-inner">
             <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtrer Spécialité</span>
             <select 
               value={filterSpec}
               onChange={(e) => setFilterSpec(e.target.value)}
               className="bg-transparent border-none text-xs font-bold text-indigo-600 focus:ring-0 outline-none cursor-pointer"
             >
               <option value="ALL">Toutes</option>
               {specialties.map(spec => (
                 <option key={spec as string} value={spec as string}>{spec as string}</option>
               ))}
               <option value="">Sans spécialité</option>
             </select>
          </div>

          <button onClick={() => go ? go('sec-affichages') : alert("Les listes d'affichage sont dans Documents > Documents du secrétariat.")} title="Ouvre Documents du secrétariat (listes de portes, émargements)" className="flex items-center gap-2 bg-white text-slate-700 border border-slate-200 px-5 py-2.5 rounded-xl font-bold hover:bg-slate-50 transition-all shadow-sm active:scale-95 ml-auto">
            <FileText size={18} />
            Listes d'affichage
          </button>
        </div>
        {proposal && (
          <div className="mt-5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/70 p-5 space-y-4" aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="text-xs font-black uppercase tracking-widest text-indigo-700">Proposition d'organisation intelligente</div>
                <p className="mt-1 text-sm font-bold text-slate-800">{proposal.examName}</p>
                <p className="text-xs text-slate-600">Simulation uniquement : aucune salle n’a encore été modifiée.</p></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={applyProposal} disabled={isLocked} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"><CheckCircle size={16} /> Valider et appliquer</button>
                <button type="button" onClick={() => setProposal(null)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">Annuler la proposition</button>
              </div></div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-xl bg-white p-3"><div className="text-[10px] font-bold uppercase text-slate-500">Placés</div><div className="text-2xl font-black text-emerald-700">{proposal.result.placedCount}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[10px] font-bold uppercase text-slate-500">Non placés</div><div className="text-2xl font-black text-rose-600">{proposal.result.unplaced.length}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[10px] font-bold uppercase text-slate-500">Salles utilisées</div><div className="text-2xl font-black text-indigo-700">{Object.values(proposal.result.distribution).filter(list => list.length).length}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-[10px] font-bold uppercase text-slate-500">Déplacements</div><div className="text-2xl font-black text-slate-800">{proposal.result.moved.length}</div></div></div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {Object.entries(proposal.result.distribution).filter(([, list]) => list.length).sort(([a], [b]) => a.localeCompare(b, "fr", { numeric: true })).map(([roomName, list]) => {
                const room = db.rooms.find(r => r.nom === roomName); const over = !!room && list.length > room.capacite;
                return <div key={roomName} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 border border-slate-100"><span className="text-sm font-bold text-slate-800">{roomName}</span><span className={cn("text-xs font-black", over ? "text-rose-600" : "text-emerald-700")}>{list.length}{room ? " / " + room.capacite : ""} candidats</span></div>;
              })}</div>
            {proposal.result.unplaced.length > 0 && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3"><div className="text-xs font-black uppercase text-rose-700">Candidats non placés — {proposal.result.unplaced.length}</div><ul className="mt-2 space-y-1 text-xs text-rose-800">{proposal.result.unplaced.slice(0, 8).map(item => <li key={item.student.id}>• {item.student.nom} {item.student.prenom} ({item.student.classe}) : {item.reason}</li>)}{proposal.result.unplaced.length > 8 && <li>… et {proposal.result.unplaced.length - 8} autre(s).</li>}</ul></div>}
            {proposal.result.warnings.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><div className="text-xs font-black uppercase text-amber-800">Points à vérifier</div><ul className="mt-2 space-y-1 text-xs text-amber-900">{proposal.result.warnings.slice(0, 8).map((warning, i) => <li key={i}>• {warning}</li>)}</ul></div>}
          </div>
        )}
        <p className="text-sm text-slate-500 mt-4" aria-live="polite">{summary}</p>
        {hint && <p className="text-sm text-amber-700 mt-1">{hint}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-start">
        {/* Unassigned Students Container */}
        <div 
          className={cn(
            "rounded-[2.5rem] border-2 border-dashed p-6 min-h-[400px] transition-all",
            "bg-amber-50/50 border-amber-200 hover:border-amber-400"
          )}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => handleDrop("Zone Tampon")}
        >
          <div className="flex justify-between items-center mb-6 pb-2">
            <h4 className="font-black text-amber-700 uppercase tracking-widest text-xs">Attente répartition</h4>
            <span className="bg-white border border-amber-200 text-amber-700 text-[10px] px-3 py-1 rounded-full font-black shadow-sm">
              {unassigned.length} ÉLÈVES
            </span>
          </div>
          <div className="space-y-3">
            {unassigned.map(student => (
              <div 
                key={student.id}
                draggable={!isLocked}
                onDragStart={() => handleDragStart(student, "Zone Tampon")}
                className={cn(
                  "p-4 bg-white border border-slate-100 rounded-2xl shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition-all group",
                  student.tt && "ring-2 ring-indigo-500/20 shadow-indigo-100"
                )}
              >
                <div className="flex justify-between items-start gap-4">
                  <div className="flex-1 overflow-hidden">
                    <div className="font-black uppercase text-slate-800 text-xs truncate tracking-tighter">{student.nom}</div>
                    <div className="text-slate-400 text-[10px] font-bold mt-0.5 truncate">{student.prenom}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[10px] font-black text-amber-600 bg-amber-50 px-1.5 rounded uppercase">{student.classe}</span>
                    {student.tt && (
                      <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 shadow-sm" title="Tiers-temps"></span>
                    )}
                    {isPap(student) && <span className="text-[9px] font-black text-white bg-slate-500 px-1.5 rounded" title="PAP">PAP</span>}
                    {levelOf(student.classe) === 'Tle' && (exam && specialtyTaken(student, exam)
                      ? <span className="text-[9px] font-bold text-indigo-600" title="Spécialité passée pendant l'épreuve">{specialtyTaken(student, exam)}</span>
                      : student.specialty1 && <span className="text-[9px] font-bold text-indigo-600" title="Spécialités">{student.specialty1}{student.specialty2 ? `/${student.specialty2}` : ''}</span>)}
                  </div>
                </div>
              </div>
            ))}
            {unassigned.length === 0 && (
              <div className="py-20 text-center flex flex-col items-center gap-3">
                <CheckCircle className="text-amber-200" size={32} />
                <p className="text-[10px] font-bold text-amber-400 uppercase tracking-widest">Zone vide</p>
              </div>
            )}
          </div>
        </div>

        {/* Room Containers */}
        {db.rooms.filter(room => exam
          ? checkedRooms.includes(room.nom) || (shown[room.nom] || []).some(inLevel)
          : level === 'ALL' || level === 'AUTRES' || roomsForLevel(db.rooms, level).includes(room) || (shown[room.nom] || []).some(inLevel)).map(room => {
          const allRoomStudents = (shown[room.nom] || []).filter(inLevel);
          const roomStudents = filterSpec === 'ALL' 
            ? allRoomStudents 
            : allRoomStudents.filter(s => s.specialty === filterSpec || s.specialty1 === filterSpec || s.specialty2 === filterSpec);
          
          const isOverCapacity = allRoomStudents.length > room.capacite;

          return (
            <div 
              key={room.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(room.nom)}
              className={cn(
                "rounded-[2.5rem] border p-6 min-h-[400px] bg-white transition-all duration-300",
                isOverCapacity 
                  ? "border-rose-300 bg-rose-50/20 shadow-inner" 
                  : "border-slate-100/50 hover:border-indigo-200 hover:shadow-xl hover:shadow-slate-200/40"
              )}
            >
              <div className="flex justify-between items-start mb-6 pb-2">
                <div>
                  <h4 className="font-black text-slate-800 uppercase tracking-tighter text-sm mb-1">{room.nom}</h4>
                  <div className="flex flex-wrap gap-1">
                    {room.isTT && <span className="text-[8px] bg-indigo-600 text-white px-1.5 py-0.5 rounded-full uppercase font-black">TT</span>}
                    {room.isAmen && <span className="text-[8px] bg-amber-500 text-white px-1.5 py-0.5 rounded-full uppercase font-black">AMEN</span>}
                  </div>
                </div>
                <div className={cn(
                  "text-[10px] font-black px-3 py-1 rounded-full shadow-sm border",
                  isOverCapacity 
                    ? "bg-rose-500 text-white border-rose-600 shadow-rose-100" 
                    : "bg-slate-50 text-slate-600 border-slate-100"
                )}>
                  {roomStudents.length} / {room.capacite}
                </div>
              </div>
              
              <div className="space-y-3">
                {roomStudents.map(student => (
                  <div 
                    key={student.id}
                    draggable={!isLocked}
                    onDragStart={() => handleDragStart(student, room.nom)}
                    className={cn(
                      "p-4 bg-white border border-slate-100 rounded-2xl shadow-sm cursor-grab active:cursor-grabbing hover:shadow-md transition-all group",
                      student.tt && "ring-2 ring-indigo-500/20 shadow-indigo-100"
                    )}
                  >
                     <div className="flex justify-between items-start gap-4">
                      <div className="flex-1 overflow-hidden">
                        <div className="font-black uppercase text-slate-800 text-xs truncate tracking-tighter">{student.nom}</div>
                        <div className="text-slate-400 text-[10px] font-bold mt-0.5 truncate">{student.prenom}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-[10px] font-black text-slate-400 bg-slate-50 px-1.5 rounded uppercase">{student.classe}</span>
                        {student.tt && (
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 shadow-sm" title="Tiers-temps"></span>
                        )}
                        {isPap(student) && <span className="text-[9px] font-black text-white bg-slate-500 px-1.5 rounded" title="PAP">PAP</span>}
                        {levelOf(student.classe) === 'Tle' && (exam && specialtyTaken(student, exam)
                      ? <span className="text-[9px] font-bold text-indigo-600" title="Spécialité passée pendant l'épreuve">{specialtyTaken(student, exam)}</span>
                      : student.specialty1 && <span className="text-[9px] font-bold text-indigo-600" title="Spécialités">{student.specialty1}{student.specialty2 ? `/${student.specialty2}` : ''}</span>)}
                      </div>
                    </div>
                  </div>
                ))}
                {roomStudents.length === 0 && (
                  <div className="py-20 text-center text-slate-100 flex flex-col items-center gap-2">
                    <Puzzle size={32} />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-200">Emplacement vide</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
