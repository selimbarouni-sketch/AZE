/**
 * Guide de recette du jeu de test. Les résultats attendus sont vérifiés
 * automatiquement par tests/demo.test.ts : si le moteur change, le test échoue.
 */
export interface Scenario { id: string; menu: string; titre: string; etapes: string[]; attendu: string[] }

export const SCENARIOS: Scenario[] = [
  {
    id: 'S01', menu: 'Aide > Jeu de test', titre: 'Charger le jeu de test',
    etapes: ['Cliquer « Charger le jeu de test » et confirmer (une sauvegarde de vos données actuelles est téléchargée d\'abord).'],
    attendu: ['Le tableau de bord affiche « LFI Victor Hugo – Djerba (JEU DE TEST) ».', 'Pilotage > Sessions : 3 sessions (DNB blanc, Bac blanc, EAF blanc), toutes « En préparation ».', 'Calendrier : 4 épreuves du DNB (11-12 janvier 2027), 7 épreuves du bac (8-10 février) et l\'écrit EAF (3 mai).'],
  },
  {
    id: 'S02', menu: 'Planifier > Répartition dans les salles', titre: 'DNB : répartition automatique',
    etapes: ['Session active : DNB blanc.', 'Cliquer « Répartition automatique » et accepter.'],
    attendu: ['96 candidats placés, 0 non placé.', 'Salles 101, 102, 103 : 24 élèves ; 104 : 17 ; CDI : 7 (uniquement les tiers-temps).', 'La salle 105 et la salle polyvalente restent vides.'],
  },
  {
    id: 'S03', menu: 'Planifier > Surveillances : génération', titre: 'DNB : générer les surveillances',
    etapes: ['Cliquer « Générer les surveillances », vérifier la proposition, puis « Appliquer ».'],
    attendu: ['Couverture 100 % : 28 postes sur 28 (volants compris), 0 poste impossible.', 'M. LEROY (indisponible le 11/01 de 8h à 12h) n\'a aucune surveillance le 11/01 au matin.', 'M. BENSALEM (accompagnateur d\'un élève de 3A) n\'a aucune surveillance pendant le DNB.', 'Mme HADDAD (exclue de l\'auto) n\'est jamais affectée.', 'Aucun professeur de lettres ne surveille le Français ; aucun professeur de maths ne surveille les Mathématiques.'],
  },
  {
    id: 'S04', menu: 'Planifier > Surveillances : grille par salle', titre: 'Verrouiller puis rééquilibrer',
    etapes: ['Dans la grille, cliquer le cadenas d\'une affectation (il devient orange).', 'Ouvrir Surveillances : génération, cliquer « Rééquilibrer les surveillances », appliquer.', 'Essayer de changer l\'enseignant de l\'affectation verrouillée.'],
    attendu: ['L\'affectation verrouillée est conservée après rééquilibrage.', 'Le changement manuel est refusé tant que le cadenas est fermé.'],
  },
  {
    id: 'S05', menu: 'Pilotage > Contrôle & publication', titre: 'DNB : contrôle, validation, publication',
    etapes: ['Ouvrir Contrôle & publication : noter les problèmes.', 'Documents > Convocations élèves > Générer PDF, puis Documents > Convocations surveillants & jurys > Convocations Surveillance.', 'Revenir au contrôle, cliquer « Valider la session », puis « Publier ».'],
    attendu: ['Avant génération : 1 seul contrôle bloquant, « Les documents nécessaires ont été générés » (2 problèmes).', 'Après génération : publication possible ; après publication le statut devient « Publié ».', 'Versions & journal : une version « Version validée » et une « Publication » ont été créées.'],
  },
  {
    id: 'S06', menu: 'Préparer > Établissement & épreuves', titre: 'Changement d\'horaire après publication',
    etapes: ['Après S05, dans Établissement & épreuves, changer l\'heure de Mathématiques (14:00 → 14:30).', 'Ouvrir le tableau de bord puis Contrôle & publication.'],
    attendu: ['Bandeau rouge « Modification importante après publication » sur le tableau de bord.', 'Contrôle : liste nominative des convocations obsolètes (tous les candidats et les surveillants de Maths).', 'Après régénération des convocations : « Republier » redevient possible.'],
  },
  {
    id: 'S07', menu: 'Pilotage > Sessions', titre: 'Bac blanc : spécialités et conflit',
    etapes: ['Ouvrir la session Bac blanc.', 'Répartition dans les salles > Répartition automatique, puis Surveillances : génération > Générer > Appliquer.', 'Ouvrir Contrôle & publication.'],
    attendu: ['96 candidats placés (101-103 : 24, 104 : 20, CDI : 4).', '45 postes couverts sur 45 ; la Philosophie a 4 surveillants en salle polyvalente, présents jusqu\'à la fin du tiers-temps (13h20).', 'Contrôle bloquant « Aucun candidat n\'a deux épreuves simultanées » : 1 candidat de TG2 inscrit à Mathématiques et SES le 08/02 (piège volontaire).', 'Les données du DNB ne sont pas modifiées (revenir au DNB pour vérifier).'],
  },
  {
    id: 'S08', menu: 'Planifier > Oraux : planification auto', titre: 'EAF : oraux',
    etapes: ['Ouvrir la session EAF blanc, faire la répartition et les surveillances de l\'écrit.', 'Oraux : planification auto > Calculer le planning > Appliquer.'],
    attendu: ['71 candidats placés, 0 non placé, 13 créneaux libres.', 'Commission 1 (Mme ABIDI, qui enseigne en 1G1) : aucun élève de 1G1.', 'Aucun passage entre 12h00 et 13h30 ; premier passage à 8h30 (préparation 8h00).'],
  },
  {
    id: 'S09', menu: 'Planifier > Oraux : planification auto', titre: 'EAF : changement de créneau',
    etapes: ['Dans « Changement de créneau », choisir un élève de 1G1, la Commission 1, un créneau.'],
    attendu: ['Refusé : « ABIDI Nadia enseigne dans la classe 1G1 ».', 'Un déplacement vers la Commission 3 sur un créneau libre est accepté.'],
  },
  {
    id: 'S10', menu: 'Préparer > Import de données', titre: 'Import avec erreurs',
    etapes: ['Aide > Jeu de test : télécharger « eleves-avec-erreurs.csv ».', 'Préparer > Import de données > Candidats > choisir le fichier.'],
    attendu: ['Aperçu : 2 nouveaux, 1 doublon (ligne 4), 2 erreurs (ligne 5 : Nom manquant ; ligne 6 : Classe manquant).', 'Le bouton propose d\'importer 2 nouveaux ; rien n\'est supprimé.', 'Avec « enseignants-avec-erreurs.csv » : 1 nouveau, 1 erreur (maximum « x » invalide, date « lundi matin » illisible).', 'Avec « salles-avec-erreurs.csv » : 2 nouvelles salles, 1 erreur (capacité 0).'],
  },
  {
    id: 'S11', menu: 'Suivi > Absences & incidents', titre: 'Absence et suivi',
    etapes: ['Enregistrer une absence pour un candidat sur une épreuve.', 'Exporter le PDF de suivi.'],
    attendu: ['L\'absence apparaît dans la liste et dans le journal (Versions & journal).', 'Le PDF comporte en-tête, pagination et date de génération.'],
  },
  {
    id: 'S12', menu: 'Pilotage > Versions & journal', titre: 'Comparer deux versions',
    etapes: ['Enregistrer une version, déplacer un élève d\'une salle à une autre (Répartition dans les salles, glisser-déposer), comparer la version à l\'état actuel.'],
    attendu: ['La comparaison affiche exactement le changement de salle de l\'élève.'],
  },
  {
    id: 'S13', menu: 'Téléphone / tablette', titre: 'Affichage mobile',
    etapes: ['Ouvrir le site sur un téléphone.'],
    attendu: ['Un bouton menu (☰) ouvre la navigation ; pas de défilement horizontal sur les écrans de pilotage.'],
  },
];
