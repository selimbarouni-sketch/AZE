using System.Text.Json.Nodes;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Comparaison avec le moteur de surveillance du site : Donnees/surveillance-site.json a été calculé par
/// src/domain/surveillance.ts (generateSurveillance, buildNeeds, teacherDuties) sur les mêmes projets.
/// </summary>
public class PariteSurveillanceTests
{
    private static JsonArray Scenarios() =>
        (JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "surveillance-site.json")))!["scenarios"] as JsonArray)!;

    public static IEnumerable<object[]> Noms() => Scenarios().Select((s, i) => new object[] { i, s!["nom"]!.GetValue<string>() });

    private static (ContexteSurveillance C, JsonObject Sc) Charger(int i)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var p = WebProject.Import((JsonObject)sc["projet"]!.DeepClone());
        return (Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement), sc);
    }

    private static List<string> L(JsonNode? n) => n!.AsArray().Select(x => x!.GetValue<string>()).ToList();

    [Theory, MemberData(nameof(Noms))]
    public void Besoins_identiques_au_site(int i, string nom)
    {
        var (c, sc) = Charger(i);
        var obtenu = Surveillance.Besoins(c).Select(x => $"{x.Cle}|{x.Epreuve}|{x.Date}|{x.Debut}-{x.Fin}|{x.Manuel.ToString().ToLowerInvariant()}|{string.Join(",", x.ExamIdxs)}").ToList();
        Assert.Equal(L(sc["attendu"]!["besoins"]), obtenu);
        Assert.NotEmpty(nom);
    }

    [Theory, MemberData(nameof(Noms))]
    public void Affectations_identiques_au_site(int i, string nom)
    {
        var (c, sc) = Charger(i);
        var o = sc["options"]!;
        var mode = o["mode"]?.GetValue<string>() == "reequilibrer" ? ModeSurveillance.Reequilibrer : ModeSurveillance.Completer;
        var r = Surveillance.Generer(c, mode, o["volantWeight"]?.GetValue<double>() ?? Surveillance.PoidsVolantParDefaut, o["passes"]?.GetValue<int>() ?? 40);
        var att = sc["attendu"]!;
        Assert.Equal(L(att["planning"]), r.Planning.Select(kv => $"{kv.Key}={kv.Value}").ToList());
        Assert.Equal(att["changements"]!.GetValue<int>(), r.Changements.Count);
        Assert.Equal(L(att["parEnseignant"]), r.Rapport.ParEnseignant.Select(x => $"{x.Nom}:{x.Nombre}:{x.Minutes}:{x.Volants}:{x.MinutesVolant}").ToList());
        Assert.Equal(L(att["sansSurveillance"]), r.Rapport.SansSurveillance);
        Assert.Equal(L(att["nonCouverts"]), r.Rapport.NonCouverts.Select(u => $"{u.Poste.Cle}|{string.Join(";", u.Raisons.Select(kv => $"{kv.Key}={kv.Value}"))}").ToList());
        Assert.Equal(att["couverts"]!.GetValue<int>(), r.Rapport.Couverts);
        Assert.Equal(att["minMinutes"]!.GetValue<int>(), r.Rapport.MinMinutes);
        Assert.Equal(att["maxMinutes"]!.GetValue<int>(), r.Rapport.MaxMinutes);
        var c2 = new ContexteSurveillance
        {
            Session = new VueSurveillance { Nom = c.Session.Nom, Eleves = c.Session.Eleves, Epreuves = c.Session.Epreuves, Distribution = c.Session.Distribution, Planning = r.Planning, Verrous = c.Session.Verrous, Oraux = c.Session.Oraux, OralConfig = c.Session.OralConfig },
            Salles = c.Salles, Enseignants = c.Enseignants, NbSurv = c.NbSurv, NbVolants = c.NbVolants, PauseMin = c.PauseMin, Autres = c.Autres,
        };
        Assert.Equal(L(att["services"]), c.Enseignants.Take(5).Select(t => string.Join(",", Surveillance.SurveillancesDe(c2, Surveillance.NomEnseignant(t)).Select(d => d.Cle))).ToList());
        Assert.NotEmpty(nom);
    }
}

public class SurveillanceTests
{
    [Fact]
    public void Cles_du_planning()
    {
        Assert.Equal(new CleSurveillance(2, "Salle_A", false, TypeCreneau.Tt, 1, 0), CleSurveillance.Lire("2_Salle_A_tt_1_0"));
        Assert.Equal(new CleSurveillance(0, null, true, TypeCreneau.Std, 3, 1), CleSurveillance.Lire("0_VOLANT_3_1"));
        Assert.Equal(new CleSurveillance(0, null, true, TypeCreneau.Std, 0, 2), CleSurveillance.Lire("0_VOLANT_std_0_2"));
        Assert.Null(CleSurveillance.Lire("x_101_std_0_0"));
        Assert.Null(CleSurveillance.Lire("0_101_abc_0_0"));
    }

