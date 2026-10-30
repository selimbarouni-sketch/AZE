import { describe, expect, it } from 'vitest';
import { LocalAuth, KeyValueStore } from '../src/auth/localAuth';
import { AppUser, checkPassword, generatePassword } from '../src/auth/types';

const mem = (): KeyValueStore & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: k => { delete data[k]; } };
};

async function setup() {
  const store = mem(), session = mem();
  let t = 1_000_000;
  const auth = new LocalAuth(store, session, 1000, () => t);
  let user: AppUser | null = null;
  auth.onSession(u => { user = u; });
  await auth.setupFirstAdmin({ email: 'Admin@LFI.tn', nom: 'Direction', password: 'Admin2026xyz' });
  return { auth, store, session, me: () => user, advance: (ms: number) => { t += ms; } };
}

describe('Comptes locaux', () => {
  it('premier lancement : création du premier administrateur, connecté directement', async () => {
    const auth = new LocalAuth(mem(), mem(), 1000);
    expect(await auth.needsSetup()).toBe(true);
    const { me } = await setup();
    expect(me()).toMatchObject({ email: 'admin@lfi.tn', role: 'admin', actif: true });
  });

  it('mot de passe jamais stocké en clair', async () => {
    const { store } = await setup();
    expect(JSON.stringify(store.data)).not.toContain('Admin2026xyz');
  });

  it('connexion, mauvais mot de passe, verrouillage après 5 échecs', async () => {
    const { auth, me, advance } = await setup();
    await auth.logout();
    expect(me()).toBeNull();
    await expect(auth.login('admin@lfi.tn', 'mauvais')).rejects.toThrow('incorrect');
    for (let i = 0; i < 4; i++) await auth.login('admin@lfi.tn', 'mauvais').catch(() => {});
    await expect(auth.login('admin@lfi.tn', 'Admin2026xyz')).rejects.toThrow('bloqué');
    advance(5 * 60 * 1000 + 1);
    await auth.login(' ADMIN@lfi.tn ', 'Admin2026xyz');
    expect(me()?.role).toBe('admin');
  });

  it('l\'administrateur crée des comptes (utilisateur et administrateur) avec mot de passe provisoire', async () => {
    const { auth, me } = await setup();
    await auth.createUser({ email: 'secretariat@lfi.tn', nom: 'Secrétariat', role: 'secretariat', password: 'Provisoire123' });
    await auth.createUser({ email: 'adjoint@lfi.tn', nom: 'Adjoint', role: 'admin', password: 'Provisoire456' });
    await expect(auth.createUser({ email: 'secretariat@lfi.tn', nom: 'X', role: 'consultation', password: 'Provisoire789' })).rejects.toThrow('existe déjà');
    await expect(auth.createUser({ email: 'court@lfi.tn', nom: 'X', role: 'consultation', password: 'court' })).rejects.toThrow('10 caractères');
    expect((await auth.listUsers()).map(u => [u.email, u.role, u.mustChangePassword])).toEqual([
      ['admin@lfi.tn', 'admin', false], ['secretariat@lfi.tn', 'secretariat', true], ['adjoint@lfi.tn', 'admin', true],
    ]);
    await auth.logout();
    await auth.login('secretariat@lfi.tn', 'Provisoire123');
    expect(me()).toMatchObject({ role: 'secretariat', mustChangePassword: true });
    await expect(auth.listUsers()).rejects.toThrow('administrateurs');
    await expect(auth.createUser({ email: 'pirate@lfi.tn', nom: 'P', role: 'admin', password: 'Pirate123456' })).rejects.toThrow('administrateurs');
    await auth.changeOwnPassword('Provisoire123', 'NouveauMdp2026');
    expect(me()?.mustChangePassword).toBe(false);
  });

  it('compte désactivé : connexion refusée ; il reste toujours un administrateur actif', async () => {
    const { auth, me } = await setup();
    const adminUid = me()!.uid;
    await auth.createUser({ email: 'prof@lfi.tn', nom: 'Prof', role: 'consultation', password: 'Provisoire123' });
    const prof = (await auth.listUsers()).find(u => u.email === 'prof@lfi.tn')!;
    await auth.updateUser(prof.uid, { actif: false });
    await expect(auth.updateUser(adminUid, { role: 'direction' })).rejects.toThrow('au moins un administrateur');
    await expect(auth.updateUser(adminUid, { actif: false })).rejects.toThrow();
    await auth.logout();
    await expect(auth.login('prof@lfi.tn', 'Provisoire123')).rejects.toThrow('désactivé');
  });

  it('réinitialisation par l\'administrateur : nouveau mot de passe provisoire', async () => {
    const { auth } = await setup();
    await auth.createUser({ email: 'prof@lfi.tn', nom: 'Prof', role: 'consultation', password: 'Provisoire123' });
    const prof = (await auth.listUsers()).find(u => u.email === 'prof@lfi.tn')!;
    const temp = generatePassword();
    expect(checkPassword(temp)).toBeNull();
    await auth.resetPassword(prof.uid, temp);
    await auth.logout();
    await expect(auth.login('prof@lfi.tn', 'Provisoire123')).rejects.toThrow();
    await auth.login('prof@lfi.tn', temp);
  });

  it('la session est limitée à l\'onglet (sessionStorage) et suit les modifications de rôle', async () => {
    const { auth, session, me } = await setup();
    expect(Object.keys(session.data)).toEqual(['GestionExamens_session_v1']);
    await auth.createUser({ email: 'b@lfi.tn', nom: 'B', role: 'admin', password: 'Provisoire123' });
    const b = (await auth.listUsers()).find(u => u.email === 'b@lfi.tn')!;
    await auth.updateUser(me()!.uid, { role: 'direction' }); // un autre admin existe : autorisé
    expect(me()?.role).toBe('direction');
    void b;
  });
});

