# Refonte Gestion des examens – audit, architecture et migration

Document de suivi de la refonte de la plateforme d'organisation des examens blancs (DNB, bac, EAF)
du LFI Victor Hugo de Djerba.

## 1. Audit de l'existant (version du 17/10/2026, commit `6d77f5f`)

**Stack** : React 19 + TypeScript + Vite 6 + Tailwind 4, jsPDF / jspdf-autotable (PDF), SheetJS (Excel),
Chart.js. Application 100 % navigateur : les données sont dans le `localStorage`, la sauvegarde se fait
par export/import d'un fichier `.json`. Déploiement statique (Vercel). Aucune base serveur, aucune
authentification.

**Fonctionnalités opérationnelles conservées** : configuration de l'établissement (logo, signature,
textes des convocations), élèves / enseignants / salles, aménagements et tiers-temps, spécialités de
Terminale, répartition par glisser-déposer, planning des surveillances par salle et par enseignant,
convocations élèves et surveillants, documents du secrétariat (plans de salle, affiches, pochettes A3,
PV), oraux (jurys, créneaux), résultats (import des notes, analyses, relevés, simulation).

**Défauts relevés (corrigés dans cette refonte)**

| Défaut | Conséquence | Correction |
|---|---|---|
| `getLevelRank` cherchait « 3 » n'importe où dans le nom de classe | « 1G3 » ou « TG3 » traitées comme des 3e : mauvaises épreuves, mauvaises convocations | Niveau lu en tête du nom de classe (`src/lib/utils.ts`) |
| L'auto-planning écrivait les volants sous la clé `X_VOLANT_s_v`, l'interface lisait `X_VOLANT_std_s_v` | Volants affectés automatiquement invisibles et absents des convocations | Clés corrigées + migration des anciennes clés |
| Noms d'enseignants codés en dur dans l'auto-planning (ADDAD, HAJ YEDDER) | Règle non modifiable, invisible | Réglage « Exclu de l'auto » par enseignant (migré automatiquement) |
| Tri aléatoire des enseignants dans l'auto-planning | Résultats non reproductibles, équité non garantie | Moteur déterministe avec optimisation de l'équité |
| Changement de session : `oralConfig`, `specialtyTLE` non sauvegardés par session ; aucune bascule réelle | Données de sessions mélangées | Bascule `switchDataset` + synchronisation de tous les champs de session |
| Changer le « type d'examen » remplaçait la liste des épreuves sans avertir | Surveillances liées aux mauvaises épreuves | Confirmation explicite |
| Import élèves/enseignants : la colonne « Prénom » pouvait être prise pour « Nom » ; aucun contrôle de doublons | Noms inversés, doublons à chaque réimport | Correction + assistant d'import complet |
| `oralPlanning` fusionné au lieu d'être reconstruit ; objets d'état modifiés en place | Créneaux d'oral fantômes, effets de bord | Reconstruction complète, copies |
| Matrice PDF « par profs » : heure de fin `undefined` | En-têtes de colonnes erronés | Corrigé |
| Pas de types React installés | Le JSX n'était pas vérifié par `tsc` | `@types/react` ajoutés : tout le projet passe `tsc` |
| Variable `GEMINI_API_KEY` injectée dans le bundle (inutilisée) | Risque de fuite de clé | Supprimée avec la dépendance |

## 2. Architecture cible

```
src/domain/        Règles métier pures, sans React, testées (Vitest)
  enrollment.ts    Inscriptions, horaires réels (TT, durée par spécialité), occupation
  distribution.ts  Répartition des candidats (capacité au créneau près, TT, niveaux, verrous)
  surveillance.ts  Besoins de surveillance, moteur d'affectation, rapport, règles
  orals.ts         Créneaux d'oral configurables, attribution, déplacements contrôlés
  checks.ts        Contrôle avant publication (bloquants / avertissements / dérogations)
  versions.ts      Empreintes des convocations, convocations obsolètes, différences de versions
  imports.ts       Import CSV/XLSX : correspondance, validation, doublons, fusion non destructive
  store.ts         Sessions, statuts, migration du format, rôles, journal
src/components/pilotage/   Nouveaux écrans (tableau de bord, sessions, contrôle, versions, import,
                           moteur de surveillance, oraux, incidents)
src/components/sections/   Écrans existants, conservés (branchés sur le moteur là où il remplace
                           un algorithme)
src/lib/reports.ts         PDF (en-têtes, pieds de page, pagination) et exports Excel
src/lib/snapshots.ts       Versions stockées dans IndexedDB
tests/                     Jeux de données fictifs et scénarios du cahier des charges
```

Le format de données existant (`distribution`, clés de `planning`) est **conservé** : tous les
générateurs PDF historiques continuent de fonctionner sans modification.

