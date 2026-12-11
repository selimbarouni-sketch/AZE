using System.Globalization;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Shapes;
using static ExamenVH.Core.Rapports.DocumentsSalles;

namespace ExamenVH.Core.Rapports;

/// <summary>Ligne du planning d'un jury d'EAF : une pause ou un créneau (occupé ou libre).</summary>
public sealed record LigneEaf(bool Pause, string Libelle, string Debut, string Fin, string Passage, PassageEaf? P);

/// <summary>
/// Plannings et convocations des oraux : oral de stage, oral de français (EAF) et oral du DNB (OralStage.tsx,
/// OralEaf.tsx, OralDnb.tsx), listes de passage de la planification automatique (OralEngine.tsx) et documents de
/// l'ancien module d'oraux (OralExams.tsx : convocations des élèves et des examinateurs, planning global).
/// </summary>
public static class DocumentsOraux
{
    private static readonly CultureInfo FrC = CultureInfo.GetCultureInfo("fr-FR");
    private static int M(string? t) => Inscriptions.MinutesSur(t);

    private static List<IReadOnlyList<string>> L(IEnumerable<IEnumerable<string>> rows) => rows.Select(r => (IReadOnlyList<string>)r.ToList()).ToList();

    private static Tableaux.Feuille Feuille(string nom, IEnumerable<IEnumerable<string>> rows) => new(nom, rows.Select(r => r.Cast<object?>()));

    /// <summary>Noms de feuilles distincts (31 caractères au plus).</summary>
    private static Tableaux.Feuille[] Distinctes(IEnumerable<Tableaux.Feuille> feuilles)
    {
        var vus = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        return feuilles.Select(f =>
        {
            var n = f.Nom.Length > 31 ? f.Nom[..31] : f.Nom;
            var b = n;
            for (var i = 2; !vus.Add(n); i++) n = (b.Length > 27 ? b[..27] : b) + $" ({i})";
            return f with { Nom = n };
        }).ToArray();
    }

    /* =========================================================================== stage */

    public static readonly string[] EnteteStage = ["Date", "Début", "Fin", "Salle", "Élève", "Classe", "Intitulé du stage", "Juré 1", "Juré 2"];

    public static List<List<string>> LignesStage(OralStage cfg, IReadOnlyList<PassageStage> passages)
    {
        var cand = cfg.Candidates.GroupBy(c => c.Id).ToDictionary(g => g.Key, g => g.First());
        return passages.Select(p =>
        {
            var c = cand.GetValueOrDefault(p.CandidateId);
            return new List<string> { Texte.FrDate(p.Date), p.Start, p.End, p.Room, c is not null ? $"{c.Nom} {c.Prenom}" : "?", c?.Classe ?? "", c?.Intitule ?? "",
                p.Jury.ElementAtOrDefault(0) ?? "", p.Jury.ElementAtOrDefault(1) ?? "" };
        }).ToList();
    }

    public static void StageExcel(string chemin, OralStage cfg, IReadOnlyList<PassageStage> passages) =>
        Tableaux.EcrireExcel(chemin, Feuille("Oral de stage", new[] { EnteteStage.ToList() }.Concat(LignesStage(cfg, passages))));

    public static void StagePdf(string chemin, EntetePdf e, OralStage cfg, IReadOnlyList<PassageStage> passages)
    {
        var rows = LignesStage(cfg, passages);
        var groupes = passages.Select(p => $"{p.Date}|{p.Room}").Distinct().Order(StringComparer.Ordinal).Select(k =>
        {
            var (date, salle) = (k.Split('|')[0], k.Split('|')[1]);
            return new SectionPdf($"{Texte.FrDate(date)} – salle {salle}", L(rows.Where((_, i) => $"{passages[i].Date}|{passages[i].Room}" == k)));
        }).ToList();
        Pdf.TableauSimple(chemin, e, "Oral de stage – planning", EnteteStage, groupes, paysage: true);
    }

    /* ============================================================================= EAF */

