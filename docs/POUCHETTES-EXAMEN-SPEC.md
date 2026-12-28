# Module « Pochettes d'examen »

## Objectif
Générer des fiches A4 individuelles à imprimer et à glisser dans / coller sur chaque enveloppe de sujets. Le module doit être intégré à EXAMCONTROL et exploiter les données de la session active.

## Règle de génération
Créer une pochette par combinaison **épreuve × salle** réellement concernée par l'épreuve. Ne pas créer de pochette pour une salle sans candidat inscrit à l'épreuve.

Les candidats sont déterminés à partir des affectations propres à l'épreuve lorsqu'elles existent (`distributionParEpreuve`), sinon à partir de la répartition habituelle (`distribution`). Toujours filtrer les candidats avec la règle métier `takesExam(student, exam)`, afin de respecter les inscriptions, dispenses et spécialités individuelles.

## Informations imprimées
- Logo de l'établissement (`db.config.logo`).
- Nom de l'établissement, session et année.
- Date et horaire de l'épreuve.
- Matière / intitulé exact de l'épreuve et spécialité éventuelle.
- Salle.
- Niveau(x) / classe(s) représentés dans l'enveloppe.
- Nombre d'élèves affectés à cette salle pour cette épreuve.
- Nombre de sujets à placer dans l'enveloppe.

## Quantité de sujets modifiable
- Valeur initiale calculée automatiquement = nombre de candidats réellement affectés à la salle et inscrits à l'épreuve.
- Chaque pochette doit permettre de modifier manuellement le nombre de copies avant génération / impression.
- Afficher distinctement l'effectif calculé et la quantité de sujets finale modifiée.
- Prévoir une action « Réinitialiser les quantités » qui remet chaque quantité à son calcul automatique.
- Ne jamais modifier les effectifs d'élèves lorsqu'une quantité de sujets est modifiée.
- Les modifications de quantité sont des réglages de préparation du document et ne doivent pas altérer les données de session.

## Présentation et impression
- Un PDF A4 portrait, une pochette par page, impression individuelle ou groupée.
- Grande hiérarchie visuelle : matière et salle très lisibles.
- Encadrés distincts pour « Nombre d'élèves » et « Nombre de sujets à placer ».
- Logo en en-tête, marges d'impression sûres, pas de découpe.
- Nom de fichier explicite incluant session / année.
- Interface responsive, utilisable sur ordinateur et téléphone.
- Aperçu des pochettes avant export PDF.
- Filtres par date, épreuve, niveau et salle.

## Cas à traiter
- Plusieurs matières / spécialités dans une même salle : une pochette par épreuve et salle.
- Une épreuve répartie dans plusieurs salles : une pochette distincte par salle.
- Répartition spécifique à l'épreuve prioritaire sur la répartition générale.
- Candidats tiers-temps : ils sont inclus dans l'effectif de la salle où ils composent ; ne pas ajouter automatiquement des copies en double.
- Épreuve sans candidat : aucune pochette.
- Quantité manuelle conservée pendant les filtres / aperçus tant que les données de base ne changent pas.
- Si les candidats, affectations ou épreuves changent, recalculer l'effectif et signaler les pochettes devenues obsolètes.

## Critères d'acceptation
1. Pour chaque épreuve et salle, l'effectif correspond exactement aux candidats inscrits et affectés.
2. La quantité initiale de sujets égale cet effectif.
3. Une quantité peut être modifiée indépendamment pour chaque pochette.
4. Le changement de quantité ne modifie ni les effectifs ni les affectations.
5. Le PDF groupé produit exactement une page par pochette.
6. Le logo et les informations de session proviennent de la configuration active.
7. Les filtres et l'aperçu fonctionnent sur mobile et ordinateur.
8. Tests unitaires couvrant les répartitions par épreuve, les spécialités / dispenses et les quantités manuelles.

## Références techniques existantes
- Types : `src/types.ts` (DB, Exam, Student, Room).
- Règles d'inscription : `src/domain/enrollment.ts` (`takesExam`).
- Répartitions : `distribution` et `distributionParEpreuve`.
- Génération PDF : jsPDF et autoTable déjà utilisés dans le projet.
- Logo et identité : `db.config.logo`, `db.config.schoolName`, `db.config.year`, `db.session`.
- Navigation : `src/components/layout/Sidebar.tsx`; routage de sections : `src/App.tsx`.

## Décision utilisateur
Quantité de sujets calculée automatiquement à partir de l'effectif, avec possibilité de modification manuelle avant impression.


## Maquette officielle demandée par l'établissement

La pochette imprimée doit suivre la structure du modèle transmis par l'utilisateur, en français, avec le logo réel de l'établissement (`db.config.logo`) en haut de page.

### En-tête
- À gauche : logo de l'établissement, puis « DIRECTION PÉDAGOGIQUE • SECRÉTARIAT D'EXAMEN » et « POCHETTE D'EXAMEN ».
- À droite : « SESSION » et le libellé de session (ex. « JANVIER 2027 »).

### 1. IDENTIFICATION DE L'ÉPREUVE
Champs imprimés :
- ÉPREUVE / MATIÈRE
- DATE avec cases à cocher pour les dates des épreuves de la session (pour janvier 2027 : 11/01/2027 et 12/01/2027)
- NIVEAU / CLASSE(S)
- HORAIRE avec cases à cocher pour les horaires proposés (8h00, 8h30) et une zone « Autre »
- SALLE D'EXAMEN
- DURÉE en heures et minutes

Les informations connues (matière, date, classes, salle, horaire et durée) sont préremplies depuis l'épreuve et la salle ; les zones restent lisibles et peuvent être complétées à la main si nécessaire.

