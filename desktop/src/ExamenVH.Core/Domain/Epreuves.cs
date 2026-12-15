using System.Text.RegularExpressions;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Onglets de l'écran « Épreuves et horaires » et contrôles de cohérence (ExamsByLevel.tsx).</summary>
public static partial class OngletsEpreuves
{
    public sealed record Onglet(string Id, string Libelle);

    /// <summary>Date proposée pour une nouvelle épreuve : un jour d'examen de la session, jamais la date du jour quand la
    /// session en a un. Dans l'ordre : dernière épreuve de l'onglet, dernière épreuve de la session, début de la session.</summary>
    public static string DateNouvelleEpreuve(IEnumerable<Epreuve> onglet, IEnumerable<Epreuve> session, string? debutSession, DateTime aujourdhui)
    {
        static bool Valide(string? d) => d is { Length: 10 } && DateTime.TryParseExact(d, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _);
        var dansOnglet = onglet.Select(e => e.Date).Where(Valide).ToList();
        if (dansOnglet.Count > 0) return dansOnglet[^1]!;
        var toutes = session.Select(e => e.Date).Where(Valide).Order(StringComparer.Ordinal).ToList();
        if (toutes.Count > 0) return toutes[^1]!;
        return Valide(debutSession) ? debutSession! : aujourdhui.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
    }

    public static readonly Onglet[] Tous =
    [
        new("BAC", "Terminale – bac"), new("DNB", "3e – DNB"), new("EAF", "Première – EAF"),
        new("BLANC", "Examens blancs"), new("Autre", "Autres épreuves"),
    ];

    public static string De(Epreuve e) => e.Categorie is "BAC" or "DNB" or "EAF" or "BLANC" ? e.Categorie : "Autre";

    public static string Libelle(string id) => Tous.First(o => o.Id == id).Libelle;

    /// <summary>Avertissements propres à un examen (liste triée des épreuves d'un onglet).</summary>
    public static List<string> Avertissements(IReadOnlyList<Epreuve> liste)
    {
        var w = new List<string>();
        foreach (var e in liste)
        {
            if (string.IsNullOrEmpty(e.Date) || string.IsNullOrEmpty(e.Heure)) w.Add($"{e.Nom} : date ou heure manquante.");
            if (e.DureeTT < e.DureeStd) w.Add($"{e.Nom} : durée tiers-temps inférieure à la durée standard.");
            if (De(e) == "BLANC" && (e.Classes ?? []).Count == 0) w.Add($"{e.Nom} ({Texte.FrDate(e.Date)} {e.Heure}) : aucune classe choisie, personne ne compose.");
            if (Philo().IsMatch(e.Nom) && !string.IsNullOrEmpty(e.Date) && ModelesEpreuves.SamediDe(e.Date) != e.Date)
                w.Add($"{e.Nom} : prévue le {Texte.FrDate(e.Date)}, et non un samedi.");
        }
        for (var k = 0; k < liste.Count; k++)
            for (var j = k + 1; j < liste.Count; j++)
            {
                var a = liste[k]; var b = liste[j];
                if (a.Date != b.Date) continue;
                if (a.NumeroSpecialite is > 0 && b.NumeroSpecialite is > 0) continue;
                var ca = (a.Classes ?? []).Select(Niveaux.NormClasse).ToList();
                var cb = (b.Classes ?? []).Select(Niveaux.NormClasse).ToList();
                if (ca.Count > 0 && cb.Count > 0 && !ca.Any(cb.Contains)) continue;
                if ((De(a) == "BLANC" && ca.Count == 0) || (De(b) == "BLANC" && cb.Count == 0)) continue;
                (int, int) Span(Epreuve x, bool tt)
                {
                    var s0 = Inscriptions.MinutesSur(tt ? (string.IsNullOrEmpty(x.HeureTT) ? x.Heure : x.HeureTT) : x.Heure);
                    return (s0, s0 + (int)(tt ? (x.DureeTT != 0 ? x.DureeTT : x.DureeStd) : x.DureeStd));
                }
                bool Conflit(bool tt) { var (s1, e1) = Span(a, tt); var (s2, e2) = Span(b, tt); return s1 < e2 && s2 < e1; }
                if (Conflit(false)) w.Add($"{a.Nom} et {b.Nom} se chevauchent le {Texte.FrDate(a.Date)}.");
                else if (Conflit(true)) w.Add($"{a.Nom} et {b.Nom} se chevauchent le {Texte.FrDate(a.Date)} pour les tiers-temps : décalez l'heure tiers-temps.");
            }
        return w;
    }

    /// <summary>Tri de l'onglet : date puis heure.</summary>
    public static List<Epreuve> Trier(IEnumerable<Epreuve> l) =>
        l.OrderBy(e => e.Date, StringComparer.Ordinal).ThenBy(e => e.Heure, StringComparer.Ordinal).ToList();

    [GeneratedRegex("philo", RegexOptions.IgnoreCase)] private static partial Regex Philo();
}
