# EXAMENVH – Guide d'utilisation

## Installer

1. Copiez `ExamenVH-win-Setup.exe` sur le PC (par clé USB de préférence) et double-cliquez dessus.
2. Si Windows affiche « Windows a protégé votre ordinateur » (installeur téléchargé), cliquez sur
   **Informations complémentaires**, puis sur **Exécuter quand même**. Cet écran apparaît parce que l'installeur
   n'est pas signé par un certificat payant ; il ne signale pas de problème.
3. EXAMENVH s'installe sans droits d'administrateur et crée un raccourci sur le Bureau et dans le menu Démarrer.

Au premier démarrage, le dossier `C:\examen` et ses sous-dossiers sont créés automatiquement.

## Tableau de bord et guide pas à pas

**Tableau de bord** : nombre d'élèves, d'épreuves, de salles et d'enseignants, couverture des surveillances, problèmes
à résoudre (avec un bouton vers l'écran concerné) et calendrier des épreuves de toutes les sessions, filtrable par
session et par type. **Récapitulatif PDF** imprime la synthèse pour la direction.

**Guide** : les huit étapes de préparation d'une session, dans l'ordre, chacune avec un bouton qui ouvre l'écran ;
questions fréquentes ; **Imprimer le guide** (PDF).

## Établissement

Écran **Établissement** : nom, ville, année scolaire, logo, titre du chef d'établissement (« Le Proviseur »… : c'est
aussi la formule de signature des documents) et son nom, signature numérique (image), la case « Apposer la signature sur
chaque document », le type d'évaluation (ou un intitulé personnalisé), la date d'impression et le libellé du visa.
Cliquez sur **Enregistrer** : la modification est inscrite au journal.

## Reprendre les données du site

1. Sur examenvh.vercel.app, cliquez sur **Sauvegarder Projet** : un fichier `.json` est enregistré.
2. Dans EXAMENVH, écran **Reprise du site (.json)** : **Choisir le fichier .json…**, vérifiez l'aperçu (sessions,
   élèves, enseignants, salles, mises à niveau appliquées), puis **Remplacer les données par ce fichier**.
3. Une sauvegarde « Avant reprise » est faite juste avant ; elle se restaure dans l'écran Sauvegardes.

Rien n'est perdu : les informations que l'application ne traite pas encore (répartitions, surveillances, oraux, notes…)
sont conservées et réécrites par **Exporter le projet (.json)**, qui produit un fichier rechargeable dans le site.

## Sessions