### 2. EFFECTIFS & CONTRÔLE DES COPIES
Tableau avec quatre données distinctes :
- INSCRITS : effectif calculé des candidats affectés à cette salle et inscrits à l'épreuve.
- PRÉSENTS : case / zone à renseigner manuellement après l'épreuve.
- ABSENTS : case / zone à renseigner manuellement après l'épreuve.
- COPIES RENDUES : case / zone à renseigner manuellement après l'épreuve.

Prévoir ensuite une zone manuscrite large : « Noms et prénoms des élèves absents (ou incidents éventuels) ».

Le nombre de sujets à placer dans l'enveloppe est une donnée de préparation distincte, calculée automatiquement à partir des inscrits et modifiable manuellement dans l'interface avant impression. Ne pas confondre cette quantité avec « copies rendues », qui est renseignée après l'épreuve.

### 3. ÉQUIPE DE SURVEILLANCE
Deux lignes minimum :
- Surveillant 1 : nom et prénom + émargement / signature.
- Surveillant 2 : nom et prénom + émargement / signature.

### 4. SUIVI DE LA CORRECTION & REMISE
Champs :
- NOM DU CORRECTEUR
- DATE & SIGNATURE DE RETRAIT
- DATE LIMITE DE REMISE DES RAPPORTS : 15/01/2027 pour la session de janvier 2027
- DATE & SIGNATURE DE RETOUR DES COPIES
- OBSERVATIONS DU SECRÉTARIAT

### Contenu vérifié de la pochette
Cases à cocher :
- Sujets restants
- Copies corrigées
- Feuille d'émargement
- Rapport (si incident)

### Règles de mise en page
- Une pochette par page A4 portrait, prête à imprimer et à glisser dans / coller sur une enveloppe.
- Reproduire les quatre rubriques et leurs tableaux avec des bordures nettes, des intitulés en gras et des zones manuscrites suffisamment grandes.
- Le logo provient exclusivement de la configuration de l'établissement ; ne pas utiliser de logo générique ni un faux logo.
- Les champs calculés sont préremplis, les champs de suivi après épreuve restent vierges.
- La session, les dates et la date limite de remise sont configurables / issues de la session lorsque possible ; ne pas figer janvier 2027 pour les sessions ultérieures.


## Thèmes professionnels et personnalisation

Le module doit proposer un éditeur de mise en page accessible depuis la rubrique « Pochettes d'examen », sans imposer un modèle unique.

### Thèmes prêts à l'emploi
Proposer au minimum les thèmes suivants, avec un rendu cohérent à l'écran et à l'impression :
- **Institutionnel bleu marine** : bleu profond, accents bleu clair, tableaux structurés.
- **Classique noir et blanc** : sobre, économique en encre, contraste élevé.
- **Bleu-gris professionnel** : palette discrète, séparateurs fins et zones de saisie nettes.
- **Bordeaux institutionnel** : accents bordeaux et gris clair, sans surcharge décorative.

Le modèle officiel transmis par l'établissement doit être disponible comme thème de départ / modèle de référence.

### Éditeur de personnalisation
Permettre à l'utilisateur de modifier :
- le logo (par défaut, reprendre le logo officiel enregistré dans `db.config.logo`, avec possibilité de choisir un autre logo pour le document si les droits et le stockage le permettent) ;
- les couleurs principales, secondaires, du texte, des bordures et des bandeaux ;
- la police parmi des polices lisibles et compatibles PDF, ainsi que la taille des titres, sous-titres et textes ;
- l'épaisseur et le style des bordures, l'espacement, les marges et l'alignement ;
- l'ordre, l'affichage et les intitulés des rubriques et champs ;
- les textes d'en-tête et de pied de page ;
- les zones manuscrites (hauteur des lignes, largeur des colonnes et espace de signature).

Ne pas permettre de supprimer par inadvertance les informations administratives essentielles : matière, date, salle, inscrits, présents, absents, copies rendues, surveillants et suivi de remise doivent rester disponibles. Les champs facultatifs peuvent être masqués ou réordonnés.

### Aperçu, sauvegarde et impression
- Afficher un aperçu A4 fidèle au PDF, avec bascule entre aperçu écran et aperçu impression.
- Actualiser l'aperçu immédiatement après chaque modification.
- Permettre de revenir aux paramètres du thème sélectionné et de réinitialiser le modèle officiel.
- Permettre d'enregistrer plusieurs modèles personnalisés avec un nom (ex. « Session janvier », « Modèle brevet », « Modèle bac »).
- Conserver le dernier thème et modèle choisi entre les sessions, avec possibilité de choisir un modèle différent pour chaque session.
- Enregistrer les préférences de présentation sans modifier les données d'examen, les effectifs ou les affectations.
- Exporter et imprimer le PDF avec exactement les mêmes couleurs, polices, dimensions, tableaux et champs que l'aperçu.
- Prévoir une option « Économie d'encre » qui force un rendu blanc, noir et gris sans aplats colorés.
- Sur téléphone, adapter l'éditeur en panneaux simples ; conserver un aperçu lisible et un bouton d'impression/export clairement accessible.

### Critères d'acceptation complémentaires
9. L'utilisateur peut choisir un thème professionnel et voir immédiatement son effet dans l'aperçu.
10. Les réglages de couleurs, polices, bordures, marges, en-têtes et champs sont personnalisables.
11. Plusieurs modèles personnalisés peuvent être enregistrés, renommés, sélectionnés et réinitialisés.
12. Le PDF correspond visuellement à l'aperçu et reste correctement imprimable en A4.
13. Le thème et les réglages de présentation ne modifient jamais les données métier de la session.
