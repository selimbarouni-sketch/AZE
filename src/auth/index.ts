import type { AuthProvider } from './types';
import { LocalAuth } from './localAuth';
import { cloudConfig } from '../cloud/config';

/** Mode en ligne (Firebase) si une configuration est fournie, sinon comptes locaux. */
export async function createAuth(): Promise<AuthProvider> {
  const config = cloudConfig();
  if (config) {
    const { FirebaseAuth } = await import('./firebaseAuth');
    return FirebaseAuth.create(config, import.meta.env.VITE_FIREBASE_REGION || 'europe-west1');
  }
  return new LocalAuth();
}
