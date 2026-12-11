using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using ExamenVH.Core.Services;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Tests;

internal static class Fichiers
{
    public static string Chemin(string nom) => Path.Combine(AppContext.BaseDirectory, "Donnees", nom);
    public static string Lire(string nom) => File.ReadAllText(Chemin(nom));
}

public class RepriseSiteTests
{
    [Fact]
    public void Reprise_puis_export_sans_perte()
    {
        var source = WebProject.Parse(Fichiers.Lire("projet-v5.json"));
        var p = WebProject.Import(source);
        Assert.Equal(2, p.Sessions.Count);
        Assert.Equal("DNB blanc janvier", p.SessionActive);
        Assert.Equal(3, p.Eleves.Count);
        Assert.Equal(2, p.Epreuves.Count);
        Assert.Single(p.StageCandidats);
        Assert.Equal("LFI Victor Hugo", p.Etablissement.Nom);
        Assert.NotNull(p.Etablissement.Logo);
        Assert.Single(p.JournalSite);

        var export = WebProject.Export(p);
        // Ce que le site a écrit doit se retrouver à l'identique (hors journal, refait à part, et état d'écran)
        foreach (var cle in new[] { "config", "rooms", "teachers", "students", "exams", "distribution", "planning", "incidents", "session", "orals", "corrections", "locked", "schemaVersion" })
            Assert.True(JsonNode.DeepEquals(source[cle], export[cle]), $"{cle} : {source[cle]?.ToJsonString()} ≠ {export[cle]?.ToJsonString()}");
        Assert.True(JsonNode.DeepEquals(source["datasets"]!["Bac blanc"], export["datasets"]!["Bac blanc"]));
        Assert.True(JsonNode.DeepEquals(source["uiState"]!["locked"], export["uiState"]!["locked"]));
        Assert.Equal("DNB blanc janvier", (string?)export["uiState"]!["activeDataset"]);
    }

    [Fact]
    public void Reprise_d_un_ancien_fichier_applique_les_migrations_du_site()
    {
        var p = WebProject.Import(Fichiers.Lire("projet-ancien.json"));
        var s = Assert.Single(p.Sessions);
        Assert.Equal("DNB Blanc", s.Id);
        Assert.Equal("DNB", s.TypeExamen);
        Assert.Equal(StatutsSession.Preparation, s.Statut);
        Assert.Equal("ALPHA", Assert.Single(p.Eleves).Nom);            // élève de démonstration retiré
        Assert.Single(p.Enseignants);
        Assert.True(p.Enseignants[0].ExcluAutoPlanning);
        var salle = Assert.Single(p.Salles);
        Assert.Equal(2, salle.NbSurv);                                   // règle des 2 surveillants
        Assert.StartsWith("ex_", Assert.Single(p.Epreuves).Id);         // identifiant d'épreuve ajouté
        var planning = JsonNode.Parse(s.Donnees)!["planning"]!.AsObject();
        Assert.True(planning.ContainsKey("0_VOLANT_std_1_2"));          // clé de volant corrigée
        Assert.Contains(p.Notes, n => n.Contains("Données fictives"));
        var export = WebProject.Export(p);
        Assert.Equal(2, (int)export["config"]!["nbSurv"]!);
        Assert.Equal(5, (int)export["schemaVersion"]!);
    }

    [Fact]
    public void Fichier_qui_n_est_pas_une_sauvegarde_est_refuse()
    {
        Assert.Throws<InvalidDataException>(() => WebProject.Parse("{\"a\":1}"));
        Assert.Throws<InvalidDataException>(() => WebProject.Parse("pas du json"));
    }

    [Fact]
    public void Reprise_en_base_puis_version_et_export()
    {
        using var env = new TestEnv();
        var refe = new Referentiel(env.Db, env.Backups, new Journal(env.Db));
        var (p, sauvegarde) = refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        Assert.True(File.Exists(sauvegarde));
        Assert.Equal("DNB blanc janvier", refe.SessionActiveId);
        Assert.True(refe.Verrou("teachers"));
        using (var db = env.Db.CreateContext())
        {
            Assert.Equal(3, db.Eleves.Count());
            Assert.Equal("LFI Victor Hugo", db.Etablissements.Single().Nom);
            Assert.Contains(db.Journal, j => j.Action == "Import" && j.Details.Contains("site web"));
        }
        var chemin = Path.Combine(env.Root, "export.json");
        refe.Exporter(chemin);
        var source = WebProject.Parse(Fichiers.Lire("projet-v5.json"));
        var relu = WebProject.Parse(File.ReadAllText(chemin));
        foreach (var cle in new[] { "config", "rooms", "teachers", "students", "exams", "planning", "orals" })
            Assert.True(JsonNode.DeepEquals(source[cle], relu[cle]), cle);

        // Version complète : modifier puis restaurer
        var versions = new Versions(env.Db);
        var v = versions.Create("Après reprise");
        using (var db = env.Db.CreateContext()) { db.Eleves.ExecuteDelete(); }
        versions.Restore(v.Id);
        using (var db = env.Db.CreateContext()) Assert.Equal(3, db.Eleves.Count());
    }