describe('Mot de passe oublié (mode local)', () => {
  it('le premier administrateur reçoit un code de secours qui permet de changer le mot de passe', async () => {
    const store = mem(), session = mem();
    const auth = new LocalAuth(store, session, 1000);
    const code = await auth.setupFirstAdmin({ email: 'admin@lfi.tn', nom: 'Admin', password: 'Admin2026xyz' });
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify(store.data)).not.toContain(String(code).replace(/-/g, ''));
    await auth.logout();
    await expect(auth.recoverPassword('admin@lfi.tn', 'AAAA-BBBB-CCCC-DDDD', 'Nouveau2026ok')).rejects.toThrow('Code de secours incorrect');
    await expect(auth.resetLocalAccounts()).rejects.toThrow('code de secours');
    await auth.recoverPassword('ADMIN@lfi.tn', String(code).toLowerCase(), 'Nouveau2026ok');
    await auth.login('admin@lfi.tn', 'Nouveau2026ok');
  });

  it('5 codes faux bloquent la récupération 5 minutes', async () => {
    let t = 0;
    const auth = new LocalAuth(mem(), mem(), 1000, () => t);
    const code = String(await auth.setupFirstAdmin({ email: 'a@lfi.tn', nom: 'A', password: 'Admin2026xyz' }));
    for (let i = 0; i < 5; i++) await auth.recoverPassword('a@lfi.tn', 'FAUX', 'Nouveau2026ok').catch(() => {});
    await expect(auth.recoverPassword('a@lfi.tn', code, 'Nouveau2026ok')).rejects.toThrow('Trop d');
    t += 5 * 60 * 1000 + 1;
    await auth.recoverPassword('a@lfi.tn', code, 'Nouveau2026ok');
  });

  it('poste configuré sans code de secours : réinitialisation des comptes seulement', async () => {
    const store = mem(), session = mem();
    const auth = new LocalAuth(store, session, 1000);
    await auth.setupFirstAdmin({ email: 'a@lfi.tn', nom: 'A', password: 'Admin2026xyz' });
    store.removeItem('GestionExamens_secours_v1'); // situation des postes configurés avant cette version
    store.setItem('OrgaExamCollege_State_v2', '{"donnees":"examens"}');
    await auth.logout();
    await auth.resetLocalAccounts();
    expect(await auth.needsSetup()).toBe(true);
    expect(store.getItem('OrgaExamCollege_State_v2')).toBe('{"donnees":"examens"}');
  });

  it('l\'administrateur peut générer un nouveau code ; l\'ancien ne marche plus', async () => {
    const auth = new LocalAuth(mem(), mem(), 1000);
    const old = String(await auth.setupFirstAdmin({ email: 'a@lfi.tn', nom: 'A', password: 'Admin2026xyz' }));
    const fresh = await auth.renewRecoveryCode();
    await expect(auth.recoverPassword('a@lfi.tn', old, 'Nouveau2026ok')).rejects.toThrow('incorrect');
    await auth.recoverPassword('a@lfi.tn', fresh, 'Nouveau2026ok');
  });
});
