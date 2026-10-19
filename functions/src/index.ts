/**
 * Fonctions serveur de Gestion des examens (mode Firebase).
 * Aucune inscription libre : seuls les administrateurs actifs créent et modifient les comptes.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';

initializeApp();
const REGION = 'europe-west1';
const ROLES = ['admin', 'direction', 'secretariat', 'consultation'];
const db = () => getFirestore();

async function exigerAdmin(req: CallableRequest): Promise<string> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Connexion requise.');
  const d = (await db().doc(`utilisateurs/${req.auth.uid}`).get()).data();
  if (!d?.actif || !(d.roles as string[] | undefined)?.includes('admin')) throw new HttpsError('permission-denied', 'Réservé aux administrateurs.');
  return req.auth.uid;
}

function verifierMotDePasse(p: unknown) {
  if (typeof p !== 'string' || p.length < 10 || !/[a-zA-Z]/.test(p) || !/\d/.test(p)) {
    throw new HttpsError('invalid-argument', 'Mot de passe provisoire : 10 caractères minimum, lettres et chiffres.');
  }
}

/** Création d'un compte (utilisateur ou administrateur) par un administrateur. */
export const examensCreerUtilisateur = onCall({ region: REGION }, async (req: CallableRequest<{ email: string; nom: string; role: string; motDePasse: string }>) => {
  const auteur = await exigerAdmin(req);
  const { email, nom, role, motDePasse } = req.data ?? ({} as never);
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof nom !== 'string' || !nom.trim() || !ROLES.includes(role)) {
    throw new HttpsError('invalid-argument', 'Données invalides.');
  }
  verifierMotDePasse(motDePasse);
  const u = await getAuth().createUser({ email: email.trim().toLowerCase(), password: motDePasse, displayName: nom.trim() }).catch((e: { code?: string }) => {
    if (e.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Un compte existe déjà avec cette adresse.');
    throw e;
  });
  await db().doc(`utilisateurs/${u.uid}`).set({ email: email.trim().toLowerCase(), nom: nom.trim(), roles: [role], actif: true, mustChangePassword: true, creePar: auteur, creeLe: new Date().toISOString() });
  return { uid: u.uid };
});

/** Modification du nom, du rôle ou de l'activation d'un compte. Il reste toujours un administrateur actif. */
export const examensModifierUtilisateur = onCall({ region: REGION }, async (req: CallableRequest<{ uid: string; nom?: string; role?: string; actif?: boolean }>) => {
  const auteur = await exigerAdmin(req);
  const { uid, nom, role, actif } = req.data ?? ({} as never);
  if (typeof uid !== 'string' || (role !== undefined && !ROLES.includes(role)) || (nom !== undefined && (typeof nom !== 'string' || !nom.trim()))) {
    throw new HttpsError('invalid-argument', 'Données invalides.');
  }
  if (uid === auteur && actif === false) throw new HttpsError('failed-precondition', 'Vous ne pouvez pas désactiver votre propre compte.');
  await db().runTransaction(async tx => {
    const ref = db().doc(`utilisateurs/${uid}`);
    const cur = (await tx.get(ref)).data();
    if (!cur) throw new HttpsError('not-found', 'Compte introuvable.');
    const roles = role !== undefined ? [role] : (cur.roles as string[]);
    const estActif = actif !== undefined ? actif : !!cur.actif;
    if (!(estActif && roles.includes('admin'))) {
      const admins = await tx.get(db().collection('utilisateurs').where('roles', 'array-contains', 'admin').where('actif', '==', true));
      if (admins.docs.every(d => d.id === uid)) throw new HttpsError('failed-precondition', 'Il doit rester au moins un administrateur actif.');
    }
    tx.update(ref, { ...(nom !== undefined ? { nom: nom.trim() } : {}), roles, actif: estActif, modifiePar: auteur, modifieLe: new Date().toISOString() });
  });
  if (actif !== undefined) await getAuth().updateUser(uid, { disabled: !actif });
  return { ok: true };
});
