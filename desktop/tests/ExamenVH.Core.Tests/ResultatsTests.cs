using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>Calculs des résultats (ResultsImport, ResultsAnalysis, ResultsDatavis, ResultsReleves, ResultsSimul) : valeurs calculées à la main.</summary>
public class ResultatsCalculsTests
{
    private static Eleve E(string nom, string classe, string sexe, params (string K, double V)[] notes) =>
        new() { Id = nom, Nom = nom, Prenom = "P" + nom, Classe = classe, Sexe = sexe, Notes = notes.ToDictionary(n => n.K, n => (double?)n.V) };

    // A : fr 12, math 14, hg 10, svt 15, pc 13, oral 16, moyenne annuelle 12,5
    private static readonly Eleve A = E("ALPHA", "3A", "F", ("fr", 12), ("math", 14), ("hg", 10), ("svt", 15), ("pc", 13), ("oral", 16), ("genAvg", 12.5));
    // B : HG 12 et EMC 16, sciences globales 14
    private static readonly Eleve B = E("BRAVO", "3A", "M", ("fr", 15), ("math", 15), ("hg", 12), ("emc", 16), ("sciences", 14), ("oral", 15), ("genAvg", 15));
    private static readonly Eleve C = E("CHARLIE", "3B", "F");

    [Fact]
    public void Notes_hg_emc_et_sciences()
    {
        Assert.Equal(10, Resultats.NoteHgEmc(A, false));
        Assert.Equal(12, Resultats.NoteHgEmc(B, false));
        Assert.Equal(13, Resultats.NoteHgEmc(B, true)); // (12 × 1,5 + 16 × 0,5) / 2
        Assert.Null(Resultats.NoteHgEmc(C, true));
        Assert.Equal(14, Resultats.Sciences(A));
        Assert.Null(Resultats.Sciences(B));
        Assert.Equal(14, Resultats.SciencesReleve(B));
        Assert.Equal(12.5, Resultats.MoyenneGeneraleApercu(A, false)); // (12 + 14 + 10 + 14) / 4
        Assert.Equal(14, Resultats.MoyenneGenerale(B, false)); // (15 + 15 + 12) / 3
    }

    [Fact]
    public void Moyennes_finales_et_mentions()
    {
        // (12,5 × 20 + 12 + 14 + 10 + 14 + 16) / 40 = 316 / 40
        Assert.Equal(7.9, Resultats.FinaleReleve(A, false), 10);
        Assert.Equal("Refusé", Resultats.MentionReleve(7.9));
        Assert.Equal(7.9, Resultats.FinaleSimul(A, false, "DNB Blanc"));
        Assert.Equal("Refusé", Resultats.Mention(7.9).Texte);
        Assert.Equal(13.2, Resultats.MoyenneEpreuves(A, false), 10); // 66 / 5
        // Autres examens : moyenne de toutes les notes, 92,5 / 7 = 13,214…
        Assert.Equal(13.21, Resultats.FinaleSimul(A, false, "Examens blancs"));
        Assert.Equal("Admis (AB)", Resultats.Mention(13.21).Texte);
        // (15 × 20 + 15 + 15 + 13 + 14 + 15) / 40 = 372 / 40
        Assert.Equal(9.3, Resultats.FinaleSimul(B, true, "DNB"));
        Assert.Equal("Second Groupe", Resultats.Mention(9.3).Texte);
        Assert.Equal("Oral possible", Resultats.Mention(9.3).Statut);
        Assert.Equal("Admis (TB)", Resultats.Mention(16).Texte);
        Assert.Equal("Très Bien", Resultats.MentionReleve(16));
        Assert.Equal("Assez Bien", Resultats.MentionReleve(12));
    }

    [Fact]
    public void ToFixed_comme_javascript()
    {
        Assert.Equal("1.00", Resultats.Fixe(1.005, 2));
        Assert.Equal("12.50", Resultats.Fixe(12.5, 2));
        Assert.Equal("3", Resultats.Fixe(2.5, 0));
        Assert.Equal("13.2", Resultats.Fixe(13.2, 1));
        Assert.Equal(12.5, Resultats.NombreJs("12,5"));
        Assert.Equal(14, Resultats.NombreJs(" 14/20"));
        Assert.Null(Resultats.NombreJs("abs"));
    }

