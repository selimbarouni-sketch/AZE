# EXAMENVH – Guide d'utilisation (lot 1)

## Installer

1. Copiez `ExamenVH-win-Setup.exe` sur le PC (par clé USB de préférence) et double-cliquez dessus.
2. Si Windows affiche « Windows a protégé votre ordinateur » (installeur téléchargé), cliquez sur
   **Informations complémentaires**, puis sur **Exécuter quand même**. Cet écran apparaît parce que l'installeur
   n'est pas signé par un certificat payant ; il ne signale pas de problème.
3. EXAMENVH s'installe sans droits d'administrateur et crée un raccourci sur le Bureau et dans le menu Démarrer.

Au premier démarrage, le dossier `C:\examen` et ses sous-dossiers sont créés automatiquement.

## Établissement

Écran **Établissement** : nom, ville, année scolaire, logo, titre et nom du chef d'établissement, signature numérique
(image), et la case « Apposer la signature sur chaque document ». Cliquez sur **Enregistrer** : la modification est
inscrite au journal.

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

## Journal

Toutes les modifications (avec l'ancienne et la nouvelle valeur), sauvegardes, restaurations et mises à jour. Recherche
par texte et par dates ; **Exporter** crée un fichier CSV dans `C:\examen\Documents`, lisible dans Excel.

## Mises à jour

EXAMENVH vérifie au démarrage si une nouvelle version existe et affiche un bandeau jaune. Écran **Mises à jour** :
**Installer et redémarrer**. Vos données sont sauvegardées avant l'installation. Sans Internet, installez simplement le
nouvel `ExamenVH-win-Setup.exe` par-dessus : les données sont conservées.

## Protéger le PC

Il n'y a pas d'écran de connexion : protégez la session Windows par un mot de passe, et activez BitLocker
(Windows Professionnel ou Éducation) pour protéger les données en cas de vol.
