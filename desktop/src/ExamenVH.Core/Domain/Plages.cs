using System.Globalization;
using System.Text.RegularExpressions;

namespace ExamenVH.Core.Domain;

/// <summary>Plage datée (indisponibilité ou disponibilité) : date AAAA-MM-JJ, heures HH:MM.</summary>
public sealed record PlageDatee
{
    public string Date { get; set; } = "";
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string? Motif { get; set; }
}

/// <summary>Créneau hebdomadaire (0 = dimanche … 6 = samedi).</summary>
public sealed record PlageHebdo
{
    public int Weekday { get; set; }
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string? Label { get; set; }
}

/// <summary>Lecture et écriture des indisponibilités (src/domain/imports.ts parseSlots / formatSlots / parseDateFr).</summary>
public static partial class Plages
{
    private static readonly (Regex Re, int Day)[] Jours =
    [
        (new(@"\blun(di)?\b", RegexOptions.IgnoreCase), 1), (new(@"\bmar(di)?\b", RegexOptions.IgnoreCase), 2),
        (new(@"\bmer(credi)?\b", RegexOptions.IgnoreCase), 3), (new(@"\bjeu(di)?\b", RegexOptions.IgnoreCase), 4),
        (new(@"\bven(dredi)?\b", RegexOptions.IgnoreCase), 5), (new(@"\bsam(edi)?\b", RegexOptions.IgnoreCase), 6),
        (new(@"\bdim(anche)?\b", RegexOptions.IgnoreCase), 0),
    ];

    private static readonly (Regex Re, string Start, string End)[] DemiJournees =
    [
        (new(@"\bmatin(ee)?s?\b|\bmatinée\b", RegexOptions.IgnoreCase), "07:00", "12:30"),
        (new(@"apr[eè]s[\s-]?midi|\baprem\b|\bpm\b", RegexOptions.IgnoreCase), "12:30", "19:00"),
    ];

    private static readonly string[] NomsJours = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

    public sealed record Resultat(List<PlageDatee> Slots, List<PlageHebdo> Weekly, List<string> Errors);

    private static string Hh(string h, string? m) => $"{h.PadLeft(2, '0')}:{(string.IsNullOrEmpty(m) ? "00" : m).PadLeft(2, '0')}";

    /// <summary>« lundi matin ; 19/05/2026 14:00-17:00 ; mardi ; 2026-05-20 »…</summary>
    public static Resultat Parse(string? text)
    {
        var slots = new List<PlageDatee>();
        var weekly = new List<PlageHebdo>();
        var errors = new List<string>();
        foreach (var raw in SplitRe().Split(text ?? ""))
        {
            var part = raw.Trim();
            if (part.Length == 0) continue;
            var d = DateRe().Match(part);
            var rest = d.Success ? ReplaceFirst(part, d.Value) : part;
            var t = HeureRe().Match(rest);
            (string, string)? range = null;
            if (t.Success)
            {
                range = (Hh(t.Groups[1].Value, t.Groups[2].Value), Hh(t.Groups[3].Value, t.Groups[4].Value));
                if (string.CompareOrdinal(range.Value.Item2, range.Value.Item1) <= 0) { errors.Add($"Plage incohérente : « {part} »"); continue; }
            }
            else
            {
                var half = DemiJournees.FirstOrDefault(h => h.Re.IsMatch(rest));
                if (half.Re is not null) range = (half.Start, half.End);
                else if (JourneeRe().IsMatch(rest)) range = ("00:00", "23:59");
            }
            if (d.Success)
            {
                var date = d.Groups[1].Success
                    ? $"{d.Groups[1].Value}-{d.Groups[2].Value}-{d.Groups[3].Value}"
                    : $"{d.Groups[6].Value}-{d.Groups[5].Value.PadLeft(2, '0')}-{d.Groups[4].Value.PadLeft(2, '0')}";
                if (range is null && AlnumRe().Replace(rest, "").Length > 0 && !JournRe().IsMatch(rest)) { errors.Add($"Horaire illisible : « {part} »"); continue; }
                slots.Add(new PlageDatee { Date = date, Start = range?.Item1 ?? "00:00", End = range?.Item2 ?? "23:59" });
                continue;
            }
            var wd = Jours.FirstOrDefault(j => j.Re.IsMatch(rest));
            if (wd.Re is not null)
            {
                weekly.Add(new PlageHebdo { Weekday = wd.Day, Start = range?.Item1 ?? "00:00", End = range?.Item2 ?? "23:59" });
                continue;
            }
            errors.Add($"Date ou jour illisible : « {part} »");
        }
        return new Resultat(slots, weekly, errors);
    }

