using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace ExamenVH.Core.Domain;

/// <summary>Normalisations de texte reprises de l'application web.</summary>
public static partial class Texte
{
    /// <summary>Minuscules, sans accents (NFD), sans ponctuation : « Né(e) le » → « ne e le ».</summary>
    public static string NormalizeHeader(object? h)
    {
        var s = SansAccents(Convert.ToString(h, CultureInfo.InvariantCulture) ?? "").ToLowerInvariant();
        return NonAlnum().Replace(s, " ").Trim();
    }

    public static string SansAccents(string s)
    {
        var d = s.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    /// <summary>Majuscules comme JavaScript toUpperCase (invariant).</summary>
    public static string Upper(string s) => s.ToUpperInvariant();

    private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");

    /// <summary>Date du site (frDate) : « lun. 14/06/2027 ».</summary>
    public static string FrDate(string? iso)
    {
        if (string.IsNullOrEmpty(iso)) return "";
        if (!DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return iso;
        return $"{Fr.DateTimeFormat.GetAbbreviatedDayName(d.DayOfWeek)} {d:dd/MM/yyyy}";
    }

    [GeneratedRegex("[^a-z0-9]+")] private static partial Regex NonAlnum();
}

/// <summary>Niveaux de classe (src/lib/utils.ts getLevelRank, src/domain/enrollment.ts levelOf).</summary>
public static partial class Niveaux
{
    public const string Troisieme = "3e", Premiere = "1re", Terminale = "Tle";
    public static readonly string[] Tous = [Troisieme, Premiere, Terminale];

    public static string Libelle(string niveau) => niveau switch { Terminale => "Terminale", _ => niveau };

    /// <summary>Rang du niveau : 30 Terminale, 20 Première, 15 Seconde, 10 3e, 8 4e, 6 5e, 4 6e, 100 autre.</summary>
    public static int Rang(string? classe)
    {
        var c = (classe ?? "").ToLowerInvariant().Trim();
        if (TerminaleRe().IsMatch(c) || c.Contains("terminale")) return 30;
        if (c.Contains("premi")) return 20;
        if (c.Contains("seconde") || c.Contains("2nde")) return 15;
        if (TroisiemeRe().IsMatch(c)) return 10;
        if (c.Contains("quatri")) return 8;
        if (c.Contains("cinqui")) return 6;
        if (c.Contains("sixi")) return 4;
        if (c.Length > 0 && char.IsAsciiDigit(c[0]))
        {
            switch (c[0]) { case '3': return 10; case '1': return 20; case '2': return 15; case '4': return 8; case '5': return 6; case '6': return 4; }
        }
        if (c.Contains('3')) return 10;
        if (c.Contains('1')) return 20;
        if (c.StartsWith('t') || c.Contains("term") || c.Contains("tle")) return 30;
        if (c.Contains('2')) return 15;
        if (c.Contains('4')) return 8;
        if (c.Contains('5')) return 6;
        if (c.Contains('6')) return 4;
        return 100;
    }

    /// <summary>Niveau d'examen de la classe (3e, 1re, Tle), ou null pour les autres classes.</summary>
    public static string? De(string? classe) => Rang(classe) switch { 10 => Troisieme, 20 => Premiere, 30 => Terminale, _ => null };

    /// <summary>« 2 a » = « 2A ».</summary>
    public static string NormClasse(string? c) => WhiteSpace().Replace((c ?? "").ToUpperInvariant(), "").Trim();

    [GeneratedRegex(@"^(t\b|t[a-z]?\d|tle|term)")] private static partial Regex TerminaleRe();
    [GeneratedRegex(@"troisi|^3[eè]me|^3i[eè]me")] private static partial Regex TroisiemeRe();
    [GeneratedRegex(@"\s+")] private static partial Regex WhiteSpace();
}
