using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using PdfSharp.Pdf.IO;

namespace ExamenVH.Core.Tests;

public class DocumentsSecretariatTests
{
    private static int Pages(string f) { using var p = PdfReader.Open(f, PdfDocumentOpenMode.Import); return p.PageCount; }

    [Fact]
    public void Tous_les_documents_du_secretariat_sont_produits()
    {
        var (p, c, _) = PariteConvocationsTests.Charger(0);
        var d = DocumentsOfficielsTests.Contexte(p, c);
        var garder = Environment.GetEnvironmentVariable("EVH_RAPPORTS");
        var dir = garder ?? Path.Combine(Path.GetTempPath(), "evh-sec-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        try
        {
            string F(string n) => Path.Combine(dir, n);
            var tous = new FiltreSecretariat();
            foreach (var k in Enum.GetValues<DocSecretariat>()) Assert.Null(DocumentsSecretariat.Prealable(d, k));
            Assert.True(DocumentsSecretariat.EmargementSpecialites(d, tous, F("sec-emargement-spe.pdf")));
            Assert.True(DocumentsSecretariat.EtiquettesSalles(d, tous, F("sec-etiquettes.pdf")));
            foreach (var cat in Enum.GetValues<CategorieEtiquettes>())
                Assert.Equal(c.Session.Eleves.Any(s => cat == CategorieEtiquettes.ALL || Niveaux.Rang(s.Classe) == cat switch { CategorieEtiquettes.DNB => 10, CategorieEtiquettes.EAF => 20, _ => 30 })
                    && c.Session.Distribution.Values.Any(l => l.Count > 0),
                    DocumentsSecretariat.EtiquettesSession(d, cat, tous, F($"sec-etiquettes-{cat}.pdf")));
            Assert.True(DocumentsSecretariat.SyntheseSalles(d, F("sec-synthese.pdf")));
            Assert.True(DocumentsSecretariat.RecapSurveillantsParSalle(d, F("sec-recap.pdf")));
            Assert.True(DocumentsSecretariat.PochettePilotage(d, F("sec-pochette.pdf")));
            Assert.True(DocumentsSecretariat.PlansDeSalle(d, F("sec-plans.pdf")));
            Assert.True(DocumentsSecretariat.PochettesMatieres(d, F("sec-pochettes-matieres.pdf")));
            Assert.True(DocumentsSecretariat.BordereauLots(d, F("sec-lots.pdf")));
            Assert.True(DocumentsSecretariat.PvSallesA3Couverture(d, tous, F("sec-pv-a3.pdf")));
            Assert.True(Pages(F("sec-pv-a3.pdf")) % 2 == 0);
            Assert.Equal(c.Session.Epreuves.Select(e => e.Date).Distinct().Count(), Pages(F("sec-recap.pdf")));
            // 8 étiquettes par page
            var nb = c.Session.Distribution.Values.Sum(l => l.Count);
            Assert.Equal((nb + 7) / 8 >= 1, Pages(F("sec-etiquettes-ALL.pdf")) >= 1);
            Assert.True(Pages(F("sec-etiquettes-ALL.pdf")) >= (nb + 7) / 8);
            // Filtres sans résultat : aucun fichier
            var rien = new FiltreSecretariat(Epreuve: "Épreuve inexistante");
            Assert.False(DocumentsSecretariat.EtiquettesSalles(d, rien, F("vide.pdf")));
            Assert.False(DocumentsSecretariat.PvSallesA3Couverture(d, rien, F("vide.pdf")));
            Assert.False(DocumentsSecretariat.EmargementSpecialites(d, rien, F("vide.pdf")));
            Assert.False(File.Exists(F("vide.pdf")));
        }
        finally { if (garder is null) Directory.Delete(dir, true); }
    }

    [Fact]
    public void Le_recapitulatif_trouve_les_surveillants_de_tous_les_postes()
    {
        var (p, c, _) = PariteConvocationsTests.Charger(0);
        var d = DocumentsOfficielsTests.Contexte(p, c);
        var v = c.Session;
        var salle = c.Salles.First(r => v.Distribution.GetValueOrDefault(r.Nom)?.Count > 0);
        v.Planning.Clear();
        v.Planning[CleSurveillance.Salle_(0, salle.Nom, salle.IsTT ? TypeCreneau.Tt : TypeCreneau.Std, 0, 1)] = "Durand";
        v.Planning[CleSurveillance.Salle_(0, salle.Nom, salle.IsTT ? TypeCreneau.Tt : TypeCreneau.Std, 0, 0)] = "Martin";
        var l = DocumentsSecretariat.PersonnelsCreneau(d, 0, salle, salle.IsTT ? TypeCreneau.Tt : TypeCreneau.Std, 0);
        Assert.Equal(["[SURV] MARTIN", "[SURV] DURAND"], l.Where(x => x.StartsWith("[SURV]")).ToList());
    }

    [Fact]
    public void Verifications_prealables_et_lots()
    {
        var (p, c, _) = PariteConvocationsTests.Charger(0);
        var d = DocumentsOfficielsTests.Contexte(p, c);
        foreach (var k in c.Session.Distribution.Keys.ToList()) c.Session.Distribution[k] = [];
        Assert.NotNull(DocumentsSecretariat.Prealable(d, DocSecretariat.PlansDeSalle));
        Assert.NotNull(DocumentsSecretariat.Prealable(d, DocSecretariat.EtiquettesSession));
        c.Session.Planning.Clear();
        Assert.NotNull(DocumentsSecretariat.Prealable(d, DocSecretariat.RecapSurveillants));

        var s = new Session { Donnees = """{"corrections":{"settings":{},"lots":{"Maths":[{"copies":["a","b"]},{"copies":["c"]}],"SVT":[]}}}""" };
        Assert.Equal([("Maths", 3), ("SVT", 0)], DocumentsSecretariat.LotsCopies(s));
        Assert.Empty(DocumentsSecretariat.LotsCopies(new Session()));
    }

    [Fact]
    public void Specialites_des_terminales()
    {
        var s = new Eleve { Nom = "X", Prenom = "Y", Classe = "Terminale A", Specialite1 = "SVT", Specialite2 = "NSI", Specialite = "MATHS" };
        var e = new Epreuve { Nom = "Spécialité 2", Date = "2026-06-16" };
        Assert.Equal("NSI", DocumentsSecretariat.SpecialiteEleve(s, e, 1));
        Assert.Equal("SVT", DocumentsSecretariat.SpecialiteEleve(s, e, 0));
        Assert.Equal("MATHS", DocumentsSecretariat.SpecialiteEleve(s, e, 2));
        s.ChoixSpecialite = new() { ["spécialité 2"] = "PC" };
        Assert.Equal("PC", DocumentsSecretariat.SpecialiteEleve(s, e, 1));
        Assert.Equal("PC", DocumentsSecretariat.SpecialitePlan(s, e));
        Assert.Equal("", DocumentsSecretariat.SpecialitePlan(new Eleve { Classe = "3A" }, e));
        Assert.Equal("NSI", DocumentsSecretariat.SpecialitePlan(new Eleve { Classe = "Terminale A", Specialite2 = "NSI" }, e));
    }
}
