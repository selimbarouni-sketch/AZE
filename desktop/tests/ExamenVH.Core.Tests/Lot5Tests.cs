using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Comparaison avec le site : Donnees/convocations-site.json a été calculé par src/domain/versions.ts
/// (studentConvocation, teacherConvocation, computeFingerprints) sur des projets comprenant surveillances et oraux.
/// </summary>
public class PariteConvocationsTests
{
    private static JsonArray Scenarios() =>
        (JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "convocations-site.json")))!["scenarios"] as JsonArray)!;

    public static IEnumerable<object[]> Noms() => Scenarios().Select((s, i) => new object[] { i, s!["nom"]!.GetValue<string>() });

    internal static (ProjetDonnees P, ContexteSurveillance C, JsonObject Sc) Charger(int i)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var p = WebProject.Import((JsonObject)sc["projet"]!.DeepClone());
        var c = Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement);
        return (p, c, sc);
    }

    [Theory]
    [MemberData(nameof(Noms))]
    public void Lignes_et_empreintes_identiques_au_site(int i, string nom)
    {
        var (_, c, sc) = Charger(i);
        var a = sc["attendu"]!;
        var el = c.Session.Eleves.Select(s => (s.Id, L: Convocations.Eleve(c.Session, s))).Where(x => x.L.Count > 0).ToDictionary(x => x.Id, x => Convocations.Json(x.L));
        var attEl = (a["eleves"] as JsonObject)!.ToDictionary(kv => kv.Key, kv => kv.Value!.GetValue<string>());
        Assert.Equal(attEl.Count, el.Count);
        foreach (var (k, v) in attEl) Assert.True(el.TryGetValue(k, out var x) && x == v, $"{nom} élève {k} :\n{v}\n{x}");
        var en = c.Enseignants.Select(t => Surveillance.NomEnseignant(t)).Select(n => (n, L: Convocations.Enseignant(c, n))).Where(x => x.L.Count > 0).ToDictionary(x => x.n, x => Convocations.Json(x.L));
        var attEn = (a["enseignants"] as JsonObject)!.ToDictionary(kv => kv.Key, kv => kv.Value!.GetValue<string>());
        foreach (var (k, v) in attEn) Assert.True(en.TryGetValue(k, out var x) && x == v, $"{nom} enseignant {k} :\n{v}\n{x}");
        Assert.Equal(attEn.Count, en.Count);
        var emp = Convocations.Calculer(c);
        var ref_ = Convocations.Lire(a["empreintes"]);
        Assert.Equal(ref_.Eleves, emp.Eleves);
        Assert.Equal(ref_.Enseignants, emp.Enseignants);
        var o = Convocations.Obsoletes(ref_, emp);
        Assert.Empty(o.Eleves);
        Assert.Empty(o.Enseignants);
    }

    [Fact]
    public void Hachage_identique_au_site()
    {
        var att = (Scenarios()[0]!["attendu"]!["hashes"] as JsonArray)!.Select(x => x!.GetValue<string>()).ToList();
        Assert.Equal(att, new[] { "", "a", "Épreuve « é »\n", "😀" }.Select(Convocations.Hash).ToList());
    }

    [Fact]
    public void Melange_des_eleves_identique_au_site()
    {
        var att = (Scenarios()[0]!["attendu"]!["melanges"] as JsonArray)!.Select(x => x!.GetValue<string>()).ToList();
        var obt = new[] { "2027-06-14_Français_101", "x", "Spécialité 1 – Mathématiques_TT" }
            .Select(g => string.Join(",", DocumentsSalles.Melanger(Enumerable.Range(0, 40).ToList(), g))).ToList();
        Assert.Equal(att, obt);
    }

    [Fact]
    public void Convocation_modifiee_devient_obsolete()
    {
        var (_, c, _) = Charger(0);
        var avant = Convocations.Calculer(c);
        var e = c.Session.Epreuves[0];
        e.Heure = "07:00";
        var apres = Convocations.Calculer(c);
        var o = Convocations.Obsoletes(avant, apres);
        Assert.NotEmpty(o.Eleves);
        Assert.All(o.Eleves, id => Assert.NotEqual(avant.Eleves.GetValueOrDefault(id), apres.Eleves.GetValueOrDefault(id)));
    }
}

