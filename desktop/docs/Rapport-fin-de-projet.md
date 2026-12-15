# EXAMENVH Windows – rapport de fin de projet

Application Windows native (C# / .NET 10, WPF, SQLite) qui reprend le site examenvh.vercel.app sur un poste unique,
sans compte ni serveur ; Internet ne sert qu'aux mises à jour. Tous les composants sont gratuits (MIT, Apache 2.0).

## 1. Ce qui est livré

| Élément | Où |
|---|---|
| Installeur `ExamenVH-win-Setup.exe` (raccourcis Bureau et menu Démarrer, désinstallation dans « Applications ») | Artefact `installeur-examenvh-0.1.N` de l'exécution GitHub Actions « Application Windows » |
| Mises à jour automatiques (Velopack, dépôt public des installeurs) | README, § Mises à jour automatiques |
| Sauvegardes automatiques, copie sur clé USB, restauration, versions et comparaison, journal | Écrans Sauvegardes, Versions, Journal |
| Guide d'utilisation | `docs/Guide-utilisateur.md` (joint à l'installeur) et écran **Guide** (imprimable) |
| Documentation technique | `README.md` |
| Tests automatiques | 125 tests xUnit + essai réel sous Windows (`build/essai-windows.ps1`) à chaque modification |

Premier lancement : Windows affiche « Windows a protégé votre ordinateur » parce que l'installeur n'est pas signé
(une signature de code est payante). Cliquez sur **Informations complémentaires**, puis **Exécuter quand même**.
Ensuite, reprenez le fichier « Sauvegarder Projet » du site (écran **Reprise du site**) : toutes les sessions,
élèves, épreuves, surveillances, oraux et réglages sont importés, et l'export redonne un fichier identique.

## 2. Écrans

Accueil, Tableau de bord, Guide, Établissement, Sessions, Élèves, Enseignants, Salles, Aménagements, Spécialités Tle,
Épreuves et horaires, Répartition dans les salles, Moteur de surveillance, Planning des salles, Vue par enseignant,
Oraux (stage, EAF, DNB), Oraux : planification auto, Ancien module d'oraux, Convocations élèves, Convocations
enseignants, Secrétariat / affichages, Contrôle & publication, Incidents, Résultats, Apparence, Import de données,
Reprise du site, Sauvegardes, Versions, Journal, Mises à jour.

## 3. Comment l'exactitude est vérifiée

Pour les moteurs (répartition, surveillances, oraux, lecture Pronote, contrôles avant publication, comparaison de
versions, aménagements), des scénarios ont été calculés **par le code du site lui-même** (scripts `tests/outils/*.ts`),
et les tests vérifient que l'application donne exactement le même résultat. Les calculs des résultats sont vérifiés sur
des valeurs calculées à la main. L'essai Windows installe réellement l'application, ouvre chaque écran, produit les
documents (PDF et Excel), ferme, rouvre et vérifie que les données sont conservées ; les captures d'écran sont dans
l'artefact `essai-windows`.

## 4. Différences avec le site (à valider)

### Boutons du site qui ne faisaient rien, réalisés dans l'application

- Résultats : recherche dans l'aperçu des notes, **Bordereaux vides** (Excel prêt à remplir), **Exporter rapport**
  (analyse statistique en PDF), imports **Notes d'oral** et **Moyennes générales** du portail de simulation,
  **Fiches PDF** et **Exporter XLS** de la simulation.
- L'aperçu des notes montre tous les élèves (le site s'arrêtait à 50).
- Le réglage « HG et EMC notées séparément » (`splitHGEMC`) n'avait pas d'écran sur le site : il est dans l'onglet
  Import des notes.

### Ajouté à votre demande (aussi ajouté au site)

