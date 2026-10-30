import React, { useEffect, useState } from 'react';
import { UserCog, UserPlus, KeyRound, RefreshCw } from 'lucide-react';
import { PageProps, Page, Card, Badge, Button, Field, DataTable, inputCls } from './ui';
import { useAuth, ChangePasswordForm } from '../../auth/AuthGate';
import { AppUser, generatePassword } from '../../auth/types';
import { ROLE_LABELS, withAudit } from '../../domain/store';
import { UserRole } from '../../types';

const ROLE_HELP: Record<UserRole, string> = {
  admin: 'Tout, y compris la gestion des comptes',
  direction: 'Tout sauf les comptes : planifie, valide, publie, accorde des dérogations',
  secretariat: 'Saisit, importe, planifie et imprime ; ne publie pas',
  consultation: 'Lecture seule',
};

export function Accounts({ updateDb }: PageProps) {
  const { auth, user } = useAuth();
  const isAdmin = user.role === 'admin';
  const [users, setUsers] = useState<AppUser[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState({ nom: '', email: '', role: 'secretariat' as UserRole, password: generatePassword() });
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);

  const refresh = () => { if (isAdmin) auth.listUsers().then(setUsers).catch(e => setMsg({ ok: false, text: e.message })); };
  useEffect(refresh, [auth, isAdmin]);

  const run = async (fn: () => Promise<unknown>, okText: string, audit: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: typeof r === 'string' ? r : okText });
      updateDb(prev => withAudit(prev, 'Gestion des comptes', audit));
      refresh();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  const create = () => run(
    () => auth.createUser({ nom: f.nom, email: f.email, role: f.role, password: f.password }),
    `Compte créé pour ${f.email}. Mot de passe provisoire : ${f.password} (à transmettre à la personne ; elle le changera à sa première connexion).`,
    `Création du compte ${f.email} (${ROLE_LABELS[f.role]})`,
  ).then(() => setF({ nom: '', email: '', role: f.role, password: generatePassword() }));

  return (
    <Page title={isAdmin ? 'Comptes utilisateurs' : 'Mon compte'} subtitle={auth.mode === 'local'
      ? 'Mode local : les comptes sont enregistrés sur ce poste. Pour des comptes communs à tous les postes, configurez Firebase (voir MIGRATION.md).'
      : 'Comptes communs à tous les postes (serveur Firebase).'} icon={UserCog}>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm p-3 rounded-xl border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>{msg.text}</p>}

      {isAdmin && (
        <Card title={<span className="flex items-center gap-2"><UserPlus size={18} />Créer un compte</span>}>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <Field label="Nom et prénom"><input className={inputCls} value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} /></Field>
            <Field label="Adresse e-mail"><input type="email" className={inputCls} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Rôle" hint={ROLE_HELP[f.role]}>
              <select className={inputCls} value={f.role} onChange={e => setF({ ...f, role: e.target.value as UserRole })}>
                {(Object.keys(ROLE_LABELS) as UserRole[]).map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </Field>
            <Field label="Mot de passe provisoire" hint="À changer à la première connexion">
              <div className="flex gap-1">
                <input className={inputCls + ' font-mono'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
                <Button variant="ghost" title="Générer un autre mot de passe" onClick={() => setF({ ...f, password: generatePassword() })}><RefreshCw size={14} /></Button>
              </div>
            </Field>
          </div>
          <div className="mt-4"><Button disabled={busy || !f.nom.trim() || !f.email.trim()} onClick={create}><UserPlus size={16} />Créer le compte</Button></div>
        </Card>
      )}

      {isAdmin && (
        <Card title={`${users.length} compte(s)`}>
          <DataTable rows={users} search={u => `${u.nom} ${u.email}`}
            columns={[
              { key: 'n', label: 'Nom', render: u => <span className="font-semibold">{u.nom}{u.uid === user.uid && ' (vous)'}</span>, sort: u => u.nom },
              { key: 'e', label: 'E-mail', render: u => u.email, sort: u => u.email },
              { key: 'r', label: 'Rôle', render: u => (
                <select aria-label={`Rôle de ${u.nom}`} className={inputCls + ' w-auto'} value={u.role} disabled={busy}
                  onChange={e => { const role = e.target.value as UserRole; run(() => auth.updateUser(u.uid, { role }), `Rôle de ${u.nom} : ${ROLE_LABELS[role]}.`, `${u.email} → ${ROLE_LABELS[role]}`); }}>
                  {(Object.keys(ROLE_LABELS) as UserRole[]).map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
              ) },
              { key: 's', label: 'État', render: u => <span className="flex gap-1 flex-wrap">{u.actif ? <Badge tone="good">Actif</Badge> : <Badge tone="bad">Désactivé</Badge>}{u.mustChangePassword && <Badge tone="warn">Mot de passe provisoire</Badge>}</span> },
              { key: 'a', label: '', render: u => (
                <div className="flex gap-1 flex-wrap">
                  {u.uid !== user.uid && (
                    <Button variant="secondary" disabled={busy} onClick={() => {
                      if (!confirm(`${u.actif ? 'Désactiver' : 'Réactiver'} le compte de ${u.nom} ?`)) return;
                      run(() => auth.updateUser(u.uid, { actif: !u.actif }), `Compte de ${u.nom} ${u.actif ? 'désactivé' : 'réactivé'}.`, `${u.email} ${u.actif ? 'désactivé' : 'réactivé'}`);
                    }}>{u.actif ? 'Désactiver' : 'Réactiver'}</Button>
                  )}
                  {u.uid !== user.uid && (
                    <Button variant="ghost" disabled={busy} title="Réinitialiser le mot de passe" onClick={() => {
                      const temp = generatePassword();
                      if (!confirm(auth.mode === 'local' ? `Donner un nouveau mot de passe provisoire à ${u.nom} ?` : `Envoyer un lien de réinitialisation à ${u.email} ?`)) return;
                      run(() => auth.resetPassword(u.uid, temp), '', `Réinitialisation du mot de passe de ${u.email}`);
                    }}><KeyRound size={14} /></Button>
                  )}
                </div>
              ) },
            ]} />
          <ul className="mt-4 text-xs text-slate-500 space-y-0.5">
            {(Object.keys(ROLE_LABELS) as UserRole[]).map(r => <li key={r}><strong>{ROLE_LABELS[r]}</strong> : {ROLE_HELP[r]}</li>)}
          </ul>
          <p className="text-xs text-slate-500 mt-2">Les comptes ne sont jamais supprimés (traçabilité) : désactivez-les. Il reste toujours au moins un administrateur actif.</p>
        </Card>
      )}

      {isAdmin && auth.mode === 'local' && (
        <Card title={<span className="flex items-center gap-2"><KeyRound size={18} />Code de secours de ce poste</span>}>
          <p className="text-sm text-slate-600 mb-3">Il permet de choisir un nouveau mot de passe depuis l'écran de connexion (« Mot de passe oublié ? »). Générer un nouveau code rend l'ancien inutilisable.</p>
          {recovery
            ? <div className="space-y-2"><div className="inline-block text-xl font-black font-mono tracking-widest bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl px-5 py-3 select-all">{recovery}</div><p className="text-sm text-amber-800">Notez-le maintenant : il ne sera plus affiché.</p></div>
            : <Button variant="secondary" disabled={busy} onClick={() => {
                if (!confirm('Générer un nouveau code de secours ? L\'ancien ne fonctionnera plus.')) return;
                run(async () => { setRecovery(await auth.renewRecoveryCode()); return 'Nouveau code de secours généré.'; }, '', 'Nouveau code de secours');
              }}>Générer un nouveau code de secours</Button>}
        </Card>
      )}

      <Card title={<span className="flex items-center gap-2"><KeyRound size={18} />Mon mot de passe</span>}>
        <p className="text-sm text-slate-600 mb-3">Connecté(e) en tant que <strong>{user.nom}</strong> ({user.email}) – {ROLE_LABELS[user.role]}.</p>
        <div className="max-w-md"><ChangePasswordForm auth={auth} /></div>
      </Card>
    </Page>
  );
}
