using System.Text.Json.Nodes;
using ExamenVH.Core.EnLigne;
using ExamenVH.Core.Services;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Tests;

/// <summary>Serveur simulé en mémoire (même comportement que Firestore : contrôle de révision).</summary>
internal sealed class ServeurMemoire : IServeurSynchro
{
    public readonly Dictionary<string, Entete> Entetes = [];
    public readonly Dictionary<string, string> Donnees = [];
    private int _horloge;

    public Task<IReadOnlyList<Entete>> ListerAsync(CancellationToken ct = default) => Task.FromResult<IReadOnlyList<Entete>>(Entetes.Values.ToList());
    public Task<IReadOnlyList<Entete>?> ChangementsDepuisAsync(DateTimeOffset depuis, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<Entete>?>(Entetes.Values.Where(e => e.MiseAJour >= depuis).ToList());
    public Task<string?> LireAsync(Entete e, CancellationToken ct = default) =>
        Task.FromResult(Entetes.TryGetValue(e.Id, out var h) && h.Rev == e.Rev && Donnees.TryGetValue(e.Id, out var d) ? d : null);
    public Task<ResultatEcriture> EcrireAsync(string id, long baseRev, string? json, string hash, string appareil, CancellationToken ct = default)
    {
        Entetes.TryGetValue(id, out var cur);
        if ((cur?.Rev ?? 0) != baseRev) return Task.FromResult(new ResultatEcriture(false, 0, cur));
        Entetes[id] = new Entete(id, baseRev + 1, hash, 1, json is null, appareil, new DateTimeOffset(2026, 12, 15, 10, 0, 0, TimeSpan.Zero).AddSeconds(++_horloge));
        if (json is null) Donnees.Remove(id); else Donnees[id] = json;
        return Task.FromResult(new ResultatEcriture(true, baseRev + 1, null));
    }
}

/// <summary>« Site » simulé : projet au format du site gardé en mémoire.</summary>
internal sealed class HoteMemoire(JsonObject projet) : IHoteSynchro
{
    public JsonObject Projet = projet;
    private BaseSynchro? _base;
    public JsonObject Exporter() => (JsonObject)Projet.DeepClone();
    public void Remplacer(JsonObject p, IReadOnlyCollection<string> parties) => Projet = p;
    public BaseSynchro? ChargerBase() => _base;
    public void EnregistrerBase(BaseSynchro b) => _base = MoteurSynchro.LireBase(MoteurSynchro.SerialiserBase(b));
}

internal sealed class SansChiffrement : IProtecteur
{
    public string Proteger(string t) => "p:" + t;
    public string Deproteger(string t) => t.StartsWith("p:") ? t[2..] : throw new InvalidOperationException();
}

public class SynchroEnLigneTests
{
    private static (Referentiel Ref, SynchroEnLigne Synchro) Poste(TestEnv env)
    {
        var journal = new Journal(env.Db);
        var refe = new Referentiel(env.Db, env.Backups, journal);
        return (refe, new SynchroEnLigne(env.Db, refe, new Settings(env.Db), journal, new SansChiffrement()));
    }

    [Fact]
    public void Empreinte_et_noms_de_parties_identiques_au_site()
    {
        // Valeurs calculées par src/cloud/parts.ts (hashText, sessionPartId)
        Assert.Equal("0bdcb81aee8d83-0", Parties.Empreinte(""));
        Assert.Equal("11f9f91ac18c8d-3", Parties.Empreinte("abc"));
        Assert.Equal("1fce0e50b49cfd-10", Parties.Empreinte("Élève « Zoé » 😀"));
        Assert.Equal("0e29f204243336-d", Parties.Empreinte("[{\"id\":\"S1\"}]"));
        Assert.Equal("session~Bac%2Fblanc%202%2E0%20%C3%A9", Parties.IdSession("Bac/blanc 2.0 é"));
        Assert.Equal("session~Brevet%20(juin)!*'~", Parties.IdSession("Brevet (juin)!*'~"));
        Assert.Equal("Bac/blanc 2.0 é", Parties.CleSession(Parties.IdSession("Bac/blanc 2.0 é")));
    }

    [Fact]
    public void Morceaux_sans_couper_un_caractere()
    {
        var s = new string('a', 299_999) + "😀" + new string('b', 10);
        var m = Parties.Morceaux(s);
        Assert.Equal(s, string.Concat(m));
        Assert.Equal(299_999, m[0].Length);
    }