    public static readonly string[] EnteteEaf = ["Nom", "Prénom", "Né(e) le", "Date", "Accueil", "Heure de début de préparation", "Heure de passage", "Salle"];

    /// <summary>Lignes du planning d'un jury pour une date, avec les lignes « Pause » et, si demandé, les créneaux libres (rowsFor).</summary>
    public static List<LigneEaf> LignesJuryEaf(OralEaf cfg, IReadOnlyList<PassageEaf> passages, JuryEaf j, string date, bool avecLibres)
    {
        var own = passages.Where(p => p.JuryId == j.Id && p.Date == date).ToList();
        var heures = (avecLibres ? OrauxExamen.HeuresEaf(cfg) : []).Concat(own.Select(p => p.Passage)).Distinct().Order(StringComparer.Ordinal).ToList();
        var rows = new List<LigneEaf>();
        var prevEnd = -1;
        foreach (var t in heures)
        {
            foreach (var pz in cfg.Pauses)
            {
                var ps = M(pz.Start);
                if (ps >= prevEnd && ps < M(t) && prevEnd >= 0) rows.Add(new LigneEaf(true, string.IsNullOrEmpty(pz.Label) ? "Pause" : pz.Label, pz.Start, pz.End, "", null));
            }
            rows.Add(new LigneEaf(false, "", "", "", t, own.FirstOrDefault(p => p.Passage == t)));
            prevEnd = M(t) + cfg.Passage;
        }
        return rows;
    }

    public static List<List<string>> LignesExportEaf(OralEaf cfg, IReadOnlyList<PassageEaf> passages, JuryEaf j, string date, IReadOnlyDictionary<string, Eleve> eleves) =>
        LignesJuryEaf(cfg, passages, j, date, false).Select(r =>
        {
            if (r.Pause) return new List<string> { "Pause", r.Libelle != "Pause" ? r.Libelle : "", "", Plages.FrDateShort(date), "", r.Debut, r.Fin, "" };
            var s = r.P is null ? null : eleves.GetValueOrDefault(r.P.StudentId);
            var t = OrauxExamen.HorairesPassageEaf(cfg, r.Passage);
            return [s?.Nom ?? "", s?.Prenom ?? "", Plages.FrDateShort(s?.DateNaissance), Plages.FrDateShort(date), t.Accueil, t.Prep, t.Passage, j.Room];
        }).ToList();

    public static List<(JuryEaf J, string Date)> GroupesEaf(OralEaf cfg, IReadOnlyList<PassageEaf> passages) =>
        cfg.Juries.SelectMany(j => j.Dates.Order(StringComparer.Ordinal).Where(d => passages.Any(p => p.JuryId == j.Id && p.Date == d)).Select(d => (j, d))).ToList();

    public static void EafExcel(string chemin, OralEaf cfg, IReadOnlyList<PassageEaf> passages, IReadOnlyDictionary<string, Eleve> eleves) =>
        Tableaux.EcrireExcel(chemin, Distinctes(GroupesEaf(cfg, passages).Select(g => Feuille($"{(string.IsNullOrEmpty(g.J.Room) ? "Salle" : g.J.Room)} {(g.Date.Length > 5 ? g.Date[5..] : g.Date)}",
            new[] { new List<string> { $"Examinateur : {g.J.Examiner} – salle {g.J.Room} – {Texte.FrDate(g.Date)}" }, EnteteEaf.ToList() }.Concat(LignesExportEaf(cfg, passages, g.J, g.Date, eleves))))));

    public static void EafPdf(string chemin, EntetePdf e, OralEaf cfg, IReadOnlyList<PassageEaf> passages, IReadOnlyDictionary<string, Eleve> eleves) =>
        Pdf.TableauSimple(chemin, e, "Planning EAF – oral", EnteteEaf,
            GroupesEaf(cfg, passages).Select(g => new SectionPdf($"{Texte.FrDate(g.Date)} – salle {g.J.Room} – examinateur : {g.J.Examiner}", L(LignesExportEaf(cfg, passages, g.J, g.Date, eleves)))).ToList(),
            surligner: l => l.Count > 0 && l[0] == "Pause");

