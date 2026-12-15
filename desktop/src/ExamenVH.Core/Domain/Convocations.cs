using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Ligne d'une convocation (ConvocationLine du site) : épreuve, date, début, fin, salle.</summary>
public sealed record LigneConvocation(string Epreuve, string Date, string Debut, string Fin, string Salle);

/// <summary>Empreintes des convocations (Fingerprints du site) : élève → empreinte, enseignant → empreinte.</summary>
public sealed record Empreintes(Dictionary<string, string> Eleves, Dictionary<string, string> Enseignants);

/// <summary>
/// Contenu des convocations et empreintes de version (src/domain/versions.ts).
/// Une empreinte résume le contenu exact d'une convocation ; en comparant les empreintes publiées aux
/// empreintes actuelles, on sait quelles convocations sont devenues obsolètes.
/// </summary>
public static class Convocations
{
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
    internal static int Comparer(string? a, string? b) => Fr.Compare(a ?? "", b ?? "", CompareOptions.None);
    private static string T(JsonNode? n) => Surveillance.Txt(n);
    private static IEnumerable<JsonObject> Objets(JsonNode? n) => (n as JsonArray ?? []).OfType<JsonObject>();
    private static double Num(JsonNode? n) => n is JsonValue v && double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? d : 0;

    /// <summary>Hachage FNV-1a 32 bits sur les unités UTF-16 (hash du site), en 8 chiffres hexadécimaux.</summary>
    public static string Hash(string s)
    {
        var h = 0x811c9dc5u;
        foreach (var c in s) { h ^= c; h = unchecked(h * 0x01000193u); }
        return h.ToString("x8", CultureInfo.InvariantCulture);
    }

    /// <summary>Sérialisation identique à JSON.stringify pour une chaîne.</summary>
    internal static void Json(StringBuilder b, string s)
    {
        b.Append('"');
        foreach (var c in s)
        {
            switch (c)
            {
                case '"': b.Append("\\\""); break;
                case '\\': b.Append("\\\\"); break;
                case '\b': b.Append("\\b"); break;
                case '\f': b.Append("\\f"); break;
                case '\n': b.Append("\\n"); break;
                case '\r': b.Append("\\r"); break;
                case '\t': b.Append("\\t"); break;
                default:
                    if (c < 0x20) b.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    else b.Append(c);
                    break;
            }
        }
        b.Append('"');
    }

    /// <summary>JSON.stringify(lines) du site.</summary>
    public static string Json(IEnumerable<LigneConvocation> lignes)
    {
        var b = new StringBuilder("[");
        var first = true;
        foreach (var l in lignes)
        {
            if (!first) b.Append(',');
            first = false;
            b.Append("{\"epreuve\":"); Json(b, l.Epreuve);
            b.Append(",\"date\":"); Json(b, l.Date);
            b.Append(",\"debut\":"); Json(b, l.Debut);
            b.Append(",\"fin\":"); Json(b, l.Fin);
            b.Append(",\"salle\":"); Json(b, l.Salle);
            b.Append('}');
        }
        return b.Append(']').ToString();
    }

    private static List<LigneConvocation> Trier(IEnumerable<LigneConvocation> l) =>
        l.OrderBy(x => x.Date, Comparer<string>.Create(Comparer)).ThenBy(x => x.Debut, Comparer<string>.Create(Comparer)).ToList();

    /// <summary>Passage d'un candidat à un oral par examen (studentOralPassages).</summary>
    public sealed record PassageOral(string Type, string Date, int Debut, int Fin, string Salle, int? DebutPreparation, int? Accueil);