    [Fact]
    public void Statistiques_classes_et_sexes()
    {
        var l = new[] { A, B, C };
        var s = Resultats.Statistiques(l, false);
        var fr = s.Single(x => x.Id == "fr");
        Assert.Equal((13.5, 12.0, 15.0, 13.5, 2), (fr.Moyenne, fr.Min, fr.Max, fr.Mediane, fr.Nombre));
        var sci = s.Single(x => x.Id == "sci");
        Assert.Equal((14.0, 1), (sci.Moyenne, sci.Nombre));
        var classes = Resultats.MoyennesParClasse(l, false);
        Assert.Equal([("3A", 13.25), ("3B", 0.0)], classes);
        Assert.Equal((2, 1), Resultats.Sexes(l));
    }

    [Fact]
    public void Import_des_notes_par_intitules_de_colonnes()
    {
        var eleves = new List<Eleve> { E("DUPONT", "3A", "M"), E("MARTIN", "3A", "F") };
        eleves[0].Prenom = "Jean";
        eleves[1].Anonymat = "A12";
        var n = Resultats.ImporterNotes([
            ["Anonymat", "Nom", "Prénom", "Français", "Maths", "HG", "SVT", "Physique", "Techno"],
            ["", "dupont", "Jean", "12,5", "14", "", "15", "", ""],
            ["A12", "", "", "9", "", "11", "", "13", "17"],
            ["", "INCONNU", "", "10", "", "", "", "", ""],
        ], eleves);
        Assert.Equal(2, n);
        Assert.Equal(new Dictionary<string, double?> { ["fr"] = 12.5, ["math"] = 14, ["svt"] = 15 }, eleves[0].Notes);
        Assert.Equal(new Dictionary<string, double?> { ["fr"] = 9, ["hg"] = 11, ["pc"] = 13, ["tech"] = 17 }, eleves[1].Notes);

        Assert.Equal(1, Resultats.ImporterNote([["Nom", "Prénom", "Note"], ["Dupont", "Jean", "16"], ["Martin", "X", "12"]], eleves, "oral", "oral", "note"));
        Assert.Equal(16, eleves[0].Notes["oral"]);
        Assert.Throws<InvalidOperationException>(() => Resultats.ImporterNote([["Nom", "Prénom"]], eleves, "genAvg", "moy"));
    }

    [Fact]
    public void Bordereau_vierge_puis_reimport()
    {
        var eleves = new List<Eleve> { E("DUPONT", "3A", "M"), E("ALBERT", "3A", "F") };
        var b = Notes.Bordereau(eleves, false);
        Assert.Equal(["Anonymat", "Nom", "Prénom", "Classe", "Français", "Mathématiques", "HG", "SVT", "PC", "Technologie", "Oral", "Moyenne générale"], b[0]);
        Assert.Equal("ALBERT", b[1][1]);
        Assert.Contains("EMC", Notes.Bordereau(eleves, true)[0]);
        var rempli = b.Select((l, i) => i == 0 ? l : (IReadOnlyList<string>)l.Take(4).Concat(["10", "11", "12", "13", "14", "15", "", ""]).ToList()).ToList();
        Assert.Equal(2, Resultats.ImporterNotes(rempli, eleves));
        Assert.Equal(new Dictionary<string, double?> { ["fr"] = 10, ["math"] = 11, ["hg"] = 12, ["svt"] = 13, ["pc"] = 14, ["tech"] = 15 }, eleves[0].Notes);
    }

    private static string Texte(PagePdf p) => string.Join(" ", p.Textes.Select(t => t.Str));

