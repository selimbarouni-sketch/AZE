# Mise en service de la synchronisation en ligne

Objectif : les mêmes données sur **l'application Windows**, le **site** (examenvh.vercel.app) et le **téléphone**.
Chaque appareil garde ses données. Sans Internet, on continue de travailler normalement : tout est envoyé au retour de la connexion.
Si la même donnée a été modifiée sur deux appareils, l'application demande quelle version garder.

Le service utilisé est **Firebase (Google), offre gratuite « Spark »** : aucune carte bancaire n'est demandée.
Il faut une fois pour toutes environ 15 minutes et un compte Google.

---

## 1. Créer le projet Firebase

1. Ouvrir <https://console.firebase.google.com> et se connecter avec le compte Google de l'établissement.
2. Cliquer sur **Créer un projet**. Nom proposé : `examenvh-djerba`.
3. Google Analytics : **désactiver** (inutile), puis **Créer le projet**.

## 2. Déclarer l'application web et copier sa configuration

1. Sur la page d'accueil du projet, cliquer sur l'icône **Web** `</>`.
2. Surnom : `EXAMENVH`. Ne pas cocher « Firebase Hosting ». Cliquer sur **Enregistrer l'application**.
3. La console affiche un bloc de ce type. **Copier ce bloc** : il servira sur chaque appareil (étape 6).

   ```js
   const firebaseConfig = {
     apiKey: "AIza…",
     authDomain: "examenvh-djerba.firebaseapp.com",
     projectId: "examenvh-djerba",
     storageBucket: "…",
     messagingSenderId: "…",
     appId: "…"
   };
   ```

   Ces valeurs sont **publiques** : ce ne sont pas des mots de passe.
   Les données sont protégées par votre compte et par les règles de sécurité (étape 4).

## 3. Créer votre compte (un seul utilisateur)

1. Menu **Build › Authentication**, puis **Commencer**.
2. Onglet **Sign-in method** : activer **E-mail/Mot de passe** (premier interrupteur seulement), puis **Enregistrer**.
3. Onglet **Users** : **Ajouter un utilisateur**. Saisir votre adresse e-mail et un mot de passe d'au moins 10 caractères, avec des lettres et des chiffres.
4. Onglet **Settings › User actions** : **décocher « Enable create (sign-up) »**.
   Ainsi, personne d'autre ne peut se créer un compte.

## 4. Créer la base de données et coller les règles de sécurité

1. Menu **Build › Firestore Database**, puis **Créer une base de données**.
2. Emplacement : `eur3 (Europe)` ou `europe-west1`. Mode : **production**.
3. Onglet **Règles** : remplacer tout le texte par le contenu du fichier `firestore.rules` du projet (ci-dessous), puis **Publier**.

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       function connecte() { return request.auth != null; }
       function profil() { return get(/databases/$(database)/documents/utilisateurs/$(request.auth.uid)).data; }
       function admin() { return connecte() && profil().actif == true && 'admin' in profil().roles; }

       match /etablissements/{uid}/{document=**} {
         allow read, write: if connecte() && request.auth.uid == uid;
       }
       match /utilisateurs/{uid} {
         allow read: if (connecte() && request.auth.uid == uid) || admin();
         allow update: if connecte() && request.auth.uid == uid
           && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['mustChangePassword'])
           && request.resource.data.mustChangePassword == false;
         allow create, delete: if false;
       }
       match /{document=**} {
         allow read, write: if false;
       }
     }
   }
   ```

   Avec ces règles, **chaque compte ne voit que ses propres données** ; tout le reste est fermé.

## 5. Autoriser l'adresse du site

**Authentication › Settings › Authorized domains › Add domain** : ajouter `examenvh.vercel.app`.

## 6. Brancher les appareils

> Commencez par l'appareil qui a les **données les plus complètes**, en général l'application Windows.
> Il envoie tout au serveur ; les autres appareils reçoivent ensuite ces données.

**Application Windows**

1. Menu **Synchronisation en ligne**.
2. Coller le bloc `firebaseConfig`, puis **Enregistrer la configuration**.
3. Saisir l'adresse e-mail et le mot de passe du compte créé à l'étape 3, puis **Se connecter et synchroniser**.
4. L'en-tête affiche « En ligne : Synchronisé ».

Le mot de passe n'est pas enregistré. Seule une clé de connexion est conservée, chiffrée pour votre session Windows.

**Site (ordinateur)**

1. Sur l'écran de connexion, choisir **Utiliser un compte en ligne…**, coller le bloc et cliquer sur **Activer la synchronisation**.
2. Se connecter avec le même compte.

**Téléphone**

1. Ouvrir examenvh.vercel.app. Coller le bloc comme sur le site, puis se connecter.
2. Installer l'application sur l'écran d'accueil :
   - **Android (Chrome)** : menu ⋮ › **Installer l'application**.
   - **iPhone (Safari)** : bouton Partager › **Sur l'écran d'accueil**.
3. Sur le téléphone, l'application s'ouvre sur **Aujourd'hui** : épreuves du jour, salles, candidats, surveillants, absences et incidents.

> Pour ne plus avoir à coller le bloc sur chaque appareil, envoyez-le à Claude.
> Il sera intégré au site et à l'installeur Windows (valeurs publiques, sans risque).
> L'écran de connexion proposera alors directement le compte en ligne.

---

## Fonctionnement au quotidien

- **Indicateur** :
  - sur le site, une pastille en haut de l'écran ;
  - sur Windows, l'en-tête affiche l'un des états suivants : *Synchronisé*, *Synchronisation…*, *Hors ligne · n modification(s) en attente*, *conflit(s) à régler*.
- **Hors ligne** : on travaille normalement. Les modifications partent seules au retour de la connexion.
- **Conflit** : une même partie a été modifiée sur deux appareils avant synchronisation. Une partie, c'est les salles, les enseignants, les paramètres ou une session d'examen.
  - L'application montre l'appareil et l'heure de l'autre version.
  - Vous choisissez **Garder la version de cet appareil** ou **Prendre la version du serveur**.
  - Rien n'est écrasé sans votre choix.
  - Sur Windows, une sauvegarde est faite avant de reprendre la version du serveur.
- **Le journal** des modifications du site est fusionné automatiquement entre appareils. L'application Windows garde son propre journal détaillé.
- **Sur Windows** :
  - la synchronisation a lieu toutes les 30 secondes, quelques secondes après chaque modification, et au retour du réseau ;
  - elle se met en pause pendant une saisie non enregistrée dans une liste ;
  - une sauvegarde est faite avant la première réception de chaque heure.

## Gratuité : quotas de l'offre Spark

| | Quota gratuit par jour | Usage estimé |
|---|---|---|
| Lectures | 50 000 | quelques centaines à quelques milliers les jours de travail |
| Écritures | 20 000 | quelques centaines (une écriture par partie modifiée) |
| Stockage | 1 Gio | quelques Mo pour plusieurs sessions complètes |

Si un quota est atteint, l'application l'indique. On continue hors ligne, et la synchronisation reprend le lendemain.

## Sécurité

- Aucun identifiant privilégié n'est intégré dans l'application Windows ni dans le site.
  Ils contiennent seulement la configuration publique `apiKey` / `projectId`.
- L'accès aux données exige votre connexion. Les règles Firestore limitent chaque compte à son propre espace : un essai automatique vérifie qu'un autre compte est refusé.
- Les échanges sont chiffrés (HTTPS).
- Pour couper la synchronisation d'un appareil :
  - Windows : **Se déconnecter** ;
  - site : **Désactiver sur cet appareil**.

  Les données restent sur l'appareil.
