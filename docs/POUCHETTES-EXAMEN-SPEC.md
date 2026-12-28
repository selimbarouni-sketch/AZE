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