Écran **Sessions** : chaque session (DNB blanc, bac blanc, EAF, mixte) a ses élèves et ses épreuves ; salles et enseignants
sont communs. **Ouvrir** rend une session active (son nom s'affiche en haut de la fenêtre). Les boutons de statut suivent
les étapes du site (brouillon → préparation → validée → publiée → terminée → archivée ; une session archivée est en
lecture seule). La suppression demande de saisir le nom exact de la session ; « Repartir de zéro » demande de saisir
EFFACER. Une sauvegarde est faite avant chacune de ces opérations.

## Élèves, enseignants, salles

- Les tableaux se modifient directement ; cliquez ensuite sur **Enregistrer** (ou **Annuler les modifications**).
  Chaque changement est inscrit au journal.
- Le bouton **Liste figée / Mode édition** protège une liste contre les modifications.
- Élèves : recherche, filtres par classe et par spécialité, cases tiers-temps et PAP (reliées aux étiquettes TTEMPS et PAP).
- Enseignants : indisponibilités de surveillance au format « lundi matin ; mardi 14:00-17:00 ; 18/05/2026 08:00-12:00 ».
- Salles : création d'une salle ou d'une série (ex. « Salle » de 101 à 110), type, surveillants, niveaux réservés.

## Aménagements et spécialités

- **Aménagements** : créez les étiquettes (code, intitulé, couleur), puis cliquez sur les étiquettes de chaque élève pour
  les attribuer ou les retirer. TTEMPS ne se supprime pas. Les cases MEF filtrent les élèves affichés.
- **Spécialités Tle** : pour chaque épreuve de spécialité du bac, la matière passée par chaque élève ; **Auto S1/S2** et
  **Exporter CSV**.

## Épreuves et horaires

Un onglet par examen : **Terminale – bac**, **3e – DNB**, **Première – EAF**, **Examens blancs** (et **Autres épreuves**
s'il y en a). Le nombre entre parenthèses est le nombre d'épreuves.

- **Modèle** (bac, DNB, EAF) : choisissez le premier jour d'épreuves puis **Appliquer le modèle**. Les épreuves de cet
  examen sont remplacées (après confirmation, en indiquant les surveillances déjà affectées qui seront retirées) ; les
  autres examens ne changent pas. Tout reste modifiable.
- **Ajouter une épreuve**, **Dupliquer** (même épreuve pour un autre horaire ou d'autres classes), **Supprimer l'épreuve**.
- Dans le tableau : nom, date (double-clic pour le calendrier), heure, heure tiers-temps (elle suit l'heure tant qu'elles
  sont identiques), durée (la durée tiers-temps est recalculée : + un tiers), durée TT, spécialité (onglet bac :
  « Spécialité 1 / 2 de l'élève »), **Classes**, discipline, salle imposée, surveillance automatique.
- **Classes** : laissez vide pour la règle automatique (tout le niveau de l'examen) ; cochez des classes pour limiter
  l'épreuve à ces classes ou l'ouvrir à d'autres (examens blancs, Seconde comprise ; une classe absente peut être
  ajoutée). Le nombre d'élèves concernés s'affiche sous le bouton.
- Les alertes en bas signalent : date ou heure manquante, durée TT trop courte, examen blanc sans classe, philosophie
  hors samedi, épreuves qui se chevauchent (y compris pour les tiers-temps).
- **Enregistrer** : les surveillances déjà affectées suivent leurs épreuves.

## Répartition dans les salles

- **Salles par niveau** : cochez les salles de la 3e, de la Première et de la Terminale, et les salles aménagées. Le
  seuil indique à partir de combien d'élèves à aménagements (PAP, tiers-temps, ordinateur…) d'un niveau ils composent à
  part. Le bilan par niveau signale les places insuffisantes. Chaque modification est enregistrée aussitôt.
- **Répartition automatique** : un bilan (candidats par niveau, placés, changements de salle, non placés avec la raison et
  les solutions, points à vérifier) est présenté avant d'appliquer. Les niveaux ne sont jamais mélangés au même moment,
  y compris avec les autres sessions (DNB, bac et EAF la même semaine) ; la capacité est respectée à chaque instant ;
  les salles spéciales ne sont pas utilisées ; les élèves verrouillés gardent leur salle.
- **Ne pas mélanger les classes** (case dans « Salles par niveau ») : quand elle est cochée, chaque salle ne reçoit qu'une classe à la fois, pour la répartition de la session comme pour celle d'une épreuve. Une classe plus nombreuse qu'une salle occupe plusieurs salles, sans autre classe ; la salle séparée des élèves à aménagements regroupe toujours plusieurs classes. S'il manque des salles, tout le monde est placé quand même : une classe est complétée avec une autre et le bilan signale la salle (« Salle 102 : classes 3A, 3B ensemble »). Décochez la case pour revenir au remplissage habituel. Le réglage est commun au site et à l'application Windows.
- **Ajustements** : glissez un élève d'une salle à l'autre ou vers « Attente répartition », ou choisissez-le puis
  **Déplacer vers**. Si la salle accueille un autre niveau, une confirmation est demandée. Une salle trop remplie
  apparaît en rouge.
- Onglets par niveau, filtre par spécialité, **Réinitialiser** (tous les élèves en attente) et verrou
  **Répartition figée / Mode édition**.

### Une salle différente selon l'épreuve

Par défaut, chaque élève garde la même salle pendant toute la session. Pour qu'une épreuve se passe ailleurs (par
exemple la philosophie en salle polyvalente le jour 1, une autre épreuve en 001 le jour 2, en 002 le jour 3) :

1. Dans **Répartir :**, choisissez l'épreuve au lieu de « Toute la session ».
2. Cochez les salles à utiliser pour cette épreuve (elles se remplissent dans l'ordre de la liste).
3. Option **Terminale : regrouper les élèves selon la spécialité qu'ils passent** (épreuves de spécialité) : les
   élèves qui passent la même spécialité sont mis ensemble, une spécialité par salle, la plus nombreuse d'abord. S'il
   n'y a pas assez de salles, les spécialités sont mêlées et un avertissement le signale.
4. **Répartir cette épreuve** : un bilan est présenté avant d'appliquer. Les élèves à aménagements composent à part
   (salles aménagées en priorité), les niveaux ne sont pas mélangés et la capacité tient compte des autres épreuves
   au même moment, y compris celles des autres sessions.
5. Vous pouvez ensuite déplacer des élèves à la main pour cette épreuve seulement.
6. **Garder ces salles pour toute la session** : les salles de l'épreuve deviennent la salle habituelle de ses
   candidats, pour toutes les épreuves de la session (par exemple : répartir le français des Secondes en 001, 002…, puis
   les garder pour tout l'examen blanc). Les autres élèves ne changent pas de salle.
7. **Revenir à la salle habituelle** supprime la répartition propre : chaque élève retrouve sa salle de session.

Rappel : avec « Toute la session » (choix par défaut), chaque élève garde la même salle pour toutes les épreuves.
Les élèves de classes hors 3e, Première et Terminale (Seconde, 4e… pour les examens blancs) s'importent dans
**Import › Autres classes** et apparaissent dans l'onglet **Autres classes** de la répartition.

Les épreuves réparties à part portent la mention « répartie à part » dans la liste. Les convocations, surveillances,
planning des salles, plans de salle, listes d'émargement, étiquettes, PV et contrôles avant publication utilisent la
salle de l'épreuve. La répartition automatique de la session ne tient plus compte de ces épreuves.

## Surveillances

### Moteur de surveillance

1. Réglez le nombre de surveillants par salle (modifiable salle par salle dans Répartition), les volants par créneau et
   la pause minimale entre deux surveillances.
2. « Générer les surveillances » complète les postes vacants sans toucher aux affectations existantes ; « Rééquilibrer »
   recalcule toutes les affectations non verrouillées pour égaliser les charges. Rien n'est modifié tant que vous n'avez
   pas cliqué sur « Appliquer » : vérifiez d'abord la couverture, les postes impossibles (avec la raison) et le détail
   des modifications proposées.
3. « Tout verrouiller » protège toutes les affectations actuelles des optimisations.
   Attention : si toutes les surveillances sont verrouillées, « Rééquilibrer » ne peut plus rien déplacer et un avertissement
   s'affiche. « Rééquilibrer tout (y compris verrouillées) » recalcule alors tout le planning ; les verrous sont retirés
   seulement si vous appliquez la proposition. « Équilibrer » (grilles) pose la même question.
4. L'équilibre porte sur les heures **en salle** : les heures de volant ne comptent pas (elles sont affichées à part,
   colonne « Volants (hors équilibre) »). Option « Au prorata des heures d'enseignement » (Paramètres, et case
   « Équilibre » du Planning des salles) : saisissez les heures de cours par semaine dans Enseignants (colonne
   « H. enseignement », ou colonne « Heures d'enseignement » à l'import Excel) ; un enseignant à 18 h reçoit deux fois
   plus d'heures en salle qu'un enseignant à 9 h, une fiche sans heures compte pour la moyenne.
5. Le récapitulatif des heures indique la période des épreuves, la moyenne et l'écart-type des heures en salle, la
   cible de chacun (moyenne, ou part au prorata), l'écart à la cible, et une remarque pour chaque enseignant sans
   surveillance (exclu de la planification automatique, indisponible, ou disponible : relancez « Équilibrer », car
   « Auto-Planning » / « Générer » ne déplace jamais les affectations déjà faites). « Charge par enseignant » permet de
   fixer un maximum de surveillances ou d'exclure quelqu'un de la planification automatique.
6. Indisponibilités : saisissez-les comme à l'import (« lundi matin ; mardi 14:00-17:00 ; 19/05/2026 14:00-17:00 ») ou
   ajoutez-en une avec un motif (date précise ou jour de la semaine).
7. Exports : Excel (affectations, service des enseignants, postes vacants), tableau de service (une page par
   enseignant), émargement des surveillants (par jour), récapitulatif des heures.

Les règles toujours appliquées : jamais deux endroits à la fois (autres sessions et oraux compris), jamais pendant une
indisponibilité, jamais une épreuve de sa propre discipline, accompagnateur retenu pendant les épreuves de son élève.

### Planning des salles

Une grille par épreuve : une ligne par salle occupée (et par salle spéciale), une colonne par tranche horaire ; les salles
de tiers-temps couvrent les colonnes supplémentaires. Choisissez l'enseignant de chaque poste dans la liste : elle ne
propose que les enseignants sans conflit. Une case rouge signale un conflit (survolez-la pour en lire le motif). Le cadenas
verrouille une affectation. En bas de chaque grille : les volants, les accompagnateurs (professeurs répétiteurs) et les
enseignants disponibles, du moins chargé au plus chargé.

Filtres : catégorie, un jour ou toute la session, date, nom de l'enseignant. Boutons : Auto-Planning, Équilibrer, Tout
effacer (les affectations verrouillées restent), PDF du jour visible, de toute la session, matriciel A3, synthèse horaire
des professeurs, planning par salle.

### Vue par enseignant

« Synthèse » : temps total de chaque personnel et son statut HSE. « Planning » : vue matricielle des affectations par
créneau (premier jour ou toute la session) et impression du planning global A3. « Service d'un enseignant » : toutes ses
surveillances, volants et accompagnements.

Bouton « Convocations Profs (1/page) » dans le Planning des salles : une convocation par enseignant.

## Oraux

Écran **Oraux** : un onglet par oral, avec le nombre de passages planifiés sur le nombre de candidats. Chaque calcul
donne une proposition (rien n'est enregistré) : « Appliquer » l'enregistre, « Annuler » l'abandonne. Tout reste
modifiable à la main ensuite, et les conflits (indisponibilité, surveillance, écrit, autre jury) sont signalés en rouge
sous le nom de l'enseignant.

### Oral de stage

1. Élèves de 3e et intitulés : « Reprendre les 3e de la session », « Importer la liste (Excel/CSV) » (écran Import,
   cible « Oral de stage ») ou « Ajouter un élève » ; nom, prénom, classe et intitulé se modifient dans le tableau.
2. Dates, horaires (début, fin, durée du passage, battement), pauses, salles (un jury de 2 enseignants par salle) et
   enseignants pouvant être jurés (aucun coché = tous). La capacité est calculée.
3. Emplois du temps : « Lire des PDF d'emploi du temps… » (PDF exportés de Pronote, une page par professeur). Vérifiez
   l'enseignant reconnu et les créneaux, retirez ce qui est faux, puis « Enregistrer les emplois du temps ». Les cours
   d'un enseignant se voient et se corrigent aussi un par un.
4. « Calculer le planning » (option : conserver les passages déjà planifiés), puis le tableau des passages (date, heure,
   salle, jurés) et la charge de chaque juré. Exports Excel et PDF, convocations des élèves et des jurés.

### Oral de français (EAF)

Horaires (accueil du premier candidat, intervalle, accueil → préparation, préparation, passage, fin de journée) et
pauses (« reprise avec accueil » pour la pause méridienne) ; la journée type d'un examinateur s'affiche à côté.
Jurys : « Proposer » N jurys (professeurs de français disponibles, salles libres) ou « Ajouter un jury », puis salle,
examinateur et dates de chaque jury. « Répartir les candidats » place les élèves de Première par séries équilibrées,
sans leur propre professeur ni écrit simultané. Chaque jury a ensuite son planning par date : choisir un élève sur un
créneau échange sa place avec celui qui l'occupait. Exports Excel et PDF (lignes « Pause » grisées).

### Oral du DNB

Langue de présentation de chaque élève de 3e (filtres par langue). Dates, créneaux d'une heure (ajout, suppression),
salles, taille des groupes, enseignants pouvant être jurés. « Calculer le planning » forme les groupes (élèves d'une
même langue ensemble) et choisit 2 jurés par groupe (option : conserver les jurés déjà saisis). Les jurés se changent
groupe par groupe ; un badge signale l'absence de professeur de la langue. Chaque élève peut être déplacé vers un autre
groupe (le nombre d'élèves de chaque groupe est indiqué) ou retiré ; les élèves sans passage se placent en bas.

### Ancien module d'oraux et planification automatique

**Ancien module d'oraux** (comme sur le site) : type d'épreuve (DNB, Français, Grand Oral), dates, horaires, modèles
« Oral Français » et « Grand Oral », « Vider le planning ». Onglet Jurys : nom, salle, spécialité (Grand Oral) et
examinateurs (1 pour le français, 2 sinon ; saisie libre ou liste des enseignants). Onglet Planning : vue par jury
(ordre ▲▼, candidat, heure, suppression, ajout de créneau) ou vue globale ; planning global, convocations des
examinateurs et des candidats en PDF.

**Oraux : planification auto** : règles (pause méridienne, pause du jury tous les N passages, ordre, remplissage,
recalcul des créneaux, pas d'examinateur de la classe, conserver les placés), calcul puis « Appliquer ». Le changement de
créneau d'un candidat est refusé s'il crée un conflit ; un échange vérifie les deux candidats. Listes de passage en
Excel et PDF. Si la session est publiée, une confirmation est demandée avant d'enregistrer.

## Documents

Chaque bouton demande où enregistrer le PDF (dossier proposé : `C:\examen\Documents`), puis « Ouvrir le document »
l'affiche. Si une donnée manque (pas de répartition, planning vide…), un message l'indique avant toute production.
Quand l'option « Signer tous les documents » est active, la signature du chef d'établissement est apposée en bas de la
dernière page des documents qui n'ont pas déjà leur propre visa (sauf étiquettes, plans de salle et lots de copies).

### Convocations élèves

Consignes et mentions légales en texte enrichi (gras, italique, souligné, couleurs, puces, « Par défaut ») avec police,
taille, couleur et alignement. Groupe : tous, 3e, 1re, Terminale, autres. Choix des épreuves de spécialité des Terminales.
Boutons : convocations individuelles, pochettes de salle, pochette d'organisation (texte modifiable), PV de salle A3
recto-verso, convocations des oraux, convocations de l'oral de stage. La ligne d'état indique la date de dernière
génération et les élèves dont la convocation est à régénérer parce que leurs épreuves ou leur salle ont changé.

### Convocations enseignants

Instructions spécifiques des surveillants et pied de page (texte enrichi et mise en forme). Boutons : convocations de
surveillance (une page par enseignant), convocations des jurys d'oral, convocations des jurés de l'oral de stage.

### Secrétariat / affichages

Filtres classe, matière et salle (émargements, étiquettes, PV de salle A3). Documents : pochette d'organisation
(indicateurs), PV de salle A3 recto-verso (consignes, plan de salle, émargement ; dictées exclues), récapitulatif
journalier des surveillants et assistants par salle, plans de salle, pochettes sujets / copies (A3), bordereau des lots de
copies, émargement par spécialité (Terminales), synthèse des effectifs, étiquettes de table par matière ou de session
(DNB, BAC, EAF, tout), listes d'affichage (filtres jour, épreuve, salle) et PV de présence et d'émargement.
L'ordre des élèves sur les PV, plans et émargements est mélangé, mais toujours le même pour une épreuve et une salle.

## Contrôle & publication

L'écran liste les contrôles du site, groupe par groupe : les groupes **bloquants** (rouge) empêchent la publication,
les **avertissements** (orange) non. Cliquez sur un groupe pour voir le détail. Pour publier malgré un problème
bloquant, saisissez une justification (10 caractères au moins) et **Accorder une dérogation** ; elle est tracée dans le
journal et peut être retirée.

1. **Valider la session** (depuis « En préparation ») : une version « Version validée » est créée.
2. **Publier** (quand rien ne bloque) : une version « Publication » est créée, la session passe en « Publiée ».
3. Après publication, la carte « Convocations obsolètes » liste les élèves et enseignants dont la convocation a changé :
   régénérez-les puis **Republier**.

**Rapport des conflits (PDF)** imprime tous les contrôles. Les écrans de convocations affichent aussi un bandeau
« Contrôle avant impression » avec un lien vers cet écran.

## Incidents

Absences, retards, incidents et aménagements : type, date, candidat ou enseignant, épreuve, description. Chaque
enregistrement garde la date de saisie et le nom de la session Windows. Recherche, export Excel et PDF.

## Résultats

Cinq onglets :

- **Import des notes** : classeur Excel ou CSV ; les colonnes sont reconnues par leur intitulé (Français, Math, HG,
  SVT, PC ou Physique, Techno) et chaque ligne est rapprochée d'un élève par son numéro d'anonymat, ou par son nom en
  majuscules et son prénom. **Bordereaux vides** donne un fichier Excel prêt à remplir avec ces intitulés.
  **Effacer les notes** vide toutes les notes après confirmation. « HG et EMC notées séparément » calcule la note
  HG/EMC = (HG × 1,5 + EMC × 0,5) / 2. Le bouton rouge/bleu verrouille ou déverrouille la saisie.
- **Analyse statistique** : moyenne, minimum, maximum et médiane par discipline ; **Exporter rapport** (PDF).
- **Graphiques** : moyenne générale par classe et répartition filles / garçons.
- **Relevés de notes** : un relevé par élève (classe puis nom) et une pochette divisionnelle par classe.
- **Simulation** : moyenne des épreuves (60 %), moyenne générale (40 %), moyenne finale et mention, comme sur le site.
  Import des notes d'oral (colonne « Oral » ou « Note ») et des moyennes générales (colonne « Moyenne »),
  **Fiches PDF**, **Exporter XLS**, verrou propre à la simulation.

## Apparence

Les sept thèmes du site et le thème EXAMENVH (bleu marine, par défaut). Couleur d'accent : pastilles, « Du thème » ou
couleur libre (#RRGGBB) puis **Appliquer**. Le choix est enregistré et appliqué immédiatement.

## Importer des listes

Écran **Import de données** : choisissez ce que vous importez (élèves de 3e, de Première, de Terminale, autres classes,
professeurs, oral de stage), puis le fichier (CSV, Excel ou OpenDocument ; un PDF est refusé). Vérifiez la ligne
d'en-tête, la correspondance des colonnes et l'aperçu (nouveau, mise à jour, identique, erreur, doublon), puis
**Importer**. Rien n'est supprimé ; une sauvegarde est faite avant. **Modèle Excel** donne un fichier prêt à remplir,
**Rapport Excel** le détail ligne par ligne.

## Sauvegardes

EXAMENVH sauvegarde tout seul, dans `C:\examen\Sauvegardes` :

- à l'ouverture (une fois par jour) et à la fermeture ;
- deux minutes après une modification (au plus tard toutes les 15 minutes de travail) ;
- avant chaque mise à jour et avant chaque restauration.

**Copie hors du PC (indispensable)** : branchez une clé USB ; EXAMENVH propose d'y copier les sauvegardes (dossier
`EXAMENVH Sauvegardes`). Vous pouvez aussi le faire depuis l'écran **Sauvegardes**. L'Accueil affiche en rouge une copie
de plus de 7 jours.

### Restaurer

Écran **Sauvegardes** : sélectionnez une ligne, puis **Restaurer la sélection** (ou **Restaurer depuis un fichier…** pour
une sauvegarde sur clé USB). Les données actuelles sont d'abord sauvegardées (« Avant restauration »), puis EXAMENVH
redémarre sur les données restaurées. **Vérifier la sélection** contrôle qu'un fichier n'est pas endommagé.

Sur un nouveau PC : installez EXAMENVH, puis **Restaurer depuis un fichier…** et choisissez la dernière sauvegarde de la clé.

## Versions

Avant une étape importante, écran **Versions** : donnez un nom (« Avant publication DNB ») et cliquez sur **Créer une
version**. **Restaurer la sélection** revient à cet état ; l'état actuel est conservé dans une version « Avant restauration ».
Pour voir ce qui a changé, choisissez une « Version de référence » et une « Version comparée », ou **Comparer à l'état
actuel** : la liste indique les élèves, épreuves et surveillances ajoutés, retirés ou modifiés.

## Journal

Toutes les modifications (avec l'ancienne et la nouvelle valeur), sauvegardes, restaurations et mises à jour. Recherche
par texte et par dates ; **Exporter** crée un fichier CSV dans `C:\examen\Documents`, lisible dans Excel.

## Mises à jour

EXAMENVH vérifie au démarrage si une nouvelle version existe et affiche un bandeau jaune. Écran **Mises à jour** :
**Installer et redémarrer**. Vos données sont sauvegardées avant l'installation. Sans Internet, installez simplement le
nouvel `ExamenVH-win-Setup.exe` par-dessus : les données sont conservées.

## Synchronisation en ligne

Écran **Synchronisation en ligne** : les mêmes données sur cette application, le site et votre téléphone, avec un seul compte.
La mise en service est décrite pas à pas dans `docs/MISE-EN-LIGNE.md` (création du projet Firebase gratuit).

1. Collez la configuration du projet (bloc « firebaseConfig »), puis cliquez sur **Enregistrer la configuration**.
2. Saisissez l'adresse e-mail et le mot de passe du compte, puis cliquez sur **Se connecter et synchroniser**.
   - Le mot de passe n'est pas enregistré.
   - Seule une clé de connexion, chiffrée pour votre session Windows, est gardée.
3. L'en-tête indique l'état : *Synchronisé*, *Hors ligne · n modification(s) en attente*, *conflit(s) à régler*. Un clic sur l'état ouvre l'écran.

Fonctionnement :

- **Quand la synchronisation a lieu** : toutes les 30 secondes, quelques secondes après chaque modification et au retour du réseau.
- **Pendant une saisie non enregistrée dans une liste** : la synchronisation attend son enregistrement.
- **Sans Internet** : on travaille normalement. Tout part au retour de la connexion.
- **Données reçues d'un autre appareil** : elles sont enregistrées et inscrites au journal. Une sauvegarde est faite avant la première réception de chaque heure.
- **Conflit** : une même partie (salles, enseignants, paramètres ou une session) a été modifiée ici et ailleurs. Choisissez **Garder la version de ce poste** ou **Prendre la version du serveur** ; une sauvegarde est faite avant.
- **Se déconnecter** arrête la synchronisation. Les données restent sur le poste.

## Protéger le PC

Il n'y a pas d'écran de connexion : protégez la session Windows par un mot de passe, et activez BitLocker
(Windows Professionnel ou Éducation) pour protéger les données en cas de vol.