    [Fact]
    public void Configuration_collee_depuis_la_console_Firebase()
    {
        var c = ConfigEnLigne.Lire("""
            const firebaseConfig = {
              apiKey: "AIzaSyD-essai_essai_essai_essai12",
              authDomain: "examenvh-djerba.firebaseapp.com",
              projectId: "examenvh-djerba",
              storageBucket: "examenvh-djerba.firebasestorage.app",
              appId: "1:123:web:abc"
            };
            """);
        Assert.Equal("examenvh-djerba", c.ProjectId);
        Assert.Equal("AIzaSyD-essai_essai_essai_essai12", c.ApiKey);
        Assert.Equal(c, ConfigEnLigne.Depuis(c.Serialiser()));
        Assert.Throws<ErreurEnLigne>(() => ConfigEnLigne.Lire("{ projectId: 'x' }"));
    }

    [Fact]
    public void Decouper_puis_appliquer_sans_perte_sur_un_projet_du_site()
    {
        var projet = WebProject.Parse(Fichiers.Lire("projet-v5.json"));
        var exporte = WebProject.Export(WebProject.Import(projet));
        var parties = Parties.Decouper(exporte);
        Assert.Contains(Parties.IdSession("DNB blanc janvier"), parties.Keys);
        Assert.DoesNotContain(Parties.Journal, parties.Keys);
        var vide = WebProject.Export(new ProjetDonnees());
        var reconstruit = Parties.Appliquer(vide, parties.ToDictionary(kv => kv.Key, kv => (string?)kv.Value));
        Assert.Equal(parties, Parties.Decouper(reconstruit));
        Assert.True(JsonNode.DeepEquals(exporte["datasets"], reconstruit["datasets"]));
    }

    [Fact]
    public async Task Poste_Windows_envoie_et_le_site_recoit_puis_l_inverse()
    {
        using var env = new TestEnv();
        var (refe, synchro) = Poste(env);
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        var serveur = new ServeurMemoire();
        var pc = new MoteurSynchro(serveur, synchro, "u1", "application Windows");
        var e = await pc.SynchroniserAsync();
        Assert.Equal(PhaseSynchro.AJour, e.Phase);
        var a1 = Parties.Decouper(synchro.Exporter()); var a2 = Parties.Decouper(synchro.Exporter());
        foreach (var k in a1.Keys) Assert.True(a1[k] == a2[k], k + "\n" + a1[k] + "\n" + a2[k]);
        Assert.Equal(0, e.EnAttente);
        Assert.DoesNotContain(Parties.Journal, serveur.Entetes.Keys);

        // Site vierge : reçoit tout
        var site = new HoteMemoire(WebProject.Export(new ProjetDonnees()));
        var web = new MoteurSynchro(serveur, site, "u1", "site");
        Assert.Equal(PhaseSynchro.AJour, (await web.SynchroniserAsync()).Phase);
        Assert.Equal(2, ((JsonArray)((JsonObject)site.Projet["datasets"]!["DNB blanc janvier"]!)["students"]!).Count);

        // Le site ajoute une salle → reçue par le poste Windows, enregistrée en base, journalisée
        var salles = (JsonArray)site.Projet["rooms"]!;
        salles.Add(new JsonObject { ["id"] = "WEB1", ["nom"] = "Salle du site", ["capacite"] = 22, ["isTT"] = false, ["isAmen"] = false });
        await web.SynchroniserAsync();
        e = await pc.SynchroniserAsync();
        Assert.Equal(PhaseSynchro.AJour, e.Phase);
        Assert.Contains("Salles", e.Recues);
        using (var db = env.Db.CreateContext())
        {
            Assert.Contains(db.Salles, s => s.Nom == "Salle du site");
            Assert.Contains(db.Journal, j => j.Action == "Synchronisation en ligne" && j.Details.Contains("Salles"));
            Assert.Equal(3, db.Eleves.Count());
        }
        Assert.Single(Directory.GetFiles(env.Folders.BackupDir), f => f.Contains("synchronisation", StringComparison.OrdinalIgnoreCase));

        // Pas de renvoi inutile : la version reçue, réécrite par le poste, n'est pas renvoyée
        var rev = serveur.Entetes["salles"].Rev;
        e = await pc.SynchroniserAsync(complet: true);
        Assert.Equal(0, e.EnAttente);
        Assert.Equal(rev, serveur.Entetes["salles"].Rev);

        // Modification sur le poste → reçue par le site
        using (var db = env.Db.CreateContext())
        {
            db.Enseignants.Add(new Data.Enseignant { Nom = "POSTE", Prenom = "Windows", Matiere = "SVT", Ordre = 99 });
            db.SaveChanges();
        }
        Assert.Equal(1, pc.EnAttente());
        await pc.SynchroniserAsync();
        await web.SynchroniserAsync();
        Assert.Contains(((JsonArray)site.Projet["teachers"]!), t => t!["nom"]!.GetValue<string>() == "POSTE");
    }

