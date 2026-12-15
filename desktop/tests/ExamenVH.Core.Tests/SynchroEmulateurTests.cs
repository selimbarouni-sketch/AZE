using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ExamenVH.Core.EnLigne;
using ExamenVH.Core.Services;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Synchronisation contre l'émulateur Firebase (Auth + Firestore, vraies règles de sécurité).
/// Lancement : firebase emulators:exec --only firestore,auth --project demo-examenvh "dotnet test …"
/// Sans émulateur (variable FIRESTORE_EMULATOR_HOST absente), ces essais ne font rien.
/// Essai croisé avec le site : CROISE_DOSSIER et CROISE_PHASE (A : le poste envoie, C : le poste reçoit),
/// la phase B étant tests/synchro-croise.test.ts côté site.
/// </summary>
public class SynchroEmulateurTests
{
    private static readonly string? Hote = Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST")?.Split(':')[0];
    private const string Config = "apiKey: 'demo-key-demo-key-demo-key-00', projectId: 'demo-examenvh'";

    private static async Task<string> Inscrire(HttpClient http, string email)
    {
        var r = await http.PostAsJsonAsync($"http://{Hote}:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo",
            new { email, password = "Essai12345678", returnSecureToken = true });
        return (await r.Content.ReadFromJsonAsync<JsonObject>())!["localId"]?.GetValue<string>() ?? "";
    }

    private static (Database Db, Referentiel Ref, SynchroEnLigne Synchro) Poste(string racine, HttpClient http)
    {
        var folders = new ExamFolders(Path.Combine(racine, "examen"));
        var db = new Database(folders);
        var backups = new Backups(folders);
        db.Open(backups);
        var journal = new Journal(db);
        var refe = new Referentiel(db, backups, journal);
        return (db, refe, new SynchroEnLigne(db, refe, new Settings(db), journal, new SansChiffrement(), http, "application Windows", Hote));
    }

    [Fact]
    public async Task Envoi_reception_morceaux_et_regles_de_securite()
    {
        if (Hote is null || Environment.GetEnvironmentVariable("CROISE_PHASE") is not null) return;
        using var http = new HttpClient();
        var email = $"poste-{Guid.NewGuid():N}@essai.test";
        await Inscrire(http, email);
        var racine = Path.Combine(Path.GetTempPath(), "examenvh-emu", Guid.NewGuid().ToString("N"));
        var (db, refe, synchro) = Poste(racine, http);
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        synchro.EnregistrerConfig(Config);

        var ex = await Assert.ThrowsAsync<ErreurEnLigne>(() => synchro.SeConnecterAsync(email, "mauvais-mot-de-passe1"));
        Assert.Equal("Adresse e-mail ou mot de passe incorrect.", ex.Message);
        await synchro.SeConnecterAsync(email, "Essai12345678");

        // Session volumineuse : plusieurs morceaux
        using (var c = db.CreateContext())
        {
            var s = c.Sessions.First();
            for (var i = 0; i < 1500; i++)
                c.Eleves.Add(new Data.Eleve { Id = $"emu{i}", SessionId = s.Id, Nom = $"NOM{i:0000}", Prenom = new string('x', 200), Classe = "3A", Ordre = 100 + i });
            c.SaveChanges();
        }
        var e = await synchro.SynchroniserAsync();
        Assert.True(e.Phase == PhaseSynchro.AJour, e.Erreur);
        Assert.Equal(0, e.EnAttente);

        // Un second poste (même compte) reçoit tout ; le jeton enregistré est chiffré et réutilisé
        var (db2, _, synchro2) = Poste(racine + "-2", http);
        synchro2.EnregistrerConfig(Config);
        await synchro2.SeConnecterAsync(email, "Essai12345678");
        e = await synchro2.SynchroniserAsync();
        Assert.True(e.Phase == PhaseSynchro.AJour, e.Erreur);
        using (var a = db.CreateContext()) using (var b = db2.CreateContext())
        {
            Assert.Equal(a.Eleves.Count(), b.Eleves.Count());
            Assert.Equal(a.Salles.Count(), b.Salles.Count());
            Assert.Equal(a.Enseignants.Count(), b.Enseignants.Count());
        }
        var (_, _, reprise) = Poste(racine + "-2", http);
        Assert.True(reprise.Reprendre());
        Assert.Equal(PhaseSynchro.AJour, (await reprise.SynchroniserAsync(complet: true)).Phase);

        // Règles : un autre compte ne lit pas l'espace de ce poste
        var autre = new CompteEnLigne(ConfigEnLigne.Lire(Config) with { Emulateur = Hote }, http);
        var emailAutre = $"intrus-{Guid.NewGuid():N}@essai.test";
        await Inscrire(http, emailAutre);
        await autre.SeConnecterAsync(emailAutre, "Essai12345678");
        var uidPoste = new Settings(db).Get(SynchroEnLigne.CleUid);
        var espion = new CompteEspion(autre, uidPoste);
        var refus = await Assert.ThrowsAsync<ErreurEnLigne>(() => new FirestoreRest(ConfigEnLigne.Lire(Config) with { Emulateur = Hote }, espion.Compte, http).ListerAsync());
        Assert.Contains("refusé", refus.Message);
    }

    /// <summary>Compte connecté dont l'identifiant est remplacé par celui d'un autre établissement.</summary>
    private sealed class CompteEspion(CompteEnLigne vrai, string uidCible)
    {
        public CompteEnLigne Compte { get; } = Cloner(vrai, uidCible);
        private static CompteEnLigne Cloner(CompteEnLigne c, string uid)
        {
            var copie = new CompteEnLigne(ConfigEnLigne.Lire(Config) with { Emulateur = Hote }, new HttpClient());
            copie.Reprendre(uid, c.Email!, c.JetonRenouvellement!);
            return copie;
        }
    }

    [Fact]
    public async Task Croise_avec_le_site()
    {
        var dossier = Environment.GetEnvironmentVariable("CROISE_DOSSIER");
        var phase = Environment.GetEnvironmentVariable("CROISE_PHASE");
        if (Hote is null || dossier is null || phase is null) return;
        using var http = new HttpClient();
        var (db, refe, synchro) = Poste(Path.Combine(dossier, "poste"), http);
        if (phase == "A")
        {
            await Inscrire(http, "croise@essai.test");
            refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
            synchro.EnregistrerConfig(Config);
            await synchro.SeConnecterAsync("croise@essai.test", "Essai12345678");
            var e = await synchro.SynchroniserAsync();
            Assert.True(e.Phase == PhaseSynchro.AJour, e.Erreur);
            using var c = db.CreateContext();
            File.WriteAllText(Path.Combine(dossier, "attendu.json"), new JsonObject
            {
                ["salles"] = c.Salles.Count(), ["enseignants"] = c.Enseignants.Count(), ["eleves"] = c.Eleves.Count(),
                ["sessions"] = new JsonArray(c.Sessions.Select(s => (JsonNode?)JsonValue.Create(s.Id)).ToArray()),
            }.ToJsonString());
        }
        else
        {
            Assert.True(synchro.Reprendre());
            var e = await synchro.SynchroniserAsync();
            Assert.True(e.Phase == PhaseSynchro.AJour, e.Erreur + " " + string.Join(", ", e.Conflits.Select(x => x.Libelle)));
            Assert.Contains("Salles", e.Recues);
            using var c = db.CreateContext();
            Assert.Contains(c.Salles, s => s.Nom == "Salle ajoutée sur le site");
            Assert.Contains(c.Enseignants, t => t.Nom == "DUSITE");
            Assert.Equal(0, synchro.Moteur!.EnAttente());
        }
    }
}