public class TexteRicheTests
{
    [Fact]
    public void Lecture_du_html_de_l_editeur()
    {
        var l = TexteRiche.Analyser("<p><strong>TITRE</strong> normal</p><ul><li>Un <em>deux</em></li><li><span style=\"color: rgb(230, 0, 0);\">rouge</span> &amp; noir</li></ul><p><br></p><p>fin</p>");
        Assert.Equal(["TITRE", " normal"], l[0].Segments.Select(s => s.Texte));
        Assert.True(l[0].Segments[0].Gras);
        Assert.False(l[0].Segments[1].Gras);
        var puces = l.Where(x => x.Puce && x.Segments.Count > 0).ToList();
        Assert.Equal(2, puces.Count);
        Assert.True(puces[0].Segments[1].Italique);
        Assert.Equal("rgb(230, 0, 0)", puces[1].Segments[0].Couleur);
        Assert.Equal(" & noir", puces[1].Segments[1].Texte);
        Assert.Equal("fin", TexteRiche.Brut("<p>fin</p>"));
        Assert.Contains("• Présence obligatoire 15 minutes avant le début des épreuves.", TexteRiche.Brut(DocumentsOfficiels.ConsignesEleves));
        var c = TexteRiche.CouleurDe("rgb(230, 0, 0)");
        Assert.Equal((230, 0, 0), ((int)c.R, (int)c.G, (int)c.B));
        Assert.Equal(0x3bu, TexteRiche.CouleurDe("blue").R);
    }
}

public class DocumentsOfficielsTests
{
    internal static ContexteDocuments Contexte(ProjetDonnees p, ContexteSurveillance c)
    {
        var s = p.Sessions.First(x => x.Id == p.SessionActive);
        var e = p.Etablissement;
        e.Nom = "LFI Victor Hugo – Djerba";
        e.NomChef = "M. le Proviseur";
        var ent = new EntetePdf(e.Nom, s.Libelle, "2026-2027", s.TypeExamen, false, e.Logo, e.NomChef, e.CiviliteChef, e.Signature, e.TitreChef, e.SignerTousLesDocuments);
        return new ContexteDocuments
        {
            Contexte = c, Etablissement = e, Session = s, Entete = ent,
            Libelles = p.Sessions.ToDictionary(x => x.Id, x => string.IsNullOrEmpty(x.Libelle) ? x.Id : x.Libelle),
            Stage = p.StageCandidats.Where(x => x.SessionId == s.Id).ToList(),
        };
    }

