using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>Salle différente selon l'épreuve, et regroupement des Terminales selon la spécialité qu'ils passent.</summary>
public class RepartitionEpreuveTests
{
    private static readonly Salle Poly = new() { Id = "p", Nom = "Salle polyvalente", Capacite = 45, Niveaux = [Niveaux.Terminale] };
    private static readonly Salle S001 = new() { Id = "1", Nom = "001", Capacite = 24 };
    private static readonly Salle S002 = new() { Id = "2", Nom = "002", Capacite = 24 };
    private static readonly Salle S003 = new() { Id = "3", Nom = "003", Capacite = 24 };
    private static readonly List<Salle> Salles = [Poly, S001, S002, S003];

    // 36 Terminales : spécialité 1 = MATHS (20), SES (10), SVT (6)
    private static List<Eleve> Terminales() => Enumerable.Range(0, 36).Select(i => new Eleve
    {
        Id = $"t{i:00}", Nom = $"ELEVE{i:00}", Prenom = "P", Classe = i % 2 == 0 ? "TG1" : "TG2", Sexe = "F",
        Specialite1 = i < 20 ? "MATHS" : i < 30 ? "SES" : "SVT", Specialite2 = "PHILO",
    }).ToList();

    private static Epreuve Philo => new() { Id = "philo", Nom = "Philosophie", Categorie = "BAC", Date = "2027-06-15", Heure = "08:00", HeureTT = "08:00", DureeStd = 240, DureeTT = 320 };
    private static Epreuve Spe1 => new() { Id = "spe1", Nom = "Spécialité 1", Categorie = "BAC", NumeroSpecialite = 1, Date = "2027-06-16", Heure = "08:00", HeureTT = "08:00", DureeStd = 240, DureeTT = 320 };
    private static Epreuve GrandOral => new() { Id = "go", Nom = "Français", Categorie = "BAC", Date = "2027-06-17", Heure = "08:00", HeureTT = "08:00", DureeStd = 120, DureeTT = 160 };

