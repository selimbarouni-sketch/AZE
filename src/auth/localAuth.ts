/**
 * Comptes locaux (sans serveur) : mots de passe dérivés par PBKDF2-SHA-256 (jamais
 * stockés en clair), verrouillage après 5 échecs, session persistante jusqu'à la déconnexion volontaire.
 * Protège l'accès à l'application sur un poste partagé ; ne remplace pas un serveur
 * (une personne ayant accès aux outils du navigateur peut lire les données locales).
 */
import { AppUser, AuthError, AuthProvider, NewUser, checkEmail, checkPassword, generateRecoveryCode, normCode, normEmail } from './types';

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

interface StoredAccount extends AppUser { salt: string; hash: string; iterations: number; failed?: number; lockedUntil?: number }

const ACCOUNTS_KEY = 'GestionExamens_comptes_v1';
const SESSION_KEY = 'GestionExamens_session_v1';
const RECOVERY_KEY = 'GestionExamens_secours_v1';
const MAX_FAILED = 5;
const LOCK_MS = 5 * 60 * 1000;

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return b64(bits);
}

/** Comparaison à temps constant de deux empreintes. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const publicUser = ({ salt: _s, hash: _h, iterations: _i, failed: _f, lockedUntil: _l, ...u }: StoredAccount): AppUser => u;

export class LocalAuth implements AuthProvider {
  readonly mode = 'local' as const;
  private listeners = new Set<(u: AppUser | null) => void>();

  constructor(
    private store: KeyValueStore = localStorage,
    private session: KeyValueStore = sessionStorage,
    private iterations = 210_000,
    private now: () => number = () => Date.now(),
  ) {}

  private read(): StoredAccount[] {
    try { return JSON.parse(this.store.getItem(ACCOUNTS_KEY) || '[]'); } catch { return []; }
  }
  private write(list: StoredAccount[]) { this.store.setItem(ACCOUNTS_KEY, JSON.stringify(list)); }
  private current(): AppUser | null {
    const uid = this.session.getItem(SESSION_KEY);
    const a = uid ? this.read().find(x => x.uid === uid) : undefined;
    return a && a.actif ? publicUser(a) : null;
  }
  private emit() { const u = this.current(); this.listeners.forEach(l => l(u)); }
  private requireAdmin() {
    const u = this.current();
    if (!u || u.role !== 'admin') throw new AuthError('Réservé aux administrateurs.');
    return u;
  }
  private async hashNew(password: string) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { salt: b64(salt), hash: await derive(password, salt, this.iterations), iterations: this.iterations };
  }

  async needsSetup() { return this.read().length === 0; }

  async setupFirstAdmin(u: Omit<NewUser, 'role'>) {
    if (this.read().length) throw new AuthError('Des comptes existent déjà.');
    await this.insert({ ...u, role: 'admin' }, false);
    const code = await this.storeRecoveryCode();
    const a = this.read()[0];
    this.session.setItem(SESSION_KEY, a.uid);
    this.emit();
    return code;
  }

  // --- Code de secours (mot de passe oublié sans serveur) ---
  private readRecovery(): { salt: string; hash: string; iterations: number; failed?: number; lockedUntil?: number } | null {
    try { return JSON.parse(this.store.getItem(RECOVERY_KEY) || 'null'); } catch { return null; }
  }
  private async storeRecoveryCode() {
    const code = generateRecoveryCode();
    this.store.setItem(RECOVERY_KEY, JSON.stringify(await this.hashNew(normCode(code))));
    return code;
  }
  async hasRecoveryCode() { return !!this.readRecovery(); }

  async renewRecoveryCode() { this.requireAdmin(); return this.storeRecoveryCode(); }

  async recoverPassword(email: string, code?: string, newPassword?: string) {
    const rec = this.readRecovery();
    if (!rec) throw new AuthError('Aucun code de secours n\'est enregistré sur ce poste.');
    if (rec.lockedUntil && rec.lockedUntil > this.now()) throw new AuthError('Trop d\'essais : réessayez dans 5 minutes.');
    const ok = same(await derive(normCode(code || ''), unb64(rec.salt), rec.iterations), rec.hash);
    if (!ok) {
      rec.failed = (rec.failed || 0) + 1;
      if (rec.failed >= MAX_FAILED) { rec.lockedUntil = this.now() + LOCK_MS; rec.failed = 0; }
      this.store.setItem(RECOVERY_KEY, JSON.stringify(rec));
      throw new AuthError('Code de secours incorrect.');
    }
    rec.failed = 0; rec.lockedUntil = undefined;
    this.store.setItem(RECOVERY_KEY, JSON.stringify(rec));
    const e = checkPassword(newPassword || '');
    if (e) throw new AuthError(e);
    const list = this.read();
    const a = list.find(x => x.email === normEmail(email));
    if (!a) throw new AuthError('Aucun compte avec cette adresse sur ce poste.');
    Object.assign(a, await this.hashNew(newPassword!), { mustChangePassword: false, failed: 0, lockedUntil: undefined, actif: true });
    this.write(list);
    return 'Mot de passe modifié. Vous pouvez vous connecter.';
  }

  async resetLocalAccounts() {
    if (this.readRecovery()) throw new AuthError('Ce poste a un code de secours : utilisez-le pour changer le mot de passe.');
    this.store.removeItem(ACCOUNTS_KEY);
    this.session.removeItem(SESSION_KEY);
    this.emit();
  }

  private async insert(u: NewUser, mustChange: boolean) {
    const e = checkEmail(u.email) || checkPassword(u.password) || (!u.nom.trim() ? 'Indiquez le nom.' : null);
    if (e) throw new AuthError(e);
    const list = this.read();
    if (list.some(x => x.email === normEmail(u.email))) throw new AuthError('Un compte existe déjà avec cette adresse.');
    const uid = `u_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    list.push({ uid, email: normEmail(u.email), nom: u.nom.trim(), role: u.role, actif: true, mustChangePassword: mustChange, createdAt: new Date(this.now()).toISOString(), ...(await this.hashNew(u.password)) });
    this.write(list);
  }

  onSession(cb: (u: AppUser | null) => void) {
    this.listeners.add(cb);
    cb(this.current());
    return () => { this.listeners.delete(cb); };
  }

  async login(email: string, password: string) {
    const list = this.read();
    const a = list.find(x => x.email === normEmail(email));
    const fail = 'Adresse e-mail ou mot de passe incorrect.';
    if (!a) throw new AuthError(fail);
    if (a.lockedUntil && a.lockedUntil > this.now()) throw new AuthError('Trop d\'essais : compte bloqué 5 minutes.');
    const ok = same(await derive(password, unb64(a.salt), a.iterations), a.hash);
    if (!ok) {
      a.failed = (a.failed || 0) + 1;
      if (a.failed >= MAX_FAILED) { a.lockedUntil = this.now() + LOCK_MS; a.failed = 0; }
      this.write(list);
      throw new AuthError(fail);
    }
    if (!a.actif) throw new AuthError('Ce compte est désactivé. Contactez un administrateur.');
    a.failed = 0; a.lockedUntil = undefined;
    this.write(list);
    this.session.setItem(SESSION_KEY, a.uid);
    this.emit();
  }

  async logout() { this.session.removeItem(SESSION_KEY); this.emit(); }

  async changeOwnPassword(currentPw: string, next: string) {
    const u = this.current();
    if (!u) throw new AuthError('Non connecté.');
    const list = this.read();
    const a = list.find(x => x.uid === u.uid)!;
    if (!same(await derive(currentPw, unb64(a.salt), a.iterations), a.hash)) throw new AuthError('Mot de passe actuel incorrect.');
    const e = checkPassword(next) || (next === currentPw ? 'Le nouveau mot de passe doit être différent.' : null);
    if (e) throw new AuthError(e);
    Object.assign(a, await this.hashNew(next), { mustChangePassword: false });
    this.write(list);
    this.emit();
  }

  async listUsers() { this.requireAdmin(); return this.read().map(publicUser); }

  async createUser(u: NewUser) { this.requireAdmin(); await this.insert(u, true); }

  async updateUser(uid: string, patch: Partial<Pick<AppUser, 'nom' | 'role' | 'actif'>>) {
    const me = this.requireAdmin();
    const list = this.read();
    const a = list.find(x => x.uid === uid);
    if (!a) throw new AuthError('Compte introuvable.');
    const next = { ...a, ...patch };
    const admins = list.filter(x => x.actif && x.role === 'admin' && x.uid !== uid).length + (next.actif && next.role === 'admin' ? 1 : 0);
    if (admins === 0) throw new AuthError('Impossible : il doit rester au moins un administrateur actif.');
    if (uid === me.uid && patch.actif === false) throw new AuthError('Vous ne pouvez pas désactiver votre propre compte.');
    if (patch.nom !== undefined && !patch.nom.trim()) throw new AuthError('Indiquez le nom.');
    Object.assign(a, patch as Partial<StoredAccount>);
    this.write(list);
    this.emit();
  }

  async resetPassword(uid: string, temporaryPassword?: string) {
    this.requireAdmin();
    const e = checkPassword(temporaryPassword || '');
    if (e) throw new AuthError(e);
    const list = this.read();
    const a = list.find(x => x.uid === uid);
    if (!a) throw new AuthError('Compte introuvable.');
    Object.assign(a, await this.hashNew(temporaryPassword!), { mustChangePassword: true, failed: 0, lockedUntil: undefined });
    this.write(list);
    return `Nouveau mot de passe provisoire : ${temporaryPassword}. La personne devra le changer à sa prochaine connexion.`;
  }
}