    /* ============================================================================= DNB */

    public static readonly string[] EnteteDnb = ["Élève", "Jour", "Créneau", "Salle", "Jury1", "Jury2", "Langue"];

    /// <summary>Groupes (date × créneau × salle) dans l'ordre chronologique.</summary>
    public static List<string> GroupesDnb(IEnumerable<PassageDnb> passages) =>
        passages.Select(p => OrauxExamen.CleJuryDnb(p.Date, p.Creneau, p.Room)).Distinct().Order(Comparer<string>.Create((a, b) =>
        {
            var x = a.Split('|');
            var y = b.Split('|');
            var c = OrauxExamen.Fr(x[0], y[0]);
            if (c != 0) return c;
            c = int.Parse(x[1], CultureInfo.InvariantCulture) - int.Parse(y[1], CultureInfo.InvariantCulture);
            return c != 0 ? c : OrauxExamen.FrNum(x[2], y[2]);
        })).ToList();

    public static List<List<string>> LignesDnb(OralDnb cfg, IReadOnlyList<PassageDnb> passages, IReadOnlyDictionary<string, List<string>> juries, IReadOnlyDictionary<string, Eleve> eleves) =>
        GroupesDnb(passages).SelectMany(k =>
        {
            var parts = k.Split('|');
            var j = juries.GetValueOrDefault(k) ?? [];
            return passages.Where(p => OrauxExamen.CleJuryDnb(p.Date, p.Creneau, p.Room) == k).Select(p =>
            {
                var s = eleves.GetValueOrDefault(p.StudentId);
                return new List<string> { s is not null ? $"{s.Nom} {s.Prenom}" : "?", OrauxExamen.JourDnb(parts[0]), OrauxExamen.LibelleCreneau(cfg.Creneaux.ElementAtOrDefault(int.Parse(parts[1], CultureInfo.InvariantCulture))),
                    parts[2], j.ElementAtOrDefault(0) ?? "", j.ElementAtOrDefault(1) ?? "", s is not null ? OrauxExamen.Langue(s) : "" };
            });
        }).ToList();

    public static void DnbExcel(string chemin, OralDnb cfg, IReadOnlyList<PassageDnb> passages, IReadOnlyDictionary<string, List<string>> juries, IReadOnlyDictionary<string, Eleve> eleves) =>
        Tableaux.EcrireExcel(chemin, Feuille("Oral DNB", new[] { EnteteDnb.ToList() }.Concat(LignesDnb(cfg, passages, juries, eleves))));

    public static void DnbPdf(string chemin, EntetePdf e, OralDnb cfg, IReadOnlyList<PassageDnb> passages, IReadOnlyDictionary<string, List<string>> juries, IReadOnlyDictionary<string, Eleve> eleves)
    {
        var rows = LignesDnb(cfg, passages, juries, eleves);
        Pdf.TableauSimple(chemin, e, "Oral du DNB", EnteteDnb,
            passages.Select(p => p.Date).Distinct().Order(StringComparer.Ordinal).Select(d => new SectionPdf(OrauxExamen.JourDnb(d), L(rows.Where(r => r[1] == OrauxExamen.JourDnb(d))))).ToList(), paysage: true);
    }

    /* =================================================== planification automatique (ancien module) */

    public static List<List<string>> LignesPassage(ConfigOrale cfg, JuryOral j, IReadOnlyDictionary<string, Eleve> eleves) => j.Slots.Select(s =>
    {
        var st = string.IsNullOrEmpty(s.StudentId) ? null : eleves.GetValueOrDefault(s.StudentId);
        return new List<string> { Texte.FrDate(s.Date), OrauxExamen.Fmt(M(s.Start) - cfg.DurationPrep), s.Start, s.End, st is not null ? $"{st.Nom} {st.Prenom}" : "— libre —", st?.Classe ?? "" };
    }).ToList();

