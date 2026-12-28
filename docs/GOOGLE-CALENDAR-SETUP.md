# Synchronisation Google Agenda — EXAMCONTROL

## Configuration Google Cloud

1. Ouvrir Google Cloud Console et sélectionner/créer le projet de l'établissement.
2. Activer **Google Calendar API**.
3. Configurer l'écran de consentement OAuth (application externe ou interne selon le domaine Google Workspace).
4. Créer un identifiant OAuth **Client ID — Application Web**.
5. Ajouter les origines JavaScript autorisées :
   - `https://examenvh.vercel.app`
   - `http://localhost:3000` pour les essais locaux.
6. Copier le Client ID dans la page **Agenda des examens** d'EXAMCONTROL.

Le flux utilisé est Google Identity Services (OAuth 2.0 côté navigateur). Aucun secret client ni jeton de rafraîchissement n'est stocké dans le dépôt. Google demande une autorisation de l'utilisateur à chaque nouvelle session de connexion.

## Événements synchronisés

- Un événement par épreuve et par salle, avec l'effectif et les surveillants dans la description.
- Un événement séparé pour chaque dictée par salle.
- Fuseau horaire des événements : `Africa/Tunis`.
- Rappel Google Agenda : 10 minutes avant une épreuve, 5 minutes avant une dictée.
- Identifiant Google stable dérivé de l'identifiant d'épreuve et de la salle : une nouvelle synchronisation met à jour l'événement au lieu d'en créer un doublon.
- Les événements obsolètes portant les propriétés privées `app=EXAMCONTROL` et `sessionKey=<session>` sont supprimés uniquement pour la session synchronisée. Les événements d'autres sessions et les événements personnels ne sont pas touchés. Les événements personnels non gérés par EXAMCONTROL ne sont pas touchés.

## Limites des alertes locales

Les signaux sonores de la page Agenda fonctionnent tant que la page EXAMCONTROL reste ouverte et active. Les navigateurs mobiles peuvent suspendre les minuteries en arrière-plan. Pour une notification garantie lorsque l'application est fermée, il faudra déployer un service push (Firebase Cloud Messaging), configurer les clés VAPID et enregistrer les appareils. Cette fonctionnalité n'est pas activée par ce premier lot.

## Sécurité et autorisations

L'accès Google est demandé explicitement par l'utilisateur. L'application utilise le scope `https://www.googleapis.com/auth/calendar.events`. Le jeton OAuth est conservé uniquement en mémoire pendant la synchronisation et n'est pas écrit dans Firestore, le localStorage ou le dépôt.
