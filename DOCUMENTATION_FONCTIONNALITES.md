# Guide des Fonctionnalités - Gestionnaire d'Examens

Cette application est une solution complète de pilotage pour l'organisation des examens (DNB, BAC, EAF). Elle automatise la distribution des candidats, la planification des surveillances et la génération de l'ensemble de la liasse documentaire.

## 1. Configuration & Initialisation
*   **Identité de l'Établissement :** Paramétrage du nom, de la ville, de l'année scolaire et du logo.
*   **Direction :** Gestion du nom du chef d'établissement et insertion de la signature numérisée pour l'authentification des documents.
*   **Paramètres Sessions :** Définition des horaires types (Standard et Tiers-Temps) et du nombre de surveillants requis par salle.

## 2. Gestion des Données (Paramétrages)
*   **Élèves :** 
    *   Import/Export via CSV.
    *   Gestion du Tiers-Temps (TT).
    *   Attribution des spécialités pour les élèves de Terminale (Spé Jour 1 / Spé Jour 2).
*   **Enseignants :**
    *   Gestion de la civilité, des matières et des statuts.
    *   Calendrier de disponibilité personnalisé pour les jours d'examen.
*   **Salles :**
    *   Définition de la capacité d'accueil.
    *   Spécification des salles réservées au Tiers-Temps.
    *   Calcul automatique du besoin en surveillance.
*   **Épreuves :**
    *   Programmation par date et catégorie (DNB, BAC, EAF).
    *   Ciblage par spécialité (pour le BAC).
    *   Option "Salle Forcée" (ex: regroupement de tous les élèves pour la Philosophie).

## 3. Algorithmes d'Automatisation
*   **Distribution des Candidats :** Répartition intelligente respectant les catégories d'examen, les spécialités, et l'isolation des candidats Tiers-Temps dans des salles adaptées.
*   **Planning de Surveillance :**
    *   Attribution automatique des surveillants selon leurs disponibilités.
    *   Gestion des "Professeurs Volants" (couloirs) sélectionnés aléatoirement parmi les enseignants disponibles.
    *   Équilibrage de la charge de surveillance (limitation du nombre de créneaux par enseignant).

## 4. Génération de Documents (PDF Haute Qualité)
Chaque document généré inclut automatiquement le logo centré de l'établissement et la signature du chef d'établissement.

### Pour les Élèves
*   **Convocations Individuelles :** Affiche uniquement les matières que l'élève passe réellement, avec horaires précis et salle affectée.

### Pour les Enseignants
*   **Convocations de Surveillance :** Planning nominatif complet des heures de surveillance, avec rappel de la présence obligatoire sur la session.

### Pour le Secrétariat & Examens
*   **Récapitulatif Journalier des Surveillances :** Liste de tous les surveillants en poste par créneau et liste des professeurs de réserve.
*   **Occupation des Salles :** Vue globale du remplissage des salles par jour.
*   **Plans de Salle :** Grille visuelle de placement des candidats pour chaque salle et chaque épreuve.
*   **Affiches de Porte :** Listes d'émargement et listes alphabétiques à afficher devant les salles.
*   **Pochettes Matières (Format A3) :** Document double face incluant le Procès-Verbal (PV) de salle et l'étiquette de couverture pour les enveloppes de copies.
*   **Pochettes d'Organisation (Format A3) :** Vue d'ensemble de la session (statistiques, effectifs, consignes générales).

## 5. Fonctionnalités Techniques
*   **Persistance Locale :** Sauvegarde automatique des données dans le navigateur.
*   **Gestion des Erreurs :** Vérification de la cohérence des données avant la génération (ex: validation des capacités de salles).
*   **Export des Résultats :** Recap des lots de copies pour les correcteurs.

## 6. Évolutions de novembre 2026
*   **Sessions :** suppression définitive d'une session et de toutes ses données (double confirmation).
*   **Jeu de test retiré :** plus aucune donnée de démonstration ; les données fictives d'un ancien jeu de test sont retirées à la mise à jour.
*   **Import par niveau :** 3e, Première, Terminale séparément (Nom, Prénom, Né(e) le, Classe, PAP, spécialités pour la Terminale). Professeurs : Civilité, Nom, Prénom, Discipline, Indisponibilités (datées ou récurrentes).
*   **Salles :** création manuelle uniquement (formulaire avec validation, niveaux, type, création en série).
*   **Épreuves par examen :** modèles Terminale (Spécialité 1 et 2, Philosophie le samedi), EAF (Français le matin, Mathématiques l'après-midi), DNB (Français parties 1 et 2 avec la dictée, Mathématiques, HG-EMC, Sciences).
*   **Répartition :** PAP regroupés dans le moins de salles possible ; Terminales regroupées par spécialités.
*   **Surveillance :** règle « jamais sa propre discipline » obligatoire (spécialités comprises), optimisation gloutonne + amélioration locale (déplacements et échanges) de l'équilibre des heures, récapitulatif par professeur.
*   **Oraux :** oral de stage (liste importée, emplois du temps PDF Pronote, 2 jurés), oral de français (professeurs de français, accueil / préparation / passage, pauses, impression au format du planning EAF), oral du DNB (groupes de 4, langue de présentation, export Élève / Jour / Créneau / Salle / Jury1 / Jury2).
*   **Contrôle avant publication :** contrôles déterministes étendus (discipline, spécialités, oraux, examinateurs, salles d'oral, oral pendant un écrit) et bandeau de contrôle sur les écrans de convocations.
*   **Logo :** proportions conservées dans tous les documents imprimés.

---
*Ce document résume l'état actuel de l'application au 28 novembre 2026.*