    [Fact]
    public void Planning_reecrit_sans_changer_les_valeurs_inchangees()
    {
        var d = """{"planning":{"0_101_std_0_0":17,"1_101_std_0_0":"A","2_x":""},"planningLocks":{"0_101_std_0_0":true}}""";
        var p = DonneesSession.Planning(d);
        Assert.Equal(["0_101_std_0_0", "1_101_std_0_0"], p.Keys);
        Assert.Equal("17", p["0_101_std_0_0"]);
        p["1_101_std_0_0"] = "B";
        var o = DonneesSession.Objet(DonneesSession.AvecPlanning(d, p))["planning"]!;
        Assert.Equal(17, o["0_101_std_0_0"]!.GetValue<int>());
        Assert.Equal("B", o["1_101_std_0_0"]!.GetValue<string>());
        Assert.True(DonneesSession.VerrousPlanning(d)["0_101_std_0_0"]);
        Assert.Empty(DonneesSession.VerrousPlanning(DonneesSession.AvecVerrouPlanning(d, "0_101_std_0_0", false)));
    }

    [Fact]
    public void Disponibilites()
    {
        var t = new ExamenVH.Core.Data.Enseignant
        {
            Nom = "A", IndisponibilitesHebdo = [new PlageHebdo { Weekday = 1, Start = "00:00", End = "23:59", Label = "TP" }],
            Indisponibilites = [new PlageDatee { Date = "2027-06-15", Start = "08:00", End = "10:00" }],
        };
        Assert.Equal("Indisponible le lundi (TP)", Surveillance.RegleDisponibilite(t, "2027-06-14", 480, 600));
        Assert.Equal("Indisponible (08:00-10:00)", Surveillance.RegleDisponibilite(t, "2027-06-15", 540, 600));
        Assert.Null(Surveillance.RegleDisponibilite(t, "2027-06-15", 600, 660));
        t.Disponibilite = "morning";
        Assert.Equal("Indisponible l'après-midi", Surveillance.RegleDisponibilite(t, "2027-06-16", 720, 840));
    }
}

/// <summary>Planning saisi à la main, salle par salle (PlanningRooms / PlanningProfs du site).</summary>
public class GrilleSurveillanceTests
{
    private static ExamenVH.Core.Data.Enseignant Prof(string nom, string prenom, string mat) => new() { Id = nom, Nom = nom, Prenom = prenom, Matiere = mat };

    private static ContexteSurveillance Contexte(Dictionary<string, string>? planning = null, List<ExamenVH.Core.Data.Eleve>? eleves = null, List<VueSurveillance>? autres = null)
    {
        var exams = new List<ExamenVH.Core.Data.Epreuve>
        {
            new() { Id = "e0", Nom = "Mathématiques", Categorie = "DNB", Date = "2027-06-14", Heure = "08:00", DureeStd = 120, DureeTT = 160 },
            new() { Id = "e1", Nom = "Français", Categorie = "DNB", Date = "2027-06-14", Heure = "09:00", DureeStd = 60, DureeTT = 80 },
        };
        return new ContexteSurveillance
        {
            Session = new VueSurveillance
            {
                Nom = "DNB", Epreuves = exams, Eleves = eleves ?? [], Planning = planning ?? [],
                Distribution = new() { ["B12"] = ["1"], ["TT1"] = ["2"], ["Vide"] = [] },
            },
            Salles =
            [
                new() { Id = "1", Nom = "B12", Capacite = 30 }, new() { Id = "2", Nom = "TT1", Capacite = 10, IsTT = true },
                new() { Id = "3", Nom = "Vide", Capacite = 10 }, new() { Id = "4", Nom = "Hall", Capacite = 10, IsSpecial = true },
            ],
            Enseignants = [Prof("DURAND", "Paul", "Mathématiques"), Prof("MARTIN", "Léa", "Lettres"), Prof("BLANC", "Ana", "Anglais")],
            NbSurv = 2, NbVolants = 1, Autres = autres ?? [],
        };
    }

