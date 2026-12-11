# EXAMENVH – application Windows

Application Windows native (C# / .NET 10, WPF) qui remplacera le site examenvh.vercel.app sur un poste unique.
Un seul utilisateur, sans écran de connexion ; Internet ne sert qu'aux mises à jour.

## Contenu (lots 1 et 2 : socle et données)

| Dossier | Rôle |
|---|---|
| `src/ExamenVH.Core` | Données et règles, sans interface : base SQLite (EF Core), journal, versions, sauvegardes, réglages |
| `src/ExamenVH.Core/Services/WebProject.cs` | Reprise du fichier « Sauvegarder Projet » du site (migrations du site, schéma 1 → 5) et export dans le même format, sans perte |
| `src/ExamenVH.Core/Services/Referentiel.cs` | Session active, verrous, sessions (création, copie, statuts, suppression), données de test, remise à zéro |
| `src/ExamenVH.Core/Import` | Assistant d'import (reprise de `src/domain/imports.ts`), lecture CSV / Excel / OpenDocument, écriture Excel |
| `src/ExamenVH.App` | Application WPF : Accueil, Établissement, Sessions, Élèves, Enseignants, Salles, Aménagements, Spécialités Tle, Import de données, Reprise du site, Sauvegardes, Versions, Journal, Mises à jour |
| `tests/ExamenVH.Core.Tests` | Tests automatiques (xUnit) |
| `build/essai-windows.ps1` | Essai réel sous Windows : installation, raccourcis, écrans, sauvegardes, réouverture |

Tous les composants sont gratuits (licences MIT, Apache 2.0, domaine public).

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
- L'ordre des épreuves est conservé (`Ordre`) : les surveillances du site y font référence par position.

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
