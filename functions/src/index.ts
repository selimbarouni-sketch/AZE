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


// --- Archives centralisées et assistant IA (Gemini côté serveur) ---
import { FieldValue } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

async function activeUser(req: CallableRequest): Promise<{uid:string; name:string}> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Connexion requise.');
  const profile = (await db().doc(`utilisateurs/${req.auth.uid}`).get()).data();
  const roles = (profile?.roles as string[] | undefined) || [];
  if (profile && (!profile.actif || !roles.some(r => ROLES.includes(r)))) throw new HttpsError('permission-denied', 'Compte inactif ou rôle non autorisé.');
  return { uid: req.auth.uid, name: String(profile?.nom || req.auth.token.name || 'Utilisateur') };
}

/** Crée une archive immuable, accessible depuis les applications Web et Windows du même compte. */
export const examensArchiverSession = onCall({ region: REGION, timeoutSeconds: 120 }, async (req: CallableRequest<{sessionId:string;label:string;snapshot:string;schemaVersion?:number}>) => {
  const actor = await activeUser(req);
  const {sessionId,label,snapshot,schemaVersion} = req.data ?? ({} as never);
  if (typeof sessionId !== 'string' || !sessionId.trim() || sessionId.length > 180 ||
      typeof label !== 'string' || !label.trim() || label.length > 180 ||
      typeof snapshot !== 'string' || snapshot.length > 4_000_000) {
    throw new HttpsError('invalid-argument', 'Session ou sauvegarde invalide (4 Mo maximum).');
  }
  try { JSON.parse(snapshot); } catch { throw new HttpsError('invalid-argument', 'Sauvegarde JSON invalide.'); }
  const archiveId = `${Date.now()}-${sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0,80)}`;
  const root = db().collection('etablissements').doc(actor.uid).collection('archives').doc(archiveId);
  const chunkSize = 450_000;
  const chunks = Math.ceil(snapshot.length / chunkSize);
  const batch = db().batch();
  batch.create(root, {sessionId,label:label.trim(),createdAt:FieldValue.serverTimestamp(),createdBy:actor.name,createdByUid:actor.uid,source:'cloud',schemaVersion:Number(schemaVersion)||1,chunks,length:snapshot.length,status:'complete',immutable:true});
  for (let i=0;i<chunks;i++) batch.create(root.collection('parts').doc(String(i).padStart(4,'0')),{index:i,content:snapshot.slice(i*chunkSize,(i+1)*chunkSize)});
  await batch.commit();
  return {archiveId,chunks,length:snapshot.length};
});

/** Liste les archives centralisées du compte connecté. */
export const examensListerArchives = onCall({region:REGION}, async (req:CallableRequest<{limit?:number}>) => {
  const actor = await activeUser(req);
  const limit = Math.max(1,Math.min(100,Number(req.data?.limit)||50));
  const snap = await db().collection('etablissements').doc(actor.uid).collection('archives').orderBy('createdAt','desc').limit(limit).get();
  return {archives:snap.docs.map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toDate?.().toISOString?.()||null}))};
});

/** Lit une archive complète sans modifier les données courantes. */
export const examensLireArchive = onCall({region:REGION,timeoutSeconds:120}, async (req:CallableRequest<{archiveId:string}>) => {
  const actor = await activeUser(req);
  const id = req.data?.archiveId;
  if (typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,180}$/.test(id)) throw new HttpsError('invalid-argument','Identifiant d’archive invalide.');
  const root = db().collection('etablissements').doc(actor.uid).collection('archives').doc(id);
  const meta = await root.get();
  if (!meta.exists||meta.data()?.status!=='complete') throw new HttpsError('not-found','Archive introuvable ou incomplète.');
  const parts = await root.collection('parts').orderBy('index').get();
  if (parts.size!==Number(meta.data()?.chunks)) throw new HttpsError('data-loss','Archive incomplète : restauration impossible.');
  return {metadata:meta.data(),snapshot:parts.docs.map(d=>String(d.data().content||'')).join('')};
});

/**
 * Gemini reçoit uniquement le contexte explicitement fourni par le client.
 * Le client doit agréger/anonymiser les données avant l'appel (aucun nom/identifiant d'élève).
 */
export const examensAssistantIA = onCall({region:REGION,secrets:[GEMINI_API_KEY],timeoutSeconds:60}, async (req:CallableRequest<{question:string;context:string}>) => {
  await activeUser(req);
  const {question,context} = req.data ?? ({} as never);
  if (typeof question!=='string'||!question.trim()||question.length>2000||typeof context!=='string'||context.length>40000) {
    throw new HttpsError('invalid-argument','Question ou contexte invalide (40 Ko maximum).');
  }
  if (!GEMINI_API_KEY.value()) throw new HttpsError('failed-precondition','La clé Gemini n’est pas configurée côté serveur.');
  const prompt = [
    'Tu es l’assistant d’analyse d’EXAMCONTROL.',
    'Analyse uniquement les données fournies. Distingue faits, risques et suggestions.',
    'N’invente jamais de salles, dates, enseignants, affectations ou statistiques.',
    'Ne modifie aucune donnée ; toute recommandation doit être validée par un responsable.',
    'Si les données sont insuffisantes, précise ce qui manque. Réponds en français.',
    'CONTEXTE JSON agrégé et anonymisé :',context,'QUESTION :',question
  ].join('\\n\\n');
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':GEMINI_API_KEY.value()},
    body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1800}})
  });
  if (!response.ok) { console.error('Gemini API error',response.status,(await response.text()).slice(0,400)); throw new HttpsError('unavailable','Le service IA est momentanément indisponible.'); }
  const data = await response.json() as {candidates?:Array<{content?:{parts?:Array<{text?:string}>}}>};
  const answer = data.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('\\n').trim();
  if (!answer) throw new HttpsError('unavailable','Le service IA n’a pas fourni de réponse exploitable.');
  return {answer,model:'gemini-2.5-flash'};
});
