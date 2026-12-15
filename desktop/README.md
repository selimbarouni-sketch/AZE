# EXAMENVH – application Windows

Application Windows native (C# / .NET 10, WPF) qui remplacera le site examenvh.vercel.app sur un poste unique.
Un seul utilisateur, sans écran de connexion ; Internet ne sert qu'aux mises à jour.

## Contenu (lots 1 à 7 : socle, données, épreuves et répartition, surveillances, documents, oraux, pilotage et résultats)

| Dossier | Rôle |
|---|---|
| `src/ExamenVH.Core` | Données et règles, sans interface : base SQLite (EF Core), journal, versions, sauvegardes, réglages |
| `src/ExamenVH.Core/Services/WebProject.cs` | Reprise du fichier « Sauvegarder Projet » du site (migrations du site, schéma 1 → 5) et export dans le même format, sans perte |
| `src/ExamenVH.Core/Services/Referentiel.cs` | Session active, verrous, sessions (création, copie, statuts, suppression), données de test, remise à zéro |
| `src/ExamenVH.Core/Domain` | Règles du site reprises en C# : inscriptions et horaires (`enrollment.ts`), disciplines, modèles d'épreuves (`examTemplates.ts`), moteur de répartition (`distribution.ts`), contrôles de l'écran Épreuves |
| `src/ExamenVH.Core/Services/Organisation.cs`, `DonneesSession.cs` | Répartition de la session active (format du site dans `Sessions.Donnees`), renumérotation des surveillances quand les épreuves changent (`replaceExams`) |
| `src/ExamenVH.Core/Domain/Surveillance.cs` | Moteur d'affectation des surveillants (`surveillance.ts`) : postes, conflits, disponibilités, pause, maximum, discipline, accompagnateurs, génération gloutonne puis déplacements et échanges, rapport |
| `src/ExamenVH.Core/Domain/GrilleSurveillance.cs` | Planning saisi salle par salle (écrans PlanningRooms et PlanningProfs du site) : grilles, conflits d'une affectation manuelle, enseignants proposés, accompagnateurs, disponibles, charges |
| `src/ExamenVH.Core/Services/Surveillances.cs` | Surveillances de la session active : contexte, application d'une proposition, affectations, verrous, paramètres, indisponibilités |
| `src/ExamenVH.Core/Rapports` | Documents PDF (PDFsharp-MigraDoc 6.2.4, MIT) et Excel des surveillances : tableau de service, émargement, récapitulatif des heures, plannings matriciels A4/A3, planning par salle, planning global A3 |
| `src/ExamenVH.Core/Domain/Convocations.cs`, `Services/DocumentsSession.cs` | Lignes de convocation et empreintes (`versions.ts`) : convocations à régénérer quand les données changent, date de dernière génération |
| `src/ExamenVH.Core/Rapports/DocumentsOfficiels.cs`, `DocumentsSalles.cs`, `DocumentsSecretariat.cs`, `TexteRiche.cs` | Documents officiels (`officialDocs.ts`, ConvocStudents, ConvocTeachers, SecretariatAffichages) : convocations élèves et surveillants, PV de présence, listes d'affichage, PV de salle A3, pochettes, oraux, émargement par spécialité, étiquettes, synthèse des effectifs, récapitulatif des surveillants par salle, plans de salle, lots de copies ; consignes en texte enrichi |
| `src/ExamenVH.Core/Domain/OrauxModeles.cs`, `OrauxExamen.cs`, `OrauxAnciens.cs` | Oraux (`oralsExam.ts`, `oralDuties.ts`, `orals.ts`, OralExams.tsx) : oral de stage (séries consécutives, 2 jurés, emplois du temps), oral de français (jurys de professeurs de français, répartition équilibrée, journée type), oral du DNB (groupes par langue, 2 jurés), ancien module (créneaux, ordre, déplacement contrôlé, modèles) |
| `src/ExamenVH.Core/Domain/Pronote.cs`, `Services/LecturePdf.cs` | Lecture des emplois du temps Pronote en PDF (`pronote.ts`) : texte et cases colorées extraits avec PdfPig (Apache 2.0), grille ou liste, enseignant deviné |
| `src/ExamenVH.Core/Services/Oraux.cs`, `Rapports/DocumentsOraux.cs` | Enregistrement des oraux de la session active et documents : plannings Excel et PDF, listes de passage, convocations et planning global de l'ancien module |
| `src/ExamenVH.Core/Domain/Controles.cs`, `Services/Publication.cs` | Contrôles avant publication (`checks.ts`) : groupes bloquants et avertissements, dérogations motivées, bandeau avant impression, validation puis publication (version créée à chaque étape), convocations devenues obsolètes, rapport PDF |
| `src/ExamenVH.Core/Domain/Pilotage.cs`, `Services/Incidents.cs` | Tableau de bord (indicateurs, problèmes, calendrier toutes sessions, récapitulatif PDF) ; absences, retards, incidents et aménagements datés (Excel, PDF) |
| `src/ExamenVH.Core/Domain/DiffVersions.cs` | Comparaison de deux versions, ou d'une version et de l'état actuel (`diffDatasets`) |
| `src/ExamenVH.Core/Domain/Themes.cs` | Les 7 thèmes du site, l'identité EXAMENVH par défaut, couleur d'accent |
| `src/ExamenVH.Core/Domain/Resultats.cs`, `Services/Notes.cs`, `Rapports/DocumentsResultats.cs` | Résultats (ResultsImport, ResultsAnalysis, ResultsDatavis, ResultsReleves, ResultsSimul) : import des notes, verrous, statistiques, moyennes par classe, simulation DNB et mentions, relevés de notes, pochettes divisionnelles, fiches de simulation, rapport d'analyse, bordereau vierge |
| `src/ExamenVH.Core/Import` | Assistant d'import (reprise de `src/domain/imports.ts`), lecture CSV / Excel / OpenDocument, écriture Excel |
| `src/ExamenVH.App` | Application WPF : Accueil, Tableau de bord, Guide, Établissement, Sessions, Élèves, Enseignants, Salles, Aménagements, Spécialités Tle, Épreuves et horaires, Répartition dans les salles, Moteur de surveillance, Planning des salles, Vue par enseignant, Oraux, Oraux : planification auto, Ancien module d'oraux, Convocations élèves, Convocations enseignants, Secrétariat / affichages, Contrôle & publication, Incidents, Résultats, Apparence, Import de données, Reprise du site, Sauvegardes, Versions, Journal, Mises à jour |
| `tests/ExamenVH.Core.Tests` | Tests automatiques (xUnit) |
| `build/essai-windows.ps1` | Essai réel sous Windows : installation, raccourcis, écrans, sauvegardes, réouverture |

Tous les composants sont gratuits (licences MIT, Apache 2.0, domaine public ; PdfPig 0.1.16 : Apache 2.0). PDFsharp-MigraDoc est figé en 6.2.4 :
c'est la dernière version sous licence MIT (la 6.5 est passée en AGPL avec contrôle de licence).

## Données

- Dossier de travail : `C:\examen` (ou la variable d'environnement `EXAMENVH_ROOT`), créé au démarrage avec ses sous-dossiers
  ConvocationsProfs, ConvocationsEleves, Documents, Plannings, Resultats, Imports, Sauvegardes, Donnees.
- Base : `C:\examen\Donnees\examenvh.db` (SQLite, mode WAL). Aucun mot de passe de base, aucun serveur.
- Chaque évolution du schéma est une migration EF Core (`src/ExamenVH.Core/Data/Migrations`). Au démarrage, une base
  existante est d'abord sauvegardée (« Avant mise à niveau »), puis mise à niveau.
- Toute entité qui implémente `IJournalise` est journalisée automatiquement (création, modification avec avant → après, suppression).
- Une version contient tout le projet, au format du fichier du site (`DataSnapshot`, format 2).
- Tables : `Sessions` (une par « dataset » du site), `Eleves`, `Epreuves` et `StageCandidats` (par session), `Enseignants`,
  `Salles`, `Amenagements`. Les propriétés du site que l'application ne traite pas encore sont gardées dans la colonne `Extra`
  (JSON) ; les données de session des lots suivants (répartition, surveillances, oraux, corrections, incidents…) dans
  `Sessions.Donnees`. L'export les réécrit à l'identique : le test `Reprise_puis_export_sans_perte` le vérifie.
- L'ordre des épreuves est conservé (`Ordre`) : les surveillances du site y font référence par position. Quand des
  épreuves sont ajoutées, dupliquées ou supprimées, les clés du planning et de ses verrous sont renumérotées à
  l'enregistrement, comme `replaceExams` sur le site.
- La répartition reste au format du site (salle → copies complètes des élèves) ; la « Zone Tampon » signifie « non placé ».
- Ajout propre à l'application : une répartition par épreuve (`distributionParEpreuve` : épreuve → salle → identifiants,
  `Domain/RepartitionEpreuve.cs`), avec regroupement optionnel des Terminales par spécialité passée.
  `Inscriptions.SalleDe` la consulte en premier. Le site utilise la même clé et le même format
  (`src/domain/examDistribution.ts`, branche `claude/web-repartition-par-epreuve`).

## Comparaison avec le site

`tests/ExamenVH.Core.Tests/Donnees/repartition-site.json` contient des scénarios (trois examens simultanés, capacité
insuffisante, verrous, mode compléter, examen blanc par classes, salle imposée, autre session occupant les salles) dont
le résultat a été calculé par le moteur du site (`src/domain/distribution.ts`). Les tests `PariteRepartitionTests`
vérifient que l'application donne exactement la même répartition, les mêmes candidats non placés (raisons et
solutions), les mêmes avertissements et les mêmes horaires de chaque candidat.