    [Fact]
    public void Base_neuve_a_une_session_et_les_amenagements_par_defaut()
    {
        using var env = new TestEnv();
        var refe = new Referentiel(env.Db, env.Backups, new Journal(env.Db));
        Assert.Equal("Examens blancs", refe.SessionActiveId);
        using var db = env.Db.CreateContext();
        Assert.Equal(12, db.Amenagements.Count());
    }
}

public class SessionsTests
{
    [Fact]
    public void Creer_copier_changer_statut_supprimer()
    {
        using var env = new TestEnv();
        var refe = new Referentiel(env.Db, env.Backups, new Journal(env.Db));
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        var s = refe.Creer("Bac blanc 2", "BAC", "2026-2027", "DNB blanc janvier");
        Assert.Equal(StatutsSession.Brouillon, s.Statut);
        using (var db = env.Db.CreateContext())
        {
            var ex = db.Epreuves.Where(e => e.SessionId == "Bac blanc 2").ToList();
            Assert.Equal(2, ex.Count);
            Assert.DoesNotContain(ex, e => e.Id is "ex_a" or "ex_b");
            Assert.All(db.Eleves.Where(e => e.SessionId == "Bac blanc 2").ToList(), e => Assert.Null(e.Epreuves));
        }
        Assert.Throws<InvalidOperationException>(() => refe.Creer("Bac blanc 2", "BAC", "", null));
        Assert.Throws<InvalidOperationException>(() => refe.ChangerStatut("Bac blanc 2", StatutsSession.Publie));
        Assert.Throws<InvalidOperationException>(() => refe.ChangerStatut("Bac blanc 2", StatutsSession.Archive));
        refe.ChangerStatut("Bac blanc 2", StatutsSession.Preparation);

        refe.Activer("Bac blanc 2");
        Assert.Contains("2 élève(s)", refe.ResumeSuppression("Bac blanc 2"));
        refe.Supprimer("Bac blanc 2");
        Assert.NotEqual("Bac blanc 2", refe.SessionActiveId);
        using (var db = env.Db.CreateContext())
        {
            Assert.False(db.Eleves.Any(e => e.SessionId == "Bac blanc 2"));
            Assert.Equal(1, db.Enseignants.Count());
        }
    }

    [Fact]
    public void Repartir_de_zero_garde_l_etablissement()
    {
        using var env = new TestEnv();
        var refe = new Referentiel(env.Db, env.Backups, new Journal(env.Db));
        refe.Reprendre(Fichiers.Chemin("projet-v5.json"));
        refe.RepartirDeZero();
        using var db = env.Db.CreateContext();
        Assert.Equal("Session 1", db.Sessions.Single().Id);
        Assert.Empty(db.Eleves);
        Assert.Empty(db.Salles);
        Assert.Equal("LFI Victor Hugo", db.Etablissements.Single().Nom);
        Assert.Equal(2, db.Amenagements.Count());
    }
}

public class ImportTests
{
    private static readonly CibleImport Tle = CibleImport.Toutes.First(c => c.Id == "Tle");
    private static readonly CibleImport Troisieme = CibleImport.Toutes.First(c => c.Id == "3e");
    private static readonly CibleImport Autres = CibleImport.Toutes.First(c => c.Id == "autres");
    private static readonly CibleImport Profs = CibleImport.Toutes.First(c => c.Id == "enseignants");

