import React, { useEffect, useState } from 'react';
import { FlaskConical, Download, Database, Copy, CheckCircle2, XCircle, Circle } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, inputCls } from './ui';
import { SCENARIOS } from '../../demo/scenarios';
import { buildDemoDb, DEMO_CSV } from '../../demo/demoData';
import { can, withAudit } from '../../domain/store';
import { cn } from '../../lib/utils';

type Status = 'non-teste' | 'ok' | 'probleme';
interface Note { status: Status; note: string }
const KEY = 'OrgaExam_recette_v1';

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export function TestKit({ db, updateDb }: PageProps) {
  const [notes, setNotes] = useState<Record<string, Note>>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
  });
  const [copied, setCopied] = useState(false);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(notes)); } catch { /* stockage indisponible */ } }, [notes]);
  const get = (id: string): Note => notes[id] || { status: 'non-teste', note: '' };
  const set = (id: string, patch: Partial<Note>) => setNotes(n => ({ ...n, [id]: { ...get(id), ...patch } }));

  const isDemo = db.config.schoolName.includes('JEU DE TEST');

  const loadDemo = () => {
    const msg = isDemo
      ? 'Recharger le jeu de test ? Toutes les modifications faites sur le jeu de test seront perdues.'
      : 'Charger le jeu de test remplace TOUTES les données affichées.\n\nUne sauvegarde de vos données actuelles (.json) va être téléchargée d\'abord : vous pourrez la recharger ensuite avec « Charger Projet ».\n\nContinuer ?';
    if (!confirm(msg)) return;
    if (!isDemo) {
      const d = new Date().toISOString().slice(0, 10);
      download(`${d} - Sauvegarde avant jeu de test.json`, JSON.stringify(db, null, 2), 'application/json');
    }
    updateDb(() => withAudit(buildDemoDb(), 'Chargement du jeu de test'));
  };

  const report = () => {
    const lines = [
      `Rapport de test – ${new Date().toLocaleString('fr-FR')}`,
      `Navigateur : ${navigator.userAgent}`,
      '',
      ...SCENARIOS.map(s => {
        const n = get(s.id);
        const st = n.status === 'ok' ? 'OK' : n.status === 'probleme' ? 'PROBLÈME' : 'non testé';
        return `${s.id} – ${s.titre} : ${st}${n.note ? `\n   → ${n.note.replace(/\n/g, '\n     ')}` : ''}`;
      }),
    ];
    return lines.join('\n');
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(report()); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { download('Rapport_de_test.txt', report(), 'text/plain'); }
  };

  const done = SCENARIOS.filter(s => get(s.id).status !== 'non-teste').length;
  const pbs = SCENARIOS.filter(s => get(s.id).status === 'probleme').length;
  const csv = (name: string, content: string) => download(name, '﻿' + content, 'text/csv;charset=utf-8');

  return (
    <Page title="Jeu de test" subtitle="Données fictives complètes (DNB, bac, EAF) et scénarios à vérifier, avec les résultats attendus." icon={FlaskConical}>
      <Card title="1. Données de test">
        <p className="text-sm text-slate-600 mb-3">
          Une session commune DNB + bac + EAF la même semaine (263 candidats : 96 en 3e, 71 en 1re, 96 en Terminale, 12 épreuves dont
          5 simultanées le lundi matin, oraux EAF sur 2 jours) et une petite session de rattrapage ; 46 enseignants, 17 salles choisies par niveau,
          2 surveillants par salle. Pièges volontaires : salle utilisée par deux sessions au même moment, élèves à aménagements au-dessus et en dessous
          du seuil, enseignant indisponible, élève accompagné, CPE exclue de l'auto, maximum de surveillances, erreur de saisie de spécialité,
          examinatrice qui enseigne dans une classe.
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <Button onClick={loadDemo} disabled={!can(db.uiState.currentRole, 'modifier')}><Database size={16} />{isDemo ? 'Recharger le jeu de test' : 'Charger le jeu de test'}</Button>
          {isDemo ? <Badge tone="warn">Jeu de test chargé</Badge> : <Badge tone="info">Vos données sont affichées</Badge>}
        </div>
        <p className="text-xs text-slate-500 mt-2">Pour retrouver vos données : bouton « Charger Projet (.json) » en bas de page, avec la sauvegarde téléchargée.</p>
      </Card>

      <Card title="2. Fichiers d'import volontairement imparfaits">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => csv('eleves-avec-erreurs.csv', DEMO_CSV.eleves)}><Download size={16} />eleves-avec-erreurs.csv</Button>
          <Button variant="secondary" onClick={() => csv('eleves-format-pronote.csv', DEMO_CSV.elevesPronote)}><Download size={16} />eleves-format-pronote.csv</Button>
          <Button variant="secondary" onClick={() => csv('enseignants-avec-erreurs.csv', DEMO_CSV.enseignants)}><Download size={16} />enseignants-avec-erreurs.csv</Button>
          <Button variant="secondary" onClick={() => csv('salles-avec-erreurs.csv', DEMO_CSV.salles)}><Download size={16} />salles-avec-erreurs.csv</Button>
        </div>
      </Card>

      <Card title={`3. Scénarios (${done}/${SCENARIOS.length} testés, ${pbs} problème(s))`}
        actions={<>
          <Button variant="secondary" onClick={copy}><Copy size={16} />{copied ? 'Copié !' : 'Copier le rapport'}</Button>
          <Button variant="secondary" onClick={() => download('Rapport_de_test.txt', report(), 'text/plain')}><Download size={16} />Télécharger</Button>
        </>}>
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 mb-3">Les chemins de menu indiqués correspondent au menu complet : cliquez « Afficher tous les menus » en bas du menu.</p>
        <p className="text-sm text-slate-600 mb-4">Faites les scénarios dans l'ordre. Pour chacun, indiquez OK ou Problème et décrivez ce que vous avez vu. Copiez ensuite le rapport et collez-le dans la conversation.</p>
        <div className="space-y-3">
          {SCENARIOS.map(s => {
            const n = get(s.id);
            return (
              <div key={s.id} className={cn('p-4 rounded-2xl border', n.status === 'ok' ? 'border-emerald-200 bg-emerald-50/30' : n.status === 'probleme' ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200')}>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <Badge>{s.id}</Badge>
                  <strong className="text-slate-800">{s.titre}</strong>
                  <span className="text-xs text-slate-500">Menu : {s.menu}</span>
                </div>
                <div className="grid md:grid-cols-2 gap-4 text-sm">
                  <div><div className="font-semibold text-slate-700 mb-1">À faire</div><ol className="list-decimal ml-5 space-y-0.5">{s.etapes.map((e, i) => <li key={i}>{e}</li>)}</ol></div>
                  <div><div className="font-semibold text-slate-700 mb-1">Résultat attendu</div><ul className="list-disc ml-5 space-y-0.5">{s.attendu.map((e, i) => <li key={i}>{e}</li>)}</ul></div>
                </div>
                <div className="flex flex-wrap gap-2 mt-3 items-start">
                  <Button variant={n.status === 'ok' ? 'primary' : 'secondary'} onClick={() => set(s.id, { status: 'ok' })}><CheckCircle2 size={14} />OK</Button>
                  <Button variant={n.status === 'probleme' ? 'danger' : 'secondary'} onClick={() => set(s.id, { status: 'probleme' })}><XCircle size={14} />Problème</Button>
                  <Button variant="ghost" onClick={() => set(s.id, { status: 'non-teste' })}><Circle size={14} />Non testé</Button>
                  <textarea aria-label={`Remarque ${s.id}`} rows={1} placeholder="Ce que vous avez constaté (facultatif si OK)" className={cn(inputCls, 'flex-1 min-w-[16rem]')} value={n.note} onChange={e => set(s.id, { note: e.target.value })} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </Page>
  );
}
