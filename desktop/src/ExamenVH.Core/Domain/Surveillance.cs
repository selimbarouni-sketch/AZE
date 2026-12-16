using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Clé du planning (src/domain/planningKeys.ts) : « examIdx_salle_type_créneau_poste » ou « examIdx_VOLANT_std_créneau_poste ».</summary>
public sealed record CleSurveillance(int ExamIdx, string? Salle, bool Volant, TypeCreneau Type, int SlotIdx, int Poste)
{
    public static string Salle_(int examIdx, string salle, TypeCreneau type, int slot, int poste) => $"{examIdx}_{salle}_{(type == TypeCreneau.Tt ? "tt" : "std")}_{slot}_{poste}";
    public static string Volant_(int examIdx, int slot, int poste) => $"{examIdx}_VOLANT_std_{slot}_{poste}";

    internal static int ParseIntJs(string s)
    {
        var i = 0; var neg = false;
        s = s.TrimStart();
        if (i < s.Length && (s[i] == '-' || s[i] == '+')) { neg = s[i] == '-'; i++; }
        var st = i;
        while (i < s.Length && char.IsAsciiDigit(s[i])) i++;
        if (i == st) return int.MinValue;
        var v = int.Parse(s[st..i], CultureInfo.InvariantCulture);
        return neg ? -v : v;
    }
    private static int Ou0(int v) => v == int.MinValue ? 0 : v;

    public static CleSurveillance? Lire(string key)
    {
        var p = key.Split('_');
        var exam = ParseIntJs(p[0]);
        if (exam == int.MinValue || p.Length < 4) return null;
        if (p[1] == "VOLANT")
        {
            if (p.Length == 4) return new(exam, null, true, TypeCreneau.Std, Ou0(ParseIntJs(p[2])), Ou0(ParseIntJs(p[3])));
            return new(exam, null, true, p[2] == "tt" ? TypeCreneau.Tt : TypeCreneau.Std, Ou0(ParseIntJs(p[3])), Ou0(ParseIntJs(p[4])));
        }
        if (p.Length < 5) return null;
        var type = p[^3];
        if (type is not ("std" or "tt")) return null;
        return new(exam, string.Join("_", p[1..^3]), false, type == "tt" ? TypeCreneau.Tt : TypeCreneau.Std, Ou0(ParseIntJs(p[^2])), Ou0(ParseIntJs(p[^1])));
    }
}

/// <summary>Poste de surveillance (Need) : un par surveillant requis, par salle et créneau, plus les volants.</summary>
public sealed record Poste(string Cle, int ExamIdx, string Epreuve, string? Salle, bool Volant, TypeCreneau Type, int SlotIdx, int Numero,
    string Date, int Debut, int Fin, bool Manuel, List<int> ExamIdxs)
{
    public Fenetre Fenetre => new(Date, Debut, Fin, SlotIdx, Type);
    public int Duree => Fin - Debut;
}

public sealed record Occupe(string Date, int Debut, int Fin, string Libelle);

/// <summary>Vue d'une session pour la surveillance (DatasetView du site).</summary>
public sealed class VueSurveillance
{
    public string Nom { get; init; } = "";
    public List<Eleve> Eleves { get; init; } = [];
    public List<Epreuve> Epreuves { get; init; } = [];
    public Dictionary<string, List<string>> Distribution { get; init; } = [];
    /// <summary>Répartitions propres à certaines épreuves : identifiant de l'épreuve → salle → élèves.
    /// Une épreuve absente garde la salle habituelle de chaque élève.</summary>
    public Dictionary<string, Dictionary<string, List<string>>> ParEpreuve { get; init; } = [];
    /// <summary>Répartition à utiliser pour une épreuve : la sienne si elle en a une, sinon celle de la session.</summary>
    public Dictionary<string, List<string>> DistributionPour(Epreuve e) => Repartition.Pour(Distribution, ParEpreuve, e);
    /// <summary>Planning : clé → nom de l'enseignant (valeur du site convertie en texte).</summary>
    public Dictionary<string, string> Planning { get; init; } = [];
    public Dictionary<string, bool> Verrous { get; init; } = [];
    public JsonObject? Oraux { get; init; }
    public JsonObject? OralConfig { get; init; }
}

public sealed class ContexteSurveillance
{
    public VueSurveillance Session { get; init; } = new();
    public List<Salle> Salles { get; init; } = [];
    public List<Enseignant> Enseignants { get; init; } = [];
    /// <summary>config.nbSurv du site (null si absent).</summary>
    public int? NbSurv { get; init; }
    public int? NbVolants { get; init; }
    public int? PauseMin { get; init; }
    /// <summary>config.balanceByTeachingHours du site : équilibrer les heures en salle au prorata des heures d'enseignement.</summary>
    public bool ProrataHeures { get; init; }
    public List<VueSurveillance> Autres { get; init; } = [];
    /// <summary>Rang de la session active parmi toutes les sessions (ordre des datasets du site).</summary>
    public int RangSession { get; init; }
    /// <summary>Toutes les sessions dans l'ordre du site, la session active comprise.</summary>
    public IEnumerable<VueSurveillance> Toutes => Autres.Take(RangSession).Append(Session).Concat(Autres.Skip(RangSession));
}

public sealed record RapportEnseignant(string Nom, int Nombre, int Minutes, int Volants, int MinutesVolant);
/// <summary>Coefficient d'équilibrage d'un enseignant : (moyenne des heures d'enseignement) / (ses heures), 1 sans l'option.</summary>
public sealed record FacteursCharge(Dictionary<string, double> ParNom, double Moyenne)
{
    public double De(string nomNormalise) => ParNom.GetValueOrDefault(nomNormalise, 1);
}
public sealed record NonCouvert(Poste Poste, Dictionary<string, int> Raisons);
public sealed record RapportSurveillance(List<RapportEnseignant> ParEnseignant, List<string> SansSurveillance, List<NonCouvert> NonCouverts,
    int Besoins, int Couverts, double Couverture, int MinMinutes, int MaxMinutes);