    [Fact]
    public void Entete_et_correspondance_automatiques()
    {
        var rows = Tableaux.ParseCsv("Liste des élèves\nNom;Prénom;Né(e) le;Classe;PAP;Spé 1;Spécialité 2\nDUPONT;Marie;14/05/2008;TG1;oui;maths;pc\n");
        var h = Importer.DetecterEntete(TypeImport.Eleves, rows, "Tle");
        Assert.Equal(1, h);
        var m = Importer.AutoMap(TypeImport.Eleves, rows[h], "Tle");
        Assert.Equal(0, m["nom"]); Assert.Equal(1, m["prenom"]); Assert.Equal(2, m["dateNaissance"]);
        Assert.Equal(3, m["classe"]); Assert.Equal(4, m["pap"]); Assert.Equal(5, m["specialty1"]); Assert.Equal(6, m["specialty2"]);
        var plan = Importer.Plan(Tle, rows.Skip(h + 1).ToList(), m, [], h + 2);
        var l = Assert.Single(plan.Lignes);
        Assert.Equal(StatutLigne.Nouveau, l.Statut);
        Assert.Equal("2008-05-14", l.Valeurs["dateNaissance"]);
        Assert.Equal("MATHS", l.Valeurs["specialty1"]);
        Assert.Equal(true, l.Valeurs["pap"]);
    }

    [Fact]
    public void Plan_erreurs_doublons_mises_a_jour_et_application()
    {
        var existants = new List<Eleve>
        {
            new() { SessionId = "S", Id = "x1", Nom = "DUPONT", Prenom = "Marie", Classe = "3A", Labels = ["PAP"] },
            new() { SessionId = "S", Id = "x2", Nom = "MARTIN", Prenom = "Léa", Classe = "3B" },
        };
        var rows = Tableaux.ParseCsv("Élève,Classe,PAP,Tiers temps\nDUPONT Marie,3A,non,oui\nMARTIN Léa,3C,,\nNOUVEAU Jean,3A,,\nNOUVEAU Jean,3A,,\nAUTRE Zoé,TG1,,\nSANS Classe,,,\n");
        var m = Importer.AutoMap(TypeImport.Eleves, rows[0], "3e");
        Assert.Equal(0, m["nomComplet"]);
        var plan = Importer.Plan(Troisieme, rows.Skip(1).ToList(), m, existants.Select(Importer.VueEleve).ToList());
        Assert.Equal([StatutLigne.MiseAJour, StatutLigne.MiseAJour, StatutLigne.Nouveau, StatutLigne.Doublon, StatutLigne.Erreur, StatutLigne.Erreur],
            plan.Lignes.Select(l => l.Statut).ToArray());
        Assert.Contains("n'est pas une classe de 3e", plan.Lignes[4].Detail);
        Assert.Contains("Classe manquant", plan.Lignes[5].Detail);

        var r = Importer.AppliquerEleves(plan, existants, "S", majExistants: true);
        Assert.Equal(new ResultatImport(1, 2, 3), r);
        Assert.Equal(3, existants.Count);
        Assert.DoesNotContain("PAP", existants[0].Labels!);
        Assert.Contains("TTEMPS", existants[0].Labels!);
        Assert.True(existants[0].TiersTemps);
        Assert.Equal("3C", existants[1].Classe);          // changement de classe d'un homonyme unique
        Assert.Equal("Jean", existants[2].Prenom);

        var sansMaj = new List<Eleve> { new() { SessionId = "S", Id = "x1", Nom = "DUPONT", Prenom = "Marie", Classe = "3A" } };
        var plan2 = Importer.Plan(Troisieme, rows.Skip(1).Take(1).ToList(), m, sansMaj.Select(Importer.VueEleve).ToList());
        Importer.AppliquerEleves(plan2, sansMaj, "S", majExistants: false);
        Assert.False(sansMaj[0].TiersTemps);
    }

    [Fact]
    public void Onglet_autres_classes_refuse_les_niveaux_d_examen()
    {
        var rows = new List<IReadOnlyList<string>> { new[] { "A", "B", "2A" }, new[] { "C", "D", "3A" } };
        var m = new Dictionary<string, int?> { ["nom"] = 0, ["prenom"] = 1, ["classe"] = 2 };
        var plan = Importer.Plan(Autres, rows, m, []);
        Assert.Equal(StatutLigne.Nouveau, plan.Lignes[0].Statut);
        Assert.Equal(StatutLigne.Erreur, plan.Lignes[1].Statut);
        Assert.Contains("importez-la dans l'onglet de ce niveau", plan.Lignes[1].Detail);
        Assert.DoesNotContain(Importer.ChampsPour(Autres), f => f.TleSeulement);
    }

