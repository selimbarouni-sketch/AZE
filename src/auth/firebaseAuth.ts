/**
 * Comptes Firebase (même fonctionnement que l'application cantine) : Firebase Auth pour la
 * connexion, profil et rôle dans Firestore `utilisateurs/{uid}`. Création et modification des
 * comptes par des fonctions serveur réservées aux administrateurs (functions/src/index.ts),
 * contrôlées aussi par les règles Firestore (firestore.rules).
 */
import type { FirebaseApp, FirebaseOptions } from 'firebase/app';
import type { UserRole } from '../types';
import { AppUser, AuthError, AuthProvider, NewUser, checkPassword } from './types';

const ROLES: UserRole[] = ['admin', 'direction', 'secretariat', 'consultation'];

/** Rôle principal à partir de la liste stockée (compatible avec les profils de la cantine). */
function pickRole(roles: unknown): UserRole | null {
  const list = Array.isArray(roles) ? roles : [];
  return ROLES.find(r => list.includes(r)) || null;
}

function message(e: unknown): string {
  const code = String((e as { code?: string })?.code || '');
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(code)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (code.includes('too-many-requests')) return 'Trop d\'essais : réessayez dans quelques minutes.';
  if (code.includes('user-disabled')) return 'Ce compte est désactivé. Contactez un administrateur.';
  if (code.includes('requires-recent-login')) return 'Par sécurité, déconnectez-vous puis reconnectez-vous avant de changer de mot de passe.';
  if (code.includes('permission-denied')) return 'Accès refusé : réservé aux administrateurs.';
  if (code.includes('already-exists') || code.includes('email-already')) return 'Un compte existe déjà avec cette adresse.';
  if (code.includes('unavailable') || code.includes('network')) return 'Connexion au serveur impossible. Vérifiez le réseau.';
  return e instanceof Error ? e.message : String(e);
}

export class FirebaseAuth implements AuthProvider {
  readonly mode = 'firebase' as const;
  private constructor(private app: FirebaseApp, private region: string,
    private sdk: { auth: typeof import('firebase/auth'); fs: typeof import('firebase/firestore'); fn: typeof import('firebase/functions') }) {}

  static async create(config: FirebaseOptions, region = 'europe-west1') {
    const [{ initializeApp }, auth, fs, fn] = await Promise.all([
      import('firebase/app'), import('firebase/auth'), import('firebase/firestore'), import('firebase/functions'),
    ]);
    const app = initializeApp(config, 'gestion-examens');
    // Essais automatisés uniquement : émulateurs Firebase locaux (jamais défini en production)
    const emu = import.meta.env.VITE_FIREBASE_EMULATOR;
    if (emu) {
      auth.connectAuthEmulator(auth.getAuth(app), `http://${emu}:9099`, { disableWarnings: true });
      fs.connectFirestoreEmulator(fs.getFirestore(app), emu, 8080);
    }
    return new FirebaseAuth(app, region, { auth, fs, fn });
  }

  private get auth() { return this.sdk.auth.getAuth(this.app); }
  /** Accès Firestore pour la synchronisation des données. */
  firestore() { return { fs: this.sdk.fs, db: this.db }; }
  private get db() { return this.sdk.fs.getFirestore(this.app); }
  async callFunction<T = unknown>(name: string, data: unknown): Promise<T> {
    try {
      const result = await this.sdk.fn.httpsCallable(this.sdk.fn.getFunctions(this.app, this.region), name)(data);
      return result.data as T;
    } catch (e) { throw new AuthError(message(e)); }
  }

  private call<T>(name: string, data: T) { return this.callFunction(name, data); }

  async needsSetup() { return false; }
  async setupFirstAdmin() { throw new AuthError('En mode serveur, le premier administrateur se crée dans la console Firebase (voir MIGRATION.md).'); }
  async hasRecoveryCode() { return false; }
  async renewRecoveryCode(): Promise<string> { throw new AuthError('Sans objet en mode serveur.'); }
  async resetLocalAccounts() { throw new AuthError('Sans objet en mode serveur.'); }
  async recoverPassword(email: string) {
    try { await this.sdk.auth.sendPasswordResetEmail(this.auth, email.trim()); }
    catch (e) { const m = message(e); if (!/incorrect/.test(m)) throw new AuthError(m); }
    // Même réponse que le compte existe ou non (ne révèle pas les adresses)
    return `Si un compte existe pour ${email.trim()}, un lien de réinitialisation vient d'être envoyé.`;
  }