`Donnees/surveillance-site.json` fait de même pour le moteur de surveillance (`src/domain/surveillance.ts`) :
compléter, rééquilibrer, volants à poids réduit, pénurie d'enseignants. `PariteSurveillanceTests` vérifie les mêmes
postes, le même planning, le même nombre de changements, la même charge par enseignant, les mêmes postes non couverts
(avec leurs raisons) et le même service de chaque enseignant.

Règles du site reprises telles quelles dans le planning saisi à la main (à revoir ensemble si besoin) : la règle de
discipline passe avant celle de la dictée du DNB (un professeur de Lettres sur le français du DNB reçoit le message
« conflit de matière ») ; en philosophie au BAC, seules les surveillances de MM. ADDAD et HAJ YEDDER entrent dans le
temps total de la grille des salles.

`Donnees/controles-site.json` (script `tests/outils/scenarios-controles.ts`) contient les contrôles avant publication
et les comparaisons de versions calculés par le site ; `PariteControlesTests` et `ComparaisonVersionsTests` vérifient le même résultat.
Les calculs des résultats sont vérifiés sur des valeurs calculées à la main (`ResultatsTests`).

`Donnees/oraux-site.json` (script `tests/outils/scenarios-oraux.ts`) contient trois scénarios calculés par les moteurs
d'oraux du site (occupations des examinateurs, oral de stage, EAF, DNB, ancien module avec déplacements) ;
`PariteOrauxTests` vérifie le même résultat. `Donnees/pronote-site.json` fait de même pour la lecture des emplois du
temps Pronote, et `PronoteTests` lit en plus un vrai PDF produit pendant le test.