    [Fact]
    public void Import_des_enseignants_avec_indisponibilites()
    {
        var rows = Tableaux.ParseCsv("Civilité;Nom;Prénom;Discipline;Indisponibilités de surveillance;Max surveillances\nMadame;martin;Claire;Lettres;lundi matin ; 19/05/2026 14:00-17:00;3\nM.;DURAND;Paul;Maths;mercredi 18h-17h;x\n");
        // le « ; » des indisponibilités est entre les colonnes : le site lit la même chose (pas de guillemets)
        var m = Importer.AutoMap(TypeImport.Enseignants, rows[0]);
        var plan = Importer.Plan(Profs, rows.Skip(1).ToList(), m, []);
        Assert.Equal(StatutLigne.Erreur, plan.Lignes[1].Statut);
        var rows2 = Tableaux.ParseCsv("Civilité;Nom;Prénom;Discipline;Indisponibilités de surveillance\nMadame;martin;Claire;Lettres;\"lundi matin ; 19/05/2026 14:00-17:00\"\n");
        var plan2 = Importer.Plan(Profs, rows2.Skip(1).ToList(), Importer.AutoMap(TypeImport.Enseignants, rows2[0]), []);
        var profs = new List<Enseignant>();
        Importer.AppliquerEnseignants(plan2, profs, true);
        var t = Assert.Single(profs);
        Assert.Equal("Mme", t.Civ);
        Assert.Equal("MARTIN", t.Nom);
        Assert.Equal("full", t.Disponibilite);
        Assert.Equal("lundi matin ; 19/05/2026 14:00-17:00", Plages.Format(t.Indisponibilites, t.IndisponibilitesHebdo));
    }

    [Fact]
    public void Lecture_Excel_CSV_1252_et_refus_PDF()
    {
        var dir = Directory.CreateTempSubdirectory("evh").FullName;
        try
        {
            var xlsx = Path.Combine(dir, "eleves.xlsx");
            Tableaux.EcrireExcel(xlsx, new Tableaux.Feuille("Modèle", Importer.Modele(Tle)));
            var rows = Tableaux.Lire(xlsx);
            Assert.Equal("Spécialité 2", rows[0][6]);
            Assert.Equal("14/05/2009", rows[1][2]);

            var csv = Path.Combine(dir, "e.csv");
            File.WriteAllBytes(csv, System.Text.Encoding.Latin1.GetBytes("Nom;Prénom\nÉLODIE;Zoé\n"));
            Assert.Equal("Prénom", Tableaux.Lire(csv)[0][1]);

            var pdf = Path.Combine(dir, "a.pdf");
            File.WriteAllText(pdf, "%PDF");
            Assert.Contains("PDF", Assert.Throws<InvalidDataException>(() => Tableaux.Lire(pdf)).Message);
        }
        finally { Directory.Delete(dir, true); }
    }
}

public class DomaineTests
{
    [Theory]
    [InlineData("3A", "3e")] [InlineData("TG1", "Tle")] [InlineData("1G2", "1re")] [InlineData("2A", null)] [InlineData("Terminale STMG", "Tle")] [InlineData("4B", null)]
    public void Niveau_de_la_classe(string classe, string? niveau) => Assert.Equal(niveau, Niveaux.De(classe));

    [Fact]
    public void Plages_lues_et_reecrites()
    {
        var r = Plages.Parse("lundi matin ; jeudi après-midi, 18/05/2026 08:00-12:00 et vendredi 14h-17h ; 2026-05-20");
        Assert.Empty(r.Errors);
        Assert.Equal(3, r.Weekly.Count);
        Assert.Equal(2, r.Slots.Count);
        Assert.Equal("lundi matin ; jeudi après-midi ; vendredi 14:00-17:00 ; 18/05/2026 08:00-12:00 ; 20/05/2026", Plages.Format(r.Slots, r.Weekly));
        Assert.Single(Plages.Parse("mardi 15h-14h").Errors);
        Assert.Single(Plages.Parse("n'importe quoi").Errors);
    }

    [Theory]
    [InlineData("14/05/2009", "2009-05-14")] [InlineData("2009-05-14", "2009-05-14")] [InlineData("14.05.09", "2009-05-14")] [InlineData("39947", "2009-05-14")] [InlineData("32/01/2009", null)]
    public void Dates_francaises(string v, string? iso) => Assert.Equal(iso, Plages.ParseDateFr(v, new DateTime(2026, 12, 11)));
}
