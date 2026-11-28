import React, { useMemo } from 'react';
import { BookOpen, ArrowRight, CheckCircle2, Circle, AlertTriangle, Printer, MinusCircle } from 'lucide-react';
import { PageProps, Page, Card, Button } from './ui';
import { contextFromDb } from '../../domain/context';
import { runChecks } from '../../domain/checks';
import { buildNeeds } from '../../domain/surveillance';
import { candidateWindows } from '../../domain/enrollment';
import { dnbCandidates, eafCandidates } from '../../domain/oralsExam';
import { STATUS_LABELS } from '../../domain/store';
import { cn } from '../../lib/utils';

type State = 'fait' | 'a-faire' | 'attention' | 'sans-objet';

interface Step {
  n: number;
  titre: string;
  quoi: string;
  comment: string[];
  state: State;
  info: string;
  liens: { label: string; section: string }[];
}

const ICON: Record<State, React.ReactNode> = {
  fait: <CheckCircle2 className="text-emerald-600 shrink-0" size={26} />,
  'a-faire': <Circle className="text-slate-300 shrink-0" size={26} />,
  attention: <AlertTriangle className="text-amber-500 shrink-0" size={26} />,
  'sans-objet': <MinusCircle className="text-slate-300 shrink-0" size={26} />,
};
const LABEL: Record<State, string> = { fait: 'Fait', 'a-faire': 'À faire', attention: 'À corriger', 'sans-objet': 'Non concerné' };