    public static List<PassageOral> PassagesOraux(JsonObject? orals, string idEleve)
    {
        var o = new List<PassageOral>();
        if (orals?["eaf"] is JsonObject eaf)
        {
            var juries = Objets(eaf["juries"]).ToList();
            foreach (var p in Objets(eaf["passages"]).Where(p => T(p["studentId"]) == idEleve))
            {
                var j = juries.FirstOrDefault(x => T(x["id"]) == T(p["juryId"]));
                var start = Inscriptions.MinutesSur(T(p["passage"]));
                var prep = (int)Num(eaf["prep"]);
                o.Add(new("eaf", T(p["date"]), start, start + (int)Num(eaf["passage"]), j is null ? "" : T(j["room"]), start - prep, start - prep - (int)Num(eaf["accueilBefore"])));
            }
        }
        if (orals?["dnb"] is JsonObject dnb)
        {
            var creneaux = Objets(dnb["creneaux"]).ToList();
            foreach (var p in Objets(dnb["passages"]).Where(p => T(p["studentId"]) == idEleve))
            {
                var ci = (int)Num(p["creneau"]);
                if (ci < 0 || ci >= creneaux.Count) continue;
                var c = creneaux[ci];
                o.Add(new("dnb", T(p["date"]), Inscriptions.MinutesSur(T(c["start"])), Inscriptions.MinutesSur(T(c["end"])), T(p["room"]), null, null));
            }
        }
        return o;
    }

    /// <summary>Missions d'oral regroupées par type, journée et salle (groupedDuties).</summary>
    public sealed record MissionsGroupees(string Type, string Date, string Salle, int Debut, int Fin, int Nombre);

    public static List<MissionsGroupees> Regrouper(IEnumerable<MissionOral> missions, string nom)
    {
        var groupes = new List<MissionsGroupees>();
        var index = new Dictionary<string, int>();
        foreach (var d in missions.Where(d => Surveillance.Norm(d.Nom) == Surveillance.Norm(nom)))
        {
            var k = $"{d.Type}|{d.Date}|{d.Salle}";
            if (index.TryGetValue(k, out var i))
            {
                var g = groupes[i];
                groupes[i] = g with { Debut = Math.Min(g.Debut, d.Debut), Fin = Math.Max(g.Fin, d.Fin), Nombre = g.Nombre + 1 };
            }
            else { index[k] = groupes.Count; groupes.Add(new(d.Type, d.Date, d.Salle, d.Debut, d.Fin, 1)); }
        }
        return groupes.OrderBy(g => g.Date, Comparer<string>.Create(Comparer)).ThenBy(g => g.Debut).ToList();
    }

    /// <summary>Convocation d'un candidat (studentConvocation) : écrits, ancien module d'oraux, oraux par examen.</summary>
    public static List<LigneConvocation> Eleve(VueSurveillance v, Eleve s)
    {
        var rooms = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var lignes = new List<LigneConvocation>();
        foreach (var e in v.Epreuves)
            foreach (var w in Inscriptions.FenetresCandidat(s, e))
                lignes.Add(new(e.Nom, w.Date, Inscriptions.FmtHHMM(w.Debut), Inscriptions.FmtHHMM(w.Fin), Inscriptions.SalleDe(s.Id, e, rooms) is { Length: > 0 } x ? x : "À définir"));
        if (v.OralConfig is { } oc)
            foreach (var j in Objets(oc["juries"]))
                foreach (var sl in Objets(j["slots"]))
                    if (T(sl["studentId"]) == s.Id)
                        lignes.Add(new($"Oral ({T(oc["type"])})", T(sl["date"]), Inscriptions.FmtHHMM(Inscriptions.MinutesSur(T(sl["start"])) - (int)Num(oc["durationPrep"])), T(sl["end"]),
                            T(j["room"]) is { Length: > 0 } r ? r : T(j["name"])));
        foreach (var p in PassagesOraux(v.Oraux, s.Id))
            lignes.Add(new(Oraux.Libelles[p.Type], p.Date, Inscriptions.FmtHHMM(p.Accueil ?? p.Debut), Inscriptions.FmtHHMM(p.Fin), p.Salle.Length > 0 ? p.Salle : "À définir"));
        return Trier(lignes);
    }

