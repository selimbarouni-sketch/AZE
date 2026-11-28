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

1. **Sessions d'examen** : créer/ouvrir (ou supprimer) une session.
2. **Préparer > Import élèves & professeurs** : un import par niveau (3e, Première, Terminale) et la liste des professeurs (modèles Excel fournis).
3. **Préparer > Salles** : création manuelle des salles (pas d'import).
4. **Préparer > Épreuves et horaires** : un écran par examen (Terminale, DNB, EAF), modèles pré-remplis et modifiables.
5. **Planifier > Répartition dans les salles** : par niveau (capacité, tiers-temps, PAP regroupés, spécialités en Terminale), retouches manuelles.
6. **Planifier > Surveillances : génération** : générer, rééquilibrer, verrouiller ; récapitulatif des heures.
7. **Planifier > Oraux : stage, EAF, DNB** : jurys, créneaux, planification automatique, modifications manuelles.
8. **Documents** : générer les documents (vérification des problèmes bloquants avant impression).
9. **Contrôle & publication** : vérifier, valider, publier ; republier après modification.

Architecture, audit et migration : voir [MIGRATION.md](MIGRATION.md).

> Les données sont enregistrées dans le navigateur du poste utilisé. Exportez régulièrement le
> projet (bouton « Sauvegarder Projet »). Le passage à une base serveur sécurisée est décrit dans
> MIGRATION.md.