Particularités du site conservées dans l'ancien module d'oraux : la date du 15/06/2026 reste masquée, les lignes de
pause du planning (09:55 – 10:20 et 12:05 – 13:30) sont fixes, accueil 35 min et préparation 30 min avant le passage.
L'écran « Oraux : planification auto » n'avait pas d'entrée dans le menu du site (accès par un bouton) ; il est listé
dans le menu de l'application.

Écart volontaire : sur le site, un élève glissé dans « Attente répartition » est rangé dans une salle fictive
« Zone Tampon » et disparaît de l'écran ; l'application le remet réellement en attente.

## Sauvegardes

`C:\examen\Sauvegardes\AAAA-MM-JJ HH-mm-ss - Motif.db`, copies cohérentes faites avec l'API de sauvegarde de SQLite :
ouverture (si la dernière date de plus de 24 h), 2 minutes après la dernière modification (au plus tard toutes les 15 minutes),
fermeture, avant mise à niveau, avant mise à jour, avant restauration, et à la demande. Rotation : 30 jours par défaut,
en gardant toujours les 10 plus récentes et la dernière de chaque mois. Copie sur clé USB proposée au branchement
(dossier `EXAMENVH Sauvegardes` sur la clé).

## Compiler et tester

```bash
cd desktop
dotnet tool restore
dotnet test tests/ExamenVH.Core.Tests
dotnet build            # compile aussi l'application WPF depuis Linux ou macOS (EnableWindowsTargeting)
```

Installeur (Velopack) :

```bash
dotnet publish src/ExamenVH.App -c Release -r win-x64 --self-contained -o artefacts/publish
dotnet vpk pack -u ExamenVH --packTitle EXAMENVH -v 0.1.0 -p artefacts/publish -e ExamenVH.exe -i src/ExamenVH.App/Assets/examenvh.ico -o artefacts/installeur
```

Le workflow `.github/workflows/desktop.yml` fait tout cela sur un Windows réel à chaque modification de `desktop/`,
lance `build/essai-windows.ps1` et dépose l'installeur et les captures d'écran dans les artefacts de l'exécution.

## Mises à jour automatiques

L'application lit les nouvelles versions dans les « Releases » d'un dépôt GitHub public qui ne contient que les installeurs
(par défaut `https://github.com/selimbarouni-sketch/examenvh-releases`, modifiable dans l'écran Mises à jour).
Pour publier une version :

1. créer ce dépôt public (vide) ;
2. ajouter au dépôt du code un secret `RELEASES_TOKEN` (jeton GitHub avec droit d'écriture sur ce dépôt public) ;
3. créer une étiquette `desktop-v0.2.0` : le workflow construit l'installeur et publie la version.