    [Fact]
    public async Task Hors_ligne_puis_retour_et_conflit_tranche()
    {
        using var env = new TestEnv();
        var (refe, synchro) = Poste(env);
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        var serveur = new ServeurMemoire();
        var pc = new MoteurSynchro(serveur, synchro, "u1", "application Windows");
        await pc.SynchroniserAsync();
        var site = new HoteMemoire(WebProject.Export(new ProjetDonnees()));
        var web = new MoteurSynchro(serveur, site, "u1", "site");
        await web.SynchroniserAsync();

        // Les deux modifient les salles
        ((JsonArray)site.Projet["rooms"]!).Clear();
        await web.SynchroniserAsync();
        using (var db = env.Db.CreateContext()) { db.Salles.First().Nom = "Renommée sur le poste"; db.SaveChanges(); }
        var e = await pc.SynchroniserAsync();
        Assert.Equal(PhaseSynchro.Conflit, e.Phase);
        var c = Assert.Single(e.Conflits);
        Assert.Equal("Salles", c.Libelle);
        Assert.Equal("site", c.Serveur!.Appareil);
        using (var db = env.Db.CreateContext()) Assert.Contains(db.Salles, s => s.Nom == "Renommée sur le poste"); // rien d'écrasé

        await pc.GarderLocaleAsync("salles");
        Assert.Equal(PhaseSynchro.AJour, pc.Etat.Phase);
        await web.SynchroniserAsync();
        Assert.Contains((JsonArray)site.Projet["rooms"]!, s => s!["nom"]!.GetValue<string>() == "Renommée sur le poste");

        // Nouveau conflit : cette fois on prend la version du serveur
        ((JsonArray)site.Projet["rooms"]!).Clear();
        await web.SynchroniserAsync();
        using (var db = env.Db.CreateContext()) { db.Salles.First().Nom = "Encore"; db.SaveChanges(); }
        await pc.SynchroniserAsync();
        await pc.PrendreServeurAsync("salles");
        Assert.Equal(PhaseSynchro.AJour, pc.Etat.Phase);
        using (var db = env.Db.CreateContext()) Assert.Empty(db.Salles);
    }

    [Fact]
    public async Task Session_supprimee_sur_le_site_retiree_du_poste()
    {
        using var env = new TestEnv();
        var (refe, synchro) = Poste(env);
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        var serveur = new ServeurMemoire();
        var pc = new MoteurSynchro(serveur, synchro, "u1", "application Windows");
        await pc.SynchroniserAsync();
        var site = new HoteMemoire(WebProject.Export(new ProjetDonnees()));
        var web = new MoteurSynchro(serveur, site, "u1", "site");
        await web.SynchroniserAsync();
        int sessions;
        using (var db = env.Db.CreateContext()) sessions = db.Sessions.Count();
        Assert.True(sessions >= 2);
        ((JsonObject)site.Projet["datasets"]!).Remove("Bac blanc");
        await web.SynchroniserAsync();
        Assert.True(serveur.Entetes[Parties.IdSession("Bac blanc")].Supprimee);
        await pc.SynchroniserAsync();
        using (var db = env.Db.CreateContext()) Assert.Equal(sessions - 1, db.Sessions.Count());
        Assert.Equal(PhaseSynchro.AJour, pc.Etat.Phase);
    }

    [Fact]
    public void Connexion_enregistree_chiffree_et_reprise_au_demarrage()
    {
        using var env = new TestEnv();
        var (_, synchro) = Poste(env);
        Assert.False(synchro.Reprendre());
        synchro.EnregistrerConfig("apiKey: 'AIzaSyD-essai_essai_essai_essai12', projectId: 'examenvh-essai'");
        var s = new Settings(env.Db);
        s.Set(SynchroEnLigne.CleUid, "u1");
        s.Set(SynchroEnLigne.CleEmail, "direction@essai.test");
        s.Set(SynchroEnLigne.CleJeton, "jeton-chiffre-par-un-autre-utilisateur");
        Assert.False(synchro.Reprendre()); // illisible pour cet utilisateur Windows
        s.Set(SynchroEnLigne.CleJeton, new SansChiffrement().Proteger("jeton"));
        Assert.True(synchro.Reprendre());
        Assert.True(synchro.Connecte);
        synchro.Deconnecter();
        Assert.False(synchro.Connecte);
        Assert.Equal("", s.Get(SynchroEnLigne.CleJeton));
        // Le mot de passe n'est jamais enregistré
        using var db = env.Db.CreateContext();
        Assert.DoesNotContain(db.Reglages.AsNoTracking(), r => r.Valeur.Contains("Essai12345678"));
    }
}
