# Gestion des examens – Guide d'utilisation

Ce guide est aussi disponible dans l'application : **Aide > Guide pas à pas** (en bas du menu). Dans l'application, chaque étape affiche son état (fait, à faire, à corriger) et un bouton qui ouvre le bon écran.

## Les deux affichages

- **Mode simple** (par défaut) : le menu ne montre que les 8 étapes.
- **Tous les menus** : bouton en bas du menu. Il donne accès aux écrans détaillés : grille des surveillances, vue par enseignant, aménagements, spécialités, résultats, versions et journal.

## Les 8 étapes

| Étape | Menu (mode simple) | Ce qu'il faut faire |
|---|---|---|
| 1. Session | 1. Session | Ouvrir ou créer la session (DNB blanc, bac blanc, EAF). Indiquer son nom. Passer la session « En préparation ». |
| 2. Données | 2. Importer les données | Importer élèves, enseignants et salles depuis Excel ou CSV. Vérifier l'aperçu : doublons et erreurs sont signalés, rien n'est supprimé. |
| 3. Épreuves | 3. Épreuves et horaires | Pour chaque épreuve : date, heure, durée, durée tiers-temps, salle imposée éventuelle. |
| 4. Salles | 4. Répartir dans les salles | « Répartition automatique », lire le résumé, accepter. Déplacer un élève à la main si besoin. |
| 5. Surveillances | 5. Surveillances | Saisir les indisponibilités, « Générer les surveillances », vérifier, « Appliquer ». Verrouiller (cadenas) ce qui ne doit pas bouger. |
| 6. Oraux | 6. Oraux | Sessions avec oraux uniquement : jurys et dates, puis « Calculer le planning ». |
| 7. Documents | 7. Documents | Convocations élèves, convocations surveillants, documents du secrétariat (émargements, listes, pochettes). |
| 8. Publier | 8. Contrôler et publier | Corriger les problèmes en rouge, « Valider », « Publier ». Après une modification, régénérer les convocations listées et « Republier ». |

## Sauvegarde

Les données sont enregistrées automatiquement dans le navigateur de l'ordinateur utilisé. Pour les mettre en sécurité ou changer d'ordinateur : **Sauvegarder Projet** en bas de page, puis **Charger Projet** sur l'autre poste.

## Essayer sans risque

**Aide > Jeu de test** charge des données fictives complètes, avec 13 scénarios guidés. Vos données sont sauvegardées avant le chargement.

## Règles appliquées automatiquement

- **Salles par niveau** : dans « Répartition dans les salles », cochez les salles de la 3e, de la 1re et de la Terminale. Les élèves ne vont que dans les salles de leur niveau ; deux niveaux ne sont jamais dans la même salle au même moment, même entre deux sessions.
- **Élèves à aménagements (PAP, PPS, tiers-temps, ordinateur…)** : à partir du seuil choisi (4 par défaut) dans un niveau, ils composent dans une salle séparée, de préférence une salle cochée « aménagée ». En dessous, ils restent avec leur classe.
- **Capacité** : aucune salle ne dépasse son nombre de places, à aucun moment.
- **Deux surveillants par salle** (modifiable salle par salle), une seule équipe quand plusieurs épreuves ont lieu dans la même salle au même moment ; charge horaire équilibrée entre les enseignants.
- **PV de présence** (Documents du secrétariat) : une page par salle et par épreuve, en-tête de l'établissement, signatures des candidats et des surveillants, visa de la direction.

## DNB, bac et EAF pendant la même période

Le plus simple : une seule session « mixte » qui contient les trois examens. Si vous gardez des sessions séparées, l'application vérifie quand même les salles et les enseignants d'une session à l'autre.

## Installer l'application et travailler hors ligne

Avec Chrome ou Edge, ouvrez le site puis cliquez « Installer l'application sur ce poste » (bas de page) ou l'icône d'installation de la barre d'adresse. L'application s'ouvre ensuite depuis le menu Démarrer et fonctionne sans internet. Les données restent sur le poste : sauvegardez régulièrement le projet (fichier .json).

**Attention à l'adresse du site** : les données sont liées à l'adresse utilisée. Des données saisies sur une ancienne adresse (par exemple barouni.vercel.app) n'apparaissent pas sur une nouvelle (examenvh.vercel.app) : sur l'ancienne, « Sauvegarder Projet » ; sur la nouvelle, « Charger Projet ».