    [Fact]
    public void Tous_les_documents_sont_produits()
    {
        var (p, c, _) = PariteConvocationsTests.Charger(0);
        var d = Contexte(p, c);
        var garder = Environment.GetEnvironmentVariable("EVH_RAPPORTS");
        var dir = garder ?? Path.Combine(Path.GetTempPath(), "evh-docs-" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(dir);
        try
        {
            string F(string n) => Path.Combine(dir, n);
            Assert.True(DocumentsOfficiels.ConvocationsEleves(d, c.Session.Eleves, F("convocations-eleves.pdf")));
            Assert.True(DocumentsOfficiels.ConvocationsSurveillants(d, F("convocations-surveillants.pdf")));
            Assert.True(DocumentsOfficiels.ProcesVerbaux(d, new FiltrePv(), F("pv.pdf")));
            Assert.True(DocumentsOfficiels.ListesAffichage(d, new FiltreAffichage(), F("affichage.pdf")));
            Assert.True(DocumentsOfficiels.ConvocationsOralStageEleves(d, F("stage-eleves.pdf")));
            Assert.True(DocumentsOfficiels.ConvocationsOralStageJures(d, F("stage-jures.pdf")));
            Assert.True(DocumentsSalles.PvSallesA3(d, F("pv-a3.pdf")));
            DocumentsSalles.ConsignesImpression(d, F("consignes.pdf"));
            Assert.True(DocumentsSalles.PochettesSalles(d, F("pochettes.pdf")));
            DocumentsSalles.PochetteOrganisation(d, F("pochette-orga.pdf"));
            Assert.True(DocumentsSalles.ConvocationsOrales(d, GroupeNiveau.Tous, F("convocations-orales.pdf")));
            Assert.True(DocumentsSalles.ConvocationsJurysOraux(d, F("jurys-oraux.pdf")));
            Assert.False(DocumentsSalles.ConvocationsOrales(d, GroupeNiveau.Autres, F("vide.pdf")));
            Assert.False(DocumentsOfficiels.ProcesVerbaux(d, new FiltrePv(Epreuve: "Épreuve inexistante"), F("vide.pdf")));
            Assert.False(File.Exists(F("vide.pdf")));
            using (var pdf = PdfSharp.Pdf.IO.PdfReader.Open(F("convocations-eleves.pdf"), PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import))
                Assert.True(pdf.PageCount >= c.Session.Eleves.Count(s => Convocations.Eleve(c.Session, s).Count > 0));
            using (var pdf = PdfSharp.Pdf.IO.PdfReader.Open(F("stage-eleves.pdf"), PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import))
                Assert.Equal(1, pdf.PageCount);
            using (var pdf = PdfSharp.Pdf.IO.PdfReader.Open(F("pv-a3.pdf"), PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import))
                Assert.True(pdf.PageCount % 2 == 0 && pdf.PageCount >= 2);
            using (var pdf = PdfSharp.Pdf.IO.PdfReader.Open(F("jurys-oraux.pdf"), PdfSharp.Pdf.IO.PdfDocumentOpenMode.Import))
                Assert.Equal(3, pdf.PageCount);
        }
        finally { if (garder is null) Directory.Delete(dir, true); }
    }

    [Fact]
    public void Dates_et_noms_de_fichiers()
    {
        Assert.Equal("Lundi 15 juin 2026", DocumentsOfficiels.DateLongue("2026-06-15"));
        Assert.Equal("08 h 30 – 10 h 05", DocumentsOfficiels.Plage(510, 605));
        Assert.Equal("Convocations_candidats_Bac_blanc_1re.pdf", DocumentsOfficiels.NomFichier("Convocations_candidats_Bac blanc_1re.pdf"));
        Assert.Equal("27 avril 2026", DocumentsOfficiels.DateSignature(new Etablissement { DateImpression = "2026-04-27" }));
        Assert.Equal("le 3 mai", DocumentsOfficiels.DateSignature(new Etablissement { DateImpression = "le 3 mai" }));
    }
}

public class DocumentsSessionTests
{
    [Fact]
    public void Generation_marquee_puis_convocations_obsoletes_apres_modification()
    {
        using var env = new TestEnv();
        var sc = (JsonObject)(JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "convocations-site.json")))!["scenarios"] as JsonArray)![0]!;
        var chemin = Path.Combine(env.Root, "projet.json");
        File.WriteAllText(chemin, sc["projet"]!.ToJsonString());
        var journal = new Journal(env.Db);
        var refe = new Referentiel(env.Db, env.Backups, journal);
        refe.Reprendre(chemin);
        var svc = new DocumentsSession(env.Db, refe, journal);
        var d = svc.Charger();
        Assert.Empty(svc.Obsoletes(d).Eleves);
        Assert.Null(svc.DateGeneration(DocumentsSession.ConvocationsEleves));

        svc.MarquerGenere(DocumentsSession.ConvocationsEleves);
        svc.MarquerGenere(DocumentsSession.ConvocationsSurveillants);
        Assert.NotNull(svc.DateGeneration(DocumentsSession.ConvocationsEleves));
        d = svc.Charger();
        var (oe, ot) = svc.Obsoletes(d);
        Assert.Empty(oe);
        Assert.Empty(ot);

        // Une épreuve change d'heure : les convocations de ses candidats deviennent obsolètes
        var e0 = d.Vue.Epreuves[0];
        using (var db = env.Db.CreateContext())
        {
            var e = db.Epreuves.First(x => x.SessionId == d.Session.Id && x.Id == e0.Id);
            e.Heure = "07:00";
            db.SaveChanges();
        }
        d = svc.Charger();
        (oe, _) = svc.Obsoletes(d);
        Assert.NotEmpty(oe);
        // Génération d'une partie seulement : celles-ci redeviennent à jour, les autres restent obsolètes
        svc.MarquerGenere(DocumentsSession.ConvocationsEleves, [oe[0]]);
        var (oe2, _) = svc.Obsoletes(svc.Charger());
        Assert.DoesNotContain(oe[0], oe2);
        Assert.Equal(oe.Count - 1, oe2.Count);

        // Paramètres : texte enregistré puis remis par défaut
        svc.FixerParametre("txtConvocInfo", JsonValue.Create("<p>Bonjour</p>"), "Consignes modifiées");
        Assert.Equal("<p>Bonjour</p>", svc.Parametre("txtConvocInfo")!.GetValue<string>());
        svc.FixerParametre("txtConvocInfo", null);
        Assert.Null(svc.Parametre("txtConvocInfo"));
        using (var db = env.Db.CreateContext())
            Assert.Contains(db.Journal, j => j.Action == "Génération de documents");
    }
}
