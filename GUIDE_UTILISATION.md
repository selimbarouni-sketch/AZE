# Gestion des examens – Guide d'utilisation

Ce guide est aussi disponible dans l'application : **Aide > Guide pas à pas** (en bas du menu). Dans l'application, chaque étape affiche son état (fait, à faire, à corriger) et un bouton qui ouvre le bon écran.

## Les deux affichages

- **Mode simple** (par défaut) : le menu ne montre que les 9 étapes.
- **Tous les menus** : bouton en bas du menu. Il donne accès aux écrans détaillés : grille des surveillances, vue par enseignant, aménagements, spécialités, résultats, versions et journal.

## Les 9 étapes

| Étape | Menu (mode simple) | Ce qu'il faut faire |
|---|---|---|
| 1. Session | 1. Session | Ouvrir ou créer la session. Une session terminée peut être archivée, ou **supprimée** définitivement avec toutes ses données (double confirmation, réservé à la direction et à l'administrateur). |
| 2. Données | 2. Importer élèves et professeurs | **Un import par niveau** (3e, Première, Terminale) : Nom, Prénom, Né(e) le, Classe, PAP (oui/non), et Spécialité 1 / Spécialité 2 pour la Terminale. **Professeurs** : Civilité, Nom, Prénom, Discipline, Indisponibilités de surveillance (« lundi matin ; 19/05/2026 14:00-17:00 »). Aperçu, doublons et erreurs signalés, rien n'est supprimé. |
| 3. Salles | 3. Salles | Création manuelle (pas d'import) : nom, capacité, surveillants, type (standard, aménagée, spéciale), niveaux accueillis ; création en série possible (101 à 110). |
| 4. Épreuves | 4. Épreuves et horaires | Un écran par examen (Terminale, DNB, EAF) : choisir le premier jour et « Appliquer le modèle », puis ajuster. |
| 5. Répartition | 5. Répartir dans les salles | Par niveau : « Répartition automatique », lire le résumé, accepter. Les PAP sont regroupés, les Terminales rangées par spécialités. |
| 6. Surveillances | 6. Surveillances | Saisir les indisponibilités, « Générer les surveillances », vérifier le récapitulatif des heures, « Appliquer ». Verrouiller (cadenas) ce qui ne doit pas bouger. |
| 7. Oraux | 7. Oraux (stage, EAF, DNB) | Oral de stage, oral de français, oral du DNB : dates, salles, jurys, « Calculer », vérifier, « Appliquer ». Tout reste modifiable. |
| 8. Documents | 8. Documents | Un bandeau rappelle les problèmes bloquants avant l'impression. Convocations élèves, surveillants et jurys, documents du secrétariat. |
| 9. Publier | 9. Contrôler et publier | Corriger les problèmes en rouge, « Valider », « Publier ». Après une modification, régénérer les convocations listées et « Republier ». |

## Données de test

**Sessions d'examen > Données de test** :
- **Supprimer les données de test** retire les données fictives de l'ancien jeu de test (sessions, élèves glissés dans vos sessions, enseignants, salles), sans toucher à vos vraies données.
- **Repartir de zéro** efface toutes les sessions, élèves, enseignants et salles, mais garde les paramètres de l'établissement et les comptes.

Dans les deux cas, une sauvegarde (.json) est téléchargée d'abord.

## Sauvegarde

Les données sont enregistrées automatiquement dans le navigateur de l'ordinateur utilisé. Pour les mettre en sécurité ou changer d'ordinateur : **Sauvegarder Projet** en bas de page, puis **Charger Projet** sur l'autre poste.

## Épreuves : modèles par examen

- **Terminale (bac)** : Spécialité 1, Spécialité 2 (chaque élève compose dans *ses* spécialités ; 3 h 30 pour SVT, physique-chimie, NSI ; 4 h pour mathématiques, SES, HGGSP, HLP, LLCER), Philosophie le samedi.
- **Première (EAF)** : Français le matin (4 h), Mathématiques l'après-midi (2 h).
- **3e (DNB)** : jour 1 – Français partie 1 (avec la dictée, 1 h 30), Français partie 2, Mathématiques l'après-midi ; jour 2 – Histoire-géographie-EMC, Sciences.

## Oraux

- **Oral de stage** : importer la liste (Nom, Prénom, Classe, Intitulé du stage), puis les **emplois du temps PDF exportés de Pronote** (une page par professeur). Les cours repérés rendent le professeur indisponible ; l'application choisit **2 jurés** par série de passages, les moins chargés. Vérifiez toujours les créneaux lus avant d'enregistrer.
- **Oral de français (EAF)** : uniquement des professeurs de français. Accueil, préparation et passage paramétrables (par défaut : accueil 08:00, préparation 08:05–08:35, passage 08:35–08:55, un élève toutes les 30 min), pauses (09:55–10:20, 12:15–13:30). Impression au format « Nom, Prénom, Né(e) le, Date, Accueil, Heure de début de préparation, Heure de passage, Salle » avec les lignes « Pause ».
- **Oral du DNB** : groupes d'environ 4 élèves par créneau d'1 h et par salle, 2 jurés. Indiquez la langue de présentation (français, arabe, anglais, allemand, espagnol) : un professeur de cette langue est privilégié dans le jury. Export Excel « Élève, Jour, Créneau, Salle, Jury1, Jury2 ».

## Règles appliquées automatiquement

- **Salles par niveau** : dans « Répartition dans les salles », cochez les salles de la 3e, de la 1re et de la Terminale. Les élèves ne vont que dans les salles de leur niveau ; deux niveaux ne sont jamais dans la même salle au même moment, même entre deux sessions.
- **Ne pas mélanger les classes** (case dans « Salles par niveau ») : quand elle est cochée, chaque salle ne reçoit qu'une classe à la fois, pour la répartition de la session comme pour celle d'une épreuve. Une classe plus nombreuse qu'une salle occupe plusieurs salles, sans autre classe ; la salle séparée des élèves à aménagements regroupe toujours plusieurs classes. S'il manque des salles, tout le monde est placé quand même : une classe est complétée avec une autre et le bilan signale la salle (« Salle 102 : classes 3A, 3B ensemble »). Décochez la case pour revenir au remplissage habituel. Le réglage est commun au site et à l'application Windows.
- **Élèves à aménagements (PAP, PPS, tiers-temps, ordinateur…)** : à partir du seuil choisi (4 par défaut) dans un niveau, ils composent dans une salle séparée, de préférence une salle « aménagée », regroupés dans le moins de salles possible. En dessous, ils restent avec leur classe.
- **Terminale** : les élèves ayant les mêmes spécialités sont placés dans la même salle.
- **Discipline** : un professeur ne surveille **jamais** une épreuve de sa propre discipline (pour les spécialités : discipline des élèves de la salle). Cette règle ne se désactive pas.
- **Capacité** : aucune salle ne dépasse son nombre de places, à aucun moment.
- **Deux surveillants par salle** (modifiable salle par salle), une seule équipe quand plusieurs épreuves ont lieu dans la même salle au même moment ; charge horaire équilibrée entre les enseignants (voir ci-dessous).
- **Logo** : il garde ses proportions dans toutes les convocations et documents (ajusté dans une boîte maximale, jamais étiré).
- **PV de présence** (Documents du secrétariat) : une page par salle et par épreuve, en-tête de l'établissement, signatures des candidats et des surveillants, visa de la direction.

## Équilibre des surveillances

- **Ce qui est équilibré** : les heures de surveillance **en salle**. Les heures de volant ne comptent pas dans l'équilibre ; elles sont affichées à part dans le récapitulatif (colonne « Volants (hors équilibre) ») et réparties entre les enseignants les moins chargés.
- **Option « au prorata des heures d'enseignement »** (Surveillances : génération > Paramètres, ou case « Prorata heures de cours » dans la grille par salle) : renseignez les heures de cours par semaine dans **Enseignants** (colonne « H. enseignement », ou colonne « Heures d'enseignement » à l'import Excel). Un enseignant à 18 h reçoit deux fois plus d'heures en salle qu'un enseignant à 9 h. Une fiche sans heures compte pour la moyenne.
- **« Générer » / « Auto-Planning »** ne remplit que les postes vides : les affectations déjà faites ne bougent pas. Pour rééquilibrer tout le planning, utilisez **« Rééquilibrer » / « Équilibrer »** (les affectations verrouillées sont conservées).
- **Surveillances verrouillées** : « Rééquilibrer » ne déplace pas une surveillance verrouillée. Si beaucoup sont verrouillées (par exemple après « Tout verrouiller »), l'équilibre des heures reste bloqué : un avertissement l'indique. Utilisez alors **« Rééquilibrer tout (y compris verrouillées) »** (ou répondez OK à la question posée par « Équilibrer ») ; les verrous sont retirés seulement si vous appliquez la proposition.
- **Récapitulatif des heures** : moyenne et écart-type des heures en salle des enseignants mobilisables, cible de chacun (la moyenne, ou sa part au prorata), écart à la cible, et une remarque pour chaque enseignant sans surveillance (exclu de la planification automatique, indisponible, ou disponible : relancer « Équilibrer »). Le document indique la période des épreuves (« Épreuves du samedi 12 au mardi 15 décembre 2026 »), pas seulement la date d'impression.
- **Nouvelle épreuve** : elle est créée au dernier jour d'examen de l'onglet, sinon de la session, sinon au début de la session ; plus à la date du jour.

## Une salle différente selon l'épreuve

Par défaut, chaque élève garde la même salle pendant toute la session (**Répartir : Toute la session**). Pour qu'une épreuve se passe ailleurs (par exemple la philosophie en salle polyvalente le jour 1, puis 001 le jour 2 et 002 le jour 3) :

1. Dans « Répartition dans les salles », choisissez l'épreuve dans **Répartir :**.
2. Cochez les salles de l'épreuve (elles se remplissent dans l'ordre de la liste).
3. Option **Terminale : regrouper les élèves selon la spécialité qu'ils passent** (épreuves de spécialité) : une spécialité par salle, la plus nombreuse d'abord. S'il n'y a pas assez de salles, les spécialités sont mêlées et un avertissement le signale. Les élèves à aménagements restent regroupés ensemble.
4. **Répartir cette épreuve** : un bilan est présenté avant d'appliquer. Capacité, niveaux et aménagements sont respectés, en tenant compte des autres épreuves au même moment (y compris des autres sessions).
5. Vous pouvez ensuite glisser des élèves d'une salle à l'autre pour cette épreuve seulement.
6. **Garder ces salles pour toute la session** : les salles de l'épreuve deviennent la salle habituelle de ses candidats pour toutes les épreuves (les autres élèves ne changent pas de salle).
7. **Revenir à la salle habituelle** supprime la répartition propre de l'épreuve.

Les convocations, surveillances, planning des salles, plans de salle, listes d'émargement, étiquettes, PV et contrôles avant publication utilisent la salle de l'épreuve. L'application Windows lit et enregistre la même répartition (clé `distributionParEpreuve` du fichier projet).

Les élèves de classes hors 3e, Première et Terminale (Seconde, 4e… pour les examens blancs) s'importent dans **Import › Autres classes** et apparaissent dans l'onglet **Autres classes** de la répartition. Si une épreuve n'a aucun candidat, la répartition automatique explique pourquoi (examen blanc sans classe cochée, classes qui ne correspondent à aucun élève, date ou heure manquante).

## DNB, bac et EAF pendant la même période

Le plus simple : une seule session « mixte » qui contient les trois examens. Si vous gardez des sessions séparées, l'application vérifie quand même les salles et les enseignants d'une session à l'autre.

## Installer l'application et travailler hors ligne

Avec Chrome ou Edge, ouvrez le site puis cliquez « Installer l'application sur ce poste » (bas de page) ou l'icône d'installation de la barre d'adresse. L'application s'ouvre ensuite depuis le menu Démarrer et fonctionne sans internet. Les données restent sur le poste : sauvegardez régulièrement le projet (fichier .json).

**Attention à l'adresse du site** : les données sont liées à l'adresse utilisée. Des données saisies sur une ancienne adresse (par exemple barouni.vercel.app) n'apparaissent pas sur une nouvelle (examenvh.vercel.app) : sur l'ancienne, « Sauvegarder Projet » ; sur la nouvelle, « Charger Projet ».

## Synchronisation en ligne (Windows, site, téléphone)

Les mêmes données sur l'application Windows, ce site et votre téléphone, avec un seul compte.
La mise en service se fait une fois ; elle est décrite pas à pas dans `docs/MISE-EN-LIGNE.md`.

- **Activer** : écran de connexion › « Utiliser un compte en ligne… » › coller la configuration du projet › se connecter.
- **Pastille d'état** (en haut) : Synchronisé, Synchronisation…, Hors ligne (avec le nombre de modifications en attente) ou conflit(s) à régler.
- **Hors ligne** : on travaille normalement. Tout est envoyé au retour de la connexion.
- **Conflit** : une même partie (salles, enseignants, paramètres ou une session) a été modifiée sur deux appareils.
  - Choisissez la version à garder.
  - Rien n'est écrasé sans votre accord.

## Aujourd'hui (téléphone)

Sur téléphone, l'application s'ouvre sur **Aujourd'hui**. Cet écran est aussi dans le menu, sous le tableau de bord.

- Épreuves du jour dans l'ordre, avec leurs horaires.
- Pour chaque salle : les candidats (dont tiers temps), les surveillants, les postes manquants et les volants.
- **Rechercher un candidat** : salle et heure de chacune de ses épreuves du jour.
- **Absent** en un geste dans la liste d'une salle.
- Saisie rapide d'un incident.

Les flèches passent d'un jour d'épreuves à l'autre.
