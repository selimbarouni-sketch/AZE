using System.Text.Json.Nodes;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Comparaison avec les moteurs d'oraux du site : Donnees/oraux-site.json a été calculé par src/domain/oralsExam.ts,
/// oralDuties.ts, orals.ts et surveillance.ts (examinerBusy) sur les mêmes projets (tests/outils/scenarios-oraux.ts).
/// </summary>
public class PariteOrauxTests
{
    private static JsonArray Scenarios() =>
        (JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "oraux-site.json")))!["scenarios"] as JsonArray)!;

    public static IEnumerable<object[]> Noms() => Scenarios().Select((s, i) => new object[] { i, s!["nom"]!.GetValue<string>() });

    private sealed record Cas(ContexteSurveillance C, JsonObject Sc, JsonObject Oraux, JsonNode? OralConfig)
    {
        public JsonNode Att => Sc["attendu"]!;
        public EnvOral Env(string? exclu) => new() { Enseignants = C.Enseignants, Occupations = Surveillance.OccupationsExaminateurs(C, exclu), Epreuves = C.Session.Epreuves };
    }

    private static Cas Charger(int i)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var projet = (JsonObject)sc["projet"]!;
        var p = WebProject.Import((JsonObject)projet.DeepClone());
        var c = Surveillances.Contexte(p.SessionActive, p.Sessions, p.Eleves, p.Epreuves, p.Salles, p.Enseignants, p.Etablissement);
        return new Cas(c, sc, (JsonObject)(projet["orals"] ?? new JsonObject()), projet["oralConfig"]);
    }

    private static List<string> L(JsonNode? n) => n!.AsArray().Select(x => x!.GetValue<string>()).ToList();

    private static List<string> Occ(Dictionary<string, List<Occupe>> m) =>
        m.Select(kv => $"{kv.Key}={string.Join(";", kv.Value.Select(b => $"{b.Date} {b.Debut}-{b.Fin} {b.Libelle}"))}").ToList();

    [Theory, MemberData(nameof(Noms))]
    public void Occupations_et_disponibilites_identiques(int i, string nom)
    {
        var k = Charger(i);
        var o = k.Att["occupations"]!;
        Assert.Equal(L(o["stage"]), Occ(Surveillance.OccupationsExaminateurs(k.C, "stage")));
        Assert.Equal(L(o["eaf"]), Occ(Surveillance.OccupationsExaminateurs(k.C, "eaf")));
        Assert.Equal(L(o["dnb"]), Occ(Surveillance.OccupationsExaminateurs(k.C, "dnb")));
        Assert.Equal(L(o["ancien"]), Occ(Surveillance.OccupationsExaminateurs(k.C)));
        var env = k.Env("stage");
        Plage[] fen = [new("2027-06-14", 480, 540), new("2027-06-15", 600, 720), new("2027-06-16", 840, 900), new("2027-06-17", 480, 1020)];
        var obtenu = k.C.Enseignants.SelectMany(t => fen.SelectMany(w => new[] { OrauxExamen.ConflitJure(t, w, env) ?? "", OrauxExamen.ConflitJure(t, w, env, true) ?? "" })).ToList();
        Assert.Equal(L(k.Att["conflits"]), obtenu);
        Assert.NotEmpty(nom);
    }

    [Theory, MemberData(nameof(Noms))]
    public void Oral_de_stage_identique(int i, string nom)
    {
        var k = Charger(i);
        var cfg = OrauxJson.Stage(k.Oraux["stage"]);
        Assert.Equal(L(k.Att["stageHeures"]), OrauxExamen.HeuresStage(cfg).Select(x => $"{x.Start}-{x.End}#{x.Serie}").ToList());
        foreach (var (cle, garder) in new[] { ("stage", false), ("stageConserve", true) })
        {
            var r = OrauxExamen.PlanifierStage(OrauxJson.Stage(k.Oraux["stage"]), k.Env("stage"), garder);
            var a = k.Att[cle]!;
            Assert.Equal(L(a["passages"]), r.Passages.Select(p => $"{p.CandidateId}|{p.Date}|{p.Start}-{p.End}|{p.Room}|{string.Join("+", p.Jury)}").ToList());
            Assert.Equal(L(a["nonPlaces"]), r.NonPlaces.Select(u => $"{u.Id}|{u.Motif}").ToList());
            Assert.Equal(L(a["incomplets"]), r.Incomplets);
            Assert.Equal(L(a["charge"]), r.Charge.Select(kv => $"{kv.Key}={kv.Value}").ToList());
        }
        Assert.NotEmpty(nom);
    }

    [Theory, MemberData(nameof(Noms))]
    public void Oral_de_francais_EAF_identique(int i, string nom)
    {
        var k = Charger(i);
        var cfg = OrauxJson.Eaf(k.Oraux["eaf"]);
        var heures = OrauxExamen.HeuresEaf(cfg);
        Assert.Equal(L(k.Att["eafHeures"]), heures);
        Assert.Equal(L(k.Att["eafHoraires"]), heures.Select(p => OrauxExamen.HorairesPassageEaf(cfg, p)).Select(h => $"{h.Accueil}|{h.Prep}|{h.Passage}|{h.Fin}").ToList());
        var (juries, alertes) = OrauxExamen.ProposerJurysEaf(cfg, k.Env("eaf"), 3, ["201", "202", "203"]);
        Assert.Equal(L(k.Att["eafSuggestion"]!["juries"]), juries.Select(j => $"{j.Room}|{j.Examiner}|{string.Join(",", j.Dates)}").ToList());
        Assert.Equal(L(k.Att["eafSuggestion"]!["alertes"]), alertes);
        foreach (var (cle, garder) in new[] { ("eaf", false), ("eafConserve", true) })
        {
            var r = OrauxExamen.PlanifierEaf(OrauxJson.Eaf(k.Oraux["eaf"]), k.C.Session.Eleves, k.Env("eaf"), garder);
            var a = k.Att[cle]!;
            Assert.Equal(L(a["passages"]), r.Passages.Select(p => $"{p.StudentId}|{p.JuryId}|{p.Date}|{p.Passage}").ToList());
            Assert.Equal(L(a["nonPlaces"]), r.NonPlaces.Select(u => $"{u.Id}|{u.Motif}").ToList());
            Assert.Equal(L(a["alertes"]), r.Alertes);
        }
        Assert.NotEmpty(nom);
    }

    [Theory, MemberData(nameof(Noms))]
    public void Oral_du_DNB_identique(int i, string nom)
    {
        var k = Charger(i);
        foreach (var (cle, garder) in new[] { ("dnb", false), ("dnbConserve", true) })
        {
            var r = OrauxExamen.PlanifierDnb(OrauxJson.Dnb(k.Oraux["dnb"]), k.C.Session.Eleves, k.Env("dnb"), garder, garder);
            var a = k.Att[cle]!;
            Assert.Equal(L(a["passages"]), r.Passages.Select(p => $"{p.StudentId}|{p.Date}|{p.Creneau}|{p.Room}").ToList());
            Assert.Equal(L(a["juries"]), r.Juries.Select(kv => $"{kv.Key}={string.Join("+", kv.Value)}").ToList());
            Assert.Equal(L(a["nonPlaces"]), r.NonPlaces.Select(u => $"{u.Id}|{u.Motif}").ToList());
            Assert.Equal(L(a["alertes"]), r.Alertes);
        }
        Assert.NotEmpty(nom);
    }

    private static ReglesOral Regles(JsonNode? n)
    {
        var r = new ReglesOral();
        if (n is not JsonObject o) return r;
        string? S(string p, string? d) => o.ContainsKey(p) ? o[p]?.GetValue<string>() : d;
        return r with
        {
            DebutMidi = S("lunchStart", r.DebutMidi), FinMidi = S("lunchEnd", r.FinMidi),
            PauseTous = o["pauseEvery"]?.GetValue<int>() ?? r.PauseTous, DureePause = o["pauseDuration"]?.GetValue<int>() ?? r.DureePause,
            Ordre = S("order", r.Ordre)!, Remplissage = S("fill", r.Remplissage)!,
            EviterSonProf = o["avoidOwnTeacher"]?.GetValue<bool>() ?? r.EviterSonProf, ConserverPlaces = o["keepExisting"]?.GetValue<bool>() ?? r.ConserverPlaces,
        };
    }

    [Theory, MemberData(nameof(Noms))]
    public void Ancien_module_identique(int i, string nom)
    {
        var k = Charger(i);
        var cfg = OrauxJson.Config(k.OralConfig);
        if (cfg is null) return;
        var r = Regles(k.Sc["regles"]);
        Assert.Equal(L(k.Att["creneauxJour"]), cfg.Dates.Select(d => string.Join(",", OrauxAnciens.CreneauxJour(cfg, r, d).Select(s => $"{s.Date} {s.Start}-{s.End}"))).ToList());
        var input = new EntreeOral(k.C.Session.Epreuves, k.C.Enseignants, Surveillance.OccupationsExaminateurs(k.C));
        var regenerer = k.Sc["regles"]?["regenerate"]?.GetValue<bool>() ?? true;
        var res = OrauxAnciens.Planifier(k.C.Session.Eleves, cfg, input, r, regenerer);
        var a = k.Att["ancien"]!;
        Assert.Equal(L(a["juries"]), res.Juries.Select(j => $"{j.Id}:{string.Join(",", j.Slots.Select(s => $"{s.Date} {s.Start}-{s.End}={s.StudentId}"))}").ToList());
        Assert.Equal(a["places"]!.GetValue<int>(), res.Places);
        Assert.Equal(L(a["nonPlaces"]), res.NonPlaces.Select(u => $"{u.Eleve.Id}|{u.Motif}").ToList());
        Assert.Equal(a["libres"]!.GetValue<int>(), res.CreneauxLibres);
        var moves = Deplacements(nom);
        var obtenu = moves.Select(m =>
        {
            var d = OrauxAnciens.Deplacer(res.Juries, m.Eleve, m.Jury, m.Creneau, k.C.Session.Eleves, cfg, input, r);
            return d.Ok ? "ok:" + string.Join("/", d.Juries!.Select(j => string.Join(",", j.Slots.Select(s => s.StudentId ?? "")))) : "refus:" + d.Motif;
        }).ToList();
        Assert.Equal(L(k.Att["deplacements"]), obtenu);
        var planning = OrauxJson.Planning(res.Juries, cfg);
        Assert.Equal(L(k.Att["planning"]), planning.Select(kv => $"{kv.Key}={kv.Value!["date"]} {kv.Value["time"]} {kv.Value["prepStart"]} {kv.Value["room"]} {string.Join("+", L(kv.Value["jury"]))} {kv.Value["type"]}").ToList());
    }

    private static List<(string Eleve, string Jury, int Creneau)> Deplacements(string nom) => nom switch
    {
        "juin" => [("e65", "g1", 0), ("e66", "g2", 1), ("e70", "g1", 3), ("e65", "g1", 200), ("zz", "g1", 0)],
        "juin séquentiel" => [("e66", "g1", 1), ("e67", "g1", 2)],
        "français conservé" => [("e3", "f1", 0), ("e2", "f2", 0), ("e1", "f2", 1)],
        _ => [],
    };
}

