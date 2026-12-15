using System.Globalization;
using System.Text.RegularExpressions;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

public enum TypeCreneau { Std, Tt }

/// <summary>Créneau d'un candidat : date, début et fin en minutes depuis minuit.</summary>
public sealed record Fenetre(string Date, int Debut, int Fin, int SlotIdx, TypeCreneau Type);

/// <summary>
/// Inscriptions des candidats aux épreuves et calcul de leurs horaires réels
/// (reprise exacte de src/domain/enrollment.ts et de getComputedSlots).
/// </summary>
public static partial class Inscriptions
{
    public static int Minutes(string? t)
    {
        if (string.IsNullOrEmpty(t)) return 0;
        var p = t.Split(':');
        int.TryParse(p[0], out var h);
        var m = p.Length > 1 && int.TryParse(new string(p[1].TakeWhile(char.IsAsciiDigit).ToArray()), out var mm) ? mm : 0;
        return h * 60 + m;
    }

    /// <summary>« HH:MM » → minutes, tolérant aux valeurs vides.</summary>
    public static int MinutesSur(string? t) => t is not null && HeureRe().IsMatch(t) ? Minutes(t) : 0;

    public static string FmtMin(int m) => $"{m / 60:00}h{m % 60:00}";
    public static string FmtHHMM(int m) => $"{m / 60:00}:{m % 60:00}";

    public static bool Chevauche(Fenetre a, Fenetre b) => a.Date == b.Date && Math.Max(a.Debut, b.Debut) < Math.Min(a.Fin, b.Fin);

    public static bool EstTT(Eleve s) => s.TiersTemps || s.TiersTempsAncien == true;

    /// <summary>Aménagements qui justifient une salle séparée.</summary>
    public static readonly string[] CodesAmenagement = ["TTEMPS", "PAP", "ORDI", "LECT", "AESH", "DICT", "SCRIPT", "TPSDECOMP"];

    public static bool EstAmenage(Eleve s) => EstTT(s) || (s.Labels ?? []).Any(CodesAmenagement.Contains);
    public static bool EstPap(Eleve s) => (s.Labels ?? []).Contains("PAP");
    public static TypeCreneau TypeDe(Eleve s) => EstTT(s) ? TypeCreneau.Tt : TypeCreneau.Std;

    public static string NormClasse(string? c) => Niveaux.NormClasse(c);

    /// <summary>Classes présentes parmi les élèves, triées (ordre naturel).</summary>
    public static List<string> ClassesDe(IEnumerable<Eleve> eleves) =>
        eleves.Select(s => (s.Classe ?? "").Trim()).Where(c => c.Length > 0).Distinct().Order(OrdreNaturel.Instance).ToList();

    /// <summary>L'élève passe-t-il cette épreuve ?</summary>
    public static bool Passe(Eleve s, Epreuve e)
    {
        if (e.Id.Length > 0 && s.Dispenses?.Contains(e.Id) == true) return false;
        if (s.Epreuves is { Count: > 0 }) return e.Id.Length > 0 && s.Epreuves.Contains(e.Id);
        var level = Niveaux.Rang(s.Classe);
        var cat = (e.Categorie ?? "").ToUpperInvariant();
        var classes = (e.Classes ?? []).Select(NormClasse).Where(c => c.Length > 0).ToList();
        if (classes.Count > 0)
        {
            if (!classes.Contains(NormClasse(s.Classe))) return false;
        }
        else
        {
            if (cat == "BLANC") return false;
            if (level == 10 && cat != "DNB") return false;
            if (level == 20 && cat != "EAF") return false;
            if (level == 30 && cat != "BAC") return false;
            if (level is not (10 or 20 or 30)) return false;
        }
        // La dictée DNB (épreuve distincte nommée « Dictée ») ne figure pas sur les convocations
        if (cat == "DNB" && DicteeRe().IsMatch(e.Nom.Trim())) return false;
        if (level == 30 && s.ChoixSpecialite is { } ch && ch.TryGetValue(e.Nom, out var c1) && !string.IsNullOrEmpty(c1)) return true;
        if (level == 30 && e.NumeroSpecialite is > 0) return true;
        if (level == 30 && !string.IsNullOrEmpty(e.Specialite))
        {
            var s1 = (s.Specialite1 ?? "").ToUpperInvariant().Trim();
            var s2 = (s.Specialite2 ?? "").ToUpperInvariant().Trim();
            var ex = e.Specialite.ToUpperInvariant().Trim();
            if (ex.Length > 0 && ex != s1 && ex != s2) return false;
        }
        return true;
    }