    [Fact]
    public void Salles_colonnes_et_cases()
    {
        var c = Contexte();
        Assert.Equal(["TT1", "B12", "Hall"], GrilleSurveillance.SallesActives(c.Salles, c.Session.Distribution).Select(r => r.Nom));
        var cols = GrilleSurveillance.Colonnes(c.Session.Epreuves[0]);
        Assert.Equal(["08:00 → 10:00", "10:00 → 10:40"], cols.Select(x => x.Libelle));
        var std = GrilleSurveillance.Cases(c.Session.Epreuves[0], c.Salles[0], cols);
        Assert.Equal([(true, 1), (false, 1)], std.Select(x => (x.Creneau is not null, x.Etendue)));
        var tt = GrilleSurveillance.Cases(c.Session.Epreuves[0], c.Salles[1], cols);
        Assert.Equal([(true, 2)], tt.Select(x => (x.Creneau is not null, x.Etendue)));
    }

    [Fact]
    public void Conflits_d_une_affectation()
    {
        var c = Contexte(new() { ["0_B12_std_0_0"] = "MARTIN Léa" });
        Assert.Equal("CONFLIT DE MATIÈRE : Professeur de Mathématiques pour Mathématiques", GrilleSurveillance.Conflit(c, "DURAND Paul", 0, TypeCreneau.Std, 0, "0_B12_std_0_1"));
        // Comme sur le site, la règle de discipline passe avant celle de la dictée du DNB
        Assert.Equal("CONFLIT DE MATIÈRE : Professeur de Lettres pour Français", GrilleSurveillance.Conflit(c, "MARTIN Léa", 1, TypeCreneau.Std, 0, "1_B12_std_0_0"));
        Assert.Equal("DÉJÀ EN SURVEILLANCE : DNB - Salle B12 (Mathématiques)",
            GrilleSurveillance.Conflit(Contexte(new() { ["0_B12_std_0_0"] = "BLANC Ana" }), "BLANC Ana", 1, TypeCreneau.Tt, 0, "1_TT1_tt_0_0"));
        Assert.Null(GrilleSurveillance.Conflit(c, "MARTIN Léa", 0, TypeCreneau.Std, 0, "0_B12_std_0_0"));
        Assert.Null(GrilleSurveillance.Conflit(c, "BLANC Ana", 0, TypeCreneau.Std, 0, "0_B12_std_0_1"));
        // Autre session, même jour, même heure
        var autre = new VueSurveillance { Nom = "BAC", Epreuves = [new() { Nom = "Philosophie", Categorie = "BAC", Date = "2027-06-14", Heure = "08:00", DureeStd = 240 }], Planning = new() { ["0_C1_std_0_0"] = "BLANC Ana" } };
        c = Contexte(autres: [autre]);
        Assert.Equal("DÉJÀ EN SURVEILLANCE : BAC - Salle C1 (Philosophie)", GrilleSurveillance.Conflit(c, "BLANC Ana", 0, TypeCreneau.Std, 0, "0_B12_std_0_1"));
        // Plages de disponibilité et accompagnement
        c = Contexte(eleves: [new() { Id = "1", Nom = "Petit", Prenom = "Jo", Classe = "3A", ProfRepetiteur = "blanc ana" }]);
        Assert.Equal("ACCOMPAGNEMENT : Doit accompagner PETIT pour Mathématiques", GrilleSurveillance.Conflit(c, "BLANC Ana", 0, TypeCreneau.Std, 0, "0_B12_std_0_1"));
        c.Enseignants[1].PlagesDisponibilite = [new() { Date = "2027-06-15", Start = "08:00", End = "12:00" }];
        Assert.Equal("Indisponible ce jour (pas de plage définie)", GrilleSurveillance.Conflit(c, "MARTIN Léa", 0, TypeCreneau.Std, 0, "k"));
    }

    [Fact]
    public void Choix_accompagnateurs_disponibles_et_charges()
    {
        var eleves = new List<ExamenVH.Core.Data.Eleve> { new() { Id = "1", Nom = "Petit", Prenom = "Jo", Classe = "3A", ProfRepetiteur = "BLANC Ana" } };
        var c = Contexte(new() { ["0_B12_std_0_0"] = "MARTIN Léa", ["0_VOLANT_std_0_0"] = "DURAND Paul" }, eleves);
        Assert.Equal(["MARTIN Léa"], GrilleSurveillance.Choix(c, c.Enseignants, 0, TypeCreneau.Std, 0, "0_B12_std_0_0", "MARTIN Léa").Select(GrilleSurveillance.Nom).Where(n => n == "MARTIN Léa"));
        Assert.DoesNotContain("DURAND Paul", GrilleSurveillance.Choix(c, c.Enseignants, 0, TypeCreneau.Std, 0, "0_B12_std_0_1", null).Select(GrilleSurveillance.Nom));
        var cols = GrilleSurveillance.Colonnes(c.Session.Epreuves[0]);
        Assert.Equal(["BLANC ANA (Pour PETIT)"], GrilleSurveillance.Accompagnateurs(c, 0, cols[0]));
        var charges = GrilleSurveillance.Charges(c);
        Assert.Equal(120, charges["MARTIN Léa"]);
        Assert.Equal(0, charges["DURAND Paul"]);
        Assert.Equal(120, charges["BLANC Ana"]); // accompagnement : maths 08:00-10:00 et français 09:00-10:00, fusionnés
        Assert.Empty(GrilleSurveillance.Disponibles(c, c.Enseignants, 0, cols[0], charges)!);
        Assert.Null(GrilleSurveillance.Disponibles(c, c.Enseignants, 0, cols[1], charges));
        Assert.Equal(120, GrilleSurveillance.ChargesSynthese(c)["MARTIN Léa"]);
        Assert.Equal(120, GrilleSurveillance.ChargesBilan(c)["MARTIN Léa"]);
    }
}