## 3. Migration des données

Automatique au premier chargement (schéma 1 → 2), sans perte :

- une copie de l'ancien état est gardée dans le navigateur (`OrgaExamCollege_State_v2_backup_v1`) ;
- identifiant stable ajouté à chaque épreuve ;
- clés de volants corrigées ;
- exclusions historiques converties en réglage par enseignant ;
- métadonnées de session (statut, année, type) ajoutées ;
- les fichiers `.json` exportés par l'ancienne version se rechargent normalement (migrés à l'ouverture).

## 4. Audit des doublons dans les menus et options (19/10/2026)

**Corrigé**

| Doublon / défaut | Correction |
|---|---|
| Menu « Épreuve orale » : 3 entrées (Configuration, Élèves, Jurys) ouvrant la même page | Une seule entrée « Oraux : jurys et créneaux » (les onglets restent dans la page) |
| Trois planifications automatiques des oraux (« Générer le planning automatique », « Affectation Auto » aléatoire, moteur) | Les deux anciens boutons ouvrent le moteur unique « Oraux : planification auto » |
| Bouton « Setup EAF (3 Groupes) » avec trois noms d'enseignants écrits en dur | Supprimé |
| « Installation Rapide » (Configuration) : ajoutait des élèves fictifs **dans les vraies données**, avec des identifiants fixes | Supprimé, remplacé par Aide > Jeu de test (données séparées, sauvegarde automatique avant chargement) |
| Sauvegarde/restauration en double (Configuration et bas de page) ; la restauration de Configuration écrasait sans vérifier ni migrer le fichier | Une seule : boutons en bas de page (vérification + migration) |
| Menu en sous-menus repliés, libellés ambigus (« Personnes », « Équipe », « Par Salles »…) | Menu à plat, une entrée par fonction, dans l'ordre du travail : Pilotage, 1. Préparer, 2. Planifier, 3. Documents, 4. Suivi, Aide |
| « Listes d'affichage » (Répartition) : bouton sans action | Ouvre Documents du secrétariat |
| « Étiquettes » (Élèves) : « Fonctionnalité en cours d'intégration » | Ouvre Préparer > Aménagements, où les étiquettes sont gérées |
| Deux générateurs de convocations surveillants produisant le **même nom de fichier** ; un seul était pris en compte par le contrôle avant publication | Les deux sont désormais pris en compte (décision à prendre ci-dessous) |

**À décider (non supprimé : vous choisissez le document à garder)**

| Fonction | Emplacements |
|---|---|
| Convocations des surveillants | Documents > Convocations surveillants & jurys (« Convocations Surveillance ») · Planifier > Surveillances : grille par salle (« Convocations Profs (1/page) ») |
| Convocations d'oral des élèves | Documents > Convocations élèves (« Convocations Orales ») · Oraux : jurys et créneaux (« Convocations Élèves ») |
| Convocations d'oral des examinateurs | Documents > Convocations surveillants & jurys (« Convocations Orales ») · Oraux : jurys et créneaux (« Convocations Profs ») |
| Pochette d'organisation | Documents > Convocations élèves (« Pochette Orga ») · Documents du secrétariat (« Pochette Organisation ») |
| PV de salle A3 | Documents > Convocations élèves (« PV Salles ») · Documents du secrétariat (« PV Salles A3 ») |
| Pochettes par salle | Documents > Convocations élèves (« Pochettes Salles ») · Documents du secrétariat (« Générer Pochettes », par matière) |
| Charge horaire des enseignants | Surveillances : génération (tableau + PDF « Tableau de service ») · grille par salle (« Récap Heures Profs ») · vue par enseignant (« Synthèse ») |
| Import élèves / enseignants | Préparer > Import de données (complet) · bouton « Importer » des pages Élèves et Enseignants (rapide, doublons ignorés) |
| Type d'examen | Préparer > Établissement & épreuves (« Évaluation », modèle d'épreuves) · Pilotage > Sessions (type de la session) |

Complémentaires, pas des doublons : disponibilités (page Enseignants) et indisponibilités ponctuelles
(Surveillances : génération) ; « Générer / Rééquilibrer » de la grille par salle (raccourcis vers le même moteur).

Code mort (non accessible depuis le menu) : `ExportEDT.tsx`, `Corrections.tsx`.

## 5. Connexion et comptes (20/10/2026)