    /// <summary>Pourquoi aucun élève ne compose dans cette épreuve (null si au moins un candidat).</summary>
    public static string? PourquoiPersonne(Epreuve e, IReadOnlyCollection<Eleve> eleves)
    {
        if (eleves.Any(s => FenetresCandidat(s, e).Count > 0)) return null;
        var nom = $"« {e.Nom} »";
        if (eleves.Count == 0) return $"{nom} : la session ne contient aucun élève.";
        if (string.IsNullOrEmpty(e.Date) || string.IsNullOrEmpty(e.Heure)) return $"{nom} : date ou heure de début non renseignée.";
        var classes = (e.Classes ?? []).Select(NormClasse).Where(c => c.Length > 0).ToList();
        var cat = (e.Categorie ?? "").ToUpperInvariant();
        if (classes.Count > 0)
            return eleves.Any(s => classes.Contains(NormClasse(s.Classe)))
                ? $"{nom} : les élèves des classes choisies ({string.Join(", ", e.Classes!)}) en sont dispensés ou ont une liste d'épreuves qui ne la contient pas."
                : $"{nom} : aucune classe choisie ({string.Join(", ", e.Classes!)}) ne correspond aux classes des élèves de la session ({string.Join(", ", ClassesDe(eleves).Take(8))}{(ClassesDe(eleves).Count > 8 ? "…" : "")}).";
        if (cat == "BLANC") return $"{nom} : examen blanc sans classe choisie, personne ne compose. Cochez les classes concernées dans « Épreuves et horaires ».";
        var niveau = cat switch { "DNB" => 10, "EAF" => 20, "BAC" => 30, _ => 0 };
        if (niveau == 0) return $"{nom} : catégorie « {e.Categorie} » sans classe choisie, personne ne compose. Cochez les classes concernées dans « Épreuves et horaires ».";
        if (!eleves.Any(s => Niveaux.Rang(s.Classe) == niveau))
            return $"{nom} : épreuve {cat} sans classe choisie, et aucun élève de la session n'est de ce niveau ({(niveau == 10 ? "3e" : niveau == 20 ? "Première" : "Terminale")}). Cochez les classes concernées ou corrigez la catégorie.";
        return $"{nom} : aucun candidat (dispenses, listes d'épreuves des élèves ou spécialité ne correspondant à aucun élève).";
    }

    /// <summary>Durée propre à la spécialité choisie (règle historique des convocations).</summary>
    public static int? DureeSpecialite(Eleve s, Epreuve e)
    {
        if (Niveaux.Rang(s.Classe) != 30) return null;
        var choix = Disciplines.SpecialiteDe(s, e);
        if (string.IsNullOrEmpty(choix)) return null;
        var c = choix.ToLowerInvariant().Trim();
        int? d = null;
        if (c.Contains("svt") || c.Contains("pc") || c.Contains("physique") || c.Contains("chimie") || c.Contains("nsi")) d = 210;
        else if (c.Contains("math") || c.Contains("philo") || c.Contains("hggsp") || c.Contains("ses") || c.Contains("llce")) d = 240;
        if (d is null) return null;
        return EstTT(s) ? (int)Math.Round(d.Value * 1.333, MidpointRounding.AwayFromZero) : d;
    }

    /// <summary>Créneaux affichés d'une épreuve (getComputedSlots) : créneaux saisis, sinon heure + durée.</summary>
    public static List<Creneau> Creneaux(Epreuve e, TypeCreneau type, int? duree = null)
    {
        var saisis = type == TypeCreneau.Tt ? e.Creneaux.Tt : e.Creneaux.Std;
        if (saisis.Count > 0) return saisis.Select((c, i) => new Creneau { Start = c.Start, End = c.End, Label = c.Label, OriginalIdx = i }).ToList();
        var debut = type == TypeCreneau.Tt && !string.IsNullOrEmpty(e.HeureTT) ? e.HeureTT : e.Heure;
        var d = duree ?? (int)(type == TypeCreneau.Tt ? e.DureeTT : e.DureeStd);
        var fin = Minutes(debut) + d;
        return [new Creneau { Start = debut, End = $"{fin / 60 % 24:00}:{fin % 60:00}", OriginalIdx = 0 }];
    }

    public static List<Fenetre> FenetresEpreuve(Epreuve e, TypeCreneau type, int? duree = null)
    {
        if (string.IsNullOrEmpty(e.Date) || string.IsNullOrEmpty(e.Heure)) return [];
        return Creneaux(e, type, duree).Select(c => new Fenetre(e.Date, Minutes(c.Start), Minutes(c.End), c.OriginalIdx ?? 0, type)).ToList();
    }

