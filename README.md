# Orga Examens – LFI Victor Hugo Djerba

Plateforme d'organisation des examens blancs (DNB, baccalauréat, EAF écrits et oraux) :
sessions, imports, répartition des candidats, surveillances, oraux, convocations, documents,
contrôle avant publication, versions et journal.

## Lancer en local

Prérequis : Node.js 20+.

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # tests automatisés des règles de planification
npm run lint     # vérification TypeScript
npm run build    # version de production (dossier dist/)
```

## Parcours type

1. **Sessions d'examen** : créer/ouvrir la session (DNB blanc, bac blanc, EAF) et indiquer l'utilisateur.
2. **Données > Assistant d'import** : importer candidats, enseignants, salles (modèles Excel fournis).
3. **Configuration** : épreuves, horaires, durées, salles forcées.
4. **Répartition** : répartition automatique (capacité, tiers-temps, niveaux), retouches manuelles.
5. **Planning > Moteur de surveillance** : générer, rééquilibrer, verrouiller.
6. **Épreuve orale > Planification automatique** : créneaux et attribution des candidats.
7. **Convocations / Secrétariat** : générer les documents.
8. **Contrôle & publication** : vérifier, valider, publier ; republier après modification.

Architecture, audit et migration : voir [MIGRATION.md](MIGRATION.md).

> Les données sont enregistrées dans le navigateur du poste utilisé. Exportez régulièrement le
> projet (bouton « Sauvegarder Projet »). Le passage à une base serveur sécurisée est décrit dans
> MIGRATION.md.