    /// <summary>Convocation d'un enseignant (teacherConvocation) : surveillances, jurys de l'ancien module, oraux par examen.</summary>
    public static List<LigneConvocation> Enseignant(ContexteSurveillance c, string nom)
    {
        var lignes = Surveillance.SurveillancesDe(c, nom)
            .Select(n => new LigneConvocation(n.Epreuve, n.Date, Inscriptions.FmtHHMM(n.Debut), Inscriptions.FmtHHMM(n.Fin), n.Salle is { Length: > 0 } r ? r : "Volant")).ToList();
        if (c.Session.OralConfig is { } oc)
            foreach (var j in Objets(oc["juries"]))
            {
                if (!(j["teachers"] as JsonArray ?? []).Any(t => T(t).ToUpperInvariant() == nom.ToUpperInvariant())) continue;
                var parDate = new List<(string Date, int Debut, int Fin)>();
                foreach (var sl in Objets(j["slots"]))
                {
                    var d = T(sl["date"]);
                    int st = Inscriptions.MinutesSur(T(sl["start"])), en = Inscriptions.MinutesSur(T(sl["end"]));
                    var i = parDate.FindIndex(x => x.Date == d);
                    if (i < 0) parDate.Add((d, st, en));
                    else parDate[i] = (d, Math.Min(parDate[i].Debut, st), Math.Max(parDate[i].Fin, en));
                }
                foreach (var w in parDate)
                    lignes.Add(new($"Jury {T(j["name"])}", w.Date, Inscriptions.FmtHHMM(w.Debut), Inscriptions.FmtHHMM(w.Fin), T(j["room"])));
            }
        foreach (var g in Regrouper(Oraux.Missions(c.Session.Oraux), nom))
            lignes.Add(new($"Jury {Oraux.Libelles[g.Type]} ({g.Nombre} passage{(g.Nombre > 1 ? "s" : "")})", g.Date, Inscriptions.FmtHHMM(g.Debut), Inscriptions.FmtHHMM(g.Fin), g.Salle));
        return Trier(lignes);
    }

    /// <summary>Empreintes actuelles de toutes les convocations (computeFingerprints).</summary>
    public static Empreintes Calculer(ContexteSurveillance c)
    {
        var el = new Dictionary<string, string>();
        foreach (var s in c.Session.Eleves)
        {
            var l = Eleve(c.Session, s);
            if (l.Count > 0) el[s.Id] = Hash(Json(l));
        }
        var en = new Dictionary<string, string>();
        foreach (var t in c.Enseignants)
        {
            var nom = Surveillance.NomEnseignant(t);
            var l = Enseignant(c, nom);
            if (l.Count > 0) en[nom] = Hash(Json(l));
        }
        return new(el, en);
    }

    /// <summary>Convocations dont le contenu a changé (ou qui sont apparues ou disparues) depuis la référence (obsoleteConvocations).</summary>
    public static (List<string> Eleves, List<string> Enseignants) Obsoletes(Empreintes reference, Empreintes actuelles)
    {
        static List<string> Diff(Dictionary<string, string> a, Dictionary<string, string> b) =>
            a.Keys.Concat(b.Keys).Distinct().Where(k => a.GetValueOrDefault(k) != b.GetValueOrDefault(k)).OrderBy(k => k, StringComparer.Ordinal).ToList();
        return (Diff(reference.Eleves, actuelles.Eleves), Diff(reference.Enseignants, actuelles.Enseignants));
    }

    /// <summary>Lecture des empreintes stockées dans les informations de session (generatedFingerprints du site).</summary>
    public static Empreintes Lire(JsonNode? n)
    {
        static Dictionary<string, string> D(JsonNode? x) => (x as JsonObject ?? []).Where(kv => kv.Value is not null).ToDictionary(kv => kv.Key, kv => Surveillance.Txt(kv.Value));
        return new(D(n?["students"]), D(n?["teachers"]));
    }

    public static JsonObject Ecrire(Empreintes e)
    {
        var s = new JsonObject(); foreach (var (k, v) in e.Eleves) s[k] = v;
        var t = new JsonObject(); foreach (var (k, v) in e.Enseignants) t[k] = v;
        return new JsonObject { ["students"] = s, ["teachers"] = t };
    }
}