    /// <summary>Horaires réels d'un candidat pour une épreuve (vide s'il ne la passe pas).</summary>
    public static List<Fenetre> FenetresCandidat(Eleve s, Epreuve e) =>
        !Passe(s, e) ? [] : FenetresEpreuve(e, TypeDe(s), DureeSpecialite(s, e));

    /// <summary>Index élève → salle à partir de la répartition (première salle trouvée).</summary>
    public static Dictionary<string, string> IndexSalles(IReadOnlyDictionary<string, List<string>> distribution)
    {
        var idx = new Dictionary<string, string>();
        foreach (var (salle, ids) in distribution)
            foreach (var id in ids) idx.TryAdd(id, salle);
        return idx;
    }

    /// <summary>Index élève → salle, complété des répartitions propres à certaines épreuves.</summary>
    public static Dictionary<string, string> IndexSalles(IReadOnlyDictionary<string, List<string>> distribution,
        IReadOnlyDictionary<string, Dictionary<string, List<string>>>? parEpreuve)
    {
        var idx = IndexSalles(distribution);
        if (parEpreuve is not { Count: > 0 }) return idx;
        var x = new IndexSallesEpreuves();
        foreach (var (k, v) in idx) x[k] = v;
        foreach (var (id, d) in parEpreuve) x.ParEpreuve[id] = IndexSalles(d);
        return x;
    }

    /// <summary>Salle d'un élève pour une épreuve : répartition propre à l'épreuve, sinon salle imposée, sinon salle habituelle.</summary>
    public static string? SalleDe(string idEleve, Epreuve e, IReadOnlyDictionary<string, string> index)
    {
        if (index is IndexSallesEpreuves x && e.Id.Length > 0 && x.ParEpreuve.TryGetValue(e.Id, out var propre)) return propre.GetValueOrDefault(idEleve);
        return !string.IsNullOrEmpty(e.SalleImposee) ? e.SalleImposee : index.GetValueOrDefault(idEleve);
    }

    /// <summary>Pic d'occupation simultanée (intervalles semi-ouverts).</summary>
    public static (int Pic, int A) PicOccupation(IEnumerable<(int Debut, int Fin)> intervalles)
    {
        var ev = new List<(int T, int D)>();
        foreach (var (d, f) in intervalles) { ev.Add((d, 1)); ev.Add((f, -1)); }
        ev.Sort((a, b) => a.T != b.T ? a.T.CompareTo(b.T) : a.D.CompareTo(b.D));
        int cur = 0, pic = 0, at = 0;
        foreach (var (t, d) in ev) { cur += d; if (cur > pic) { pic = cur; at = t; } }
        return (pic, at);
    }

    [GeneratedRegex(@"^\d{1,2}:\d{2}")] private static partial Regex HeureRe();
    [GeneratedRegex(@"^dict[ée]e\b", RegexOptions.IgnoreCase)] private static partial Regex DicteeRe();
}

/// <summary>Comparaison « naturelle » à la française (localeCompare(…, 'fr', { numeric: true })) : 2A &lt; 10A.</summary>
/// <summary>Index élève → salle habituelle, avec les index des épreuves qui ont leur propre répartition.</summary>
public sealed class IndexSallesEpreuves : Dictionary<string, string>
{
    public Dictionary<string, Dictionary<string, string>> ParEpreuve { get; } = [];
}

public sealed partial class OrdreNaturel : IComparer<string?>
{
    public static readonly OrdreNaturel Instance = new();
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;

    public int Compare(string? a, string? b)
    {
        a ??= ""; b ??= "";
        var pa = Morceaux().Matches(a);
        var pb = Morceaux().Matches(b);
        for (var i = 0; i < Math.Min(pa.Count, pb.Count); i++)
        {
            var x = pa[i].Value; var y = pb[i].Value;
            int c;
            if (char.IsAsciiDigit(x[0]) && char.IsAsciiDigit(y[0]))
                c = decimal.Parse(x, CultureInfo.InvariantCulture).CompareTo(decimal.Parse(y, CultureInfo.InvariantCulture));
            else c = Fr.Compare(x, y, CompareOptions.None);
            if (c != 0) return c;
        }
        return pa.Count.CompareTo(pb.Count);
    }

    [GeneratedRegex(@"\d+|\D+")] private static partial Regex Morceaux();
}