- **Salle différente selon l'épreuve**, avec en option le **regroupement des Terminales selon la spécialité passée**
  (écran Répartition, choix « Répartir : »), bouton **Garder ces salles pour toute la session**, onglet
  **Autres classes** (Seconde, 4e… des examens blancs). Cette répartition est enregistrée dans la session sous la clé
  `distributionParEpreuve` (épreuve → salle → identifiants d'élèves). Le site a reçu les mêmes fonctions et le même
  format (branche `claude/web-repartition-par-epreuve`) : un fichier projet passe de l'un à l'autre sans perte. Tant
  que cette branche n'est pas publiée sur le site, le site en ligne ignore cette répartition.
- Correction associée : à la reprise d'un fichier du site, les clés inconnues du site dans la session active ne sont
  plus perdues.

### Retiré ou regroupé (avec votre accord sur le principe « un seul utilisateur »)

- Écran **Comptes** et bouton **Mode Admin / Consultation** : sans objet sur un poste unique sans connexion. La lecture
  seule reste assurée par le statut « Archivée » des sessions et par les verrous.
- Panneau « Dossier examen » du site (autorisation du navigateur) : sans objet, l'application écrit directement dans
  `C:\examen`.
- Les cinq écrans de résultats du site sont regroupés en un écran **Résultats** à cinq onglets.
- Les cartes d'annonce « bientôt disponible » du site (déciles, business intelligence…) ne sont pas reprises : elles
  n'avaient aucun contenu.
- Code du site jamais appelé, non repris : ExportEDT, Corrections, `autoAssignStudents`, ConsignesImpression.
- Questions fréquentes du guide adaptées à l'application Windows (sauvegardes, clé USB, mises à jour).
- Thèmes : les 7 thèmes du site, plus le thème **EXAMENVH** (bleu marine) par défaut. En thème sombre, quelques
  pastilles gardent leur couleur claire.

### Défauts du site corrigés dans l'application

- Récapitulatif des surveillants : la clé du poste ne tenait pas compte du suffixe de poste.
- Émargement par spécialité : des lignes non contiguës étaient fusionnées.
- Plans de salle coupés au-delà d'environ 27 élèves ; débordement du PV A3.
- Anciennes convocations commençant par une page blanche.
- Relevés de notes : le site s'arrête sur une erreur si un élève n'a pas de note d'HG (`toFixed` sur une valeur vide) ;
  l'application compte 0, comme pour les autres disciplines.
- Un élève glissé en « Attente répartition » disparaissait de l'écran (salle fictive « Zone Tampon ») ; il est
  réellement remis en attente.

### Particularités du site conservées telles quelles (à revoir ensemble si besoin)

- Ancien module d'oraux : date du 15/06/2026 masquée, pauses fixes (09:55 – 10:20 et 12:05 – 13:30).
- L'écran « Oraux : planification auto » n'avait pas d'entrée de menu sur le site ; il en a une.
- Import des notes : le rapprochement par nom ne fonctionne que si le nom est en majuscules dans la base (sinon,
  utilisez le numéro d'anonymat) ; une colonne « Prénom » placée avant « Nom » est prise pour le nom.
- Relevé de notes : moyenne = (moyenne annuelle × 20 + français + maths + HG/EMC + sciences + oral) / 40. Sans moyenne
  annuelle importée, le résultat est très bas (REFUSÉ). C'est la formule du site ; dites-moi s'il faut la changer.
- Simulation hors DNB : moyenne de toutes les notes saisies, une note vide comptant 0.
- Spécialités de Terminale de l'ancien fichier (`TLE_MAPPING`) conservées à l'identique : faut-il les mettre à jour ?
- Une partie des données du site garde des copies anciennes des élèves dans la répartition ; la reprise les conserve
  pour que l'export reste identique.

## 5. Licences

PDFsharp-MigraDoc est figé en 6.2.4, dernière version sous licence MIT (la 6.5 est passée en AGPL). PdfPig (lecture des
PDF Pronote) : Apache 2.0. ClosedXML, EF Core, SQLite, CommunityToolkit.Mvvm, Velopack : MIT.

## 6. Sécurité

Aucun identifiant de base de données ni secret n'est intégré à l'application : la base SQLite est locale. Protégez la
session Windows par un mot de passe et activez BitLocker si possible.
