import React from 'react';
import { Activity, ClipboardCheck, FileText, LayoutGrid, ListChecks, LockKeyhole, RotateCcw, Users } from 'lucide-react';
import type { DB } from '../../types';

type Props = { db: DB; go: (section: string) => void };

export function AdminExpert({ db, go }: Props) {
  const cards = [
    { title: 'Analyser les candidats', detail: 'Effectifs par épreuve, par classe et nombre de copies.', section: 'effectifs-epreuves', icon: Users },
    { title: 'Organisation automatique', detail: 'Ouvrir le moteur actuel de répartition des salles.', section: 'organization', icon: LayoutGrid },
    { title: 'Comparer et vérifier', detail: 'Contrôler les répartitions et les contraintes de publication.', section: 'publication', icon: ClipboardCheck },
    { title: 'Modifier les salles', detail: 'Accéder à la répartition et aux ajustements manuels.', section: 'organization', icon: Activity },
    { title: 'Générer les documents', detail: 'Ouvrir les documents du secrétariat.', section: 'sec-affichages', icon: FileText },
    { title: 'Historique et versions', detail: 'Consulter les validations et les opérations enregistrées.', section: 'historique', icon: ListChecks },
  ];
  return (
    <section className="space-y-6">
      <header className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-slate-100 p-3 text-slate-700"><LockKeyhole size={22} /></div>
          <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Espace administrateur</p><h1 className="text-2xl font-bold text-slate-900">Outils avancés</h1></div>
        </div>
        <p className="mt-3 text-sm text-slate-600">Accès réservé au compte administrateur. Les outils ci-dessous ouvrent les modules existants : aucune affectation n'est modifiée sans validation dans le module concerné.</p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map(card => {
          const Icon = card.icon;
          return <button key={card.title} onClick={() => go(card.section)} className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-indigo-300 hover:bg-slate-50">
            <span className="rounded-lg bg-indigo-50 p-3 text-indigo-700"><Icon size={20} /></span>
            <span><strong className="block text-sm text-slate-900">{card.title}</strong><span className="mt-1 block text-sm text-slate-600">{card.detail}</span></span>
          </button>;
        })}
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>RESET sécurisé — non exécuté depuis cet écran.</strong>
        <p className="mt-1">Aucune commande de remise à zéro des données n'est proposée ici. Les propositions de répartition doivent être annulées dans leur module, sans effacer les candidats, les épreuves, les sessions ou les documents validés.</p>
      </div>
      <p className="text-xs text-slate-500">Session active : {db.session?.label || db.uiState.activeDataset} · {db.students.length} élèves · {db.exams.length} épreuves.</p>
    </section>
  );
}
