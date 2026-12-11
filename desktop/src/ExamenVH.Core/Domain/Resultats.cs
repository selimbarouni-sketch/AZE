using System.Globalization;
using System.Text.RegularExpressions;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Statistiques d'une matière (ResultsAnalysis du site).</summary>
public sealed record StatMatiere(string Id, string Libelle, double Moyenne, double Min, double Max, double Mediane, int Nombre);

/// <summary>Mention de la simulation du DNB (getMention de ResultsSimul).</summary>
public sealed record MentionSimul(string Texte, string Ton, string Statut);

/// <summary>
/// Résultats des examens blancs (ResultsImport, ResultsAnalysis, ResultsReleves, ResultsDatavis, ResultsSimul) :
/// notes des élèves (grades du site), moyennes, mentions et simulation du DNB, calculées comme sur le site.
/// </summary>
public static partial class Resultats
{
    public static readonly (string Id, string Libelle)[] Matieres = [("fr", "Français"), ("math", "Mathématiques"), ("hg", "HG / EMC"), ("sci", "Sciences")];

    /// <summary>Colonnes du bordereau de notes vierge et de l'import (clé de note → intitulé).</summary>
    public static readonly (string Cle, string Libelle)[] Notes =
    [
        ("fr", "Français"), ("math", "Mathématiques"), ("hg", "HG"), ("emc", "EMC"), ("svt", "SVT"), ("pc", "PC"), ("tech", "Technologie"),
        ("oral", "Oral"), ("genAvg", "Moyenne générale"),
    ];

    private static double? N(Eleve s, string k) => s.Notes is not null && s.Notes.TryGetValue(k, out var v) ? v : null;
    /// <summary>Number(x) || 0 de JavaScript.</summary>
    private static double Z(double? v) => v is { } d && !double.IsNaN(d) ? d : 0;

