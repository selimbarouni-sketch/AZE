using System.Globalization;
using System.Text.RegularExpressions;
using MigraDoc.DocumentObjectModel;

namespace ExamenVH.Core.Rapports;

/// <summary>Mise en forme d'un texte enrichi (convocInfoFormat du site) : police, taille, couleur, alignement.</summary>
public sealed record FormatTexte(string Police = "helvetica", double Taille = 10, string Couleur = "#000000", string Alignement = "left");

/// <summary>
/// Rendu dans un PDF du texte enrichi saisi dans l'éditeur (renderRichText du site) :
/// gras, italique, couleur (balises span), paragraphes, retours à la ligne, listes à puces.
/// Les autres balises (souligné, titres…) ne sont pas interprétées : leur texte est imprimé normalement.
/// </summary>
public static partial class TexteRiche
{
    public static string PoliceDe(string? nom) => nom switch { "times" => Polices.Serif, "courier" => Polices.Mono, _ => Polices.Famille };

    public static Color CouleurDe(string? c, Color? defaut = null)
    {
        c = (c ?? "").Trim().ToLowerInvariant();
        c = c switch { "red" => "#ef4444", "blue" => "#3b82f6", "green" => "#22c55e", "black" => "#000000", _ => c };
        if (c.StartsWith('#'))
        {
            var h = c[1..];
            if (h.Length == 3) h = string.Concat(h.Select(x => $"{x}{x}"));
            if (h.Length == 6 && uint.TryParse(h, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var v))
                return new Color((byte)(v >> 16), (byte)(v >> 8), (byte)v);
        }
        var m = Rgb().Match(c);
        if (m.Success) return new Color(byte.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), byte.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture), byte.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture));
        return defaut ?? Colors.Black;
    }

    private static string Entites(string s) => s
        .Replace("&nbsp;", " ", StringComparison.OrdinalIgnoreCase).Replace("&lt;", "<", StringComparison.OrdinalIgnoreCase)
        .Replace("&gt;", ">", StringComparison.OrdinalIgnoreCase).Replace("&quot;", "\"", StringComparison.OrdinalIgnoreCase)
        .Replace("&#39;", "'", StringComparison.OrdinalIgnoreCase).Replace("&apos;", "'", StringComparison.OrdinalIgnoreCase)
        .Replace("&egrave;", "è", StringComparison.OrdinalIgnoreCase).Replace("&eacute;", "é", StringComparison.OrdinalIgnoreCase)
        .Replace("&agrave;", "à", StringComparison.OrdinalIgnoreCase).Replace("&icirc;", "î", StringComparison.OrdinalIgnoreCase)
        .Replace("&ocirc;", "ô", StringComparison.OrdinalIgnoreCase).Replace("&ucirc;", "û", StringComparison.OrdinalIgnoreCase)
        .Replace("&deg;", "°", StringComparison.OrdinalIgnoreCase).Replace("&amp;", "&", StringComparison.OrdinalIgnoreCase);

    /// <summary>Segment de texte avec son style.</summary>
    public sealed record Segment(string Texte, bool Gras, bool Italique, string? Couleur, bool Souligne = false);

    /// <summary>Ligne du texte : puce éventuelle et segments.</summary>
    public sealed record Ligne(bool Puce, bool Vide, List<Segment> Segments);

    /// <summary>Découpe du HTML en lignes stylées (même lecture que le site).</summary>
    public static List<Ligne> Analyser(string? html)
    {
        var clean = (html ?? "");
        clean = Br().Replace(clean, "\n");
        clean = Regex.Replace(clean, "</p>", "\n", RegexOptions.IgnoreCase);
        clean = Regex.Replace(clean, "<p[^>]*>", "", RegexOptions.IgnoreCase);
        clean = Regex.Replace(clean, "</li>", "</li>\n", RegexOptions.IgnoreCase);
        clean = Regex.Replace(clean, "</div>", "\n", RegexOptions.IgnoreCase);
        clean = Regex.Replace(clean, "<div[^>]*>", "", RegexOptions.IgnoreCase);
        clean = clean.Trim();
        var o = new List<Ligne>();
        foreach (var brut in clean.Split('\n'))
        {
            var line = brut;
            if (line.Length == 0) { o.Add(new(false, true, [])); continue; }
            var puce = false;
            if (line.Contains("<li>", StringComparison.Ordinal) || Regex.IsMatch(line, "<li[\\s>]", RegexOptions.IgnoreCase))
            {
                puce = true;
                line = Regex.Replace(line, "<li[^>]*>", "", RegexOptions.IgnoreCase);
                line = Regex.Replace(line, "</li>", "", RegexOptions.IgnoreCase);
            }
            line = Entites(line);
            var segs = new List<Segment>();
            bool gras = false, ital = false, soul = false;
            string? couleur = null;
            var last = 0;
            foreach (Match m in Balise().Matches(line))
            {
                if (m.Index > last) segs.Add(new(Entites(line[last..m.Index]), gras, ital, couleur, soul));
                var nom = m.Groups[1].Value.ToLowerInvariant();
                var ferme = nom.StartsWith('/');
                var n = ferme ? nom[1..] : nom;
                if (n is "b" or "strong") gras = !ferme;
                else if (n is "i" or "em") ital = !ferme;
                else if (n == "u") soul = !ferme;
                else if (n == "span")
                {
                    if (!ferme)
                    {
                        var cm = Regex.Match(m.Groups[2].Value, "color:\\s*([^;\"]+)", RegexOptions.IgnoreCase);
                        if (cm.Success) couleur = cm.Groups[1].Value.Trim();
                    }
                    else couleur = null;
                }
                last = m.Index + m.Length;
            }
            if (last < line.Length) segs.Add(new(line[last..], gras, ital, couleur, soul));
            segs = segs.Where(s => s.Texte.Length > 0).ToList();
            // Ligne faite seulement de balises (ex. <ul>) : rien à imprimer
            if (segs.Count == 0 || segs.All(s => string.IsNullOrWhiteSpace(s.Texte)))
            {
                if (puce) o.Add(new(true, false, []));
                continue;
            }
            // Espaces d'indentation du HTML en début de ligne
            segs[0] = segs[0] with { Texte = segs[0].Texte.TrimStart() };
            o.Add(new(puce, false, segs));
        }
        return o;
    }

    /// <summary>Ajoute le texte au conteneur (section ou cellule) ; renvoie le nombre de paragraphes ajoutés.</summary>
    public static int Rendre(Func<Paragraph> nouveau, string? html, FormatTexte f)
    {
        var n = 0;
        var align = f.Alignement switch
        {
            "center" => ParagraphAlignment.Center, "right" => ParagraphAlignment.Right, "justify" => ParagraphAlignment.Justify, _ => ParagraphAlignment.Left,
        };
        var police = PoliceDe(f.Police);
        var base_ = CouleurDe(f.Couleur);
        foreach (var l in Analyser(html))
        {
            var p = nouveau();
            n++;
            p.Format.Font.Name = police;
            p.Format.Font.Size = f.Taille;
            p.Format.Font.Color = base_;
            p.Format.Alignment = align;
            if (l.Vide) { p.Format.Font.Size = Math.Max(1, f.Taille * 0.4); continue; }
            p.Format.SpaceAfter = Unit.FromPoint(f.Taille * 0.25);
            if (l.Puce)
            {
                p.Format.LeftIndent = Unit.FromMillimeter(5);
                p.Format.FirstLineIndent = Unit.FromMillimeter(-3);
                p.AddText("• ");
            }
            foreach (var s in l.Segments)
            {
                var t = p.AddFormattedText(s.Texte);
                t.Bold = s.Gras;
                t.Italic = s.Italique;
                if (s.Couleur is not null) t.Color = CouleurDe(s.Couleur, Colors.Black);
            }
        }
        return n;
    }

    /// <summary>Texte brut (sans balises), pour un aperçu ou une recherche.</summary>
    public static string Brut(string? html) => string.Join("\n", Analyser(html).Where(l => !l.Vide)
        .Select(l => (l.Puce ? "• " : "") + string.Concat(l.Segments.Select(s => s.Texte))));

    [GeneratedRegex("<br\\s*/?>", RegexOptions.IgnoreCase)] private static partial Regex Br();
    [GeneratedRegex("<(/?[a-zA-Z][a-zA-Z0-9]*)([^>]*)>")] private static partial Regex Balise();
    [GeneratedRegex("rgba?\\(\\s*(\\d{1,3})\\s*,\\s*(\\d{1,3})\\s*,\\s*(\\d{1,3})")] private static partial Regex Rgb();
}
