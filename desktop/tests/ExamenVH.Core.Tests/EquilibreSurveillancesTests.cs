using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>Équilibre des surveillances : heures en salle seulement (volants non comptés), option au prorata des heures
/// d'enseignement, raison des enseignants sans surveillance, période des épreuves, date d'une nouvelle épreuve.</summary>
public class EquilibreSurveillancesTests
{
    private static JsonObject Scenario(string nom) =>
        (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "surveillance-site.json")))!["scenarios"] as JsonArray)!
            .First(s => s!["nom"]!.GetValue<string>() == nom)!;

    private static (ContexteSurveillance C, ProjetDonnees P) Charger(string nom)
    {
        var p = WebProject.Import((JsonObject)Scenario(nom)["projet"]!.DeepClone());
        return (Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement), p);
    }

    [Fact]
    public void Heures_enseignement_et_option_lues_et_reecrites_comme_le_site()
    {
        var (c, p) = Charger("juin prorata heures");
        Assert.True(c.ProrataHeures);
        Assert.Equal(18, c.Enseignants[0].HeuresEnseignement);
        Assert.Null(c.Enseignants[4].HeuresEnseignement);
        var o = WebProject.Export(p);
        var t0 = o["teachers"]!.AsArray()[0]!.AsObject();
        Assert.Equal(18, t0["teachingHours"]!.GetValue<double>());
        Assert.True(o["config"]!["balanceByTeachingHours"]!.GetValue<bool>());
        // Modification dans l'application : reste dans la fiche, retirée si vide
        var t = new Enseignant { Extra = "{\"autre\":1}" };
        t.HeuresEnseignement = 15;
        Assert.Contains("\"teachingHours\":15", t.Extra);
        t.HeuresEnseignement = null;
        Assert.Equal("{\"autre\":1}", t.Extra);
    }

    [Fact]
    public void Facteurs_au_prorata_et_fiche_sans_heures_a_la_moyenne()
    {
        var (c, _) = Charger("juin prorata heures");
        var f = Surveillance.Facteurs(c);
        Assert.True(f.Moyenne > 0);
        var sans = c.Enseignants[4];
        Assert.Equal(1, f.De(Surveillance.Norm(Surveillance.NomEnseignant(sans))));
        var dix8 = c.Enseignants[0];
        Assert.Equal(f.Moyenne / 18, f.De(Surveillance.Norm(Surveillance.NomEnseignant(dix8))), 10);
        var sansOption = new ContexteSurveillance { Enseignants = c.Enseignants, ProrataHeures = false };
        Assert.Equal(0, Surveillance.Facteurs(sansOption).Moyenne);
    }

    [Fact]
    public void Recap_sur_les_heures_en_salle_avec_cible_au_prorata()
    {
        var (c, _) = Charger("juin prorata heures");
        var r = Surveillance.Generer(c, ModeSurveillance.Reequilibrer);
        var rc = RapportsSurveillance.Recap(c, r.Rapport);
        Assert.True(rc.Prorata);
        var actifs = rc.Lignes.Where(l => l.Mobilisable).ToList();
        Assert.Equal(actifs.Average(l => (double)l.R.Minutes), rc.Moyenne, 6);
        // Les cibles se partagent exactement les heures en salle, proportionnellement aux heures de cours
        Assert.Equal(actifs.Sum(l => (double)l.R.Minutes), actifs.Sum(l => l.Cible), 6);
        var a = actifs.First(l => l.HeuresEnseignement == 18);
        var b = actifs.First(l => l.HeuresEnseignement == 9);
        Assert.Equal(2, a.Cible / b.Cible, 6);
        // Les volants ne comptent pas dans le minimum et le maximum
        Assert.Equal(actifs.Min(l => l.R.Minutes), r.Rapport.MinMinutes);
        Assert.Equal(actifs.Max(l => l.R.Minutes), r.Rapport.MaxMinutes);
        // Les exclus sont expliqués
        Assert.All(rc.Lignes.Where(l => !l.Mobilisable), l => Assert.Equal("Exclu de la planification automatique", l.Remarque));
    }

    [Fact]
    public void Equilibre_sans_volants_plus_serre_qu_avec_les_volants_comptes()
    {
        var (c, _) = Charger("juin rééquilibrer");
        int Ecart(double poids)
        {
            var r = Surveillance.Generer(c, ModeSurveillance.Reequilibrer, poids).Rapport;
            var exclus = c.Enseignants.Where(t => t.ExcluAutoPlanning == true).Select(Surveillance.NomEnseignant).ToHashSet();
            var m = r.ParEnseignant.Where(x => !exclus.Contains(x.Nom)).Select(x => x.Minutes).ToList();
            return m.Max() - m.Min();
        }
        Assert.True(Ecart(Surveillance.PoidsVolantParDefaut) <= Ecart(1));
    }

    [Fact]
    public void Motif_sans_surveillance()
    {
        var (c, _) = Charger("juin compléter");
        var exclu = c.Enseignants.First(t => t.ExcluAutoPlanning == true);
        Assert.Equal("Exclu de la planification automatique", Surveillance.MotifSansSurveillance(c, exclu));
        var libre = new Enseignant { Id = "z", Nom = "ZZ", Prenom = "Libre", Matiere = "EPS" };
        Assert.StartsWith("Disponible pour ", Surveillance.MotifSansSurveillance(c, libre));
        Assert.Contains("« Équilibrer »", Surveillance.MotifSansSurveillance(c, libre));
        var ailleurs = new Enseignant { Id = "y", Nom = "YY", Matiere = "EPS", PlagesDisponibilite = [new PlageDatee { Date = "2030-01-01", Start = "08:00", End = "12:00" }] };
        Assert.Equal("Indisponible ce jour", Surveillance.MotifSansSurveillance(c, ailleurs));
        Assert.Equal("Maximum fixé à 0 surveillance", Surveillance.MotifSansSurveillance(c, new Enseignant { Nom = "X", MaxSurveillances = 0 }));
    }

    [Fact]
    public void Periode_des_epreuves_et_non_date_du_jour()
    {
        Epreuve E(string d) => new() { Id = d, Nom = d, Date = d };
        Assert.Equal("Épreuves du samedi 12 au mardi 15 décembre 2026 (3 jours)",
            RapportsSurveillance.Periode(new VueSurveillance { Epreuves = [E("2026-12-15"), E("2026-12-12"), E("2026-12-14"), E("2026-12-12")] }));
        Assert.Equal("Épreuves du samedi 12 décembre 2026", RapportsSurveillance.Periode(new VueSurveillance { Epreuves = [E("2026-12-12")] }));
        Assert.Equal("", RapportsSurveillance.Periode(new VueSurveillance()));
    }

    [Fact]
    public void Nouvelle_epreuve_un_jour_d_examen_de_la_session()
    {
        Epreuve E(string d) => new() { Id = d, Nom = d, Date = d };
        var auj = new DateTime(2026, 12, 15);
        Assert.Equal("2026-12-14", OngletsEpreuves.DateNouvelleEpreuve([E("2026-12-12"), E("2026-12-14")], [], null, auj));
        Assert.Equal("2027-01-12", OngletsEpreuves.DateNouvelleEpreuve([], [E("2027-01-12"), E("2027-01-11")], "2027-01-04", auj));
        Assert.Equal("2027-01-04", OngletsEpreuves.DateNouvelleEpreuve([], [], "2027-01-04", auj));
        Assert.Equal("2026-12-15", OngletsEpreuves.DateNouvelleEpreuve([], [E("")], null, auj));
    }

    [Fact]
    public void Recap_pdf_produit()
    {
        var (c, _) = Charger("juin prorata heures");
        var r = Surveillance.Generer(c, ModeSurveillance.Reequilibrer);
        var f = Path.Combine(Path.GetTempPath(), $"recap-{Guid.NewGuid():N}.pdf");
        try
        {
            RapportsSurveillance.RecapPdf(f, new EntetePdf("LFI Victor Hugo – Djerba", "Examens blancs", "2026-2027", "BLANC", false), c, r.Rapport);
            Assert.True(new FileInfo(f).Length > 1000);
        }
        finally { File.Delete(f); }
    }

    [Fact]
    public void Verrous_reequilibrer_les_garde_et_ignorer_verrous_reequilibre_tout()
    {
        // Planning déséquilibré (les postes sur deux enseignants quand c'est possible), puis tout verrouillé
        var (c, _) = Charger("juin rééquilibrer");
        var premier = Surveillance.Generer(c, ModeSurveillance.Reequilibrer);
        var noms = premier.Planning.Values.Distinct().ToList();
        var bancal = premier.Planning.Select((kv, i) => (kv.Key, Nom: i % 3 == 0 ? kv.Value : noms[i % 2])).ToDictionary(x => x.Key, x => x.Nom);
        var v = c.Session;
        var cv = new ContexteSurveillance
        {
            Session = new VueSurveillance { Nom = v.Nom, Eleves = v.Eleves, Epreuves = v.Epreuves, Distribution = v.Distribution, ParEpreuve = v.ParEpreuve,
                Planning = bancal, Verrous = bancal.Keys.ToDictionary(k => k, _ => true) },
            Salles = c.Salles, Enseignants = c.Enseignants, NbSurv = c.NbSurv, NbVolants = c.NbVolants, PauseMin = c.PauseMin, ProrataHeures = c.ProrataHeures, Autres = c.Autres,
        };
        var garde = Surveillance.Generer(cv, ModeSurveillance.Reequilibrer);
        Assert.Empty(garde.Changements);
        var tout = Surveillance.Generer(cv, ModeSurveillance.Reequilibrer, ignorerVerrous: true);
        Assert.NotEmpty(tout.Changements);
        Assert.True(tout.Rapport.MaxMinutes - tout.Rapport.MinMinutes < garde.Rapport.MaxMinutes - garde.Rapport.MinMinutes);
    }
}