    private static string ReplaceFirst(string s, string what)
    {
        var i = s.IndexOf(what, StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + s[(i + what.Length)..];
    }

    private static string RangeText(string start, string end)
    {
        if (start == "00:00" && string.CompareOrdinal(end, "23:59") >= 0) return "";
        if (start == DemiJournees[0].Start && end == DemiJournees[0].End) return " matin";
        if (start == DemiJournees[1].Start && end == DemiJournees[1].End) return " après-midi";
        return $" {start}-{end}";
    }

    /// <summary>Texte relisible par <see cref="Parse"/> : « lundi matin ; 19/05/2026 14:00-17:00 ».</summary>
    public static string Format(IEnumerable<PlageDatee>? dated, IEnumerable<PlageHebdo>? weekly)
    {
        var w = (weekly ?? []).OrderBy(x => (x.Weekday + 6) % 7).ThenBy(x => x.Start, StringComparer.Ordinal)
            .Select(x => $"{(x.Weekday is >= 0 and <= 6 ? NomsJours[x.Weekday] : "")}{RangeText(x.Start, x.End)}");
        var d = (dated ?? []).OrderBy(x => x.Date, StringComparer.Ordinal).ThenBy(x => x.Start, StringComparer.Ordinal)
            .Select(x => { var p = x.Date.Split('-'); return p.Length == 3 ? $"{p[2]}/{p[1]}/{p[0]}{RangeText(x.Start, x.End)}" : x.Date; });
        return string.Join(" ; ", w.Concat(d));
    }

    /// <summary>« JJ/MM/AAAA », « AAAA-MM-JJ », « JJ.MM.AA », numéro de série Excel → AAAA-MM-JJ.</summary>
    public static string? ParseDateFr(object? v, DateTime? aujourdhui = null)
    {
        var t = (Convert.ToString(v, CultureInfo.InvariantCulture) ?? "").Trim();
        if (t.Length == 0) return null;
        if (SerieRe().IsMatch(t))
        {
            var n = Math.Floor(double.Parse(t, CultureInfo.InvariantCulture));
            return new DateTime(1899, 12, 30).AddDays(n).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }
        var m = IsoRe().Match(t);
        if (m.Success) return Valide(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), int.Parse(m.Groups[3].Value));
        m = FrRe().Match(t);
        if (m.Success)
        {
            var y = int.Parse(m.Groups[3].Value);
            if (y < 100) y += y > (aujourdhui ?? DateTime.Now).Year % 100 ? 1900 : 2000;
            return Valide(y, int.Parse(m.Groups[2].Value), int.Parse(m.Groups[1].Value));
        }
        return null;

        static string? Valide(int y, int mo, int d) =>
            mo is < 1 or > 12 || d is < 1 or > 31 ? null : $"{y}-{mo:00}-{d:00}";
    }

    /// <summary>AAAA-MM-JJ → JJ/MM/AAAA.</summary>
    public static string FrDateShort(string? iso) =>
        iso is { Length: 10 } && iso[4] == '-' && iso[7] == '-' ? $"{iso[8..10]}/{iso[5..7]}/{iso[..4]}" : iso ?? "";

    [GeneratedRegex(@"[;\n,]+|\s+et\s+", RegexOptions.IgnoreCase)] private static partial Regex SplitRe();
    [GeneratedRegex(@"(\d{4})-(\d{2})-(\d{2})|(\d{1,2})/(\d{1,2})/(\d{4})")] private static partial Regex DateRe();
    [GeneratedRegex(@"(\d{1,2})[h:](\d{2})?\s*[-–à]\s*(\d{1,2})[h:]?(\d{2})?", RegexOptions.IgnoreCase)] private static partial Regex HeureRe();
    [GeneratedRegex(@"journ[ée]e", RegexOptions.IgnoreCase)] private static partial Regex JourneeRe();
    [GeneratedRegex(@"journ", RegexOptions.IgnoreCase)] private static partial Regex JournRe();
    [GeneratedRegex(@"[^a-z0-9]", RegexOptions.IgnoreCase)] private static partial Regex AlnumRe();
    [GeneratedRegex(@"^\d{4,5}(\.\d+)?$")] private static partial Regex SerieRe();
    [GeneratedRegex(@"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})")] private static partial Regex IsoRe();
    [GeneratedRegex(@"^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})")] private static partial Regex FrRe();
}
