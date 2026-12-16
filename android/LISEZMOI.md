# Application Android EXAMENVH

L'application ouvre le site https://examenvh.vercel.app en plein écran dans Chrome (Trusted Web Activity).
Toutes les fonctions du site y sont disponibles (exports, impression, hors ligne, synchronisation en ligne),
et l'application suit automatiquement chaque mise à jour du site : il n'est pas nécessaire de la réinstaller.

- Android 7 ou plus, avec Google Chrome installé (sinon le site s'ouvre dans un onglet du navigateur).
- Identifiant : `tn.lfivh.examenvh`.
- Le plein écran (sans barre d'adresse) suppose que le site publie `/.well-known/assetlinks.json`
  avec l'empreinte SHA-256 de la clé de signature (fichier `public/.well-known/assetlinks.json`).

## Compilation et signature

1. GitHub compile l'APK non signé à chaque modification de `android/` (workflow « Application Android ») et le dépose
   dans la version GitHub `android-non-signe`.
2. L'APK est signé (schéma v2) avec la clé de l'établissement `examenvh.jks` (alias `examenvh`).
   La clé et son mot de passe ne sont **jamais** dans le dépôt : ils sont conservés par l'établissement.
   Une mise à jour de l'application doit être signée avec la **même clé**, sinon Android refuse de l'installer.
   Signature avec les outils Android : `apksigner sign --ks examenvh.jks --ks-key-alias examenvh app-release-unsigned.apk`.
3. Si la clé est fournie au workflow (secrets `ANDROID_KEYSTORE_B64` et `ANDROID_KEYSTORE_PASSWORD`, à décoder vers
   `ANDROID_KEYSTORE_FILE`), Gradle signe directement l'APK.