    public static void ListesPassageExcel(string chemin, ConfigOrale cfg, IReadOnlyList<JuryOral> juries, IReadOnlyDictionary<string, Eleve> eleves) =>
        Tableaux.EcrireExcel(chemin, Distinctes(juries.Select(j => Feuille(j.Name, new[] { new List<string> { "Date", "Préparation", "Passage", "Fin", "Candidat", "Classe" } }.Concat(LignesPassage(cfg, j, eleves))))));

    public static void ListesPassagePdf(string chemin, EntetePdf e, ConfigOrale cfg, IReadOnlyList<JuryOral> juries, IReadOnlyDictionary<string, Eleve> eleves) =>
        Pdf.TableauSimple(chemin, e, "Listes de passage", ["Date", "Préparation", "Passage", "Fin", "Candidat", "Classe", "Émargement"],
            juries.Select(j => new SectionPdf($"{j.Name} – salle {j.Room} – {(j.Teachers.Count > 0 ? string.Join(", ", j.Teachers) : "examinateur à désigner")}",
                L(LignesPassage(cfg, j, eleves).Select(r => r.Append("").ToList())))).ToList());

    /* ============================================================ ancien module : documents */

    private const double W = 210, H = 297;
    private static double Mm(double pt) => pt * 25.4 / 72;

    /// <summary>Texte placé comme jsPDF : <paramref name="y"/> est la ligne de base (mm depuis le haut).</summary>
    private static Paragraph Ecrire(Section s, double x, double y, string texte, double taille, bool gras = false, ParagraphAlignment align = ParagraphAlignment.Left,
        double largeur = 0, bool italique = false)
    {
        var w = largeur > 0 ? largeur : align == ParagraphAlignment.Right ? 150 : align == ParagraphAlignment.Center ? W : W - x - 10;
        var left = align == ParagraphAlignment.Right ? x - w : align == ParagraphAlignment.Center ? x - w / 2 : x;
        var f = Cadre(s, left, y - Mm(taille) * 0.9, w, Mm(taille) * 1.6 + 1);
        return P(f, texte, taille, gras, align, italique: italique);
    }

    private static void Rect(Section s, double x, double y, double w, double h, Color? fond = null, bool bord = true)
    {
        var f = Cadre(s, x, y, w, h);
        if (fond is { } c) f.FillFormat.Color = c;
        f.LineFormat.Visible = bord;
        if (bord) { f.LineFormat.Width = Unit.FromPoint(0.6); f.LineFormat.Color = Colors.Black; }
        f.AddParagraph().Format.Font.Size = 1;
    }

    private static void Logo(Section s, ContexteDocuments d, double x, double y, double w, double h, ParagraphAlignment align)
    {
        if (d.Etablissement.Logo is not { Length: > 0 } logo) return;
        var f = Cadre(s, x, y, w, h);
        var p = f.AddParagraph();
        p.Format.Alignment = align;
        Pdf.Image(p, logo, w, h);
    }

    private static string Ville(Etablissement e) => string.IsNullOrEmpty(e.Ville) ? "Djerba" : e.Ville;
    private static string Annee(ContexteDocuments d) => DocumentsSalles.Annee(d);

    /// <summary>Signature des documents de l'ancien module : « Fait à … », image, nom et civilité du chef d'établissement.</summary>
    private static void Signature(Section s, ContexteDocuments d, double y, double xImage)
    {
        var e = d.Etablissement;
        Ecrire(s, W - 15, y, $"Fait à {Ville(e)}, le {DateTime.Now.ToString("dd/MM/yyyy", FrC)}", 10, align: ParagraphAlignment.Right);
        var bloc = y + 5;
        if (e.Signature is { Length: > 0 })
        {
            var f = Cadre(s, xImage, bloc, 35, 18);
            Pdf.Image(f.AddParagraph(), e.Signature, 35, 18);
            Pdf.MarquerSigne(s.Document!);
        }
        Ecrire(s, W - 15, bloc + 24, e.NomChef, 10, true, ParagraphAlignment.Right);
        Ecrire(s, W - 15, bloc + 29, e.CiviliteChef, 10, false, ParagraphAlignment.Right);
    }

