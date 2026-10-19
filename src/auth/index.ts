import type { AuthProvider } from './types';
import { LocalAuth } from './localAuth';

/** Mode serveur (Firebase) si la configuration est fournie, sinon comptes locaux. */
export async function createAuth(): Promise<AuthProvider> {
  const env = import.meta.env;
  if (env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID) {
    const { FirebaseAuth } = await import('./firebaseAuth');
    return FirebaseAuth.create({
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    }, env.VITE_FIREBASE_REGION || 'europe-west1');
  }
  return new LocalAuth();
}