/// <summary>Exports PDF et Excel des surveillances : produits sans erreur, lisibles, avec le bon nombre de pages.</summary>
public class RapportsSurveillanceTests
{
    [Fact]
    public void Tous_les_exports_sont_produits()
    {
        var sc = (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "surveillance-site.json")))!["scenarios"] as JsonArray)![0]!;
        var p = WebProject.Import((JsonObject)sc["projet"]!.DeepClone());
        var c = Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement);
        var r = Surveillance.Generer(c);
        c = new ContexteSurveillance
        {
            Session = new VueSurveillance { Nom = c.Session.Nom, Eleves = c.Session.Eleves, Epreuves = c.Session.Epreuves, Distribution = c.Session.Distribution, Planning = r.Planning, Verrous = c.Session.Verrous },
            Salles = c.Salles, Enseignants = c.Enseignants, NbSurv = c.NbSurv, NbVolants = c.NbVolants, PauseMin = c.PauseMin, Autres = c.Autres,
        };
        var e = new ExamenVH.Core.Rapports.EntetePdf("LFI Victor Hugo – Djerba", "Session d'essai", "2026-2027", "DNB", false, NomChef: "M. le Proviseur", CiviliteChef: "Le Proviseur");
        // EVH_RAPPORTS : dossier où garder les documents produits (contrôle visuel)
        var garder = Environment.GetEnvironmentVariable("EVH_RAPPORTS");
        var dir = garder ?? Path.Combine(Path.GetTempPath(), "evh-rapports-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        try
        {
            var besoins = Surveillance.Besoins(c);
            var rap = Surveillance.Rapport(c, c.Session.Planning, besoins);
            var f = (string n) => Path.Combine(dir, n);
            ExamenVH.Core.Rapports.RapportsSurveillance.RecapPdf(f("recap.pdf"), e, c, rap);
            ExamenVH.Core.Rapports.RapportsSurveillance.TableauService(f("service.pdf"), e, c);
            ExamenVH.Core.Rapports.RapportsSurveillance.Emargement(f("emargement.pdf"), e, c, besoins);
            Assert.True(ExamenVH.Core.Rapports.RapportsSurveillance.PlanningMatriciel(f("matriciel.pdf"), e, c, [0], false, true));
            Assert.True(ExamenVH.Core.Rapports.RapportsSurveillance.PlanningMatriciel(f("matriciel-a3.pdf"), e, c, [0], true, false));
            ExamenVH.Core.Rapports.RapportsSurveillance.SyntheseHeures(f("synthese.pdf"), e, c);
            ExamenVH.Core.Rapports.RapportsSurveillance.PlanningVertical(f("vertical.pdf"), e, c);
            Assert.True(ExamenVH.Core.Rapports.RapportsSurveillance.MatriceA3(f("matrice-a3.pdf"), e, c, true));
            ExamenVH.Core.Rapports.RapportsSurveillance.Excel(f("surveillances.xlsx"), c, rap, besoins);
            foreach (var pdf in Directory.GetFiles(dir, "*.pdf"))
            {
                using var d = PdfSharp.Pdf.IO.PdfReader.Open(pdf, PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import);
                Assert.True(d.PageCount >= 1, pdf);
            }
            // Une page par épreuve + le bilan
            using (var m = PdfSharp.Pdf.IO.PdfReader.Open(f("matriciel.pdf"), PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import))
                Assert.True(m.PageCount >= c.Session.Epreuves.Count + 1);
            using var wb = new ClosedXML.Excel.XLWorkbook(f("surveillances.xlsx"));
            Assert.Equal(["Affectations", "Service enseignants", "Postes vacants"], wb.Worksheets.Select(w => w.Name));
            Assert.Equal(r.Planning.Count(kv => kv.Value.Length > 0) + 1, wb.Worksheet(1).LastRowUsed()!.RowNumber());
        }
        finally { if (garder is null) Directory.Delete(dir, true); }
    }
}
