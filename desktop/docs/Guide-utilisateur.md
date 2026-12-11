# EXAMENVH – Guide d'utilisation (lots 1 et 2)

## Installer

1. Copiez `ExamenVH-win-Setup.exe` sur le PC (par clé USB de préférence) et double-cliquez dessus.
2. Si Windows affiche « Windows a protégé votre ordinateur » (installeur téléchargé), cliquez sur
   **Informations complémentaires**, puis sur **Exécuter quand même**. Cet écran apparaît parce que l'installeur
   n'est pas signé par un certificat payant ; il ne signale pas de problème.
3. EXAMENVH s'installe sans droits d'administrateur et crée un raccourci sur le Bureau et dans le menu Démarrer.

Au premier démarrage, le dossier `C:\examen` et ses sous-dossiers sont créés automatiquement.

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