/// <summary>
/// Emplois du temps Pronote : Donnees/pronote-site.json a été calculé par src/domain/pronote.ts sur les mêmes pages
/// (tests/outils/scenarios-pronote.ts) ; la lecture d'un vrai PDF est vérifiée de bout en bout.
/// </summary>
public class PronoteTests
{
    private static JsonObject Fixture() => (JsonObject)JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "pronote-site.json")))!;

    private static double D(JsonNode? n) => n is null ? 0 : n.GetValue<double>();

    private static List<PagePdf> Pages(JsonNode n) => n.AsArray().Select(p => new PagePdf(p!["page"]!.GetValue<int>(), D(p["width"]), D(p["height"]),
        p["items"]!.AsArray().Select(i => new TextePdf(i!["str"]!.GetValue<string>(), D(i["x"]), D(i["y"]), D(i["w"]), D(i["h"]))).ToList(),
        p["rects"]!.AsArray().Select(r => new RectPdf(D(r!["x"]), D(r["y"]), D(r["w"]), D(r["h"]), r["white"]?.GetValue<bool>() ?? false)).ToList())).ToList();

    private static List<NomEnseignantPdf> Noms(JsonObject f) => f["names"]!.AsArray().Select(n => new NomEnseignantPdf(n!["nom"]!.GetValue<string>(), n["prenom"]!.GetValue<string>(), n["full"]!.GetValue<string>())).ToList();

    private static string Fmt(EdtLu r) => $"{r.Page}|{r.Enseignant}|{r.Methode}|{string.Join(";", r.Alertes)}|{string.Join(",", r.Creneaux.Select(s => $"{s.Weekday} {s.Start}-{s.End} {s.Label}"))}";
    private static string Fmt(JsonNode r) => $"{r["page"]}|{r["teacher"]?.GetValue<string>()}|{r["method"]}|{string.Join(";", r["warnings"]!.AsArray().Select(x => x!.GetValue<string>()))}|{string.Join(",", r["slots"]!.AsArray().Select(x => x!.GetValue<string>()))}";

    [Fact]
    public void Analyse_identique_au_site()
    {
        var f = Fixture();
        var pages = Pages(f["pages"]!);
        var noms = Noms(f);
        Assert.Equal(f["attendu"]!.AsArray().Select(r => Fmt(r!)).ToList(), Pronote.Analyser(pages, noms).Select(Fmt).ToList());
        Assert.Equal(f["seul"]![0]!.AsArray().Select(r => Fmt(r!)).ToList(), Pronote.Analyser([pages[4]], noms).Select(Fmt).ToList());
        string[] textes = ["Mme MARTIN Anne", "martin", "Cours de BEN ALI", "M. LEFEVRE LEA", "Personne", "LEE Bruce"];
        Assert.Equal(f["devine"]!.AsArray().Select(x => x?.GetValue<string>()).ToList(), textes.Select(t => Pronote.DevinerEnseignant(t, noms)).ToList());
        var fusion = Pronote.Fusionner([
            new PlageHebdo { Weekday = 2, Start = "10:00", End = "11:00", Label = "A" }, new PlageHebdo { Weekday = 1, Start = "09:00", End = "10:00", Label = "B" },
            new PlageHebdo { Weekday = 2, Start = "11:00", End = "12:00", Label = "C" }, new PlageHebdo { Weekday = 2, Start = "10:30", End = "10:45", Label = "A" },
            new PlageHebdo { Weekday = 1, Start = "08:00", End = "09:30" }]);
        Assert.Equal(f["fusion"]!.AsArray().Select(x => x!.GetValue<string>()).ToList(), fusion.Select(s => $"{s.Weekday} {s.Start}-{s.End} {s.Label}").ToList());
    }

    [Fact]
    public void Lecture_d_un_vrai_PDF_de_bout_en_bout()
    {
        _ = ExamenVH.Core.Rapports.Pdf.Nouveau("polices");
        var chemin = Path.Combine(Path.GetTempPath(), $"edt-{Guid.NewGuid():N}.pdf");
        try
        {
            using (var doc = new PdfSharp.Pdf.PdfDocument())
            {
                var page = doc.AddPage();
                page.Orientation = PdfSharp.PageOrientation.Landscape;
                using var g = PdfSharp.Drawing.XGraphics.FromPdfPage(page);
                var titre = new PdfSharp.Drawing.XFont("Arial", 12);
                var f9 = new PdfSharp.Drawing.XFont("Arial", 9);
                var f8 = new PdfSharp.Drawing.XFont("Arial", 8);
                g.DrawRectangle(PdfSharp.Drawing.XBrushes.White, 0, 0, page.Width.Point, page.Height.Point);
                g.DrawString("M. MARTIN Paul", titre, PdfSharp.Drawing.XBrushes.Black, 40, 30);
                string[] jours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
                for (var d = 0; d < 5; d++) g.DrawString(jours[d], f9, PdfSharp.Drawing.XBrushes.Black, 80 + d * 120 + 40, 70);
                int[][] rows = [[480, 535], [540, 595], [610, 665], [670, 725]];
                string H(int m) => $"{m / 60}h{m % 60:00}";
                for (var k = 0; k < rows.Length; k++)
                {
                    var y0 = 80 + k * 40;
                    g.DrawString(H(rows[k][0]), f8, PdfSharp.Drawing.XBrushes.Black, 30, y0 + 9);
                    g.DrawString(H(rows[k][1]), f8, PdfSharp.Drawing.XBrushes.Black, 30, y0 + 39);
                }
                var bleu = new PdfSharp.Drawing.XSolidBrush(PdfSharp.Drawing.XColor.FromArgb(180, 210, 250));
                // Lundi 8h00-9h55 (2 rangées), Mercredi 10h10-11h05
                g.DrawRectangle(bleu, 82, 80, 116, 79);
                g.DrawString("MATHS", f8, PdfSharp.Drawing.XBrushes.Black, 86, 92);
                g.DrawString("4B", f8, PdfSharp.Drawing.XBrushes.Black, 86, 102);
                g.DrawRectangle(bleu, 322, 160, 116, 39);
                g.DrawString("SVT 3A", f8, PdfSharp.Drawing.XBrushes.Black, 326, 172);
                doc.Save(chemin);
            }
            var pages = LecturePdf.Pages(chemin);
            Assert.Single(pages);
            var r = Pronote.Analyser(pages, [new NomEnseignantPdf("MARTIN", "Paul", "MARTIN Paul")]);
            var e = Assert.Single(r);
            Assert.Equal("MARTIN Paul", e.Enseignant);
            Assert.Equal("grille", e.Methode);
            Assert.Equal(["1 08:00-09:55 MATHS 4B", "3 10:10-11:05 SVT 3A"], e.Creneaux.Select(s => $"{s.Weekday} {s.Start}-{s.End} {s.Label}").ToList());
        }
        finally { File.Delete(chemin); }
    }
}
