# Refonte Orga Examens – audit, architecture et migration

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

## 4. Ce qui reste à faire (non réalisé à ce stade)

1. **Base de données serveur et authentification** – indispensable pour la confidentialité exigée.
   Aujourd'hui les rôles sont un réglage local : ils évitent les erreurs de manipulation mais
   **ne protègent pas** les données. Proposition cohérente avec vos autres projets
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

## 5. Vérification

```bash
npm install
npm run lint   # tsc --noEmit
npm test       # 38 tests : scénarios DNB, bac, EAF, conflits, verrous, imports, migration, perf
npm run build
```
