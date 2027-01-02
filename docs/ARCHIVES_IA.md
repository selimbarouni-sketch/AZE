# Archives centralisées et assistant IA

## Périmètre de cette première livraison technique

Cette branche ajoute les services Firebase côté serveur et l'écran « Archives & IA » dans le menu de l'application Web.

### Archives partagées Web / Windows
- `examensArchiverSession` crée une archive immuable dans `etablissements/{uid}/archives/{archiveId}`.
- Le JSON est découpé en morceaux de 450 000 caractères afin d'éviter la limite Firestore d'un document.
- `examensListerArchives` renvoie les métadonnées des 50 dernières archives par défaut (maximum 100).
- `examensLireArchive` reconstitue une archive complète et refuse une archive incomplète.
- Les archives sont isolées par UID Firebase. Les deux clients doivent être connectés au même compte Firebase pour partager les archives.

### Assistant IA Gemini
- `examensAssistantIA` appelle Gemini 2.5 Flash côté serveur.
- La clé n'est jamais placée dans le bundle Vite ni dans les variables publiques du navigateur.
- Le client doit transmettre un contexte agrégé et anonymisé, sans nom, date de naissance, identifiant ou autre donnée personnelle d'élève.
- L'IA analyse et recommande ; elle ne modifie jamais les affectations ni les données de l'examen.

## Configuration Firebase requise

Dans le terminal du projet :

```bash
firebase functions:secrets:set GEMINI_API_KEY
firebase deploy --only functions
```

Coller la clé API Gemini à l'invite sécurisée. Ne pas la placer dans `.env`, `VITE_*`, GitHub ou le code source.

## Contrat des fonctions

### Archiver
```ts
examensArchiverSession({
  sessionId: string,
  label: string,
  snapshot: string, // JSON sérialisé, maximum 4 Mo
  schemaVersion?: number
})
```

### Lister
```ts
examensListerArchives({ limit?: number })
```

### Lire avant restauration
```ts
examensLireArchive({ archiveId: string })
```

La lecture ne restaure rien automatiquement. Le client doit valider le JSON, afficher un aperçu des différences, enregistrer une sauvegarde de sécurité, demander confirmation à l'utilisateur puis appliquer la restauration.

### Interroger l'IA
```ts
examensAssistantIA({
  question: string,
  context: string // contexte JSON agrégé/anonymisé, maximum 40 Ko
})
```

## État de l'interface Web
- Menu « Archives & IA » ajouté dans la navigation Web.
- Sauvegarde cloud automatique après 2 minutes de stabilité et sauvegarde manuelle.
- Historique des archives, lecture et restauration avec copie de sécurité et confirmation.
- Assistant Gemini alimenté par un contexte agrégé ; aucun nom d'élève ou d'enseignant n'est inclus dans le contexte envoyé.
- Les archives portent la date, l'auteur et l'identifiant de session côté serveur.

## À terminer / activer
- Porter le client d'archives dans l'application Windows afin que les deux clients utilisent les mêmes fonctions Firebase.
- Configurer le secret Gemini et déployer les fonctions Firebase.
- Ajouter tests d'intégration Firebase Emulator et valider les règles d'accès avant production.
- Ajouter une comparaison visuelle des sauvegardes et un export de rapport IA.