    /// <summary>parseFloat de JavaScript : préfixe numérique du texte (virgule décimale acceptée, comme cleanNumber).</summary>
    public static double? NombreJs(string? val)
    {
        if (string.IsNullOrEmpty(val)) return null;
        var v = val.Replace(",", ".").Trim();
        var m = NombreRe().Match(v);
        if (!m.Success) return v.StartsWith("Infinity") ? double.PositiveInfinity : v.StartsWith("-Infinity") ? double.NegativeInfinity : null;
        return double.Parse(m.Value, NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    /// <summary>Note d'HG / EMC (getNoteHGEMC) : HG seule, ou (HG × 1,5 + EMC × 0,5) / 2 si HG et EMC sont séparées.</summary>
    public static double? NoteHgEmc(Eleve s, bool separees)
    {
        if (s.Notes is null) return null;
        if (separees)
        {
            var hg = N(s, "hg"); var emc = N(s, "emc");
            if (hg is null && emc is null) return null;
            return ((hg ?? 0) * 1.5 + (emc ?? 0) * 0.5) / 2;
        }
        return N(s, "hg");
    }

    /// <summary>Moyenne des sciences (SVT, PC, technologie présentes) ; null si aucune.</summary>
    public static double? Sciences(Eleve s)
    {
        double sum = 0; var n = 0;
        foreach (var k in new[] { "svt", "pc", "tech" }) if (N(s, k) is { } v) { sum += v; n++; }
        return n > 0 ? sum / n : null;
    }

    /// <summary>Moyenne générale de l'aperçu et de la data visualisation : français, maths, HG / EMC, sciences présents.</summary>
    public static double? MoyenneGenerale(Eleve s, bool separees)
    {
        var l = new[] { N(s, "fr"), N(s, "math"), NoteHgEmc(s, separees), Sciences(s) }.Where(v => v is not null).Select(v => v!.Value).ToList();
        return l.Count > 0 ? l.Sum() / l.Count : null;
    }

    /// <summary>Moyenne des sciences affichée par l'aperçu : arrondie à 0,1 puis relue (parseFloat(toFixed(1))).</summary>
    public static double? MoyenneGeneraleApercu(Eleve s, bool separees)
    {
        var sci = Sciences(s) is { } x ? double.Parse(Fixe(x, 1), CultureInfo.InvariantCulture) : (double?)null;
        var l = new[] { N(s, "fr"), N(s, "math"), NoteHgEmc(s, separees), sci }.Where(v => v is not null).Select(v => v!.Value).ToList();
        return l.Count > 0 ? l.Sum() / l.Count : null;
    }

    /// <summary>Number.prototype.toFixed (arrondi au plus proche, demi vers le haut sur la valeur décimale exacte).</summary>
    public static string Fixe(double v, int d) => Math.Round(decimal.Parse(v.ToString("G17", CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture), d, MidpointRounding.AwayFromZero).ToString("F" + d, CultureInfo.InvariantCulture);

    /// <summary>Affichage d'un nombre comme JavaScript (12 → « 12 », 12.5 → « 12.5 »).</summary>
    public static string Js(double v) => v.ToString("R", CultureInfo.InvariantCulture);

    public static List<StatMatiere> Statistiques(IEnumerable<Eleve> eleves, bool separees)
    {
        var l = eleves.ToList();
        return Matieres.Select(m =>
        {
            var g = l.Select(s => m.Id switch { "sci" => Sciences(s), "hg" => NoteHgEmc(s, separees), _ => N(s, m.Id) })
                .Where(v => v is not null).Select(v => v!.Value).ToList();
            if (g.Count == 0) return new StatMatiere(m.Id, m.Libelle, 0, 0, 0, 0, 0);
            var t = g.OrderBy(x => x).ToList();
            var med = t.Count % 2 == 0 ? (t[t.Count / 2 - 1] + t[t.Count / 2]) / 2 : t[t.Count / 2];
            return new StatMatiere(m.Id, m.Libelle, g.Sum() / g.Count, t[0], t[^1], med, g.Count);
        }).ToList();
    }

    /// <summary>Note de sciences des relevés et de la simulation : moyenne SVT / PC / techno, sinon note « sciences ».</summary>
    public static double SciencesReleve(Eleve s) => Sciences(s) ?? Z(N(s, "sciences"));

    /// <summary>Moyenne finale du relevé de notes (calculateStudentFinal de ResultsReleves) : (socle + épreuves) / 40.</summary>
    public static double FinaleReleve(Eleve s, bool separees)
    {
        var socle = Z(N(s, "genAvg")) * 20;
        var exam = Z(N(s, "fr")) + Z(N(s, "math")) + (NoteHgEmc(s, separees) ?? 0) + SciencesReleve(s) + Z(N(s, "oral"));
        return (socle + exam) / 40;
    }

    public static string MentionReleve(double g) => g >= 16 ? "Très Bien" : g >= 14 ? "Bien" : g >= 12 ? "Assez Bien" : g >= 10 ? "Admis" : "Refusé";

    public static bool EstDnb(string? typeExamen) => typeExamen is "DNB Blanc" or "DNB";

    /// <summary>Moyenne finale de la simulation (calculateStudentFinal de ResultsSimul), arrondie au centième (Math.round).</summary>
    public static double FinaleSimul(Eleve s, bool separees, string? typeExamen)
    {
        if (EstDnb(typeExamen))
        {
            var socle = Z(N(s, "genAvg")) * 20;
            var exam = Z(N(s, "fr")) + Z(N(s, "math")) + (NoteHgEmc(s, separees) ?? 0) + SciencesReleve(s) + Z(N(s, "oral"));
            return Math.Floor((socle + exam) / 40 * 100 + 0.5) / 100;
        }
        // Autres examens : moyenne de toutes les notes (une note vide compte 0, comme Number(null) sur le site)
        var v = (s.Notes ?? []).Values.Select(x => x ?? 0).ToList();
        var f = v.Count > 0 ? v.Sum() / v.Count : 0;
        return Math.Floor(f * 100 + 0.5) / 100;
    }

    /// <summary>Moyenne des épreuves de la simulation (60 %) : (français + maths + HG + sciences + oral) / 5.</summary>
    public static double MoyenneEpreuves(Eleve s, bool separees) =>
        (Z(N(s, "fr")) + Z(N(s, "math")) + (NoteHgEmc(s, separees) ?? 0) + (Sciences(s) ?? 0) + Z(N(s, "oral"))) / 5;

    public static MentionSimul Mention(double g) =>
        g >= 16 ? new("Admis (TB)", "or", "Admis") : g >= 14 ? new("Admis (B)", "indigo", "Admis") : g >= 12 ? new("Admis (AB)", "bleu", "Admis")
        : g >= 10 ? new("Admis", "vert", "Admis") : g >= 8 ? new("Second Groupe", "orange", "Oral possible") : new("Refusé", "rouge", "Refusé");

    /// <summary>Moyenne par classe (data visualisation) : moyenne des moyennes générales des élèves notés, 0 si aucun.</summary>
    public static List<(string Classe, double Moyenne)> MoyennesParClasse(IEnumerable<Eleve> eleves, bool separees)
    {
        var l = eleves.ToList();
        return l.Select(s => s.Classe).Where(c => !string.IsNullOrEmpty(c)).Distinct().Order(StringComparer.Ordinal).Select(c =>
        {
            var m = l.Where(s => s.Classe == c).Select(s => MoyenneGenerale(s, separees)).Where(x => x is not null).Select(x => x!.Value).ToList();
            return (c, m.Count > 0 ? m.Average() : 0);
        }).ToList();
    }

    public static (int Filles, int Garcons) Sexes(IEnumerable<Eleve> eleves)
    {
        var l = eleves.ToList();
        return (l.Count(s => s.Sexe == "F"), l.Count(s => s.Sexe == "M"));
    }

    /// <summary>
    /// Import global des notes (handleGlobalExcelImport) : chaque ligne est rapprochée d'un élève par son numéro d'anonymat,
    /// ou par son nom (en majuscules) et son prénom ; les colonnes sont reconnues par leur intitulé (première colonne qui contient le mot-clé).
    /// Rend le nombre de lignes rapprochées. Les élèves sont modifiés sur place.
    /// </summary>
    public static int ImporterNotes(IReadOnlyList<IReadOnlyList<string>> lignes, IList<Eleve> eleves)
    {
        if (lignes.Count == 0) return 0;
        var entetes = lignes[0].Select(h => h ?? "").ToList();
        // sheet_to_json : une colonne sans intitulé est nommée « __EMPTY »
        for (var i = 0; i < entetes.Count; i++) if (entetes[i].Length == 0) entetes[i] = i == entetes.IndexOf("") ? "__EMPTY" : $"__EMPTY_{i}";
        var count = 0;
        foreach (var ligne in lignes.Skip(1))
        {
            // Les cellules vides n'existent pas dans la ligne (sheet_to_json)
            var row = new List<(string K, string V)>();
            for (var i = 0; i < entetes.Count && i < ligne.Count; i++) if (!string.IsNullOrEmpty(ligne[i])) row.Add((entetes[i], ligne[i]));
            if (row.Count == 0) continue;
            string? Cle(params string[] mots) => row.Select(x => x.K).FirstOrDefault(k => mots.Any(m => k.ToLowerInvariant().Contains(m)));
            string? Val(params string[] mots) => Cle(mots) is { } k ? row.First(x => x.K == k).V : null;
            var nom = Val("nom", "name");
            var prenom = Val("prénom", "prenom");
            var ano = Val("anonymat", "numéro", "code");
            var s = eleves.FirstOrDefault(x => (!string.IsNullOrEmpty(ano) && x.Anonymat == ano) ||
                (!string.IsNullOrEmpty(nom) && x.Nom == nom.ToUpperInvariant() && (string.IsNullOrEmpty(prenom) || x.Prenom == prenom)));
            if (s is null) continue;
            var g = s.Notes ?? [];
            void Fixer(string cle, params string[] mots) { if (NombreJs(Val(mots)) is { } v) g[cle] = v; }
            Fixer("fr", "français", "francais");
            Fixer("math", "math", "maths");
            Fixer("hg", "hg", "histoire");
            Fixer("svt", "svt");
            Fixer("pc", "pc", "physique");
            Fixer("tech", "tech", "techno");
            s.Notes = g;
            count++;
        }
        return count;
    }

    /// <summary>
    /// Import d'une note par élève (notes d'oral ou moyennes générales de la simulation) : élève reconnu comme pour l'import
    /// global ; la note est lue dans la première colonne dont l'intitulé contient un des mots-clés.
    /// </summary>
    public static int ImporterNote(IReadOnlyList<IReadOnlyList<string>> lignes, IList<Eleve> eleves, string cle, params string[] motsColonne)
    {
        if (lignes.Count == 0) return 0;
        var entetes = lignes[0].Select(h => (h ?? "").ToLowerInvariant()).ToList();
        int Col(params string[] mots) => entetes.FindIndex(h => mots.Any(m => h.Contains(m)));
        int cNom = Col("nom", "name"), cPrenom = Col("prénom", "prenom"), cAno = Col("anonymat", "numéro", "code"), cNote = Col(motsColonne);
        if (cNote < 0) throw new InvalidOperationException($"Colonne de note introuvable (intitulé attendu : {string.Join(", ", motsColonne)}).");
        var count = 0;
        foreach (var l in lignes.Skip(1))
        {
            string? V(int c) => c >= 0 && c < l.Count && !string.IsNullOrEmpty(l[c]) ? l[c] : null;
            var nom = V(cNom); var prenom = V(cPrenom); var ano = V(cAno);
            var s = eleves.FirstOrDefault(x => (!string.IsNullOrEmpty(ano) && x.Anonymat == ano) ||
                (!string.IsNullOrEmpty(nom) && x.Nom == nom.ToUpperInvariant() && (string.IsNullOrEmpty(prenom) || x.Prenom == prenom)));
            if (s is null || NombreJs(V(cNote)) is not { } v) continue;
            var g = s.Notes ?? [];
            g[cle] = v;
            s.Notes = g;
            count++;
        }
        return count;
    }

    [GeneratedRegex(@"^[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)")] private static partial Regex NombreRe();
}
