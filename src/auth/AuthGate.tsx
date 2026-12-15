import React, { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Lock, LogIn, ShieldCheck, KeyRound } from 'lucide-react';
import { AppUser, AuthProvider, checkPassword } from './types';
import { createAuth } from './index';
import { CloudSetupForm } from '../components/layout/CloudSync';

interface AuthCtx { auth: AuthProvider; user: AppUser; logout: () => void }
const Ctx = createContext<AuthCtx | null>(null);

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthGate manquant');
  return c;
}

/** Déconnexion automatique après une période sans activité. */
const IDLE_MS = 60 * 60 * 1000;

const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';
const button = 'w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50';

function Shell({ title, subtitle, icon: Icon, children }: { title: string; subtitle: string; icon: any; children: ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-sm border border-slate-200 p-6 md:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-indigo-600 flex items-center justify-center text-white font-black text-sm" aria-hidden="true">GE</div>
          <div>
            <div className="text-lg font-black text-slate-800 leading-tight">Gestion des examens</div>
            <div className="text-xs text-slate-500">LFI Victor Hugo – Djerba</div>
          </div>
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2"><Icon size={20} className="text-indigo-600" />{title}</h1>
          <p className="text-sm text-slate-500 mt-1">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="block text-sm font-semibold text-slate-700 space-y-1"><span>{label}</span><input className={input} {...p} /></label>;
}

function ErrorMsg({ msg }: { msg: string | null }) {
  return msg ? <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{msg}</p> : null;
}

/** Mode local : lien vers l'activation de la synchronisation en ligne (Windows, site, téléphone). */
function CloudLink() {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="block text-sm font-semibold text-indigo-600 hover:underline" onClick={() => setOpen(true)}>Utiliser un compte en ligne (application Windows, site et téléphone synchronisés)…</button>;
  return <div className="border-t border-slate-200 pt-4"><CloudSetupForm onCancel={() => setOpen(false)} /></div>;
}

function Login({ auth, onReset }: { auth: AuthProvider; onReset: () => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await auth.login(email, pw); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  if (forgot) return <Forgot auth={auth} initialEmail={email} onBack={() => setForgot(false)} onReset={onReset} />;
  return (
    <Shell title="Connexion" subtitle="Accès réservé au personnel de l'établissement." icon={LogIn}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Adresse e-mail" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
        <Field label="Mot de passe" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} required />
        <ErrorMsg msg={err} />
        <button className={button} disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <button type="button" className="text-sm font-semibold text-indigo-600 hover:underline" onClick={() => setForgot(true)}>Mot de passe oublié ?</button>
      {auth.mode === 'local' && <CloudLink />}
      <p className="text-xs text-slate-500">Pas de compte ? Demandez à un administrateur de l'application.
        {auth.mode === 'local' && ' Les comptes sont enregistrés sur ce poste et dans ce navigateur uniquement : un compte créé sur un autre ordinateur, un autre navigateur ou une autre adresse du site n\'existe pas ici.'}</p>
    </Shell>
  );
}

function Forgot({ auth, initialEmail, onBack, onReset }: { auth: AuthProvider; initialEmail: string; onBack: () => void; onReset: () => void }) {
  const [hasCode, setHasCode] = useState<boolean | null>(null);
  const [f, setF] = useState({ email: initialEmail, code: '', pw: '', pw2: '', confirm: '' });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { auth.hasRecoveryCode().then(setHasCode); }, [auth]);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true); setErr(null); setOk(null);
    try { const m = await fn(); if (m) setOk(m); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const back = <button type="button" className="text-sm font-semibold text-indigo-600 hover:underline" onClick={onBack}>← Retour à la connexion</button>;

  if (auth.mode === 'firebase') {
    return (
      <Shell title="Mot de passe oublié" subtitle="Indiquez votre adresse : vous recevrez un lien pour choisir un nouveau mot de passe." icon={KeyRound}>
        <form onSubmit={e => { e.preventDefault(); run(() => auth.recoverPassword(f.email)); }} className="space-y-4">
          <Field label="Adresse e-mail" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required autoFocus />
          <ErrorMsg msg={err} />
          {ok && <p role="status" className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">{ok}</p>}
          <button className={button} disabled={busy}>Envoyer le lien</button>
        </form>
        {back}
      </Shell>
    );
  }
  if (hasCode === null) return <Shell title="Mot de passe oublié" subtitle="Chargement…" icon={KeyRound}>{back}</Shell>;
  if (hasCode) {
    return (
      <Shell title="Mot de passe oublié" subtitle="Saisissez le code de secours remis lors de la création du premier administrateur, puis un nouveau mot de passe." icon={KeyRound}>
        <form onSubmit={e => {
          e.preventDefault();
          if (f.pw !== f.pw2) { setErr('Les deux mots de passe ne correspondent pas.'); return; }
          run(() => auth.recoverPassword(f.email, f.code, f.pw));
        }} className="space-y-4">
          <Field label="Adresse e-mail du compte" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required />
          <Field label="Code de secours (ex. ABCD-EFGH-JKLM-NPQR)" value={f.code} onChange={e => setF({ ...f, code: e.target.value })} required autoComplete="off" />
          <Field label="Nouveau mot de passe (10 caractères minimum, lettres et chiffres)" type="password" autoComplete="new-password" value={f.pw} onChange={e => setF({ ...f, pw: e.target.value })} required />
          <Field label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={f.pw2} onChange={e => setF({ ...f, pw2: e.target.value })} required />
          <ErrorMsg msg={err} />
          {ok && <p role="status" className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">{ok}</p>}
          <button className={button} disabled={busy}>Changer le mot de passe</button>
        </form>
        <p className="text-xs text-slate-500">Code perdu ? Un autre administrateur de ce poste peut vous donner un mot de passe provisoire (Aide &gt; Comptes utilisateurs).</p>
        {back}
      </Shell>
    );
  }
  // Poste configuré avant l'existence du code de secours : réinitialisation des comptes du poste
  return (
    <Shell title="Réinitialiser les comptes de ce poste" subtitle="Ce poste a été configuré avant la mise en place du code de secours." icon={KeyRound}>
      <div className="text-sm text-slate-700 space-y-2">
        <p>Vous pouvez effacer les comptes enregistrés <strong>sur ce poste</strong>, puis recréer le compte administrateur. Un code de secours vous sera alors remis.</p>
        <p><strong>Les données d'examen (élèves, épreuves, plannings) ne sont pas effacées.</strong></p>
      </div>
      <form onSubmit={e => { e.preventDefault(); run(async () => { await auth.resetLocalAccounts(); onReset(); }); }} className="space-y-4">
        <Field label="Pour confirmer, tapez RÉINITIALISER" value={f.confirm} onChange={e => setF({ ...f, confirm: e.target.value })} autoComplete="off" />
        <ErrorMsg msg={err} />
        <button className={button} disabled={busy || f.confirm.trim().toUpperCase().replace('É', 'E') !== 'REINITIALISER'}>Réinitialiser les comptes de ce poste</button>
      </form>
      {back}
    </Shell>
  );
}

function FirstAdmin({ auth, onDone }: { auth: AuthProvider; onDone: (code?: string) => void }) {
  const [f, setF] = useState({ nom: '', email: '', pw: '', pw2: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null);
    if (f.pw !== f.pw2) return setErr('Les deux mots de passe ne correspondent pas.');
    setBusy(true);
    try { const code = await auth.setupFirstAdmin({ nom: f.nom, email: f.email, password: f.pw }); onDone(code || undefined); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Premier lancement" subtitle="Créez le compte administrateur. Il permettra ensuite de créer les comptes des autres utilisateurs." icon={ShieldCheck}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom et prénom" value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} required autoFocus />
        <Field label="Adresse e-mail" type="email" autoComplete="username" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required />
        <Field label="Mot de passe (10 caractères minimum, lettres et chiffres)" type="password" autoComplete="new-password" value={f.pw} onChange={e => setF({ ...f, pw: e.target.value })} required />
        <Field label="Confirmer le mot de passe" type="password" autoComplete="new-password" value={f.pw2} onChange={e => setF({ ...f, pw2: e.target.value })} required />
        <ErrorMsg msg={err} />
        <button className={button} disabled={busy}>Créer le compte administrateur</button>
      </form>
      <p className="text-xs text-slate-500">Vos données d'examen déjà présentes sur ce poste sont conservées.</p>
      <CloudLink />
    </Shell>
  );
}

export function ChangePasswordForm({ auth, forced, onDone }: { auth: AuthProvider; forced?: boolean; onDone?: () => void }) {
  const [f, setF] = useState({ cur: '', pw: '', pw2: '' });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(null); setOk(false);
    if (f.pw !== f.pw2) return setErr('Les deux mots de passe ne correspondent pas.');
    const c = checkPassword(f.pw);
    if (c) return setErr(c);
    try { await auth.changeOwnPassword(f.cur, f.pw); setOk(true); setF({ cur: '', pw: '', pw2: '' }); onDone?.(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={forced ? 'Mot de passe provisoire' : 'Mot de passe actuel'} type="password" autoComplete="current-password" value={f.cur} onChange={e => setF({ ...f, cur: e.target.value })} required />
      <Field label="Nouveau mot de passe (10 caractères minimum, lettres et chiffres)" type="password" autoComplete="new-password" value={f.pw} onChange={e => setF({ ...f, pw: e.target.value })} required />
      <Field label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={f.pw2} onChange={e => setF({ ...f, pw2: e.target.value })} required />
      <ErrorMsg msg={err} />
      {ok && <p role="status" className="text-sm text-emerald-700 font-semibold">Mot de passe modifié.</p>}
      <button className={button}>Enregistrer le nouveau mot de passe</button>
    </form>
  );
}

export function RecoveryCode({ code, onDone, title = 'Code de secours' }: { code: string; onDone: () => void; title?: string }) {
  const [noted, setNoted] = useState(false);
  return (
    <Shell title={title} subtitle="Ce code permet de choisir un nouveau mot de passe si vous l'oubliez. Il ne sera plus jamais affiché." icon={KeyRound}>
      <div className="text-center text-2xl font-black font-mono tracking-widest text-slate-800 bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl py-5 select-all">{code}</div>
      <ul className="text-sm text-slate-700 list-disc ml-5 space-y-1">
        <li>Notez-le ou imprimez cette page, et rangez-le en lieu sûr (coffre, bureau de la direction).</li>
        <li>Il sert sur ce poste uniquement, pour n'importe quel compte : « Mot de passe oublié ? » sur l'écran de connexion.</li>
      </ul>
      <div className="flex gap-2 no-print">
        <button type="button" className={button.replace('w-full', 'flex-1') + ' !bg-white !text-slate-700 border border-slate-300 hover:!bg-slate-50'} onClick={() => window.print()}>Imprimer</button>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={noted} onChange={e => setNoted(e.target.checked)} />J'ai noté le code de secours</label>
      <button className={button} disabled={!noted} onClick={onDone}>Continuer</button>
    </Shell>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthProvider | null>(null);
  const [setup, setSetup] = useState<boolean | null>(null);
  const [user, setUser] = useState<AppUser | null | undefined>(undefined);
  const [fatal, setFatal] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const last = useRef(Date.now());

  useEffect(() => {
    let unsub = () => {};
    createAuth().then(async a => {
      setAuth(a);
      setSetup(await a.needsSetup());
      unsub = a.onSession(setUser);
    }).catch(e => setFatal(`Service de connexion indisponible : ${(e as Error).message}`));
    return () => unsub();
  }, []);

  // Déconnexion après une heure sans activité
  useEffect(() => {
    if (!auth || !user) return;
    const bump = () => { last.current = Date.now(); };
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach(ev => window.addEventListener(ev, bump, { passive: true }));
    const t = setInterval(() => { if (Date.now() - last.current > IDLE_MS) auth.logout(); }, 60_000);
    return () => { events.forEach(ev => window.removeEventListener(ev, bump)); clearInterval(t); };
  }, [auth, user]);

  if (fatal) return <Shell title="Erreur" subtitle={fatal} icon={Lock}><p className="text-sm">Vérifiez la connexion internet puis rechargez la page.</p></Shell>;
  if (!auth || setup === null || user === undefined) return <div className="min-h-screen flex items-center justify-center text-slate-500 text-sm">Chargement…</div>;
  if (code) return <RecoveryCode code={code} onDone={() => setCode(null)} />;
  if (setup) return <FirstAdmin auth={auth} onDone={c => { setSetup(false); if (c) setCode(c); }} />;
  if (!user) return <Login auth={auth} onReset={() => setSetup(true)} />;
  if (user.mustChangePassword) {
    return (
      <Shell title="Nouveau mot de passe" subtitle={`Bonjour ${user.nom}. Vous utilisez un mot de passe provisoire : choisissez votre mot de passe personnel.`} icon={KeyRound}>
        <ChangePasswordForm auth={auth} forced onDone={() => setUser(u => (u ? { ...u, mustChangePassword: false } : u))} />
        <button className="text-xs text-slate-500 underline" onClick={() => auth.logout()}>Se déconnecter</button>
      </Shell>
    );
  }
  return <Ctx.Provider value={{ auth, user, logout: () => auth.logout() }}>{children}</Ctx.Provider>;
}
