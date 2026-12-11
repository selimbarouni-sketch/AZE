using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Comparaison avec le site : Donnees/controles-site.json a été calculé par src/domain/checks.ts
/// (runChecks, canPublish, countIssues) sur des projets bruts, avec anomalies, et avec dérogations.
/// </summary>
public class PariteControlesTests
{
    private static JsonArray Scenarios() =>
        (JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "controles-site.json")))!["scenarios"] as JsonArray)!;

    public static IEnumerable<object[]> Noms() => Scenarios().Select((s, i) => new object[] { i, s!["nom"]!.GetValue<string>() });

    internal static (ProjetDonnees P, EntreeControles E) Charger(JsonObject projet)
    {
        var p = WebProject.Import((JsonObject)projet.DeepClone());
        var c = Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement);
        var s = p.Sessions.First(x => x.Id == p.SessionActive);
        return (p, Publication.Entree(c, p.Sessions, p.Etablissement, p.StageCandidats, s));
    }

    [Theory]
    [MemberData(nameof(Noms))]
    public void Controles_identiques_au_site(int i, string nom)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var (_, e) = Charger((JsonObject)sc["projet"]!);
        var groupes = Controles.Executer(e);
        var att = (sc["attendu"]!["groupes"] as JsonArray)!.OfType<JsonObject>().ToList();
        Assert.Equal(att.Select(g => g["id"]!.GetValue<string>()), groupes.Select(g => g.Id));
        for (var k = 0; k < att.Count; k++)
        {
            var a = att[k];
            var g = groupes[k];
            Assert.Equal(a["libelle"]!.GetValue<string>(), g.Libelle);
            Assert.Equal(a["gravite"]!.GetValue<string>(), g.Gravite);
            var pa = (a["problemes"] as JsonArray)!.Select(x => x!.GetValue<string>()).ToList();
            Assert.True(pa.SequenceEqual(g.Problemes), $"{nom} – {g.Id} :\nsite :\n{string.Join("\n", pa)}\napplication :\n{string.Join("\n", g.Problemes)}");
            Assert.Equal(a["derogation"]?.GetValue<string>(), g.Derogation?.Justification);
        }
        Assert.Equal(sc["attendu"]!["publiable"]!.GetValue<bool>(), Controles.PeutPublier(groupes));
        var (b, w) = Controles.Compter(groupes);
        Assert.Equal(sc["attendu"]!["comptes"]!["bloquants"]!.GetValue<int>(), b);
        Assert.Equal(sc["attendu"]!["comptes"]!["avertissements"]!.GetValue<int>(), w);
    }
}

/// <summary>Contrôle avant publication : dérogations, validation, publication et convocations publiées obsolètes.</summary>
public class PublicationTests
{
    [Fact]
    public void Derogation_validation_publication_puis_obsolescence()
    {
        using var env = new TestEnv();
        var sc = (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "controles-site.json")))!["scenarios"] as JsonArray)![0]!;
        var chemin = Path.Combine(env.Root, "projet.json");
        File.WriteAllText(chemin, sc["projet"]!.ToJsonString());
        var journal = new Journal(env.Db);
        var refe = new Referentiel(env.Db, env.Backups, journal);
        refe.Reprendre(chemin);
        var versions = new Versions(env.Db);
        var pub = new Publication(env.Db, refe, versions, journal);

        var etat = pub.Charger();
        Assert.False(etat.Publiable);
        Assert.Null(etat.Obsoletes);
        Assert.Throws<InvalidOperationException>(() => pub.Publier());
        Assert.Throws<InvalidOperationException>(() => pub.Deroger("documents", "  court  "));

        foreach (var g in etat.Groupes.Where(g => g.Bloquant && g.Problemes.Count > 0)) pub.Deroger(g.Id, $"Dérogation motivée pour {g.Id}");
        etat = pub.Charger();
        Assert.True(etat.Publiable);
        Assert.All(etat.Groupes.Where(g => g.Bloquant && g.Problemes.Count > 0), g => Assert.NotNull(g.Derogation));
        Assert.Equal(0, etat.Comptes.Bloquants);

        // Publication refusée tant que la session n'est pas validée
        Assert.Equal(StatutsSession.Preparation, etat.Session.Statut);
        Assert.Throws<InvalidOperationException>(() => pub.Publier());
        pub.Valider();
        Assert.Contains(versions.List(), v => v.Libelle == "Version validée");
        pub.Publier();
        etat = pub.Charger();
        Assert.Equal(StatutsSession.Publie, etat.Session.Statut);
        Assert.Contains(versions.List(), v => v.Libelle == "Publication");
        var (oe, ot) = etat.Obsoletes!.Value;
        Assert.Empty(oe);
        Assert.Empty(ot);
        Assert.Contains(journal.Search(), j => j.Action == "Publication");
        Assert.Contains(journal.Search(), j => j.Action == "Dérogation");

        // Une épreuve change d'heure : les convocations publiées de ses candidats deviennent obsolètes
        using (var db = env.Db.CreateContext())
        {
            var e = db.Epreuves.First(x => x.SessionId == etat.Session.Id && x.Heure != "");
            e.Heure = "07:00";
            db.SaveChanges();
        }
        etat = pub.Charger();
        Assert.NotEmpty(etat.Obsoletes!.Value.Eleves);

        // Retrait d'une dérogation : publication de nouveau bloquée
        var g0 = etat.Groupes.First(g => g.Derogation is not null);
        pub.RetirerDerogation(g0.Id);
        Assert.False(pub.Charger().Publiable);
        Assert.Contains(journal.Search(), j => j.Action == "Dérogation retirée");

        // Republication après nouvelle dérogation
        pub.Deroger(g0.Id, "Dérogation de nouveau accordée");
        pub.Publier();
        Assert.Contains(versions.List(), v => v.Libelle == "Republication");
        Assert.Empty(pub.Charger().Obsoletes!.Value.Eleves);
    }
}