Même principe que l'application cantine : pas d'inscription libre, seuls les administrateurs créent
les comptes (utilisateurs **et** administrateurs), avec un mot de passe provisoire à changer à la
première connexion. Rôles : administrateur, direction, secrétariat, consultation. Le rôle effectif
vient toujours du compte connecté (jamais d'un fichier chargé). Déconnexion après 1 h d'inactivité.

**Deux modes, choisis automatiquement :**

| | Mode local (par défaut) | Mode serveur (Firebase) |
|---|---|---|
| Activation | Aucune configuration | Variables `VITE_FIREBASE_*` dans Vercel |
| Premier administrateur | Créé à l'écran au premier lancement | Créé dans la console Firebase (ci-dessous) |
| Comptes | Propres à chaque poste | Communs à tous les postes |
| Mots de passe | PBKDF2-SHA-256, jamais en clair, blocage après 5 échecs | Firebase Authentication |
| Mot de passe oublié | « Mot de passe oublié ? » avec le **code de secours** remis à la création du premier administrateur (ou mot de passe provisoire donné par un autre administrateur) ; postes configurés avant le code de secours : réinitialisation des comptes du poste, sans toucher aux données | Lien de réinitialisation par e-mail |
| Sécurité | Protège l'accès sur un poste partagé ; ne protège pas contre quelqu'un qui manipule le navigateur | Contrôle côté serveur (fonctions + règles Firestore) |

**Passer en mode serveur**

1. Créer un projet Firebase **dédié aux examens** (offre Blaze pour les fonctions), région `europe-west1`.
   Ne pas réutiliser le projet de la cantine sans fusionner les fichiers `firestore.rules` : le
   déploiement remplacerait les règles de la cantine.
2. Activer Authentication > E-mail/Mot de passe et Firestore ; ajouter le domaine Vercel dans
   Authentication > Paramètres > Domaines autorisés.
3. Depuis un ordinateur : `npx firebase-tools login`, `npx firebase-tools use <id-du-projet>`,
   `(cd functions && npm install)`, `npx firebase-tools deploy --only firestore,functions`.
4. Premier administrateur : créer le compte dans Authentication, puis le document
   `utilisateurs/{uid}` : `{ email, nom, roles: ["admin"], actif: true }`.
5. Renseigner les variables de `.env.example` dans Vercel et redéployer.

Les données d'examen restent pour l'instant enregistrées dans le navigateur de chaque poste ;
leur stockage sur le serveur est l'étape suivante.

## 6. Règles d'examen, sessions simultanées, documents officiels, hors ligne (04/11/2026)

- **Schéma 4** (migration automatique) : 2 surveillants par salle au minimum (`minSurvParSalle`), seuil de salle séparée pour les élèves à aménagements (`papSeuilSalle`, 4).
- **Répartition** : salles choisies par niveau (`Room.niveaux`), jamais deux niveaux dans une même salle au même moment (y compris avec les autres sessions), élèves à aménagements séparés à partir du seuil.
- **Surveillances** : une seule équipe par salle quand plusieurs épreuves s'y déroulent en même temps ; volants par plage horaire ; volants comptés dans l'équilibrage ; échanges de postes pour réduire les écarts.
- **Contrôle avant publication** : capacité et mélange de niveaux toutes sessions confondues, salles choisies pour le niveau, minimum de surveillants, élèves à aménagements.
- **Documents officiels** (`src/lib/officialDocs.ts`) : convocations candidats et surveillants, PV de présence et d'émargement ; remplacent les anciens générateurs dans les boutons existants.
- **Style** : charte sobre appliquée par les variables de thème (`src/index.css`), police du système.
- **Hors ligne et installation** : application installable (PWA, `vite-plugin-pwa`), mise en cache complète, bandeau « Hors ligne ».

## 7. Ce qui reste à faire (non réalisé à ce stade)

1. **Stockage des données d'examen sur le serveur** – la connexion et les comptes existent (section 5),
   mais les données restent dans le navigateur de chaque poste. Proposition cohérente avec vos autres projets
   (`vh-smart-campus`) : Firebase (Auth + Firestore + règles de sécurité côté serveur), région
   européenne, Vercel conservé pour le site. Les règles métier de `src/domain` sont réutilisables
   telles quelles côté serveur (Cloud Functions) pour valider chaque écriture. Il faut un projet
   Firebase créé par l'établissement (offre Blaze pour les fonctions) avant de l'implémenter.
2. **Import PDF** : non disponible (export CSV/Excel depuis Pronote recommandé).
3. **Glisser-déposer des surveillances** dans une vue calendrier : les modifications manuelles se font
   par listes déroulantes contrôlées (conflits signalés immédiatement) ; la vue glisser-déposer reste
   à construire.
4. Les identifiants d'épreuves sont stables mais les clés de planning historiques restent indexées par
   position : ne réordonnez pas les épreuves après avoir saisi des surveillances.

## 8. Vérification

```bash
npm install
npm run lint   # tsc --noEmit
npm test       # 64 tests : scénarios DNB, bac, EAF, conflits, verrous, imports, migration, perf
npm run build
```
