# Guide d'Installation Hors-Ligne - Gestion Examen BAROUNI

Ce document vous explique comment faire fonctionner cette application directement sur votre ordinateur, sans connexion internet.

## 1. Pré-requis : Installer Node.js
L'application nécessite un environnement appelé **Node.js** pour fonctionner.
1. Allez sur [https://nodejs.org/](https://nodejs.org/)
2. Téléchargez la version **LTS** (recommandée pour la plupart des utilisateurs).
3. Lancez l'installeur et suivez les instructions (cliquez sur "Suivant" partout).

## 2. Préparer les fichiers
1. Dans l'interface web (AI Studio), allez dans le menu **Settings** (en haut à droite) et choisissez **Export as ZIP**.
2. Une fois le fichier téléchargé, faites un clic droit dessus et choisissez **Extraire tout**.

## 3. Installation des dépendances
1. Ouvrez le dossier que vous venez d'extraire.
2. Dans la barre d'adresse de l'explorateur de fichiers (en haut), tapez `cmd` et appuyez sur Entrée. Une fenêtre noire (le terminal) s'ouvre.
3. Tapez la commande suivante et appuyez sur Entrée :
   ```bash
   npm install
   ```
   *Attendez la fin du processus (cela peut prendre 1 à 2 minutes).*

## 4. Lancer l'application
1. Toujours dans la même fenêtre noire, tapez :
   ```bash
   npm run dev
   ```
2. Le terminal vous affichera une adresse, généralement : `http://localhost:3000`
3. Ouvrez votre navigateur (Chrome, Edge ou Firefox) et allez à cette adresse.

## 5. Transférer vos données
Comme l'application est locale, elle utilise la mémoire de votre navigateur.
1. Sur la version web : allez dans **Configuration** -> **Exporter ma base de données (.json)**.
2. Sur votre version locale : allez dans **Configuration** -> **Restaurer une sauvegarde (.json)** et sélectionnez le fichier téléchargé.

---
**Note :** Pour fermer l'application, fermez simplement la fenêtre noire ou appuyez sur `Ctrl+C` dans le terminal.
