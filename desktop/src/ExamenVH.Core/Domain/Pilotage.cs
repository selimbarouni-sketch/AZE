using System.Globalization;
using System.Text.Json.Nodes;

namespace ExamenVH.Core.Domain;

/// <summary>Une épreuve du calendrier toutes sessions (CalEntry du tableau de bord).</summary>
public sealed record EntreeCalendrier(string Session, int ExamIdx, string Nom, string? Categorie, string Date, int Debut, int Fin,
    List<string> Salles, List<string> Enseignants, List<string> Classes);

/// <summary>Indicateurs du tableau de bord de la session active.</summary>
public sealed record Indicateurs(int Candidats, int Eleves, int Epreuves, int SallesMobilisees, int SallesDefinies,
    int PostesSalles, int Volants, int Pourvus, int Bloquants, int Avertissements, int ConvocationsGenerees, string? DerniereGeneration,
    int DocumentsPublies, string? PublieLe)
{
    /// <summary>Taux de couverture arrondi comme le site (Math.round).</summary>
    public int Couverture => PostesSalles > 0 ? (int)Math.Floor(Pourvus * 100.0 / PostesSalles + 0.5) : 100;
    public bool Couvert => Pourvus == PostesSalles;
}

/// <summary>Tableau de bord (src/components/pilotage/Dashboard.tsx) : indicateurs, problèmes à résoudre, calendrier.</summary>
public static class Pilotage
{
    /// <summary>Calendrier des épreuves de toutes les sessions (les épreuves sans candidat inscrit ne sont pas affichées).</summary>
    public static List<EntreeCalendrier> Calendrier(ContexteSurveillance c, IReadOnlyDictionary<string, string> libelles)
    {
        var res = new List<EntreeCalendrier>();
        foreach (var v in c.Toutes)
        {
            var idx = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
            for (var examIdx = 0; examIdx < v.Epreuves.Count; examIdx++)
            {
                var exam = v.Epreuves[examIdx];
                int start = int.MaxValue, end = int.MinValue;
                var rooms = new List<string>();
                var classes = new List<string>();
                foreach (var s in v.Eleves)
                    foreach (var w in Inscriptions.FenetresCandidat(s, exam))
                    {
                        start = Math.Min(start, w.Debut);
                        end = Math.Max(end, w.Fin);
                        var r = Inscriptions.SalleDe(s.Id, exam, idx);
                        if (!string.IsNullOrEmpty(r) && !rooms.Contains(r)) rooms.Add(r);
                        if (!classes.Contains(s.Classe)) classes.Add(s.Classe);
                    }
                if (start == int.MaxValue) continue;
                var teachers = v.Planning.Where(kv => !string.IsNullOrEmpty(kv.Value) && kv.Key.StartsWith($"{examIdx}_", StringComparison.Ordinal))
                    .Select(kv => kv.Value).Distinct().ToList();
                var label = libelles.TryGetValue(v.Nom, out var l) && !string.IsNullOrEmpty(l) ? l : v.Nom;
                res.Add(new EntreeCalendrier(label, examIdx, exam.Nom, exam.Categorie, exam.Date ?? "", start, end, rooms, teachers, classes));
            }
        }
        return res.OrderBy(e => e.Date, StringComparer.Ordinal).ThenBy(e => e.Debut).ToList();
    }

    /// <summary>Valeurs distinctes d'un filtre, triées comme le site (localeCompare fr, numérique).</summary>
    public static List<string> Options(IEnumerable<string?> valeurs) =>
        valeurs.Where(v => !string.IsNullOrEmpty(v)).Select(v => v!).Distinct().Order(OrdreNaturel.Instance).ToList();

    public static Indicateurs Calculer(ContexteSurveillance c, IReadOnlyList<GroupeControle> groupes, JsonObject extra, int sallesDefinies)
    {
        var v = c.Session;
        var needs = Surveillance.Besoins(c);
        var roomNeeds = needs.Where(n => !n.Volant).ToList();
        var covered = roomNeeds.Count(n => v.Planning.TryGetValue(n.Cle, out var nm) && !string.IsNullOrEmpty(nm));
        var candidats = v.Eleves.Count(s => v.Epreuves.Any(e => Inscriptions.FenetresCandidat(s, e).Count > 0));
        var (b, w) = Controles.Compter(groupes);
        static int Nb(JsonNode? fp) => fp is JsonObject o ? ((o["students"] as JsonObject)?.Count ?? 0) + ((o["teachers"] as JsonObject)?.Count ?? 0) : 0;
        string? derniere = null;
        if (extra["documentsGeneratedAt"] is JsonObject gen && gen.Count > 0)
            derniere = gen.Select(kv => Surveillance.Txt(kv.Value)).Order(StringComparer.Ordinal).Last();
        var publie = extra["publishedAt"] is JsonValue p ? Surveillance.Txt(p) : null;
        return new Indicateurs(candidats, v.Eleves.Count, v.Epreuves.Count, roomNeeds.Select(n => n.Salle).Distinct().Count(), sallesDefinies,
            roomNeeds.Count, needs.Count - roomNeeds.Count, covered, b, w, Nb(extra["generatedFingerprints"]), derniere,
            Nb(extra["publishedFingerprints"]), string.IsNullOrEmpty(publie) ? null : publie);
    }

    /// <summary>Date ISO (UTC) affichée en heure locale, « jj/mm/aaaa hh:mm:ss » ; le texte tel quel s'il n'est pas lisible.</summary>
    public static string DateHeure(string? iso, bool avecHeure = true) =>
        DateTime.TryParse(iso, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var d)
            ? d.ToLocalTime().ToString(avecHeure ? "dd/MM/yyyy HH:mm:ss" : "dd/MM/yyyy", CultureInfo.InvariantCulture) : iso ?? "";
}