export function Guide({ db, go }: PageProps) {
  const ctx = useMemo(() => contextFromDb(db), [db]);
  const checks = useMemo(() => runChecks(ctx, db.session), [ctx, db.session]);
  const ok = (id: string) => (checks.find(c => c.id === id)?.issues.length || 0) === 0;
  const count = (id: string) => checks.find(c => c.id === id)?.issues.length || 0;
  const candidats = db.students.filter(s => db.exams.some(e => candidateWindows(s, e).length)).length;
  const needs = useMemo(() => buildNeeds(ctx, ctx).filter(n => !n.volant), [ctx]);
  const covered = needs.filter(n => db.planning[n.key]).length;
  const placed = new Set(Object.values(db.distribution).flat().map(s => s.id)).size;
  const o = db.orals || {};
  const oralTotal = (o.stage?.candidates.length || 0) + (o.eaf?.juries.length ? eafCandidates(db.students).length : 0) + (o.dnb?.dates.length ? dnbCandidates(db.students).length : 0);
  const oralPlaced = new Set(o.stage?.passages.map(p => p.candidateId) || []).size + new Set(o.eaf?.passages.map(p => p.studentId) || []).size + new Set(o.dnb?.passages.map(p => p.studentId) || []).size;
  const hasOrals = oralTotal > 0;
  const oralOk = ['oral-stage', 'oral-eaf', 'oral-dnb', 'oraux-examinateurs'].every(ok);
  const docs = db.session?.documentsGeneratedAt || {};
  const status = db.session?.status || 'brouillon';

  const steps: Step[] = [
    {
      n: 1, titre: 'Choisir la session', quoi: 'Une session = un examen blanc (DNB, bac ou EAF). Ses élèves, épreuves et plannings ne se mélangent pas avec ceux des autres.',
      comment: ['Ouvrez la session à préparer, ou créez-en une.', 'Indiquez votre nom : il apparaît dans le journal des modifications.', 'Passez la session « En préparation ».'],
      state: status === 'brouillon' ? 'a-faire' : 'fait',
      info: `Session ouverte : ${db.session?.label || db.uiState.activeDataset} – ${STATUS_LABELS[status]}`,
      liens: [{ label: 'Sessions', section: 'sessions' }],
    },
    {
      n: 2, titre: 'Importer les élèves (par niveau) et les professeurs, créer les salles', quoi: 'Un import par niveau (3e, Première, Terminale) : Nom, Prénom, Né(e) le, Classe, PAP, et les spécialités pour la Terminale. Professeurs : Civilité, Nom, Prénom, Discipline, Indisponibilités. Les salles se créent à la main.',
      comment: ['Téléchargez le modèle Excel du niveau si besoin.', 'Choisissez le fichier, vérifiez les colonnes proposées, puis l\'aperçu.', 'Créez les salles dans le menu Salles (nom, capacité, niveaux, type).'],
      state: db.students.length && db.teachers.length && db.rooms.length ? 'fait' : 'a-faire',
      info: `${db.students.length} élève(s), ${db.teachers.length} enseignant(s), ${db.rooms.length} salle(s)`,
      liens: [{ label: 'Import élèves & professeurs', section: 'import' }, { label: 'Salles', section: 'data-salles' }, { label: 'Élèves', section: 'data-eleves' }, { label: 'Enseignants', section: 'data-profs' }],
    },
    {
      n: 3, titre: 'Saisir les épreuves et les horaires', quoi: 'Un écran par examen (Terminale, DNB, EAF) avec un modèle pré-rempli : date, heure, durée normale et tiers-temps, salle imposée éventuelle. Tout reste modifiable.',
      comment: ['Choisissez l\'examen, la date du premier jour, puis « Appliquer le modèle ».', 'Ajustez les horaires si besoin. Le nom de l\'établissement et le logo sont dans « Établissement & documents ».'],
      state: !db.exams.length ? 'a-faire' : ok('horaires') ? 'fait' : 'attention',
      info: db.exams.length ? `${db.exams.length} épreuve(s)${ok('horaires') ? '' : ` – ${count('horaires')} incomplète(s)`}` : 'Aucune épreuve',
      liens: [{ label: 'Épreuves et horaires', section: 'epreuves' }, { label: 'Établissement & documents', section: 'config' }],
    },
    {
      n: 4, titre: 'Répartir les élèves dans les salles', quoi: 'Le logiciel place chaque élève en respectant la capacité des salles et les tiers-temps. Vous pouvez ensuite déplacer un élève à la main.',
      comment: ['Cliquez « Répartition automatique » et lisez le résumé avant d\'accepter.', 'Si des élèves ne sont pas placés, le message explique pourquoi et quoi faire.'],
      state: !placed ? 'a-faire' : ok('affectation') && ok('capacite') ? 'fait' : 'attention',
      info: `${placed} élève(s) placé(s) sur ${candidats} candidat(s)${ok('capacite') ? '' : ' – capacité dépassée'}`,
      liens: [{ label: 'Répartition dans les salles', section: 'organization' }],
    },
    {
      n: 5, titre: 'Affecter les surveillants', quoi: 'Le logiciel propose les surveillances en tenant compte des disponibilités, et répartit la charge équitablement. Rien n\'est appliqué sans votre accord.',
      comment: ['Saisissez d\'abord les indisponibilités connues.', 'Cliquez « Générer les surveillances », vérifiez, puis « Appliquer ».', 'Une affectation à garder absolument ? Verrouillez-la (cadenas) dans la grille par salle.'],
      state: !needs.length ? 'a-faire' : covered === needs.length && ok('enseignants-simultanes') && ok('disponibilites') ? 'fait' : covered ? 'attention' : 'a-faire',
      info: needs.length ? `${covered} poste(s) pourvu(s) sur ${needs.length}` : 'Faites d\'abord la répartition',
      liens: [{ label: 'Surveillances : génération', section: 'moteur-surveillance' }, { label: 'Grille par salle', section: 'planning-rooms' }],
    },
    {
      n: 6, titre: 'Organiser les oraux (stage, EAF, DNB)', quoi: 'Oral de stage (liste importée, 2 jurés selon les emplois du temps Pronote), oral de français (examinateurs de français, accueil / préparation / passage), oral du DNB (groupes de 4, langue de présentation).',
      comment: ['Choisissez l\'oral, renseignez dates, horaires, salles et jurys.', 'Cliquez « Calculer », vérifiez, puis « Appliquer ». Tout reste modifiable à la main.'],
      state: !hasOrals ? 'sans-objet' : oralPlaced >= oralTotal && oralOk ? 'fait' : 'attention',
      info: hasOrals ? `${oralPlaced} passage(s) planifié(s) sur ${oralTotal}` : 'Pas d\'oral dans cette session',
      liens: [{ label: 'Oraux', section: 'oraux' }],
    },
    {
      n: 7, titre: 'Imprimer les documents', quoi: 'Convocations des élèves et des surveillants, listes d\'émargement, plans et affiches de salle.',
      comment: ['Générez les convocations élèves, puis celles des surveillants.', 'Les documents du secrétariat (émargements, listes de portes, pochettes) sont dans « Documents du secrétariat ».'],
      state: docs['convocations-eleves'] && docs['convocations-surveillants'] ? (ok('documents') ? 'fait' : 'attention') : 'a-faire',
      info: docs['convocations-eleves'] ? `Dernière génération : ${new Date(Object.values(docs).sort().pop()!).toLocaleString('fr-FR')}${ok('documents') ? '' : ' – à refaire (planning modifié)'}` : 'Pas encore générés',
      liens: [{ label: 'Convocations élèves', section: 'convoc-eleves' }, { label: 'Convocations surveillants', section: 'convoc-profs' }, { label: 'Secrétariat', section: 'sec-affichages' }],
    },
    {
      n: 8, titre: 'Contrôler et publier', quoi: 'Le contrôle vérifie tout automatiquement. La publication n\'est possible que lorsqu\'il n\'y a plus de problème bloquant.',
      comment: ['Corrigez les problèmes en rouge (chaque ligne dit quoi faire).', 'Cliquez « Valider », puis « Publier ».', 'Après une modification, l\'application liste les convocations à refaire.'],
      state: status === 'publie' || status === 'termine' || status === 'archive' ? (ok('documents') ? 'fait' : 'attention') : 'a-faire',
      info: `Statut : ${STATUS_LABELS[status]}`,
      liens: [{ label: 'Contrôle & publication', section: 'publication' }],
    },
  ];

  const applicable = steps.filter(s => s.state !== 'sans-objet');
  const done = applicable.filter(s => s.state === 'fait').length;
  const next = steps.find(s => s.state !== 'fait' && s.state !== 'sans-objet');

  return (
    <Page title="Guide pas à pas" subtitle="Les 8 étapes pour préparer un examen blanc, dans l'ordre. L'état de chaque étape se met à jour tout seul." icon={BookOpen}
      actions={<Button variant="secondary" onClick={() => window.print()}><Printer size={16} />Imprimer le guide</Button>}>
      <Card>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1 min-w-[12rem]">
            <div className="text-sm font-bold text-slate-700 mb-1">{done} étape(s) terminée(s) sur {applicable.length}</div>
            <div className="h-3 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={applicable.length}>
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(done / applicable.length) * 100}%` }} />
            </div>
          </div>
          {next && <span className="no-print"><Button onClick={() => go?.(next.liens[0].section)}>Étape suivante : {next.titre} <ArrowRight size={16} /></Button></span>}
        </div>
      </Card>

      <ol className="space-y-3">
        {steps.map(s => (
          <li key={s.n} className={cn('bg-white rounded-2xl border p-4 md:p-5 break-inside-avoid', s === next ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-slate-200')}>
            <div className="flex gap-4">
              <div className="flex flex-col items-center gap-1">
                <span className="text-2xl font-black text-slate-300 tabular-nums">{s.n}</span>
                {ICON[s.state]}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h3 className="text-lg font-bold text-slate-800">{s.titre}</h3>
                  <span className={cn('text-xs font-bold', { 'text-emerald-700': s.state === 'fait', 'text-amber-700': s.state === 'attention', 'text-slate-400': s.state === 'a-faire' || s.state === 'sans-objet' })}>{LABEL[s.state]} · {s.info}</span>
                </div>
                <p className="text-sm text-slate-600">{s.quoi}</p>
                <ul className="text-sm text-slate-700 list-disc ml-5 space-y-0.5">{s.comment.map((c, i) => <li key={i}>{c}</li>)}</ul>
                <div className="flex flex-wrap gap-2 pt-1 no-print">
                  {s.liens.map((l, i) => <Button key={l.section} variant={i === 0 ? 'primary' : 'secondary'} onClick={() => go?.(l.section)}>{l.label}{i === 0 && <ArrowRight size={14} />}</Button>)}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <Card title="Questions fréquentes">
        <dl className="space-y-3 text-sm">
          <div><dt className="font-bold text-slate-800">Où sont enregistrées mes données ?</dt><dd className="text-slate-600">Dans le navigateur de cet ordinateur, automatiquement. Pour les garder en sécurité ou les passer sur un autre poste, cliquez « Sauvegarder Projet » en bas de page (fichier .json), puis « Charger Projet » sur l'autre poste.</dd></div>
          <div><dt className="font-bold text-slate-800">Que veut dire « bloquant » ?</dt><dd className="text-slate-600">Un problème qui empêche la publication (élève sans salle, salle trop pleine, surveillant à deux endroits…). Un « avertissement » est à vérifier mais n'empêche pas de publier.</dd></div>
          <div><dt className="font-bold text-slate-800">J'ai modifié un horaire après avoir publié.</dt><dd className="text-slate-600">Le tableau de bord affiche un bandeau rouge. « Contrôle & publication » donne la liste des élèves et surveillants dont la convocation a changé : régénérez-les puis cliquez « Republier ».</dd></div>
          <div><dt className="font-bold text-slate-800">À quoi sert le cadenas ?</dt><dd className="text-slate-600">Une surveillance verrouillée n'est jamais modifiée par « Générer » ou « Rééquilibrer ». Utile pour une affectation décidée par la direction.</dd></div>
          <div><dt className="font-bold text-slate-800">Installer l'application sur mon ordinateur et travailler hors ligne ?</dt><dd className="text-slate-600">Ouvrez le site avec Chrome ou Edge, puis cliquez « Installer l'application sur ce poste » en bas de page (ou l'icône d'installation dans la barre d'adresse). L'application s'ouvre ensuite comme un logiciel, depuis le menu Démarrer, et fonctionne sans internet : tout est enregistré sur le poste. Pensez à « Sauvegarder Projet » régulièrement.</dd></div>
          <div><dt className="font-bold text-slate-800">Supprimer une session ?</dt><dd className="text-slate-600">Sessions d'examen &gt; « Supprimer » : toutes les données de la session sont effacées définitivement (après une double confirmation). Salles et enseignants sont conservés. Pensez à « Sauvegarder Projet » avant.</dd></div>
          <div><dt className="font-bold text-slate-800">Changer les couleurs de l'application ?</dt><dd className="text-slate-600">Menu « Apparence (thème) » : 7 thèmes (Classique, Tricolore, Djerba, Émeraude, Sable, Nuit, Contraste) et une couleur d'accent. Les documents imprimés ne changent pas.</dd></div>
          <div><dt className="font-bold text-slate-800">Je ne trouve pas un menu.</dt><dd className="text-slate-600">En mode simple, seules les étapes principales sont affichées. Cliquez « Afficher tous les menus » en bas du menu.</dd></div>
        </dl>
      </Card>
    </Page>
  );
}