    private static Dictionary<string, List<string>> Ids(ResultatRepartition r) => r.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Select(e => e.Id).ToList());

    [Fact]
    public void Une_salle_par_epreuve_la_philosophie_en_salle_polyvalente()
    {
        var eleves = Terminales();
        var r = RepartitionEpreuve.Repartir(eleves, Salles, Philo, new OptionsEpreuve { Salles = ["Salle polyvalente"] }, []);
        Assert.Empty(r.NonPlaces);
        Assert.Equal(36, Assert.Single(r.Distribution, kv => kv.Key == "Salle polyvalente").Value.Count);

        // 36 élèves pour 24 places : 001 se remplit, puis 002
        r = RepartitionEpreuve.Repartir(eleves, Salles, GrandOral, new OptionsEpreuve { Salles = ["001", "002"] }, []);
        Assert.Equal(24, r.Distribution["001"].Count);
        Assert.Equal(12, r.Distribution["002"].Count);

        // Une seule salle trop petite : les 12 restants ne sont pas placés, avec la raison
        r = RepartitionEpreuve.Repartir(eleves, Salles, GrandOral, new OptionsEpreuve { Salles = ["001"] }, []);
        Assert.Equal(12, r.NonPlaces.Count);
        Assert.Contains("Capacité insuffisante", r.NonPlaces[0].Raison);
    }

    [Fact]
    public void Regroupement_par_specialite_passee()
    {
        var eleves = Terminales();
        Assert.True(RepartitionEpreuve.AvecSpecialites(Spe1, eleves));
        Assert.False(RepartitionEpreuve.AvecSpecialites(Philo, eleves));
        Assert.Equal("SES", RepartitionEpreuve.SpecialitePassee(eleves[25], Spe1));

        var r = RepartitionEpreuve.Repartir(eleves, Salles, Spe1, new OptionsEpreuve { Salles = ["001", "002", "003"], RegrouperParSpecialite = true }, []);
        Assert.Empty(r.NonPlaces);
        Assert.Empty(r.Avertissements);
        // Une spécialité par salle, la plus nombreuse d'abord
        var spe = r.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Select(e => e.Specialite1).Distinct().Single());
        Assert.Equal(new Dictionary<string, string?> { ["001"] = "MATHS", ["002"] = "SES", ["003"] = "SVT" }, spe);
        Assert.Equal([20, 10, 6], new[] { "001", "002", "003" }.Select(k => r.Distribution[k].Count));

        // Sans l'option : les salles se remplissent dans l'ordre, spécialités mêlées
        r = RepartitionEpreuve.Repartir(eleves, Salles, Spe1, new OptionsEpreuve { Salles = ["001", "002", "003"] }, []);
        Assert.Equal(24, r.Distribution["001"].Count);
        Assert.False(r.Distribution.ContainsKey("003"));

        // Pas assez de salles pour séparer : tout le monde est placé, avec un avertissement
        r = RepartitionEpreuve.Repartir(eleves, Salles, Spe1, new OptionsEpreuve { Salles = ["001", "002"], RegrouperParSpecialite = true }, []);
        Assert.Empty(r.NonPlaces);
        Assert.Contains(r.Avertissements, a => a.Contains("plusieurs spécialités"));
    }

    [Fact]
    public void Eleves_a_amenagements_regroupes_en_salle_amenagee()
    {
        var eleves = Terminales();
        foreach (var e in eleves.Take(5)) e.TiersTemps = true;
        var amen = new Salle { Id = "a", Nom = "TT", Capacite = 10, IsAmen = true };
        var r = RepartitionEpreuve.Repartir(eleves, [.. Salles, amen], Philo, new OptionsEpreuve { Salles = ["001", "002", "TT"], SeuilSalleSeparee = 4 }, []);
        Assert.Empty(r.NonPlaces);
        Assert.Equal(["t00", "t01", "t02", "t03", "t04"], r.Distribution["TT"].Select(e => e.Id).Order());
    }

    [Fact]
    public void Capacite_partagee_avec_les_autres_epreuves_au_meme_moment()
    {
        var eleves = Terminales();
        var a = Philo;
        var b = new Epreuve { Id = "lv", Nom = "Langue", Categorie = "BAC", Date = a.Date, Heure = a.Heure, HeureTT = a.HeureTT, DureeStd = 120, DureeTT = 160, Classes = ["TG2"] };
        a.Classes = ["TG1"];
        var parEpreuve = new Dictionary<string, Dictionary<string, List<string>>> { ["lv"] = new() { ["001"] = eleves.Where(e => e.Classe == "TG2").Select(e => e.Id).ToList() } };
        var vue = new VueSession("Bac blanc", eleves, [a, b], [], parEpreuve);
        var autour = RepartitionEpreuve.OccupationAutour(vue, a, null);
        var r = RepartitionEpreuve.Repartir(eleves, Salles, a, new OptionsEpreuve { Salles = ["001", "002"] }, autour);
        // 18 élèves de TG2 en 001 pendant la langue : il n'y reste que 6 places pour les 18 de TG1
        Assert.Equal(6, r.Distribution["001"].Count);
        Assert.Equal(12, r.Distribution["002"].Count);
    }

    [Fact]
    public void Salle_de_chaque_epreuve_dans_les_convocations_et_les_surveillances()
    {
        var eleves = Terminales();
        var exams = new List<Epreuve> { Philo, Spe1, GrandOral };
        var session = new Dictionary<string, List<string>> { ["001"] = eleves.Take(24).Select(e => e.Id).ToList(), ["002"] = eleves.Skip(24).Select(e => e.Id).ToList() };
        var parEpreuve = new Dictionary<string, Dictionary<string, List<string>>>
        {
            ["philo"] = new() { ["Salle polyvalente"] = eleves.Select(e => e.Id).ToList() },
            ["spe1"] = Ids(RepartitionEpreuve.Repartir(eleves, Salles, exams[1], new OptionsEpreuve { Salles = ["001", "002", "003"], RegrouperParSpecialite = true }, [])),
        };
        var v = new VueSurveillance { Nom = "BAC", Eleves = eleves, Epreuves = exams, Distribution = session, ParEpreuve = parEpreuve };

        // Élève de SVT : polyvalente le jour 1, 003 le jour 2, sa salle habituelle (002) le jour 3
        var svt = eleves[32];
        Assert.Equal(["Salle polyvalente", "003", "002"], Convocations.Eleve(v, svt).Select(l => l.Salle));

        // Surveillances : postes dans les salles réellement utilisées par chaque épreuve
        var postes = Surveillance.Besoins(v, Salles, 1, 0);
        Assert.Equal(["Salle polyvalente"], postes.Where(p => p.ExamIdx == 0).Select(p => p.Salle).Distinct());
        Assert.Equal(["001", "002", "003"], postes.Where(p => p.ExamIdx == 1).Select(p => p.Salle).Distinct().Order());
        Assert.Equal(["001", "002"], postes.Where(p => p.ExamIdx == 2).Select(p => p.Salle).Distinct().Order());

        // Planning des salles : la polyvalente sert à la philosophie, pas à l'épreuve du jour 3
        Assert.True(GrilleSurveillance.ActivePour(exams[0], Poly, v));
        Assert.False(GrilleSurveillance.ActivePour(exams[0], S001, v));
        Assert.Contains(GrilleSurveillance.SallesActives(Salles, v), r => r.Nom == "Salle polyvalente");

        // Contrôle avant publication : élèves non placés pour l'épreuve répartie à part
        parEpreuve["philo"]["Salle polyvalente"].RemoveAt(0);
        var idx = Inscriptions.IndexSalles(session, parEpreuve);
        Assert.Null(Inscriptions.SalleDe(eleves[0].Id, exams[0], idx));
        Assert.Equal("001", Inscriptions.SalleDe(eleves[0].Id, exams[2], idx));
    }

    [Fact]
    public void La_repartition_de_la_session_ignore_les_epreuves_reparties_a_part()
    {
        var eleves = Terminales();
        var exams = new List<Epreuve> { Philo, GrandOral };
        var parEpreuve = new Dictionary<string, Dictionary<string, List<string>>> { ["philo"] = new() { ["Salle polyvalente"] = eleves.Select(e => e.Id).ToList() } };
        // La polyvalente est la seule salle du niveau : elle reste libre pour la session le jour 3 (pas de conflit avec la philosophie)
        var r = Repartition.Repartir(eleves, [Poly], exams, new Dictionary<string, List<string>>(), parEpreuve: parEpreuve);
        Assert.Empty(r.NonPlaces);
        Assert.Equal(36, r.Distribution["Salle polyvalente"].Count);
    }

    [Fact]
    public void Enregistrement_dans_la_session_et_export_au_format_du_site()
    {
        using var env = new TestEnv();
        var sc = (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "controles-site.json")))!["scenarios"] as JsonArray)![0]!;
        var chemin = Path.Combine(env.Root, "projet.json");
        File.WriteAllText(chemin, sc["projet"]!.ToJsonString());
        var journal = new Journal(env.Db);
        var refe = new Referentiel(env.Db, env.Backups, journal);
        refe.Reprendre(chemin);
        var org = new Organisation(env.Db, refe, journal);
        var c = org.Charger();
        var e = c.Epreuves.First(x => RepartitionEpreuve.Candidats(c.Eleves, x).Count > 0);
        var salle = c.Salles[0].Nom;
        var r = Organisation.CalculerEpreuve(c, e, [.. c.Salles.Select(s => s.Nom)], true);
        Assert.True(r.Places > 0);
        org.AppliquerEpreuve(e, r);

        c = org.Charger();
        Assert.True(c.ParEpreuve.ContainsKey(e.Id));
        Assert.Equal(r.Places, c.ParEpreuve[e.Id].Values.Sum(l => l.Count));
        Assert.Contains(journal.Search(), j => j.Action == "Répartition de l'épreuve");

        // Export au format du site puis reprise : la répartition de l'épreuve est conservée
        var export = Path.Combine(env.Root, "export.json");
        refe.Exporter(export);
        refe.Reprendre(export);
        Assert.Equal(r.Places, org.Charger().ParEpreuve[e.Id].Values.Sum(l => l.Count));

        // Garder les salles de l'épreuve pour toute la session : elles deviennent les salles habituelles
        var propre = org.Charger().ParEpreuve[e.Id];
        Assert.Equal(r.Places, org.GarderPourLaSession(e));
        c = org.Charger();
        Assert.False(c.ParEpreuve.ContainsKey(e.Id));
        foreach (var (sal, ids) in propre) Assert.All(ids, id => Assert.Contains(id, c.Distribution[sal]));
        org.AppliquerEpreuve(e, r);

        // Retour à la salle habituelle
        org.EnregistrerEpreuve(e, null);
        Assert.Empty(org.Charger().ParEpreuve);
        Assert.NotNull(salle);
    }

    [Fact]
    public void Explication_quand_personne_ne_compose()
    {
        var troisiemes = Enumerable.Range(0, 3).Select(i => new Eleve { Id = $"d{i}", Nom = $"N{i}", Prenom = "P", Classe = "3A" }).ToList();
        Epreuve Blanc(params string[] classes) => new() { Id = "b", Nom = "Maths blanc", Categorie = "BLANC", Date = "2027-01-10", Heure = "08:00", DureeStd = 120, DureeTT = 160, Classes = [.. classes] };
        Assert.Contains("sans classe choisie", Inscriptions.PourquoiPersonne(Blanc(), troisiemes));
        Assert.Contains("ne correspond", Inscriptions.PourquoiPersonne(Blanc("3B"), troisiemes));
        Assert.Null(Inscriptions.PourquoiPersonne(Blanc("3A"), troisiemes));
        var sansDate = Blanc("3A"); sansDate.Date = "";
        Assert.Contains("date ou heure", Inscriptions.PourquoiPersonne(sansDate, troisiemes));
        var bac = Blanc(); bac.Categorie = "BAC";
        Assert.Contains("aucun élève de la session n'est de ce niveau", Inscriptions.PourquoiPersonne(bac, troisiemes));
        // Rien à placer : le moteur ne place personne et ne signale aucun non placé
        var r = Repartition.Repartir(troisiemes, Salles, [Blanc()], new Dictionary<string, List<string>>());
        Assert.Equal(0, r.Places);
        Assert.Empty(r.NonPlaces);
    }

    [Fact]
    public void Salles_de_l_epreuve_gardees_pour_toute_la_session()
    {
        var session = new Dictionary<string, List<string>> { ["001"] = ["a", "b", "c"], ["002"] = ["d"] };
        var propre = new Dictionary<string, List<string>> { ["101"] = ["a", "e"], ["002"] = ["b"] };
        var d = Organisation.FusionnerDansSession(session, propre);
        Assert.Equal(["c"], d["001"]);
        Assert.Equal(["d", "b"], d["002"]);
        Assert.Equal(["a", "e"], d["101"]);
        // Une seule salle par élève
        Assert.Equal(5, d.Values.SelectMany(x => x).Distinct().Count());
        Assert.Equal(5, d.Values.Sum(x => x.Count));
    }

    [Fact]
    public void Les_secondes_d_un_examen_blanc_sont_reparties()
    {
        var secondes = Enumerable.Range(0, 30).Select(i => new Eleve { Id = $"s{i}", Nom = $"S{i}", Prenom = "P", Classe = i < 15 ? "2ndA" : "2nd B" }).ToList();
        var francais = new Epreuve { Id = "fr", Nom = "Français", Categorie = "BLANC", Date = "2027-01-12", Heure = "08:00", HeureTT = "08:00", DureeStd = 120, DureeTT = 160, Classes = ["2ndA", "2ndB"] };
        Assert.Null(Inscriptions.PourquoiPersonne(francais, secondes));
        // Salles désignées pour d'autres niveaux : les classes hors 3e / 1re / Tle peuvent utiliser toutes les salles
        var r = Repartition.Repartir(secondes, Salles, [francais], new Dictionary<string, List<string>>());
        Assert.Empty(r.NonPlaces);
        Assert.Equal(30, r.Places);
        Assert.Equal(30, RepartitionEpreuve.Repartir(secondes, Salles, francais, new OptionsEpreuve { Salles = ["001", "002"] }, []).Places);
    }

    [Fact]
    public void Amenagements_de_specialites_differentes_dans_la_meme_salle_separee()
    {
        var eleves = Terminales();
        foreach (var i in new[] { 0, 1, 20, 21, 30 }) eleves[i].TiersTemps = true;
        var r = RepartitionEpreuve.Repartir(eleves, Salles, Spe1,
            new OptionsEpreuve { Salles = ["001", "002", "003", "Salle polyvalente"], RegrouperParSpecialite = true, SeuilSalleSeparee = 1 }, []);
        Assert.Empty(r.NonPlaces);
        var tt = Assert.Single(r.Distribution, kv => kv.Value.Any(s => s.TiersTemps));
        Assert.All(tt.Value, s => Assert.True(s.TiersTemps));
    }
}
