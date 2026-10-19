# Gestion des examens – LFI Victor Hugo Djerba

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

## Connexion

Au premier lancement, l'application demande de créer le compte administrateur. L'administrateur
crée ensuite les comptes (Aide > Comptes utilisateurs) : administrateur, direction, secrétariat ou
consultation. Pour des comptes communs à tous les postes, voir MIGRATION.md, section 5 (Firebase).

## Parcours type

1. **Sessions d'examen** : créer/ouvrir la session (DNB blanc, bac blanc, EAF) et indiquer l'utilisateur.
2. **Préparer > Import de données** : importer candidats, enseignants, salles (modèles Excel fournis).
3. **Préparer > Établissement & épreuves** : épreuves, horaires, durées, salles forcées.
4. **Planifier > Répartition dans les salles** : répartition automatique (capacité, tiers-temps, niveaux), retouches manuelles.
5. **Planifier > Surveillances : génération** : générer, rééquilibrer, verrouiller.
6. **Planifier > Oraux : planification auto** : créneaux et attribution des candidats.
7. **Documents** : générer les documents.
8. **Contrôle & publication** : vérifier, valider, publier ; republier après modification.

Pour découvrir l'outil sans toucher à vos données : **Aide > Jeu de test** (données fictives et scénarios guidés).

Architecture, audit et migration : voir [MIGRATION.md](MIGRATION.md).

> Les données sont enregistrées dans le navigateur du poste utilisé. Exportez régulièrement le
> projet (bouton « Sauvegarder Projet »). Le passage à une base serveur sécurisée est décrit dans
> MIGRATION.md.