  onSession(cb: (u: AppUser | null) => void) {
    return this.sdk.auth.onAuthStateChanged(this.auth, async fu => {
      if (!fu) return cb(null);
      try {
        const snap = await this.sdk.fs.getDoc(this.sdk.fs.doc(this.db, 'utilisateurs', fu.uid));
        // Utilisation à une seule personne (sans fonctions serveur) : pas de profil = propriétaire
        // du compte, administrateur de son propre espace (les règles limitent chaque compte à ses données).
        if (!snap.exists()) {
          cb({ uid: fu.uid, email: fu.email || '', nom: fu.email || '', role: 'admin', actif: true });
          return;
        }
        const d = snap.data();
        const role = pickRole(d?.roles);
        if (!d?.actif || !role) {
          await this.sdk.auth.signOut(this.auth);
          cb(null);
          return;
        }
        cb({ uid: fu.uid, email: fu.email || '', nom: d.nom || fu.email || '', role, actif: true, mustChangePassword: !!d.mustChangePassword });
      } catch {
        cb(null);
      }
    });
  }

  async login(email: string, password: string) {
    try { await this.sdk.auth.signInWithEmailAndPassword(this.auth, email.trim(), password); }
    catch (e) { throw new AuthError(message(e)); }
  }
  async logout() { await this.sdk.auth.signOut(this.auth); }

  async changeOwnPassword(current: string, next: string) {
    const u = this.auth.currentUser;
    if (!u?.email) throw new AuthError('Non connecté.');
    const e = checkPassword(next) || (next === current ? 'Le nouveau mot de passe doit être différent.' : null);
    if (e) throw new AuthError(e);
    try {
      await this.sdk.auth.reauthenticateWithCredential(u, this.sdk.auth.EmailAuthProvider.credential(u.email, current));
      await this.sdk.auth.updatePassword(u, next);
      // Seul champ que la personne peut modifier elle-même (règles Firestore)
      const ref = this.sdk.fs.doc(this.db, 'utilisateurs', u.uid);
      if ((await this.sdk.fs.getDoc(ref)).exists()) await this.sdk.fs.updateDoc(ref, { mustChangePassword: false });
    } catch (err) { throw new AuthError(message(err)); }
  }

  async listUsers() {
    try {
      const snap = await this.sdk.fs.getDocs(this.sdk.fs.collection(this.db, 'utilisateurs'));
      return snap.docs.map(d => {
        const x = d.data();
        return { uid: d.id, email: x.email || '', nom: x.nom || '', role: pickRole(x.roles) || 'consultation', actif: !!x.actif, mustChangePassword: !!x.mustChangePassword } as AppUser;
      }).filter(u => u.email);
    } catch (e) { throw new AuthError(message(e)); }
  }

  async createUser(u: NewUser) {
    const e = checkPassword(u.password);
    if (e) throw new AuthError(e);
    await this.call('examensCreerUtilisateur', { email: u.email.trim(), nom: u.nom.trim(), role: u.role, motDePasse: u.password });
  }

  async updateUser(uid: string, patch: Partial<Pick<AppUser, 'nom' | 'role' | 'actif'>>) {
    await this.call('examensModifierUtilisateur', { uid, ...patch });
  }

  async resetPassword(uid: string) {
    const list = await this.listUsers();
    const u = list.find(x => x.uid === uid);
    if (!u) throw new AuthError('Compte introuvable.');
    try { await this.sdk.auth.sendPasswordResetEmail(this.auth, u.email); }
    catch (e) { throw new AuthError(message(e)); }
    return `Un lien de réinitialisation a été envoyé à ${u.email}.`;
  }
}