    [Fact]
    public void Releves_pochettes_fiches_et_rapport_pdf()
    {
        using var env = new TestEnv();
        var e = new EntetePdf("LFI Victor Hugo – Djerba", "DNB Blanc", "2026-2027", "DNB Blanc", false, NomChef: "M. Directeur", CiviliteChef: "Le Proviseur");
        var l = new[] { B, C, A };
        var r = Path.Combine(env.Root, "releves.pdf");
        Assert.True(DocumentsResultats.Releves(r, e, l, false, "DNB Blanc", "2026-2027", "Djerba"));
        var pages = LecturePdf.Pages(r);
        Assert.Equal(3, pages.Count);
        Assert.Contains("ALPHA", Texte(pages[0])); // ordre classe puis nom
        Assert.Contains("CHARLIE", Texte(pages[2]));
        Assert.Contains("RELEVÉ DE NOTES", Texte(pages[0]));
        Assert.Contains("7.90 / 20", Texte(pages[0]));
        Assert.Contains("REFUSÉ", Texte(pages[0]));
        Assert.Contains("Fait à Djerba", Texte(pages[0]));

        var p = Path.Combine(env.Root, "pochettes.pdf");
        Assert.True(DocumentsResultats.Pochettes(p, e, l, "DNB Blanc", "2026-2027"));
        pages = LecturePdf.Pages(p);
        Assert.Equal(2, pages.Count);
        Assert.Contains("EFFECTIF : 2 ÉLÈVES", Texte(pages[0]));
        Assert.Contains("POCHETTE DIVISIONNELLE", Texte(pages[1]));

        var f = Path.Combine(env.Root, "fiches.pdf");
        Assert.True(DocumentsResultats.FichesSimulation(f, e, [A], false, "DNB Blanc", "2026-2027"));
        Assert.Contains("13.20", Texte(Assert.Single(LecturePdf.Pages(f))));

        var s = Path.Combine(env.Root, "stats.pdf");
        Assert.True(DocumentsResultats.RapportStatistiques(s, e, l, false));
        Assert.Contains("13.50", string.Join(" ", LecturePdf.Pages(s).Select(Texte)));
        Assert.False(DocumentsResultats.Releves(Path.Combine(env.Root, "vide.pdf"), e, [], false, "DNB", "", ""));
    }
}

public class NotesServiceTests
{
    [Fact]
    public void Import_verrous_et_effacement()
    {
        using var env = new TestEnv();
        var sc = (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "controles-site.json")))!["scenarios"] as JsonArray)![0]!;
        var chemin = Path.Combine(env.Root, "projet.json");
        File.WriteAllText(chemin, sc["projet"]!.ToJsonString());
        var journal = new Journal(env.Db);
        var refe = new Referentiel(env.Db, env.Backups, journal);
        refe.Reprendre(chemin);
        var notes = new Notes(env.Db, refe, journal);

        var c = notes.Charger();
        Assert.NotEmpty(c.Eleves);
        var cible = c.Eleves.First(x => x.Nom == x.Nom.ToUpperInvariant()); // le site ne rapproche par nom qu'en majuscules
        var lignes = Notes.Bordereau(c.Eleves, false).Select((l, i) => i == 0 || l[1] != cible.Nom || l[2] != cible.Prenom ? l
            : (IReadOnlyList<string>)l.Take(4).Concat(["12", "14", "10", "15", "13", "", "", ""]).ToList()).ToList();
        Assert.True(notes.Importer(lignes) >= 1);
        var apres = notes.Charger().Eleves.First(x => x.Id == cible.Id);
        Assert.Equal(12, apres.Notes["fr"]);
        Assert.Equal(14, Resultats.Sciences(apres));

        Assert.Equal(1, notes.ImporterOral([["Nom", "Prénom", "Oral"], [cible.Nom, cible.Prenom, "16"]]));
        Assert.Equal(16, notes.Charger().Eleves.First(x => x.Id == cible.Id).Notes["oral"]);

        notes.FixerHgEmcSeparees(true);
        Assert.True(notes.Charger().HgEmcSeparees);

        notes.Verrouiller(Notes.VerrouSaisie, true);
        Assert.True(notes.Charger().SaisieVerrouillee);
        Assert.Throws<InvalidOperationException>(() => notes.EffacerTout());
        notes.Verrouiller(Notes.VerrouSaisie, false);
        notes.Verrouiller(Notes.VerrouSimulation, true);
        Assert.Throws<InvalidOperationException>(() => notes.ImporterMoyennes([["Nom", "Moyenne"], [cible.Nom, "12"]]));
        notes.Verrouiller(Notes.VerrouSimulation, false);

        Assert.Equal(c.Eleves.Count, notes.EffacerTout());
        Assert.All(notes.Charger().Eleves, x => Assert.Empty(x.Notes));
        Assert.Contains(journal.Search(), j => j.Action == "Import" && j.Details.Contains("Notes importées"));
    }
}