public sealed record ChangementSurveillance(string Cle, string? Avant, string? Apres);
public sealed record ResultatSurveillance(Dictionary<string, string> Planning, List<ChangementSurveillance> Changements, RapportSurveillance Rapport);

public enum ModeSurveillance { Completer, Reequilibrer }

/// <summary>
/// Moteur d'affectation des surveillants (src/domain/surveillance.ts), repris à l'identique.
/// Règles obligatoires : jamais à deux endroits au même moment (toutes sessions et oraux compris), jamais pendant une
/// indisponibilité ni hors des plages de disponibilité, nombre de surveillants par salle, horaires réels des candidats,
/// pause minimale et maximum de surveillances, jamais dans sa discipline, accompagnateur pris pendant les épreuves de son élève.
/// Les affectations verrouillées sont toujours conservées.
/// </summary>
public static class Surveillance
{
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
    private static int Cmp(string a, string b) => Fr.Compare(a, b, CompareOptions.None);

    public static string Norm(string? s)
    {
        var d = (s ?? "").ToUpperInvariant().Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d) if (c < '̀' || c > 'ͯ') sb.Append(c);
        return sb.ToString();
    }

    public static string NomEnseignant(Enseignant t) => $"{t.Nom} {t.Prenom}".Trim();

    private sealed class Groupe
    {
        public int ExamIdx; public string Salle = ""; public TypeCreneau Type; public int SlotIdx; public string Date = "";
        public int Debut; public int Fin; public bool Manuel; public List<string> Noms = []; public List<int> Idxs = [];
        public Groupe Copie() => new() { ExamIdx = ExamIdx, Salle = Salle, Type = Type, SlotIdx = SlotIdx, Date = Date, Debut = Debut, Fin = Fin, Manuel = Manuel, Noms = [.. Noms], Idxs = [.. Idxs] };
    }

    private static string T(TypeCreneau t) => t == TypeCreneau.Tt ? "tt" : "std";

    /// <summary>Besoins de surveillance d'une session (buildNeeds).</summary>
    public static List<Poste> Besoins(VueSurveillance v, IReadOnlyList<Salle> salles, int? nbSurvConfig, int? nbVolantsConfig)
    {
        var rooms = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var parNom = new Dictionary<string, Salle>();
        foreach (var r in salles) parNom[r.Nom] = r;
        var defaut = nbSurvConfig is > 0 ? nbSurvConfig.Value : 1;
        var nbVolants = nbVolantsConfig ?? 2;
        var tous = new List<Groupe>();

        for (var examIdx = 0; examIdx < v.Epreuves.Count; examIdx++)
        {
            var exam = v.Epreuves[examIdx];
            var groupes = new Dictionary<string, Groupe>();
            foreach (var s in v.Eleves)
            {
                var room = Inscriptions.SalleDe(s.Id, exam, rooms);
                if (room is null) continue;
                foreach (var w in Inscriptions.FenetresCandidat(s, exam))
                {
                    var g = $"{room}\0{T(w.Type)}\0{w.SlotIdx}";
                    if (!groupes.TryGetValue(g, out var cur))
                        groupes[g] = new Groupe { ExamIdx = examIdx, Salle = room, Type = w.Type, SlotIdx = w.SlotIdx, Date = w.Date, Debut = w.Debut, Fin = w.Fin, Manuel = exam.ExcluAutoPlanning == true, Noms = [exam.Nom], Idxs = [examIdx] };
                    else { cur.Debut = Math.Min(cur.Debut, w.Debut); cur.Fin = Math.Max(cur.Fin, w.Fin); }
                }
            }
            foreach (var (k, g) in groupes.ToList())
            {
                if (g.Type != TypeCreneau.Tt) continue;
                if (!groupes.TryGetValue($"{g.Salle}\0std\0{g.SlotIdx}", out var std)) continue;
                std.Debut = Math.Min(std.Debut, g.Debut);
                std.Fin = Math.Max(std.Fin, g.Fin);
                groupes.Remove(k);
            }
            tous.AddRange(groupes.Values);
        }

        var fusion = new List<Groupe>();
        var parSalleJour = new Dictionary<string, List<Groupe>>();
        foreach (var g in tous)
        {
            if (g.Manuel) { fusion.Add(g); continue; }
            var k = $"{g.Salle}\0{g.Date}";
            if (!parSalleJour.TryGetValue(k, out var l)) parSalleJour[k] = l = [];
            l.Add(g);
        }
        foreach (var list in parSalleJour.Values)
        {
            var tri = list.OrderBy(g => g.Debut).ThenBy(g => g.ExamIdx).ToList();
            Groupe? cur = null;
            foreach (var g in tri)
            {
                if (cur is not null && g.Debut < cur.Fin)
                {
                    cur.Fin = Math.Max(cur.Fin, g.Fin);
                    if (!cur.Noms.Contains(g.Noms[0])) cur.Noms.Add(g.Noms[0]);
                    foreach (var i in g.Idxs) if (!cur.Idxs.Contains(i)) cur.Idxs.Add(i);
                    if (g.ExamIdx < cur.ExamIdx) { cur.ExamIdx = g.ExamIdx; cur.Type = g.Type; cur.SlotIdx = g.SlotIdx; }
                }
                else { cur = g.Copie(); fusion.Add(cur); }
            }
        }

        var besoins = new List<Poste>();
        foreach (var g in fusion.OrderBy(g => g, Comparer<Groupe>.Create((a, b) =>
                 {
                     int c;
                     if ((c = a.ExamIdx.CompareTo(b.ExamIdx)) != 0) return c;
                     if ((c = OrdreNaturel.Instance.Compare(a.Salle, b.Salle)) != 0) return c;
                     if ((c = Cmp(T(a.Type), T(b.Type))) != 0) return c;
                     return a.SlotIdx.CompareTo(b.SlotIdx);
                 })))
        {
            var nb = parNom.TryGetValue(g.Salle, out var r) && r.NbSurv is > 0 ? r.NbSurv.Value : defaut;
            for (var p = 0; p < nb; p++)
                besoins.Add(new Poste(CleSurveillance.Salle_(g.ExamIdx, g.Salle, g.Type, g.SlotIdx, p), g.ExamIdx, string.Join(" / ", g.Noms), g.Salle, false, g.Type, g.SlotIdx, p, g.Date, g.Debut, g.Fin, g.Manuel, [.. g.Idxs]));
        }

        // Volants : par plage horaire (épreuves simultanées regroupées)
        var parJour = new Dictionary<string, List<Groupe>>();
        foreach (var g in fusion.Where(g => !g.Manuel && g.Type == TypeCreneau.Std))
        {
            if (!parJour.TryGetValue(g.Date, out var l)) parJour[g.Date] = l = [];
            l.Add(g);
        }
        foreach (var list in parJour.Values)
        {
            var blocs = new List<Groupe>();
            foreach (var g in list.OrderBy(g => g.Debut))
            {
                var last = blocs.Count > 0 ? blocs[^1] : null;
                if (last is not null && g.Debut < last.Fin)
                {
                    last.Fin = Math.Max(last.Fin, g.Fin);
                    foreach (var n in g.Noms) if (!last.Noms.Contains(n)) last.Noms.Add(n);
                    foreach (var i in g.Idxs) if (!last.Idxs.Contains(i)) last.Idxs.Add(i);
                    if (g.ExamIdx < last.ExamIdx) { last.ExamIdx = g.ExamIdx; last.SlotIdx = g.SlotIdx; }
                }
                else blocs.Add(new Groupe { Date = g.Date, Debut = g.Debut, Fin = g.Fin, ExamIdx = g.ExamIdx, SlotIdx = g.SlotIdx, Noms = [.. g.Noms], Idxs = [.. g.Idxs] });
            }
            foreach (var bl in blocs)
                for (var p = 0; p < nbVolants; p++)
                    besoins.Add(new Poste(CleSurveillance.Volant_(bl.ExamIdx, bl.SlotIdx, p), bl.ExamIdx, string.Join(" / ", bl.Noms), null, true, TypeCreneau.Std, bl.SlotIdx, p, bl.Date, bl.Debut, bl.Fin, false, [.. bl.Idxs]));
        }
        return besoins;
    }

    public static List<Poste> Besoins(ContexteSurveillance c, VueSurveillance? v = null) => Besoins(v ?? c.Session, c.Salles, c.NbSurv, c.NbVolants);

    /// <summary>Fenêtre horaire d'une clé : besoin calculé, sinon horaire théorique de l'épreuve (keyWindow).</summary>
    public static Poste? FenetreCle(string key, VueSurveillance v, IReadOnlyDictionary<string, Poste> besoins)
    {
        if (besoins.TryGetValue(key, out var n)) return n;
        var pk = CleSurveillance.Lire(key);
        if (pk is null || pk.ExamIdx < 0 || pk.ExamIdx >= v.Epreuves.Count) return null;
        var exam = v.Epreuves[pk.ExamIdx];
        var ws = Inscriptions.FenetresEpreuve(exam, pk.Type);
        var w = ws.FirstOrDefault(x => x.SlotIdx == pk.SlotIdx) ?? ws.FirstOrDefault();
        if (w is null) return null;
        return new Poste(key, pk.ExamIdx, exam.Nom, pk.Salle, pk.Volant, pk.Type, pk.SlotIdx, pk.Poste, w.Date, w.Debut, w.Fin, exam.ExcluAutoPlanning == true, [pk.ExamIdx]);
    }

    private static void Ajouter(Dictionary<string, List<Occupe>> m, string nom, Occupe o)
    {
        var k = Norm(nom);
        if (!m.TryGetValue(k, out var l)) m[k] = l = [];
        l.Add(o);
    }

    /// <summary>Occupations hors de la session courante : autres sessions, jurys et oraux, accompagnement (externalBusy).</summary>
    public static Dictionary<string, List<Occupe>> OccupationsExternes(ContexteSurveillance c, bool avecOralConfigSession = true, string? oralExclu = null)
    {
        var busy = new Dictionary<string, List<Occupe>>();
        foreach (var v in c.Autres)
        {
            var needs = Besoins(c, v).GroupBy(n => n.Cle).ToDictionary(g => g.Key, g => g.Last());
            foreach (var (key, name) in v.Planning)
            {
                if (string.IsNullOrEmpty(name)) continue;
                var w = FenetreCle(key, v, needs);
                if (w is not null) Ajouter(busy, name, new Occupe(w.Date, w.Debut, w.Fin, $"{v.Nom} – {w.Epreuve} ({w.Salle ?? "volant"})"));
            }
        }
        var vues = new List<VueSurveillance> { c.Session };
        vues.AddRange(c.Autres);
        foreach (var v in vues)
        {
            var oc = v == c.Session && !avecOralConfigSession ? null : v.OralConfig;
            foreach (var j in (oc?["juries"] as JsonArray ?? []).OfType<JsonObject>())
                foreach (var s in (j["slots"] as JsonArray ?? []).OfType<JsonObject>())
                {
                    int st = Inscriptions.MinutesSur(Txt(s["start"])), en = Inscriptions.MinutesSur(Txt(s["end"]));
                    var date = Txt(s["date"]);
                    if (string.IsNullOrEmpty(date) || en <= st) continue;
                    foreach (var t in (j["teachers"] as JsonArray ?? []).Select(Txt))
                        Ajouter(busy, t, new Occupe(date, st, en, $"{v.Nom} – jury {Txt(j["name"])}"));
                }
        }
        foreach (var v in vues)
            foreach (var d in Oraux.Missions(v == c.Session && oralExclu is not null ? SansOral(v.Oraux, oralExclu) : v.Oraux))
                Ajouter(busy, d.Nom, new Occupe(d.Date, d.Debut, d.Fin, $"{v.Nom} – {d.Libelle}"));
        foreach (var s in c.Session.Eleves)
        {
            if (string.IsNullOrEmpty(s.ProfRepetiteur)) continue;
            foreach (var exam in c.Session.Epreuves)
                foreach (var w in Inscriptions.FenetresCandidat(s, exam))
                    Ajouter(busy, s.ProfRepetiteur, new Occupe(w.Date, w.Debut, w.Fin, $"Accompagnement de {s.Nom} ({exam.Nom})"));
        }
        return busy;
    }

    /// <summary>
    /// Occupations des examinateurs d'oral (examinerBusy) : sans <paramref name="exclu"/>, ancien module d'oraux (ses propres
    /// jurys ne sont pas comptés) ; avec, oral par examen (tout le reste compte). S'y ajoutent les surveillances de la session.
    /// </summary>
    public static Dictionary<string, List<Occupe>> OccupationsExaminateurs(ContexteSurveillance c, string? exclu = null)
    {
        var busy = OccupationsExternes(c, exclu is not null, exclu);
        var needs = Besoins(c).GroupBy(n => n.Cle).ToDictionary(g => g.Key, g => g.Last());
        foreach (var (key, name) in c.Session.Planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            var w = FenetreCle(key, c.Session, needs);
            if (w is null) continue;
            Ajouter(busy, name, new Occupe(w.Date, w.Debut, w.Fin, $"surveillance {w.Epreuve} ({w.Salle ?? "volant"})"));
        }
        return busy;
    }

    private static JsonObject? SansOral(JsonObject? o, string kind)
    {
        if (o is null) return null;
        var c = (JsonObject)o.DeepClone();
        c.Remove(kind);
        return c;
    }

    public static string Txt(JsonNode? n) => n switch
    {
        null => "",
        JsonValue v when v.GetValueKind() == JsonValueKind.String => v.GetValue<string>(),
        JsonValue v when v.GetValueKind() is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => v.ToJsonString(),
        _ => "",
    };

    public static readonly Dictionary<string, string> NomsDisciplines = new()
    {
        ["FRANCAIS"] = "français", ["MATHS"] = "mathématiques", ["HG"] = "histoire-géographie", ["SVT"] = "SVT", ["PC"] = "physique-chimie",
        ["TECHNO"] = "technologie", ["PHILO"] = "philosophie", ["SES"] = "SES", ["NSI"] = "NSI", ["ANGLAIS"] = "anglais", ["ESPAGNOL"] = "espagnol",
        ["ALLEMAND"] = "allemand", ["ARABE"] = "arabe", ["ITALIEN"] = "italien", ["LATIN"] = "langues anciennes", ["EPS"] = "EPS", ["ARTS"] = "arts",
        ["MUSIQUE"] = "musique", ["SI"] = "sciences de l'ingénieur",
    };

    /// <summary>Ordre d'énumération des clés de discipline (ordre d'insertion du Set côté site).</summary>
    public static string? ConflitDiscipline(Enseignant t, IReadOnlyCollection<string> cles)
    {
        if (cles.Count == 0 || !Disciplines.EnseigneUne(t, cles.ToHashSet())) return null;
        var communes = Disciplines.ClesOrdonnees(t.Matiere).Where(cles.Contains).ToList();
        return $"Discipline de l'épreuve ({t.Matiere}{(communes.Count > 0 ? " : " + string.Join(", ", communes.Select(k => NomsDisciplines[k])) : "")})";
    }

    public static string? RegleDiscipline(Enseignant t, Epreuve e, IEnumerable<Eleve>? presents = null)
    {
        if ($"{e.Nom} {e.Discipline ?? ""}".ToUpperInvariant().Contains("ORAL")) return null;
        return ConflitDiscipline(t, Disciplines.DeEpreuve(e, presents));
    }

    /// <summary>Disciplines évaluées pendant un poste (needDisciplines).</summary>
    public static HashSet<string> DisciplinesPoste(VueSurveillance v, Poste n, IReadOnlyDictionary<string, string>? rooms = null)
    {
        rooms ??= Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var keys = new HashSet<string>();
        foreach (var i in n.ExamIdxs.Count > 0 ? n.ExamIdxs : [n.ExamIdx])
        {
            if (i < 0 || i >= v.Epreuves.Count) continue;
            var exam = v.Epreuves[i];
            if ($"{exam.Nom} {exam.Discipline ?? ""}".ToUpperInvariant().Contains("ORAL")) continue;
            var dans = n.Salle is not null ? v.Eleves.Where(s => Inscriptions.SalleDe(s.Id, exam, rooms) == n.Salle && Inscriptions.FenetresCandidat(s, exam).Count > 0).ToList() : [];
            keys.UnionWith(Disciplines.DeEpreuve(exam, dans));
        }
        return keys;
    }

    private static readonly string[] Jours = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
    public static int JourSemaine(string iso) => (int)DateTime.ParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture).DayOfWeek;
    public static string NomJour(int d) => d is >= 0 and < 7 ? Jours[d] : "?";

    private static bool Chevauche(string d1, int s1, int e1, string d2, int s2, int e2) => d1 == d2 && Math.Max(s1, s2) < Math.Min(e1, e2);

    /// <summary>Disponibilité déclarée de l'enseignant pour un intervalle (availabilityRule).</summary>
    public static string? RegleDisponibilite(Enseignant t, string date, int debut, int fin)
    {
        var un = (t.Indisponibilites ?? []).FirstOrDefault(u => Chevauche(u.Date, Inscriptions.MinutesSur(u.Start), Inscriptions.MinutesSur(u.End), date, debut, fin));
        if (un is not null) return $"Indisponible ({(string.IsNullOrEmpty(un.Motif) ? $"{un.Start}-{un.End}" : un.Motif)})";
        if (!string.IsNullOrEmpty(date) && (t.IndisponibilitesHebdo ?? []).Count > 0 && DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
        {
            var wd = JourSemaine(date);
            var r = t.IndisponibilitesHebdo!.FirstOrDefault(u => u.Weekday == wd && Math.Max(Inscriptions.MinutesSur(u.Start), debut) < Math.Min(Inscriptions.MinutesSur(u.End), fin));
            if (r is not null)
                return $"Indisponible le {NomJour(wd)}{(r.Start == "00:00" && string.CompareOrdinal(r.End, "23:59") >= 0 ? "" : $" {r.Start}-{r.End}")}{(string.IsNullOrEmpty(r.Label) ? "" : $" ({r.Label})")}";
        }
        if (t.PlagesDisponibilite is { Count: > 0 })
        {
            var jour = t.PlagesDisponibilite.Where(s => s.Date == date).ToList();
            if (jour.Count == 0) return "Indisponible ce jour";
            if (!jour.Any(s => debut >= Inscriptions.MinutesSur(s.Start) && fin <= Inscriptions.MinutesSur(s.End))) return "Hors plages de disponibilité";
        }
        else if (t.Disponibilite == "morning" && fin > 13 * 60) return "Indisponible l'après-midi";
        else if (t.Disponibilite == "afternoon" && debut < 13 * 60) return "Indisponible le matin";
        return null;
    }

    private sealed record Place(string Cle, string Date, int Debut, int Fin, string? Salle);

    private sealed class Etat(Func<Poste, double> poids)
    {
        public readonly Dictionary<string, List<Place>> ParEnseignant = [];
        public readonly Dictionary<string, double> Charge = [];
        public readonly Dictionary<string, int> Nombre = [];
        public void Ajouter(string nom, Poste n)
        {
            var k = Norm(nom);
            if (!ParEnseignant.TryGetValue(k, out var l)) ParEnseignant[k] = l = [];
            l.Add(new Place(n.Cle, n.Date, n.Debut, n.Fin, n.Salle));
            Charge[k] = Charge.GetValueOrDefault(k) + poids(n);
            Nombre[k] = Nombre.GetValueOrDefault(k) + 1;
        }
        public void Retirer(string nom, Poste n)
        {
            var k = Norm(nom);
            ParEnseignant[k] = (ParEnseignant.GetValueOrDefault(k) ?? []).Where(s => s.Cle != n.Cle).ToList();
            Charge[k] = Charge.GetValueOrDefault(k) - poids(n);
            Nombre[k] = Nombre.GetValueOrDefault(k) - 1;
        }
    }

    /// <summary>Poids d'une minute de volant dans l'équilibre : les volants ne comptent pas, ils ne servent qu'à départager
    /// deux enseignants à égalité (pour ne pas les donner tous au même).</summary>
    public const double PoidsVolantParDefaut = 0.01;

    /// <summary>Heures d'enseignement hebdomadaires lues dans la fiche (clé « teachingHours » du site), ou null.</summary>
    public static double? HeuresEnseignement(Enseignant t) => t.HeuresEnseignement is > 0 ? t.HeuresEnseignement : null;

    /// <summary>Facteurs de l'option « au prorata des heures d'enseignement » : un enseignant qui fait deux fois plus d'heures
    /// de cours reçoit deux fois plus d'heures de surveillance. Une fiche sans heures compte pour la moyenne.</summary>
    public static FacteursCharge Facteurs(ContexteSurveillance c)
    {
        var parNom = new Dictionary<string, double>();
        var heures = c.Enseignants.Where(t => t.ExcluAutoPlanning != true).Select(HeuresEnseignement).OfType<double>().ToList();
        if (!c.ProrataHeures || heures.Count == 0) return new(parNom, 0);
        var moy = heures.Average();
        foreach (var t in c.Enseignants) parNom[Norm(NomEnseignant(t))] = moy / (HeuresEnseignement(t) ?? moy);
        return new(parNom, moy);
    }

    /// <param name="ignorerVerrous">Rééquilibrer aussi les affectations verrouillées (les verrous sont alors ignorés).</param>
    /// <param name="recuit">Recuit simulé avant l'amélioration locale (équilibrage plus fin quand les épreuves sont simultanées).</param>
    public static ResultatSurveillance Generer(ContexteSurveillance c, ModeSurveillance mode = ModeSurveillance.Completer, double poidsVolant = PoidsVolantParDefaut, int passes = 40,
        bool ignorerVerrous = false, bool recuit = true)
    {
        var facteurs = Facteurs(c);
        double F(string k) => facteurs.De(k);
        var v = c.Session;
        var needs = Besoins(c);
        var parCle = new Dictionary<string, Poste>();
        foreach (var n in needs) parCle[n.Cle] = n;
        var externe = OccupationsExternes(c);
        var pauseMin = c.PauseMin ?? 0;
        var places = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var cacheDisc = new Dictionary<string, HashSet<string>>();
        HashSet<string> DisciplinesDe(Poste n)
        {
            if (!cacheDisc.TryGetValue(n.Cle, out var s)) cacheDisc[n.Cle] = s = DisciplinesPoste(v, n, places);
            return s;
        }
        var profs = c.Enseignants.OrderBy(NomEnseignant, Comparer<string>.Create(Cmp)).ToList();
        var parNom = new Dictionary<string, Enseignant>();
        foreach (var t in profs) parNom[Norm(NomEnseignant(t))] = t;
        double Poids(Poste n) => (n.Fin - n.Debut) * (n.Volant ? poidsVolant : 1);
        var etat = new Etat(Poids);
        var planning = new Dictionary<string, string>();

        // 1. Affectations conservées
        foreach (var (key, name) in v.Planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            parCle.TryGetValue(key, out var need);
            var locked = !ignorerVerrous && v.Verrous.GetValueOrDefault(key);
            var keep = locked || mode == ModeSurveillance.Completer || need is null || need.Manuel;
            if (!keep) continue;
            planning[key] = name;
            var w = need ?? FenetreCle(key, v, parCle);
            if (w is not null) etat.Ajouter(name, w);
        }

        string? Ineligible(Enseignant t, Poste n)
        {
            if (t.ExcluAutoPlanning == true) return "Exclu de la planification automatique";
            var k = Norm(NomEnseignant(t));
            var a = RegleDisponibilite(t, n.Date, n.Debut, n.Fin);
            if (a is not null) return a;
            var ext = (externe.GetValueOrDefault(k) ?? []).FirstOrDefault(b => Chevauche(b.Date, b.Debut, b.Fin, n.Date, n.Debut, n.Fin));
            if (ext is not null) return $"Déjà occupé : {ext.Libelle}";
            var mine = etat.ParEnseignant.GetValueOrDefault(k) ?? [];
            if (mine.Any(s => Chevauche(s.Date, s.Debut, s.Fin, n.Date, n.Debut, n.Fin))) return "Déjà affecté sur ce créneau";
            if (pauseMin > 0 && mine.Any(s => s.Date == n.Date && !Chevauche(s.Date, s.Debut, s.Fin, n.Date, n.Debut, n.Fin) && Math.Max(s.Debut - n.Fin, n.Debut - s.Fin) < pauseMin))
                return $"Pause inférieure à {pauseMin} min";
            if (t.MaxSurveillances is { } max && etat.Nombre.GetValueOrDefault(k) >= max) return $"Maximum de {max} surveillance(s) atteint";
            return ConflitDiscipline(t, DisciplinesDe(n));
        }

        double Cout(Enseignant t, Poste n)
        {
            var k = Norm(NomEnseignant(t));
            var cst = etat.Charge.GetValueOrDefault(k) * F(k);
            foreach (var s in (etat.ParEnseignant.GetValueOrDefault(k) ?? []).Where(s => s.Date == n.Date && Math.Max(s.Debut - n.Fin, n.Debut - s.Fin) <= 15))
                cst += s.Salle is not null && s.Salle == n.Salle ? 10 : 40;
            if (t.NoHSE == true) cst += 60;
            var exam = n.ExamIdx >= 0 && n.ExamIdx < v.Epreuves.Count ? v.Epreuves[n.ExamIdx] : null;
            var mat = Norm(t.Matiere);
            var cat = (exam?.Categorie ?? "").ToUpperInvariant();
            if ((cat == "DNB" && System.Text.RegularExpressions.Regex.IsMatch(mat, "3E|3EME|3°")) || (cat == "BAC" && System.Text.RegularExpressions.Regex.IsMatch(mat, "TLE|TERM"))
                || (cat == "EAF" && System.Text.RegularExpressions.Regex.IsMatch(mat, @"1ERE|1E\b"))) cst -= 20;
            return cst;
        }

        // 2. Postes à pourvoir, du plus contraint au moins contraint
        var ouverts = needs.Where(n => !n.Manuel && !planning.ContainsKey(n.Cle)).ToList();
        var nbEligibles = new Dictionary<string, int>();
        foreach (var n in ouverts) nbEligibles[n.Cle] = profs.Count(t => Ineligible(t, n) is null);
        ouverts = ouverts.OrderBy(n => n, Comparer<Poste>.Create((a, b) =>
        {
            int x;
            if ((x = nbEligibles[a.Cle].CompareTo(nbEligibles[b.Cle])) != 0) return x;
            if ((x = Cmp(a.Date, b.Date)) != 0) return x;
            if ((x = a.Debut.CompareTo(b.Debut)) != 0) return x;
            return Cmp(a.Cle, b.Cle);
        })).ToList();
        foreach (var n in ouverts)
        {
            Enseignant? best = null; var bestCost = double.PositiveInfinity;
            foreach (var t in profs)
            {
                if (Ineligible(t, n) is not null) continue;
                var cc = Cout(t, n);
                if (cc < bestCost) { best = t; bestCost = cc; }
            }
            if (best is not null) { planning[n.Cle] = NomEnseignant(best); etat.Ajouter(planning[n.Cle], n); }
        }

        // 3. Amélioration locale (Σ facteur × charge² décroissante), sans jamais enfreindre une règle obligatoire
        bool Mobile(string key) => (ignorerVerrous || !v.Verrous.GetValueOrDefault(key)) && parCle.TryGetValue(key, out var p) && !p.Manuel
                                   && (mode == ModeSurveillance.Reequilibrer || string.IsNullOrEmpty(v.Planning.GetValueOrDefault(key)));
        double ChargeDe(string k) => etat.Charge.GetValueOrDefault(k);
        double Relative(string k) => ChargeDe(k) * F(k);
        var eligibles = profs.Where(t => t.ExcluAutoPlanning != true).ToList();

        // 3 a'. Recuit simulé : déplacements et échanges tirés au hasard (graine fixe, résultat reproductible, identique au site),
        //       en acceptant parfois une étape moins bonne pour sortir des blocages (épreuves simultanées : un enseignant moins
        //       chargé est souvent déjà pris au même moment). La meilleure répartition rencontrée est conservée.
        if (recuit) Recuire();
        void Recuire()
        {
            var keys = planning.Keys.Where(Mobile).ToList();
            if (keys.Count < 2 || eligibles.Count < 2) return;
            var graine = unchecked((int)0x9e3779b9);
            double Hasard()
            {
                unchecked
                {
                    graine += 0x6d2b79f5;
                    var t = (int)((uint)graine >> 15 ^ (uint)graine) * (1 | graine);
                    t = (t + (int)((uint)t >> 7 ^ (uint)t) * (61 | t)) ^ t;
                    return (uint)(t ^ (int)((uint)t >> 14)) / 4294967296.0;
                }
            }
            T Choisir<T>(List<T> l) => l[(int)Math.Floor(Hasard() * l.Count)];
            double Sq(string k, double l) => F(k) * l * l;
            var energie = 0.0;
            foreach (var t in eligibles) { var k = Norm(NomEnseignant(t)); energie += Sq(k, ChargeDe(k)); }
            var meilleureEnergie = energie;
            var meilleur = new Dictionary<string, string>(planning);
            var moyW = keys.Sum(k => Poids(parCle[k])) / keys.Count;
            var iterations = Math.Min(400_000, 3_000 * keys.Count);
            double t0 = 2 * moyW * moyW, t1 = 0.01 * moyW * moyW;
            for (var i = 0; i < iterations; i++)
            {
                var temp = t0 * Math.Pow(t1 / t0, (double)i / iterations);
                var p = Choisir(keys);
                var np = parCle[p];
                var from = planning[p]; var fk = Norm(from);
                if (!parNom.TryGetValue(fk, out var ta)) continue;
                double wp = Poids(np), la = ChargeDe(fk);
                double d;
                if (Hasard() < 0.5)
                {
                    // Déplacement du poste p vers un autre enseignant
                    var tb = Choisir(eligibles); var bk = Norm(NomEnseignant(tb));
                    if (bk == fk) continue;
                    var lb = ChargeDe(bk);
                    d = Sq(fk, la - wp) - Sq(fk, la) + Sq(bk, lb + wp) - Sq(bk, lb);
                    if (d > 0 && Hasard() >= Math.Exp(-d / temp)) continue;
                    etat.Retirer(from, np);
                    if (Ineligible(tb, np) is not null) { etat.Ajouter(from, np); continue; }
                    etat.Ajouter(NomEnseignant(tb), np);
                    planning[p] = NomEnseignant(tb);
                }
                else
                {
                    // Échange de deux postes entre deux enseignants
                    var q = Choisir(keys);
                    var nq = parCle[q];
                    var other = planning[q]; var bk = Norm(other);
                    if (bk == fk || !parNom.TryGetValue(bk, out var tb)) continue;
                    double wq = Poids(nq), lb = ChargeDe(bk);
                    d = Sq(fk, la - wp + wq) - Sq(fk, la) + Sq(bk, lb - wq + wp) - Sq(bk, lb);
                    if (d > 0 && Hasard() >= Math.Exp(-d / temp)) continue;
                    etat.Retirer(from, np); etat.Retirer(other, nq);
                    var okB = Ineligible(tb, np) is null;
                    if (okB) etat.Ajouter(other, np);
                    var okA = okB && Ineligible(ta, nq) is null;
                    if (!okA)
                    {
                        if (okB) etat.Retirer(other, np);
                        etat.Ajouter(from, np); etat.Ajouter(other, nq);
                        continue;
                    }
                    etat.Ajouter(from, nq);
                    planning[p] = other; planning[q] = from;
                }
                energie += d;
                if (energie < meilleureEnergie - 1e-6) { meilleureEnergie = energie; meilleur = new Dictionary<string, string>(planning); }
            }
            // Retour à la meilleure répartition rencontrée
            foreach (var k in keys) if (planning[k] != meilleur[k]) etat.Retirer(planning[k], parCle[k]);
            foreach (var k in keys) if (planning[k] != meilleur[k]) { planning[k] = meilleur[k]; etat.Ajouter(meilleur[k], parCle[k]); }
        }

        for (var pass = 0; pass < passes; pass++)
        {
            var ameliore = false;
            var keys = planning.Keys.Where(Mobile).OrderBy(k => k, Comparer<string>.Create((a, b) =>
            {
                var x = Relative(Norm(planning[b])).CompareTo(Relative(Norm(planning[a])));
                return x != 0 ? x : Cmp(a, b);
            })).ToList();
            foreach (var key in keys)
            {
                var n = parCle[key];
                var from = planning[key];
                var fk = Norm(from);
                var w = Poids(n);
                var lf = ChargeDe(fk);
                etat.Retirer(from, n);
                Enseignant? best = null; var bestDelta = -1e-9;
                foreach (var t in eligibles)
                {
                    var k = Norm(NomEnseignant(t));
                    if (k == fk) continue;
                    // variation de Σ f·charge² : f_t((lt + w)² − lt²) + f_d((ld − w)² − ld²)
                    var d = F(k) * (2 * w * ChargeDe(k) + w * w) + F(fk) * (w * w - 2 * w * lf);
                    if (d >= bestDelta) continue;
                    if (Ineligible(t, n) is not null) continue;
                    best = t; bestDelta = d;
                }
                if (best is not null) { planning[key] = NomEnseignant(best); etat.Ajouter(planning[key], n); ameliore = true; }
                else etat.Ajouter(from, n);
            }

            var assigned = new Dictionary<string, List<string>>();
            foreach (var k in planning.Keys.Where(Mobile))
            {
                var t = Norm(planning[k]);
                if (!assigned.TryGetValue(t, out var l)) assigned[t] = l = [];
                l.Add(k);
            }
            var ordre = assigned.Keys.OrderByDescending(Relative).ToList();
            var tous = eligibles.Select(t => Norm(NomEnseignant(t))).OrderBy(Relative).ToList();
            foreach (var a in ordre)
            {
                var echange = false;
                foreach (var b in tous)
                {
                    var gap = Relative(a) - Relative(b);
                    if (b == a || gap <= 0) break;
                    if (!parNom.TryGetValue(a, out var ta) || !parNom.TryGetValue(b, out var tb)) continue;
                    var ka = (assigned.GetValueOrDefault(a) ?? []).Where(k => planning.TryGetValue(k, out var x) && !string.IsNullOrEmpty(x) && Norm(x) == a).ToList();
                    var kb = (assigned.GetValueOrDefault(b) ?? []).Where(k => planning.TryGetValue(k, out var x) && !string.IsNullOrEmpty(x) && Norm(x) == b).ToList();
                    foreach (var p in ka)
                    {
                        var np = parCle[p];
                        foreach (var q in kb)
                        {
                            var nq = parCle[q];
                            var d = Poids(np) - Poids(nq);
                            if (d <= 0) continue;
                            var la = ChargeDe(a); var lb = ChargeDe(b);
                            if (F(a) * (d * d - 2 * d * la) + F(b) * (d * d + 2 * d * lb) >= 0) continue;
                            etat.Retirer(a, np); etat.Retirer(b, nq);
                            var okB = Ineligible(tb, np) is null;
                            if (okB) etat.Ajouter(b, np);
                            var okA = okB && Ineligible(ta, nq) is null;
                            if (okA)
                            {
                                etat.Ajouter(a, nq);
                                planning[p] = NomEnseignant(tb); planning[q] = NomEnseignant(ta);
                                ameliore = true;
                                echange = true;
                                break;
                            }
                            if (okB) etat.Retirer(b, np);
                            etat.Ajouter(a, np); etat.Ajouter(b, nq);
                        }
                        if (echange) break;
                    }
                    if (echange) break;
                }
            }
            if (!ameliore) break;
        }

        // 4. Rapport
        var changements = new List<ChangementSurveillance>();
        foreach (var key in v.Planning.Keys.Concat(planning.Keys).Distinct())
        {
            var avant = v.Planning.GetValueOrDefault(key) is { Length: > 0 } x ? x : null;
            var apres = planning.GetValueOrDefault(key) is { Length: > 0 } y ? y : null;
            if (avant != apres) changements.Add(new ChangementSurveillance(key, avant, apres));
        }
        var nonCouverts = needs.Where(n => !planning.ContainsKey(n.Cle) || string.IsNullOrEmpty(planning[n.Cle])).Select(n =>
        {
            var raisons = new Dictionary<string, int>();
            foreach (var t in profs)
            {
                var r = n.Manuel ? "Épreuve en planification manuelle" : Ineligible(t, n);
                if (r is not null) raisons[r] = raisons.GetValueOrDefault(r) + 1;
            }
            return new NonCouvert(n, raisons);
        }).ToList();
        return new ResultatSurveillance(planning, changements, Rapport(c, planning, needs, nonCouverts));
    }

    public static RapportSurveillance Rapport(ContexteSurveillance c, IReadOnlyDictionary<string, string> planning, List<Poste>? needs = null, List<NonCouvert>? nonCouverts = null)
    {
        needs ??= Besoins(c);
        var parCle = new Dictionary<string, Poste>();
        foreach (var n in needs) parCle[n.Cle] = n;
        var per = new Dictionary<string, (string Nom, int N, int M, int V, int VM)>();
        foreach (var t in c.Enseignants) per[Norm(NomEnseignant(t))] = (NomEnseignant(t), 0, 0, 0, 0);
        foreach (var (key, name) in planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            var w = FenetreCle(key, c.Session, parCle);
            if (w is null) continue;
            var k = Norm(name);
            if (!per.ContainsKey(k)) per[k] = (name, 0, 0, 0, 0);
            var r = per[k];
            per[k] = w.Volant ? (r.Nom, r.N, r.M, r.V + 1, r.VM + w.Duree) : (r.Nom, r.N + 1, r.M + w.Duree, r.V, r.VM);
        }
        var liste = per.Values.Select(r => new RapportEnseignant(r.Nom, r.N, r.M, r.V, r.VM)).OrderBy(r => r.Nom, Comparer<string>.Create(Cmp)).ToList();
        var covered = needs.Count(n => planning.TryGetValue(n.Cle, out var x) && !string.IsNullOrEmpty(x));
        var actifs = liste.Where(r => c.Enseignants.Any(t => Norm(NomEnseignant(t)) == Norm(r.Nom) && t.ExcluAutoPlanning != true)).Select(r => r.Minutes).ToList();
        return new RapportSurveillance(liste, liste.Where(r => r.Nombre + r.Volants == 0).Select(r => r.Nom).ToList(),
            nonCouverts ?? needs.Where(n => !planning.TryGetValue(n.Cle, out var x) || string.IsNullOrEmpty(x)).Select(n => new NonCouvert(n, [])).ToList(),
            needs.Count, covered, needs.Count > 0 ? (double)covered / needs.Count : 1, actifs.Count > 0 ? actifs.Min() : 0, actifs.Count > 0 ? actifs.Max() : 0);
    }

    /// <summary>Pourquoi un enseignant n'a aucune surveillance : la règle qui l'écarte de tous les postes, ou, s'il pouvait en
    /// prendre, le rappel que « Compléter » ne déplace jamais les affectations déjà faites.</summary>
    public static string MotifSansSurveillance(ContexteSurveillance c, Enseignant t, List<Poste>? needs = null)
    {
        if (t.ExcluAutoPlanning == true) return "Exclu de la planification automatique";
        if (t.MaxSurveillances == 0) return "Maximum fixé à 0 surveillance";
        needs ??= Besoins(c);
        var auto = needs.Where(n => !n.Manuel).ToList();
        if (auto.Count == 0) return "Aucun poste en planification automatique";
        var externe = OccupationsExternes(c).GetValueOrDefault(Norm(NomEnseignant(t))) ?? [];
        var places = Inscriptions.IndexSalles(c.Session.Distribution, c.Session.ParEpreuve);
        var raisons = new Dictionary<string, int>();
        var possibles = 0;
        foreach (var n in auto)
        {
            var r = RegleDisponibilite(t, n.Date, n.Debut, n.Fin)
                    ?? externe.Where(b => Chevauche(b.Date, b.Debut, b.Fin, n.Date, n.Debut, n.Fin)).Select(b => $"Déjà occupé : {b.Libelle}").FirstOrDefault()
                    ?? ConflitDiscipline(t, DisciplinesPoste(c.Session, n, places));
            if (r is null) possibles++;
            else raisons[r] = raisons.GetValueOrDefault(r) + 1;
        }
        if (possibles > 0) return $"Disponible pour {possibles} poste(s) : lancez « Équilibrer » (« Compléter » ne déplace pas les affectations existantes)";
        return string.Join(" · ", raisons.OrderByDescending(kv => kv.Value).Take(2).Select(kv => kv.Key));
    }

    /// <summary>Surveillances d'un enseignant (teacherDuties), triées par date et heure.</summary>
    public static List<Poste> SurveillancesDe(ContexteSurveillance c, string nom)
    {
        var parCle = new Dictionary<string, Poste>();
        foreach (var n in Besoins(c)) parCle[n.Cle] = n;
        return c.Session.Planning.Where(kv => !string.IsNullOrEmpty(kv.Value) && Norm(kv.Value) == Norm(nom))
            .Select(kv => FenetreCle(kv.Key, c.Session, parCle)).OfType<Poste>()
            .OrderBy(p => p.Date, StringComparer.Ordinal).ThenBy(p => p.Debut).ToList();
    }
}
