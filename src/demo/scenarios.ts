/**
 * Guide de recette du jeu de test. Les résultats attendus sont vérifiés
 * automatiquement par tests/demo.test.ts : si le moteur change, le test échoue.
 */
export interface Scenario { id: string; menu: string; titre: string; etapes: string[]; attendu: string[] }

export const SCENARIOS: Scenario[] = [
  {
    id: 'S01', menu: 'Aide > Jeu de test', titre: 'Charger le jeu de test',
    etapes: ['Cliquer « Charger le jeu de test » et confirmer (vos données actuelles sont d\'abord téléchargées en sauvegarde).'],
    attendu: [
      'Sessions : « Examens blancs – janvier 2027 » (DNB + bac + EAF, 263 candidats, 12 épreuves) et « Rattrapage DNB – janvier 2027 » (3 candidats).',
      'Tableau de bord > calendrier : le lundi 11 janvier au matin, DNB Français, trois spécialités du bac et l\'écrit des EAF ont lieu en même temps.',
    ],
  },
  {
    id: 'S02', menu: 'Planifier > Répartition dans les salles', titre: 'Salles choisies par niveau',
    etapes: ['Lire l\'encadré « Salles par niveau ».'],
    attendu: [
      '3e : 96 candidats, 7 à aménagements → salle séparée ; salles 101 à 104, 106 et CDI (aménagée).',
      '1re : 71 candidats, 2 à aménagements → avec leur classe ; salles 201 à 203.',
      'Terminale : 96 candidats, 5 à aménagements → salle séparée ; salles 301 à 305 (305 aménagée).',
      'Chaque salle prévoit 2 surveillants ; la salle polyvalente (philosophie) en prévoit 4.',
    ],
  },
  {
    id: 'S03', menu: 'Planifier > Répartition dans les salles', titre: 'Premier essai : conflit avec l\'autre session',
    etapes: ['Cliquer « Répartition automatique » et lire le résumé (ne pas appliquer, ou appliquer : on recommencera).'],
    attendu: [
      '249 candidats placés, 14 non placés, tous en Terminale.',
      'Motif affiché : salle 301 occupée au même moment par la session « Rattrapage DNB » (3e). Jamais deux niveaux dans une même salle.',
    ],
  },
  {
    id: 'S04', menu: 'Pilotage > Sessions', titre: 'Corriger l\'autre session, puis répartir',
    etapes: [
      'Ouvrir « Rattrapage DNB », puis Contrôle & publication : noter le problème.',
      'Répartition dans les salles > Répartition automatique > accepter.',
      'Revenir à « Examens blancs » (Sessions > Ouvrir), puis Répartition automatique > accepter.',
    ],
    attendu: [
      'Rattrapage : « 3 élèves en salle 301, non choisie pour le niveau 3e » ; après répartition, les 3 candidats sont en salle 104 (même niveau, même épreuve, places libres).',
      'Examens blancs : 263 candidats placés, 0 non placé.',
      'CDI : les 7 élèves de 3e à aménagements ; salle 305 : les 5 de Terminale ; les 2 élèves de 1re restent avec leur classe.',
      'Aucune salle ne mélange deux niveaux ; aucune liste ne dépasse la capacité de la salle.',
    ],
  },
  {
    id: 'S05', menu: 'Planifier > Surveillances : génération', titre: 'Deux surveillants par salle, charge équilibrée',
    etapes: ['Cliquer « Générer les surveillances », vérifier, puis « Appliquer ».'],
    attendu: [
      '75 postes sur 75 pourvus, 0 poste impossible.',
      'Chaque salle a 2 surveillants ; la philosophie en a 4 en salle polyvalente, présents jusqu\'à la fin du tiers-temps.',
      'Salle 301 le lundi (spécialités Mathématiques, SES et HGGSP en même temps) : une seule équipe de 2 surveillants.',
      'Charge par enseignant entre 4 h et 7 h (volants compris).',
      'M. LEROY (formation lundi matin) n\'a rien le lundi matin ; M. BENSALEM (accompagnateur d\'un élève de 3A) ne surveille que la philosophie ; Mme HADDAD (CPE, exclue) n\'a aucune surveillance ; Mme GARNIER ne dépasse pas 3 missions.',
      'Aucun professeur de lettres ne surveille le français ; aucun professeur de mathématiques ne surveille les mathématiques.',
    ],
  },
  {
    id: 'S06', menu: 'Planifier > Surveillances : grille par salle', titre: 'Verrouiller puis rééquilibrer',
    etapes: ['Fermer le cadenas d\'une affectation.', 'Surveillances : génération > « Rééquilibrer les surveillances » > Appliquer.', 'Essayer de changer l\'enseignant verrouillé.'],
    attendu: ['L\'affectation verrouillée est conservée.', 'Le changement manuel est refusé tant que le cadenas est fermé.'],
  },
  {
    id: 'S07', menu: 'Planifier > Oraux : planification auto', titre: 'Oraux des EAF',
    etapes: ['Cliquer « Calculer le planning » puis « Appliquer ».', 'Changement de créneau : un élève de 1G1 vers la Commission 1.'],
    attendu: [
      '71 candidats placés, 0 non placé, 13 créneaux libres ; aucun passage entre 12 h et 13 h 30 ; premier passage à 8 h 30.',
      'Commission 1 (Mme ABIDI, professeure de 1G1) : aucun élève de 1G1 ; le déplacement est refusé avec ce motif.',
    ],
  },
  {
    id: 'S08', menu: 'Pilotage > Contrôle & publication', titre: 'Contrôle : candidat inscrit à deux épreuves simultanées',
    etapes: ['Lire les problèmes bloquants.', 'Préparer > Élèves : BOUAZIZ Nathan (TG3), spécialité 2 « SES » → « PC ».', 'Revenir au contrôle.'],
    attendu: [
      'Bloquant : « BOUAZIZ Nathan : Bac – Spécialité Mathématiques et Bac – Spécialité SES le 2027-01-11 se chevauchent » (erreur de saisie volontaire).',
      'Après correction : il ne reste que « documents non générés ».',
    ],
  },
  {
    id: 'S09', menu: 'Documents', titre: 'Convocations et procès-verbaux',
    etapes: [
      'Convocations élèves > Générer PDF.',
      'Convocations surveillants & jurys > Convocations Surveillance.',
      'Documents du secrétariat > « PV de présence et émargement ».',
    ],
    attendu: [
      'Chaque page porte l\'en-tête de l\'établissement (nom, année scolaire, session) et un pied de page paginé.',
      'Convocation élève : salle et horaires réels (tiers-temps compris), consignes, signature de la direction.',
      'Convocation surveillant : toutes ses missions (salle, volant, jury), total des heures, consignes.',
      'PV : une page par salle et par épreuve, seulement les candidats de l\'épreuve, cases « Absent » et signatures des candidats ; les 2 surveillants nommés avec heures et signatures ; cadre « Visa de la direction ». Salle 104 : mention de la salle partagée avec le rattrapage.',
    ],
  },
  {
    id: 'S10', menu: 'Pilotage > Contrôle & publication', titre: 'Valider, publier, modifier, republier',
    etapes: ['Valider la session, puis Publier.', 'Établissement & épreuves : DNB – Mathématiques 14:00 → 14:30.', 'Tableau de bord, puis Contrôle & publication.'],
    attendu: [
      'Publication possible une fois les documents générés ; statut « Publié ».',
      'Après le changement : bandeau rouge sur le tableau de bord et liste nominative des convocations à refaire ; « Republier » après régénération.',
    ],
  },
  {
    id: 'S11', menu: 'Préparer > Import de données', titre: 'Import avec erreurs',
    etapes: ['Aide > Jeu de test : télécharger « eleves-avec-erreurs.csv ».', 'Import de données > Candidats > choisir le fichier.'],
    attendu: [
      'Aperçu : 2 nouveaux, 1 doublon (ligne 4), 2 erreurs (ligne 5 : Nom manquant ; ligne 6 : Classe manquant). Rien n\'est supprimé.',
      '« enseignants-avec-erreurs.csv » : 1 nouveau, 1 erreur ; « salles-avec-erreurs.csv » : 2 nouvelles salles, 1 erreur (capacité 0).',
    ],
  },
  {
    id: 'S12', menu: 'Bas de page', titre: 'Installation sur le poste et travail hors ligne',
    etapes: [
      'Avec Chrome ou Edge, cliquer « Installer l\'application sur ce poste » (ou l\'icône d\'installation de la barre d\'adresse).',
      'Couper le wifi, ouvrir l\'application installée, travailler, fermer, rouvrir.',
    ],
    attendu: ['L\'application s\'ouvre dans sa propre fenêtre et fonctionne sans internet ; un bandeau indique « Hors ligne » ; les modifications sont conservées.'],
  },
  {
    id: 'S13', menu: 'Suivi > Absences & incidents · Pilotage > Versions & journal', titre: 'Suivi et traçabilité',
    etapes: ['Enregistrer une absence.', 'Enregistrer une version, déplacer un élève, comparer.'],
    attendu: ['L\'absence apparaît dans la liste, le PDF et le journal.', 'La comparaison affiche exactement le déplacement.'],
  },
  {
    id: 'S14', menu: 'Téléphone / tablette', titre: 'Affichage mobile',
    etapes: ['Ouvrir le site sur un téléphone.'],
    attendu: ['Bouton menu (☰), pas de défilement horizontal sur les écrans de pilotage.'],
  },
];
