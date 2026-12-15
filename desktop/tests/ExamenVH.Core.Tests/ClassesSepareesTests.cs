using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>Option « ne pas mélanger les classes » de la répartition (mêmes cas que tests/classes-separees.test.ts du site).</summary>
public class ClassesSepareesTests
{
    private static int _n;
    private static List<Eleve> Classe(string classe, int taille, int tt = 0) => Enumerable.Range(0, taille).Select(i => new Eleve
    {
        Id = $"e{Interlocked.Increment(ref _n)}", Nom = $"NOM{_n:0000}", Prenom = "P", Classe = classe, Sexe = "F", TiersTemps = i < tt,
    }).ToList();

    private static readonly List<Epreuve> Dnb =
    [
        new() { Id = "fr", Nom = "Français", Categorie = "DNB", Date = "2026-05-11", Heure = "08:30", HeureTT = "08:30", DureeStd = 180, DureeTT = 240 },
        new() { Id = "ma", Nom = "Mathématiques", Categorie = "DNB", Date = "2026-05-11", Heure = "14:00", HeureTT = "14:00", DureeStd = 120, DureeTT = 160 },
    ];

    private static Salle S(string nom, int cap, bool tt = false) => new() { Id = nom, Nom = nom, Capacite = cap, IsTT = tt };
    private static readonly List<Salle> Quatre = [S("101", 20), S("102", 20), S("103", 20), S("104", 20)];
    private static List<Eleve> Trois() => [.. Classe("3A", 18), .. Classe("3B", 14), .. Classe("3C", 10)];
    private static Dictionary<string, List<string>> ClassesPar(ResultatRepartition r) =>
        r.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Select(e => e.Classe).Distinct().Order().ToList());
    private static ResultatRepartition Session(List<Eleve> el, List<Salle> salles, bool separees) =>
        Repartition.Repartir(el, salles, Dnb, new Dictionary<string, List<string>>(), options: new OptionsRepartition { ClassesSeparees = separees });

    [Fact]
    public void Sans_option_les_classes_se_melangent()
    {
        var r = Session(Trois(), Quatre, false);
        Assert.Empty(r.NonPlaces);
        Assert.Contains(ClassesPar(r).Values, c => c.Count > 1);
    }

    [Fact]
    public void Avec_option_une_seule_classe_par_salle()
    {
        var r = Session(Trois(), Quatre, true);
        Assert.Empty(r.NonPlaces);
        Assert.Empty(r.Avertissements);
        Assert.All(ClassesPar(r).Values, c => Assert.Single(c));
        Assert.Equal(3, r.Distribution.Count);
    }

    [Fact]
    public void Classe_plus_grande_qu_une_salle_sur_plusieurs_salles()
    {
        var r = Session([.. Classe("3A", 28), .. Classe("3B", 12)], Quatre, true);
        Assert.Empty(r.NonPlaces);
        Assert.Empty(r.Avertissements);
        Assert.Equal(2, ClassesPar(r).Values.Count(c => c[0] == "3A"));
        Assert.All(ClassesPar(r).Values, c => Assert.Single(c));
    }

    [Fact]
    public void Pas_assez_de_salles_tout_le_monde_place_et_salle_signalee()
    {
        var r = Session(Trois(), [S("101", 24), S("102", 24)], true);
        Assert.Empty(r.NonPlaces);
        Assert.Contains(r.Avertissements, w => w.Contains("ensemble") && w.Contains("séparer les classes"));
    }

    [Fact]
    public void Salle_separee_des_amenagements_regroupe_plusieurs_classes()
    {
        var r = Session([.. Classe("3A", 16, 3), .. Classe("3B", 16, 2)], [S("101", 20), S("102", 20), S("TT", 10, true)], true);
        Assert.Empty(r.NonPlaces);
        Assert.Empty(r.Avertissements);
        var c = ClassesPar(r);
        Assert.Equal(["3A", "3B"], c["TT"]);
        Assert.Single(c["101"]);
        Assert.Single(c["102"]);
    }

    private static Epreuve Philo => new() { Id = "philo", Nom = "Philosophie", Categorie = "BAC", Date = "2027-06-15", Heure = "08:00", HeureTT = "08:00", DureeStd = 240, DureeTT = 320 };

    [Fact]
    public void Epreuve_une_classe_par_salle()
    {
        var el = new List<Eleve>([.. Classe("TG1", 15), .. Classe("TG2", 12)]);
        var salles = new List<Salle> { S("001", 30), S("002", 30) };
        var r = RepartitionEpreuve.Repartir(el, salles, Philo, new OptionsEpreuve { Salles = ["001", "002"], ClassesSeparees = true }, []);
        Assert.Empty(r.NonPlaces);
        Assert.Empty(r.Avertissements);
        Assert.Equal(["TG1"], ClassesPar(r)["001"]);
        Assert.Equal(["TG2"], ClassesPar(r)["002"]);
        var sans = RepartitionEpreuve.Repartir(el, salles, Philo, new OptionsEpreuve { Salles = ["001", "002"] }, []);
        Assert.Equal(["001"], sans.Distribution.Keys);
        var une = RepartitionEpreuve.Repartir(el, salles, Philo, new OptionsEpreuve { Salles = ["001"], ClassesSeparees = true }, []);
        Assert.Empty(une.NonPlaces);
        Assert.Contains(une.Avertissements, w => w.Contains("classes TG1, TG2 ensemble"));
    }

    [Fact]
    public void Reglage_partage_avec_le_site()
    {
        var e = new Etablissement { AutresParametres = """{"papSeuilSalle":5}""" };
        Assert.False(DonneesSession.ClassesSeparees(e));
        DonneesSession.FixerClassesSeparees(e, true);
        Assert.True(DonneesSession.ClassesSeparees(e));
        Assert.Contains("\"classesSeparees\":true", e.AutresParametres);
        Assert.Equal(5, DonneesSession.SeuilSalleSeparee(e));
    }
}