    private static string DateLongueMaj(string? iso) =>
        DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dddd d MMMM yyyy", FrC).ToUpper(FrC) : "???";

    /// <summary>
    /// Convocations des candidats de l'ancien module (generatePDFConvocation) : une page par passage de l'index
    /// des passages du type d'oral en cours (accueil, préparation, passage, consignes).
    /// </summary>
    public static bool ConvocationsElevesAncien(ContexteDocuments d, ConfigOrale cfg, JsonObject? oralPlanning, string chemin)
    {
        if (oralPlanning is null) return false;
        var doc = Pdf.Nouveau($"Convocations élèves – {cfg.Type}");
        var e = d.Etablissement;
        var fmt = d.Parametres["convocInfoFormat"] as JsonObject;
        var n = 0;
        foreach (var plan in oralPlanning.Select(kv => kv.Value).OfType<JsonObject>())
        {
            if (Surveillance.Txt(plan["type"]) != cfg.Type) continue;
            var el = d.Vue.Eleves.FirstOrDefault(x => x.Id == Surveillance.Txt(plan["studentId"]));
            if (el is null) continue;
            n++;
            var s = PageVide(doc, false, false);
            Logo(s, d, (W - 100) / 2, 10, 100, 15, ParagraphAlignment.Center);
            Ecrire(s, W / 2, 35, e.Nom, 10, align: ParagraphAlignment.Center);
            Ecrire(s, W - 15, 15, $"{cfg.Type} - Session {Annee(d)}", 10, align: ParagraphAlignment.Right);
            Ecrire(s, W / 2, 45, "CONVOCATION CANDIDAT", 22, true, ParagraphAlignment.Center);
            Rect(s, 15, 55, W - 30, 25);
            Ecrire(s, 20, 65, $"CANDIDAT(E) : {el.Nom.ToUpper(FrC)} {el.Prenom}", 14, true);
            Ecrire(s, 20, 75, $"Classe : {el.Classe}", 14, true);
            var org = Ecrire(s, 15, 95, "ORGANISATION DU PASSAGE", 12, true, largeur: 85);
            org.Format.Borders.Bottom.Width = Unit.FromPoint(0.6);
            Ecrire(s, 20, 110, $"DATE : {DateLongueMaj(Surveillance.Txt(plan["date"]))}", 12);
            Ecrire(s, 20, 120, $"LIEU : SALLE {Surveillance.Txt(plan["room"])}", 12);
            Rect(s, 15, 130, W - 30, 55, new Color(245, 247, 250));
            var total = M(Surveillance.Txt(plan["time"]));
            var prep = cfg.DurationPrep > 0 ? cfg.DurationPrep : 20;
            var passage = cfg.DurationPassage > 0 ? cfg.DurationPassage : 20;
            var time = Surveillance.Txt(plan["time"]);
            Ecrire(s, 25, 142, "CRÉNEAUX HORAIRES :", 10, true);
            Ecrire(s, 30, 152, $"• HEURE D'ACCUEIL : {OrauxExamen.Fmt(total - prep - 5)}", 10);
            Ecrire(s, 30, 162, $"• HEURE DE DÉBUT DE PRÉPARATION : {OrauxExamen.Fmt(total - prep)} à {time}", 10);
            Ecrire(s, 30, 175, $"• HEURE DE PASSAGE : {time} à {OrauxExamen.Fmt(total + passage)}", 12, true);
            Ecrire(s, 15, 205, "INFORMATIONS & CONSIGNES :", 11, true);
            var cadre = Cadre(s, 20, 208, W - 35, H - 45 - 208 - 8);
            TexteRiche.Rendre(() => cadre.AddParagraph(), d.Parametre("txtConvocInfo") ?? "", DocumentsSalles.Format(fmt, "#000000", 10));
            Signature(s, d, H - 45, W - 50);
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Convocations des examinateurs de l'ancien module (generatePDFProfConvocation) : une page par examinateur.</summary>
    public static bool ConvocationsProfsAncien(ContexteDocuments d, ConfigOrale cfg, string chemin)
    {
        if (cfg.Juries.Count == 0) return false;
        var profs = cfg.Juries.SelectMany(j => j.Teachers).Distinct().ToList();
        if (profs.Count == 0) return false;
        var doc = Pdf.Nouveau($"Convocations examinateurs – {cfg.Type}");
        foreach (var prof in profs)
        {
            var s = PageVide(doc, false, false);
            Logo(s, d, (W - 100) / 2, 10, 100, 15, ParagraphAlignment.Center);
            Ecrire(s, W / 2, 45, "CONVOCATION EXAMINATEUR", 20, true, ParagraphAlignment.Center);
            Rect(s, 15, 55, W - 30, 20);
            Ecrire(s, W / 2, 68, $"M / Mme {prof.ToUpper(FrC)}", 14, true, ParagraphAlignment.Center);
            Ecrire(s, 15, 85, "Vous êtes convoqué(e) au titre de membre du jury pour l'épreuve :", 12, true);
            Ecrire(s, 15, 92, cfg.Type.ToUpper(FrC), 12, true);
            var det = Ecrire(s, 15, 105, "DÉTAIL DE VOTRE MISSION :", 12, largeur: 60);
            det.Format.Borders.Bottom.Width = Unit.FromPoint(0.6);
            var f = Cadre(s, 20, 110, W - 35, H - 50 - 110 - 5);
            foreach (var jury in cfg.Juries.Where(j => j.Teachers.Contains(prof)))
            {
                P(f, $"Commission : {jury.Name} (Salle {jury.Room})", 12, true, avant: 2);
                P(f, $"Membres du jury : {string.Join(" / ", jury.Teachers)}", 10, italique: true, avant: 2);
                foreach (var date in jury.Slots.Select(x => x.Date).Distinct().Order(StringComparer.Ordinal))
                {
                    var jour = jury.Slots.Where(x => x.Date == date).ToList();
                    var dd = DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt) ? dt.ToString("dd/MM/yyyy", FrC) : date;
                    P(f, $"• {dd} : {jour[0].Start} à {jour[^1].End}", 12, avant: 2).Format.LeftIndent = Unit.FromMillimeter(5);
                }
                P(f, "", 4);
            }
            P(f, "Nous vous remercions de bien vouloir vous présenter à 08h00 pour la mise en place et d'éventuelles consignes de dernière minute.", 11, avant: 8).Format.LeftIndent = Unit.FromMillimeter(-5);
            Signature(s, d, H - 45, W - 50);
        }
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Planning global de l'ancien module (generatePDFGlobalPlanning) : une page par date, un tableau par jury, pauses repérées.</summary>
    public static bool PlanningGlobalAncien(ContexteDocuments d, ConfigOrale cfg, string chemin)
    {
        if (cfg.Juries.Count == 0) return false;
        var doc = Pdf.Nouveau($"Planning global – {cfg.Type}");
        var e = d.Etablissement;
        var eleves = d.Vue.Eleves.GroupBy(x => x.Id).ToDictionary(g => g.Key, g => g.First());
        var dates = cfg.Dates.Count > 0 ? cfg.Dates : [""];
        var premiere = true;
        foreach (var date in dates)
        {
            var s = Pdf.Section(doc, false, false, 20, 20, 15);
            if (premiere)
            {
                if (e.Logo is { Length: > 0 }) { var lp = s.AddParagraph(); Pdf.Image(lp, e.Logo, 30, 15); }
                Pdf.Titre(s, $"PLANNING GLOBAL : {cfg.Type.ToUpper(FrC)}", 22);
                var st = s.AddParagraph($"SESSION {Annee(d)} - {e.Nom}");
                st.Format.Alignment = ParagraphAlignment.Center;
                st.Format.Font.Size = 10;
                st.Format.SpaceAfter = Unit.FromMillimeter(6);
                premiere = false;
            }
            var titre = date.Length > 0 ? $"DATE : {DateLongueMaj(date)}" : "DATE : ???";
            var tp = s.AddParagraph(titre);
            tp.Format.Font.Size = 14;
            tp.Format.Font.Bold = true;
            tp.Format.SpaceAfter = Unit.FromMillimeter(4);
            foreach (var jury in cfg.Juries)
            {
                var jour = jury.Slots.Where(x => x.Date == date).OrderBy(x => x.Start, StringComparer.Ordinal).ToList();
                if (jour.Count == 0) continue;
                var t = s.AddTable();
                t.Borders.Width = Unit.FromPoint(0.4);
                t.Borders.Color = new Color(200, 200, 200);
                t.Format.Font.Size = 8;
                t.TopPadding = t.BottomPadding = Unit.FromMillimeter(1.2);
                var largeur = W - 30;
                double[] cols = [0.2, 0.2, 0.12, 0.12, 0.18, 0.18];
                foreach (var c in cols) t.AddColumn(Unit.FromMillimeter(largeur * c));
                var bandeau = t.AddRow();
                bandeau.Shading.Color = new Color(51, 65, 85);
                bandeau.Format.Font.Color = Colors.White;
                bandeau.Format.Font.Bold = true;
                bandeau.Format.Font.Size = 11;
                bandeau.Cells[0].MergeRight = 5;
                bandeau.Cells[0].Format.Alignment = ParagraphAlignment.Center;
                bandeau.Cells[0].AddParagraph($"{jury.Name} - SALLE {jury.Room} | JURY : {string.Join(" / ", jury.Teachers)}");
                bandeau.HeadingFormat = true;
                var head = t.AddRow();
                head.HeadingFormat = true;
                head.Shading.Color = new Color(241, 245, 249);
                head.Format.Font.Color = new Color(51, 65, 85);
                head.Format.Font.Bold = true;
                string[] h = ["Nom", "Prénom", "Classe", "Accueil", "Préparation", "Passage"];
                for (var i = 0; i < h.Length; i++) head.Cells[i].AddParagraph(h[i]);
                var prep = cfg.DurationPrep > 0 ? cfg.DurationPrep : 20;
                foreach (var slot in jour)
                {
                    var total = M(slot.Start);
                    var accueil = OrauxExamen.Fmt(total - prep - 5);
                    string? pause = accueil == "10:20" ? "PAUSE (09:55 à 10:20)" : accueil == "13:30" ? "PAUSE DÉJEUNER (12:15 à 13:30)" : null;
                    if (pause is not null)
                    {
                        var pr = t.AddRow();
                        pr.Shading.Color = new Color(240, 240, 240);
                        pr.Format.Font.Bold = true;
                        pr.Cells[0].MergeRight = 5;
                        pr.Cells[0].Format.Alignment = ParagraphAlignment.Center;
                        pr.Cells[0].AddParagraph(pause);
                    }
                    var st = string.IsNullOrEmpty(slot.StudentId) ? null : eleves.GetValueOrDefault(slot.StudentId);
                    var r = t.AddRow();
                    string[] v = [st?.Nom.ToUpper(FrC) ?? "---", st?.Prenom ?? "---", st?.Classe ?? "---", accueil, $"{OrauxExamen.Fmt(total - prep)} à {slot.Start}", $"{slot.Start} à {slot.End}"];
                    for (var i = 0; i < v.Length; i++) Pdf.Texte(r.Cells[i], v[i]);
                }
                s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(10);
            }
            var sig = s.AddParagraph();
            sig.Format.Alignment = ParagraphAlignment.Right;
            sig.Format.KeepTogether = true;
            sig.Format.Font.Size = 10;
            sig.AddText($"Fait à {Ville(e)}, le {DateTime.Now.ToString("dd/MM/yyyy", FrC)}");
            if (e.Signature is { Length: > 0 }) { sig.AddLineBreak(); Pdf.Image(sig, e.Signature, 35, 18); Pdf.MarquerSigne(doc); }
            sig.AddLineBreak();
            sig.AddFormattedText(e.NomChef, TextFormat.Bold);
            sig.AddLineBreak();
            sig.AddText(e.CiviliteChef);
        }
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }
}
