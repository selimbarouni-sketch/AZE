using System.Text.RegularExpressions;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>
/// Disciplines normalisées (src/domain/disciplines.ts) : règle « un professeur ne surveille jamais une épreuve
/// de sa propre discipline », choix des examinateurs.
/// </summary>
public static class Disciplines
{
    private static string Norm(string? s) =>
        " " + Regex.Replace(Texte.SansAccents((s ?? "").ToUpperInvariant()), "[^A-Z0-9]+", " ").Trim() + " ";

    private static readonly (Regex Re, string[] Cles)[] Regles =
    [
        (new(" (FRANCAIS|LETTRES?|LITTERATURE|FR) "), ["FRANCAIS"]),
        (new(" (HLP|HUMANITES) "), ["FRANCAIS", "PHILO"]),
        (new(" (MATHS?|MATHEMATIQUES?|MATHEMATIQUE|MATH EXPERTES|MATHS EXPERTES) "), ["MATHS"]),
        (new(" (HISTOIRE|GEOGRAPHIE|GEO|HG|EMC|HGGSP|HISTOIRE GEO|HIST) "), ["HG"]),
        (new(" (SVT|BIOLOGIE|SCIENCES DE LA VIE) "), ["SVT"]),
        (new(" (PC|SPC|PHYSIQUE|CHIMIE|PHYSIQUE CHIMIE|SCIENCES PHYSIQUES) "), ["PC"]),
        (new(" (TECHNOLOGIE|TECHNO|TECH) "), ["TECHNO"]),
        (new(" (SI|SCIENCES DE L INGENIEUR) "), ["SI"]),
        (new(" (PHILOSOPHIE|PHILO) "), ["PHILO"]),
        (new(" (SES|ECONOMIE|SCIENCES ECONOMIQUES) "), ["SES"]),
        (new(" (NSI|INFORMATIQUE|NUMERIQUE) "), ["NSI"]),
        (new(" (ANGLAIS|ENGLISH|AMC|LLCER ANGLAIS|LLCE ANGLAIS|LVA ANGLAIS) "), ["ANGLAIS"]),
        (new(" (ESPAGNOL|SPANISH|LLCER ESPAGNOL) "), ["ESPAGNOL"]),
        (new(" (ALLEMAND|GERMAN|DEUTSCH|LLCER ALLEMAND) "), ["ALLEMAND"]),
        (new(" (ARABE|ARABIC|LLCER ARABE) "), ["ARABE"]),
        (new(" (ITALIEN) "), ["ITALIEN"]),
        (new(" (LATIN|LCA|GREC) "), ["LATIN"]),
        (new(" (EPS|SPORT) "), ["EPS"]),
        (new(" (ARTS?|ARTS PLASTIQUES|CINEMA|THEATRE) "), ["ARTS"]),
        (new(" (MUSIQUE|EDUCATION MUSICALE) "), ["MUSIQUE"]),
    ];

    public static HashSet<string> Cles(string? texte) => ClesOrdonnees(texte).ToHashSet();

    /// <summary>Clés dans l'ordre où le site les ajoute (ordre des règles).</summary>
    public static List<string> ClesOrdonnees(string? texte)
    {
        var n = Norm(texte);
        var o = new List<string>();
        void Add(IEnumerable<string> l) { foreach (var k in l) if (!o.Contains(k)) o.Add(k); }
        foreach (var (re, cles) in Regles) if (re.IsMatch(n)) Add(cles);
        if (Regex.IsMatch(n, " SCIENCES ") && !Regex.IsMatch(n, " SCIENCES (ECONOMIQUES|DE L INGENIEUR|DE LA VIE|PHYSIQUES) ") && o.Count == 0)
            Add(["PC", "SVT", "TECHNO"]);
        return o;
    }

    public static HashSet<string> DeEnseignant(Enseignant t) => Cles(t.Matiere);

    /// <summary>Spécialité du candidat pour une épreuve « Spécialité n » (ou son choix explicite).</summary>
    public static string? SpecialiteDe(Eleve s, Epreuve e)
    {
        if (s.ChoixSpecialite is { } ch && ch.TryGetValue(e.Nom, out var c) && !string.IsNullOrEmpty(c)) return c;
        if (e.NumeroSpecialite == 1) return string.IsNullOrEmpty(s.Specialite1) ? null : s.Specialite1;
        if (e.NumeroSpecialite == 2) return string.IsNullOrEmpty(s.Specialite2) ? null : s.Specialite2;
        return null;
    }

    /// <summary>Disciplines évaluées pendant une épreuve dans une salle (spécialités des présents pour « Spécialité n »).</summary>
    public static HashSet<string> DeEpreuve(Epreuve e, IEnumerable<Eleve>? presents = null)
    {
        var k = Cles($"{e.Discipline ?? ""} {e.Specialite ?? ""} {(e.NumeroSpecialite is > 0 ? "" : e.Nom)}");
        if (e.NumeroSpecialite is > 0)
            foreach (var s in presents ?? []) k.UnionWith(Cles(SpecialiteDe(s, e)));
        return k;
    }

    public static bool EnseigneUne(Enseignant t, HashSet<string> cles) => DeEnseignant(t).Overlaps(cles);
    public static bool EstProfFrancais(Enseignant t) => DeEnseignant(t).Contains("FRANCAIS");

    public static readonly string[] Langues = ["français", "arabe", "anglais", "allemand", "espagnol"];
    private static readonly Dictionary<string, string> CleLangue = new()
    {
        ["français"] = "FRANCAIS", ["arabe"] = "ARABE", ["anglais"] = "ANGLAIS", ["allemand"] = "ALLEMAND", ["espagnol"] = "ESPAGNOL",
    };
    public static bool EnseigneLangue(Enseignant t, string langue) => CleLangue.TryGetValue(langue, out var k) && DeEnseignant(t).Contains(k);
}
