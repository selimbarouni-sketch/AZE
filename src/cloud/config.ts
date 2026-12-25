/**
 * Configuration publique du projet Firebase (identifiants « web », destinés à être publics :
 * la sécurité repose sur la connexion et les règles Firestore, jamais sur ces valeurs).
 * Ordre : variables VITE_FIREBASE_* du déploiement, puis configuration collée dans l'application
 * (enregistrée sur cet appareil), puis PROJET_EN_LIGNE ci-dessous.
 */
import type { FirebaseOptions } from 'firebase/app';

/** À remplir avec la configuration web du projet Firebase de l'établissement (mise en service). */
export const PROJET_EN_LIGNE: FirebaseOptions | null = {
  // Configuration web publique : les données sont protégées par la connexion et les règles Firestore.
  apiKey: 'AIzaSyAUOhdW-FWMxRvhA3FyCcCxMSRDdGwN6PI',
  authDomain: 'examenvh-djerba.firebaseapp.com',
  projectId: 'examenvh-djerba',
  storageBucket: 'examenvh-djerba.firebasestorage.app',
  messagingSenderId: '380615431205',
  appId: '1:380615431205:web:5baf38a7e0dd31d9a91bcc',
};

const KEY = 'OrgaExamCollege_Cloud_v1';
const FIELDS = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'] as const;

export function envConfig(): FirebaseOptions | null {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env || {};
  if (!env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_PROJECT_ID) return null;
  return {
    apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET, messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID, appId: env.VITE_FIREBASE_APP_ID,
  };
}

export function storedConfig(): FirebaseOptions | null {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

export function cloudConfig(): FirebaseOptions | null {
  return envConfig() || storedConfig() || PROJET_EN_LIGNE;
}

/**
 * Lit la configuration telle que la console Firebase l'affiche
 * (« const firebaseConfig = { apiKey: "…", … }; ») ou en JSON.
 */
export function parseFirebaseConfig(text: string): FirebaseOptions {
  const out: Record<string, string> = {};
  for (const f of FIELDS) {
    const m = text.match(new RegExp(`["']?${f}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[f] = m[1].trim();
  }
  if (!out.apiKey || !out.projectId) throw new Error('Configuration incomplète : apiKey et projectId sont indispensables (copiez le bloc « firebaseConfig » de la console Firebase).');
  if (!/^[A-Za-z0-9_-]{20,}$/.test(out.apiKey)) throw new Error('apiKey invalide.');
  if (!/^[a-z0-9-]{4,40}$/.test(out.projectId)) throw new Error('projectId invalide.');
  if (!out.authDomain) out.authDomain = `${out.projectId}.firebaseapp.com`;
  return out;
}

export function saveCloudConfig(c: FirebaseOptions) { localStorage.setItem(KEY, JSON.stringify(c)); }
export function clearCloudConfig() { localStorage.removeItem(KEY); }
