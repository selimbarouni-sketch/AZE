using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ExamenVH.Core.Domain;

/// <summary>Texte positionné d'une page PDF (coordonnées depuis le haut de la page).</summary>
public sealed record TextePdf(string Str, double X, double Y, double W, double H);
/// <summary>Rectangle rempli (coordonnées depuis le haut de la page).</summary>
public sealed record RectPdf(double X, double Y, double W, double H, bool Blanc = false);
public sealed record PagePdf(int Page, double Largeur, double Hauteur, List<TextePdf> Textes, List<RectPdf> Rects);
public sealed record NomEnseignantPdf(string Nom, string Prenom, string Complet);
public sealed record EdtLu(int Page, string? Enseignant, List<PlageHebdo> Creneaux, string Methode, List<string> Alertes);

/// <summary>
/// Lecture des emplois du temps exportés de Pronote en PDF, une page par enseignant (src/domain/pronote.ts), reprise
/// à l'identique : lecture « grille » (jours en colonnes, heures en lignes, cours = rectangles colorés ou, à défaut,
/// textes regroupés) puis lecture « liste ». Le résultat est toujours présenté pour vérification avant enregistrement.
/// </summary>
public static partial class Pronote
{
    private static readonly (Regex Re, int Jour)[] Jours =
    [
        (new(@"^lun(di|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 1), (new(@"^mar(di|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 2),
        (new(@"^mer(credi|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 3), (new(@"^jeu(di|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 4),
        (new(@"^ven(dredi|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 5), (new(@"^sam(edi|\.)?\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript), 6),
    ];

    private static int? Jour(string s)
    {
        var t = s.Trim();
        foreach (var (re, j) in Jours) if (re.IsMatch(t)) return j;
        return null;
    }

    [GeneratedRegex(@"^(\d{1,2})\s*[h:]\s*(\d{2})?$", RegexOptions.IgnoreCase | RegexOptions.ECMAScript)] private static partial Regex Heure();
    [GeneratedRegex(@"^Q\d$", RegexOptions.ECMAScript)] private static partial Regex Quinzaine();
    [GeneratedRegex(@"[^A-Z0-9 ]+", RegexOptions.ECMAScript)] private static partial Regex NonAlnum();
    [GeneratedRegex(@"\s+")] private static partial Regex Espaces();
    [GeneratedRegex(@"(\d{1,2})\s*[h:]\s*(\d{2})?\s*(?:-|–|à|a)\s*(\d{1,2})\s*[h:]\s*(\d{2})?", RegexOptions.IgnoreCase)] private static partial Regex PlageListe();
    [GeneratedRegex(@"^(lundi|mardi|mercredi|jeudi|vendredi|samedi)\S*\s*", RegexOptions.IgnoreCase)] private static partial Regex JourEnTete();

    private static string Norm(string? s)
    {
        var d = (s ?? "").ToUpperInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var ch in d) if (ch < '̀' || ch > 'ͯ') sb.Append(ch);
        return Espaces().Replace(NonAlnum().Replace(sb.ToString(), " "), " ").Trim();
    }

    private static int Ord(string a, string b) => string.CompareOrdinal(a, b);

    /// <summary>Fusionne les créneaux qui se chevauchent ou se touchent, par jour (mergeSlots).</summary>
    public static List<PlageHebdo> Fusionner(IEnumerable<PlageHebdo> creneaux)
    {
        var sortie = new List<PlageHebdo>();
        foreach (var s in creneaux.OrderBy(x => x.Weekday).ThenBy(x => x.Start, Comparer<string>.Create(Ord)))
        {
            var last = sortie.Count > 0 ? sortie[^1] : null;
            if (last is not null && last.Weekday == s.Weekday && Ord(s.Start, last.End) <= 0)
            {
                if (Ord(s.End, last.End) > 0) last.End = s.End;
                if (!string.IsNullOrEmpty(s.Label) && !string.IsNullOrEmpty(last.Label) && !last.Label.Contains(s.Label, StringComparison.Ordinal)) last.Label = $"{last.Label} / {s.Label}";
            }
            else sortie.Add(s with { });
        }
        return sortie;
    }

    private static int Arrondi(double m, int pas, char mode) => (int)(mode switch
    {
        'd' => Math.Floor(m / pas),
        'u' => Math.Ceiling(m / pas),
        _ => Math.Floor(m / pas + 0.5),
    }) * pas;

    /// <summary>Repérage de l'enseignant : nom (et prénom) de la liste trouvés dans le texte de la page (guessTeacher).</summary>
    public static string? DevinerEnseignant(string texte, IEnumerable<NomEnseignantPdf> noms)
    {
        var t = $" {Norm(texte)} ";
        (string Complet, int Score)? best = null;
        foreach (var n in noms)
        {
            var nom = Norm(n.Nom);
            if (nom.Length == 0 || !t.Contains($" {nom} ", StringComparison.Ordinal)) continue;
            var score = nom.Length + (!string.IsNullOrEmpty(n.Prenom) && t.Contains($" {Norm(n.Prenom)} ", StringComparison.Ordinal) ? 50 : 0);
            if (best is null || score > best.Value.Score) best = (n.Complet, score);
        }
        return best?.Complet;
    }

    private sealed record Repere(double Y, double Lo, double Hi, int Debut, int Fin);
    private sealed record Borne(int Jour, double Gauche, double Droite);

    private static (List<PlageHebdo> Creneaux, List<string> Alertes)? Grille(PagePdf p)
    {
        var alertes = new List<string>();
        var heads = p.Textes.Select(i => (I: i, D: Jour(i.Str))).Where(x => x.D is not null).Select(x => (x.I, D: x.D!.Value)).ToList();
        if (heads.Count < 2) return null;
        var rows = new List<(double Cle, List<(TextePdf I, int D)> L)>();
        foreach (var h in heads)
        {
            var k = rows.FindIndex(r => Math.Abs(r.Cle - h.I.Y) < 4);
            if (k < 0) rows.Add((h.I.Y, [h])); else rows[k].L.Add(h);
        }
        var headerRow = rows.Select(r => r.L).OrderByDescending(l => l.Select(x => x.D).Distinct().Count()).First();
        var parJour = new List<(int D, TextePdf I)>();
        foreach (var h in headerRow)
        {
            var k = parJour.FindIndex(x => x.D == h.D);
            if (k < 0) parJour.Add((h.D, h.I)); else parJour[k] = (h.D, h.I);
        }
        var cols = parJour.Select(x => (D: x.D, Cx: x.I.X + x.I.W / 2, Y: x.I.Y)).OrderBy(c => c.Cx).ToList();
        if (cols.Count < 2) return null;
        var spacing = (cols[^1].Cx - cols[0].Cx) / (cols.Count - 1);
        var bounds = cols.Select((c, k) => new Borne(c.D,
            k == 0 ? c.Cx - spacing / 2 : (cols[k - 1].Cx + c.Cx) / 2,
            k == cols.Count - 1 ? c.Cx + spacing / 2 : (c.Cx + cols[k + 1].Cx) / 2)).ToList();
        var headerY = cols.Max(c => c.Y);
        var gridLeft = bounds[0].Gauche;
        var labels = p.Textes
            .Where(i => i.X + i.W <= gridLeft + 2 && i.Y > headerY && Heure().IsMatch(i.Str.Trim()))
            .Select(i =>
            {
                var m = Heure().Match(i.Str.Trim());
                return (Y: i.Y, H: i.H == 0 ? 8 : i.H, Min: int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) * 60 + (m.Groups[2].Success ? int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture) : 0));
            })
            .OrderBy(x => x.Y).ToList();
        if (labels.Count < 2) { alertes.Add("Repères horaires introuvables à gauche de la grille."); return null; }
        var anchors = new List<Repere>();
        for (var k = 0; k < labels.Count; k++)
        {
            var a = labels[k];
            if (k + 1 < labels.Count && labels[k + 1].Y - a.Y < 1.6 * a.H)
            {
                var b = labels[k + 1];
                anchors.Add(new Repere((a.Y + b.Y - b.H) / 2, a.Y - 1, b.Y - b.H + 2.5, b.Min, a.Min));
                k++;
            }
            else anchors.Add(new Repere(a.Y - a.H / 2, a.Y - a.H - 1.5, a.Y + 4, a.Min, a.Min));
        }
        var mono = anchors.Where((x, k) => !anchors.Take(k).Any(y => y.Debut >= x.Debut) && !anchors.Skip(k + 1).Any(y => y.Fin <= x.Fin)).ToList();
        var refs = mono.Count >= 2 ? mono : anchors;
        var slope = (refs[^1].Fin - refs[0].Debut) / Math.Max(1, refs[^1].Y - refs[0].Y);
        double Interp(double y)
        {
            var k = refs.FindIndex(m => m.Y > y);
            if (k == 0) return refs[0].Debut - (refs[0].Y - y) * slope;
            if (k < 0) return refs[^1].Fin + (y - refs[^1].Y) * slope;
            var a = refs[k - 1];
            var b = refs[k];
            return a.Debut + (y - a.Y) * (b.Fin - a.Debut) / Math.Max(1, b.Y - a.Y);
        }
        double TimeAt(double y, bool debut)
        {
            var near = anchors.Where(x => y >= x.Lo && y <= x.Hi).OrderBy(a => Math.Abs(a.Y - y)).FirstOrDefault();
            return near is null ? Interp(y) : debut ? near.Debut : near.Fin;
        }
        Borne? ColOf(double cx) => bounds.FirstOrDefault(b => cx >= b.Gauche && cx < b.Droite);
        var gridTop = anchors.Min(x => x.Lo) - 2;
        var slots = new List<PlageHebdo>();

        foreach (var r in p.Rects.Where(r => !r.Blanc && r.Y >= gridTop - 1 && r.W > spacing * 0.3 && r.W < spacing * 1.2 && r.H > 3))
        {
            var c = ColOf(r.X + r.W / 2);
            if (c is null) continue;
            int start = Arrondi(TimeAt(r.Y, true), 5, 'n'), end = Arrondi(TimeAt(r.Y + r.H, false), 5, 'n');
            if (end - start < 15 || end - start > 6 * 60) continue;
            var label = string.Join(" ", p.Textes.Where(i => i.X >= r.X - 1 && i.X <= r.X + r.W && i.Y >= r.Y && i.Y <= r.Y + r.H + 1 && !Quinzaine().IsMatch(i.Str.Trim()))
                .Select(i => i.Str.Trim()).Where(s => s.Length > 0).Take(3));
            if (label.Length == 0) continue;
            slots.Add(new PlageHebdo { Weekday = c.Jour, Start = OrauxExamen.Fmt(start), End = OrauxExamen.Fmt(end), Label = label });
        }
        if (slots.Count > 0) return (Fusionner(slots), alertes);

        var texts = p.Textes.Where(i => i.Y > headerY + 2 && i.X >= gridLeft && i.Str.Trim().Length > 0 && !Heure().IsMatch(i.Str.Trim()) && Jour(i.Str) is null).ToList();
        var lineH = texts.Count > 0 ? texts.Sum(i => i.H) / texts.Count : 8;
        foreach (var b in bounds)
        {
            var col = texts.Where(i => i.X + i.W / 2 >= b.Gauche && i.X + i.W / 2 < b.Droite).OrderBy(i => i.Y).ToList();
            var block = new List<TextePdf>();
            void Flush()
            {
                if (block.Count == 0) return;
                var start = Arrondi(Interp(block[0].Y - block[0].H), 15, 'd');
                var end = Math.Max(start + 60, Arrondi(Interp(block[^1].Y + lineH * 0.6), 15, 'u'));
                slots.Add(new PlageHebdo { Weekday = b.Jour, Start = OrauxExamen.Fmt(start), End = OrauxExamen.Fmt(end), Label = string.Join(" ", block.Select(i => i.Str.Trim()).Take(3)) });
                block = [];
            }
            foreach (var i in col)
            {
                if (block.Count > 0 && i.Y - block[^1].Y > lineH * 2.2) Flush();
                block.Add(i);
            }
            Flush();
        }
        if (slots.Count > 0) alertes.Add("Cours repérés par leurs textes (sans cadre) : durées estimées au quart d'heure, à vérifier.");
        return slots.Count > 0 ? (Fusionner(slots), alertes) : null;
    }

    private static List<PlageHebdo> Liste(PagePdf p)
    {
        var lines = new List<List<TextePdf>>();
        foreach (var i in p.Textes.OrderBy(a => a.Y).ThenBy(a => a.X))
        {
            var l = lines.FirstOrDefault(x => Math.Abs(x[0].Y - i.Y) < 3);
            if (l is not null) l.Add(i); else lines.Add([i]);
        }
        var slots = new List<PlageHebdo>();
        int? day = null;
        foreach (var l in lines)
        {
            var text = Espaces().Replace(string.Join(" ", l.OrderBy(a => a.X).Select(i => i.Str)), " ").Trim();
            var d = Espaces().Split(text).Select(Jour).FirstOrDefault(x => x is not null);
            if (d is not null) day = d;
            var t = PlageListe().Match(text);
            if (!t.Success || day is null) continue;
            int G(int k) => t.Groups[k].Success ? int.Parse(t.Groups[k].Value, CultureInfo.InvariantCulture) : 0;
            int start = G(1) * 60 + G(2), end = G(3) * 60 + G(4);
            if (end <= start) continue;
            var idx = text.IndexOf(t.Value, StringComparison.Ordinal);
            var reste = idx < 0 ? text : text.Remove(idx, t.Value.Length);
            var label = JourEnTete().Replace(reste, "", 1).Trim();
            if (label.Length > 60) label = label[..60];
            slots.Add(new PlageHebdo { Weekday = day.Value, Start = OrauxExamen.Fmt(start), End = OrauxExamen.Fmt(end), Label = label });
        }
        return Fusionner(slots);
    }

    /// <summary>Analyse les pages d'un PDF Pronote : une page = un emploi du temps (parseEdtPages).</summary>
    public static List<EdtLu> Analyser(IReadOnlyList<PagePdf> pages, IReadOnlyList<NomEnseignantPdf> noms) => pages.Select(p =>
    {
        var teacher = DevinerEnseignant(string.Join(" ", p.Textes.Select(i => i.Str)), noms);
        var grid = Grille(p);
        if (grid is { } g && g.Creneaux.Count > 0) return new EdtLu(p.Page, teacher, g.Creneaux, "grille", g.Alertes);
        var list = Liste(p);
        if (list.Count > 0) return new EdtLu(p.Page, teacher, list, "liste", []);
        return new EdtLu(p.Page, teacher, [], "aucune", ["Aucun cours reconnu sur cette page (PDF scanné ou format non reconnu) : saisissez les créneaux à la main."]);
    }).Where(r => r.Creneaux.Count > 0 || r.Enseignant is not null || pages.Count == 1).ToList();
}
