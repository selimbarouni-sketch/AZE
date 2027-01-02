/**
 * Comptes et connexion. Même principe que l'application cantine (VH Smart Campus) :
 * pas d'inscription libre, seuls les administrateurs créent les comptes ; le rôle est
 * stocké dans le profil utilisateur.
 */
import type { UserRole } from '../types';

export interface AppUser {
  uid: string;
  email: string;
  nom: string;
  role: UserRole;
  actif: boolean;
  /** Mot de passe provisoire : changement obligatoire à la première connexion. */
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface NewUser { email: string; nom: string; role: UserRole; password: string }

export interface AuthProvider {
  readonly mode: 'local' | 'firebase';
  /** Appel sécurisé d'une fonction Firebase callable (disponible en mode cloud). */
  callFunction?<T = unknown>(name: string, data: unknown): Promise<T>;
  /** Aucun compte n'existe encore (mode local) : il faut créer le premier administrateur. */
  needsSetup(): Promise<boolean>;
  /** Crée le premier administrateur ; en mode local, renvoie le code de secours à conserver. */
  setupFirstAdmin(u: Omit<NewUser, 'role'>): Promise<string | void>;
  /** Mot de passe oublié. Local : code de secours + nouveau mot de passe. Firebase : e-mail de réinitialisation. */
  recoverPassword(email: string, code?: string, newPassword?: string): Promise<string>;
  /** Mode local : un code de secours existe-t-il sur ce poste ? */
  hasRecoveryCode(): Promise<boolean>;
  /** Mode local, postes configurés sans code de secours : efface les comptes (pas les données d'examen). */
  resetLocalAccounts(): Promise<void>;
  /** Administrateur : génère un nouveau code de secours (mode local). */
  renewRecoveryCode(): Promise<string>;
  onSession(cb: (u: AppUser | null) => void): () => void;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  changeOwnPassword(current: string, next: string): Promise<void>;
  listUsers(): Promise<AppUser[]>;
  createUser(u: NewUser): Promise<void>;
  updateUser(uid: string, patch: Partial<Pick<AppUser, 'nom' | 'role' | 'actif'>>): Promise<void>;
  /** Mode local : nouveau mot de passe provisoire. Mode Firebase : envoi d'un lien de réinitialisation. */
  resetPassword(uid: string, temporaryPassword?: string): Promise<string>;
}

export class AuthError extends Error {}

export const MIN_PASSWORD = 10;

export function checkPassword(p: string): string | null {
  if (!p || p.length < MIN_PASSWORD) return `Le mot de passe doit comporter au moins ${MIN_PASSWORD} caractères.`;
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return 'Le mot de passe doit contenir des lettres et des chiffres.';
  return null;
}

export const normEmail = (e: string) => e.trim().toLowerCase();

export function checkEmail(e: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(e)) ? null : 'Adresse e-mail invalide.';
}

/** Génère un mot de passe provisoire lisible (sans caractères ambigus). */
export function generatePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const r = (n: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  let p = '';
  for (let i = 0; i < 8; i++) p += letters[r(letters.length)];
  for (let i = 0; i < 4; i++) p += digits[r(digits.length)];
  return p;
}

/** Code de secours lisible : 4 groupes de 4 caractères sans ambiguïté. */
export function generateRecoveryCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = new Uint32Array(16);
  crypto.getRandomValues(a);
  const s = Array.from(a, n => chars[n % chars.length]).join('');
  return s.match(/.{4}/g)!.join('-');
}

export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
