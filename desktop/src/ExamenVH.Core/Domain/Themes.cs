using System.Globalization;
using System.Text.RegularExpressions;

namespace ExamenVH.Core.Domain;

/// <summary>Thème de l'interface (ThemeDef de src/lib/themes.ts).</summary>
public sealed record Theme(string Id, string Libelle, string Accent, string Side, bool SideDark, string Bg, string Surface, string Surface2,
    string Text, string Muted, string Border, bool Dark);

/// <summary>
/// Thèmes de l'interface (Classique, Tricolore, Djerba, Émeraude, Sable, Nuit, Contraste) et couleur d'accent, repris du site.
/// Sans thème choisi, l'application garde l'identité EXAMENVH (bleu marine de l'icône). Les documents imprimés ne sont pas concernés.
/// </summary>
public static partial class Themes
{
    /// <summary>Identité EXAMENVH : présentation de l'application installée quand aucun thème n'est choisi.</summary>
    public static readonly Theme Examenvh = new("", "EXAMENVH (par défaut)", "#1F3A5F", "#1F3A5F", true, "#FFFFFF", "#FFFFFF", "#F7F9FC", "#1F2330", "#5B6B80", "#C6D2E3", false);

    public static readonly Theme[] Tous =
    [
        new("classique", "Classique", "#6d28d9", "#ffffff", false, "#f6f7f9", "#ffffff", "#f4f5f8", "#1f2330", "#6b7280", "#e4e6ec", false),
        new("tricolore", "Tricolore", "#d62839", "#25168c", true, "#f5f6fb", "#ffffff", "#f1f2f9", "#1d1b3a", "#646482", "#e2e3ef", false),
        new("djerba", "Djerba", "#2a8c94", "#1d535c", true, "#f5f0e6", "#fffdf8", "#f3ede1", "#23332f", "#6c7570", "#e6dfcf", false),
        new("emeraude", "Émeraude", "#0f9a6b", "#1f2a36", true, "#f2f6f4", "#ffffff", "#eef4f1", "#1b2a24", "#647069", "#dde7e2", false),
        new("sable", "Sable", "#e8682a", "#1c1a17", true, "#f6f3ec", "#fffdf8", "#f3efe6", "#2b2620", "#7a7166", "#e7e0d2", false),
        new("nuit", "Nuit", "#4f9be3", "#070a1c", true, "#0b0e22", "#141a33", "#1b2242", "#e7eaf6", "#9aa3c2", "#2a3358", true),
        new("contraste", "Contraste", "#facc15", "#000000", true, "#000000", "#0a0a0a", "#161616", "#ffffff", "#d4d4d4", "#7a7a7a", true),
    ];

    /// <summary>Couleurs d'accent proposées (en plus de « du thème » et d'une couleur libre).</summary>
    public static readonly string[] Accents = ["#6d16e0", "#2a8c9b", "#0f9a6b", "#e8682a", "#e0334f", "#a10fe6", "#c99a22"];

    private static readonly Dictionary<string, string> Anciens = new()
    {
        ["midnight"] = "nuit", ["sepia"] = "sable", ["olive"] = "sable", ["organic"] = "sable", ["soft"] = "emeraude", ["menthe"] = "emeraude",
        ["azure"] = "tricolore", ["nordic"] = "classique", ["neige"] = "classique", ["slate"] = "classique",
    };

    /// <summary>Thème enregistré (les anciens noms du site sont repris) ; identité EXAMENVH si aucun.</summary>
    public static Theme De(string? id)
    {
        if (string.IsNullOrEmpty(id)) return Examenvh;
        var key = Tous.Any(t => t.Id == id) ? id : Anciens.GetValueOrDefault(id, "classique");
        return Tous.First(t => t.Id == key);
    }

    public static bool CouleurValide(string? c) => c is not null && Hex().IsMatch(c.Trim());

    private static int[] Rgb(string c)
    {
        var m = Hex().Match(c.Trim());
        var v = m.Success ? int.Parse(m.Groups[1].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture) : 0x6d28d9;
        return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    }

    /// <summary>Mélange de deux couleurs (mix du site) : t = 0 → a, t = 1 → b.</summary>
    public static string Melange(string a, string b, double t)
    {
        var x = Rgb(a); var y = Rgb(b);
        return "#" + string.Concat(x.Select((v, i) => ((int)Math.Floor(v + (y[i] - v) * t + 0.5)).ToString("x2", CultureInfo.InvariantCulture)));
    }

    /// <summary>Texte lisible sur la couleur d'accent (boutons pleins).</summary>
    public static string SurAccent(string couleur)
    {
        var c = Rgb(couleur);
        return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 165 ? "#111111" : "#ffffff";
    }

    [GeneratedRegex("^#?([0-9a-fA-F]{6})$")] private static partial Regex Hex();
}
