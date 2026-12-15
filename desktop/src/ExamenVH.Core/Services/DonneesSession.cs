using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;

namespace ExamenVH.Core.Services;

/// <summary>
/// Lecture et écriture des données de session conservées au format du site (Session.Donnees) :
/// répartition dans les salles (copies complètes des élèves, comme sur le site), verrous de répartition,
/// clés du planning des surveillances (préfixées par l'indice de l'épreuve).
/// </summary>
public static partial class DonneesSession
{
    public static JsonObject Objet(string? donnees) =>
        JsonNode.Parse(string.IsNullOrWhiteSpace(donnees) ? "{}" : donnees) as JsonObject ?? new JsonObject();

    /// <summary>Répartition : salle → identifiants des élèves (la « Zone Tampon » signifie « non placé »).</summary>
    public static Dictionary<string, List<string>> Distribution(string? donnees)
    {
        var d = new Dictionary<string, List<string>>();
        if (Objet(donnees)["distribution"] is not JsonObject o) return d;
        foreach (var (salle, liste) in o)
        {
            if (salle == Repartition.ZoneTampon || liste is not JsonArray a) continue;
            d[salle] = a.OfType<JsonObject>().Select(x => Id(x["id"])).Where(x => x.Length > 0).ToList();
        }
        return d;
    }

    private static string Id(JsonNode? n) => n is JsonValue v ? v.ToJsonString().Trim('"') : "";

    /// <summary>Remplace la répartition : chaque élève est recopié en entier (format du site).
    /// Un élève introuvable garde la copie qui figurait déjà dans le fichier.</summary>
    public static string AvecDistribution(string? donnees, IReadOnlyDictionary<string, List<string>> distribution, IEnumerable<Eleve> eleves)
    {
        var o = Objet(donnees);
        var anciens = new Dictionary<string, JsonObject>();
        if (o["distribution"] is JsonObject ad)
            foreach (var (_, l) in ad)
                foreach (var x in (l as JsonArray ?? []).OfType<JsonObject>()) anciens.TryAdd(Id(x["id"]), x);
        var parId = eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());
        var nd = new JsonObject();
        foreach (var (salle, ids) in distribution)
        {
            if (salle == Repartition.ZoneTampon) continue;
            var a = new JsonArray();
            foreach (var id in ids)
            {
                if (parId.TryGetValue(id, out var s)) a.Add(WebProject.EcrireEleve(s));
                else if (anciens.TryGetValue(id, out var x)) a.Add(x.DeepClone());
            }
            nd[salle] = a;
        }
        o["distribution"] = nd;
        return o.ToJsonString(WebProject.Camel);
    }

    public const string CleParEpreuve = "distributionParEpreuve";

    /// <summary>Répartitions propres à certaines épreuves (salle différente selon l'épreuve) : épreuve → salle → élèves.
    /// Propre à l'application : le site ne connaît qu'une salle par élève pour toute la session.</summary>
    public static Dictionary<string, Dictionary<string, List<string>>> ParEpreuve(string? donnees)
    {
        var r = new Dictionary<string, Dictionary<string, List<string>>>();
        if (Objet(donnees)[CleParEpreuve] is not JsonObject o) return r;
        foreach (var (exam, salles) in o)
        {
            if (salles is not JsonObject so) continue;
            var d = new Dictionary<string, List<string>>();
            foreach (var (salle, ids) in so)
                if (ids is JsonArray a) d[salle] = a.Select(Id).Where(x => x.Length > 0).ToList();
            r[exam] = d;
        }
        return r;
    }

    /// <summary>Enregistre (ou retire, si null) la répartition propre d'une épreuve.</summary>
    public static string AvecRepartitionEpreuve(string? donnees, string idEpreuve, IReadOnlyDictionary<string, List<string>>? distribution)
    {
        var o = Objet(donnees);
        var tout = o[CleParEpreuve] as JsonObject ?? new JsonObject();
        if (distribution is null) tout.Remove(idEpreuve);
        else
        {
            var d = new JsonObject();
            foreach (var (salle, ids) in distribution.Where(kv => kv.Key != Repartition.ZoneTampon && kv.Value.Count > 0))
                d[salle] = new JsonArray(ids.Select(i => (JsonNode)JsonValue.Create(i)!).ToArray());
            tout[idEpreuve] = d;
        }
        if (tout.Count == 0) o.Remove(CleParEpreuve); else o[CleParEpreuve] = tout;
        return o.ToJsonString(WebProject.Camel);
    }

    public static Dictionary<string, bool> VerrousRepartition(string? donnees)
    {
        var d = new Dictionary<string, bool>();
        if (Objet(donnees)["distributionLocks"] is JsonObject o)
            foreach (var (k, v) in o) d[k] = v?.GetValueKind() == System.Text.Json.JsonValueKind.True;
        return d;
    }

    /// <summary>Nombre de surveillances affectées (clés renseignées du planning) pour un indice d'épreuve.</summary>
    public static int Surveillances(string? donnees, IEnumerable<int> indices)
    {
        var set = indices.ToHashSet();
        if (Objet(donnees)["planning"] is not JsonObject p) return 0;
        return p.Count(kv => Renseigne(kv.Value) && Prefixe().Match(kv.Key) is { Success: true } m && set.Contains(int.Parse(m.Groups[1].Value)));
    }

    private static bool Renseigne(JsonNode? v) => v switch
    {
        null => false,
        JsonValue x when x.GetValueKind() is System.Text.Json.JsonValueKind.False or System.Text.Json.JsonValueKind.Null => false,
        JsonValue x when x.GetValueKind() == System.Text.Json.JsonValueKind.String => x.GetValue<string>().Length > 0,
        JsonValue x when x.GetValueKind() == System.Text.Json.JsonValueKind.Number => x.ToJsonString() != "0",
        _ => true,
    };

    /// <summary>
    /// Renumérote les clés du planning et de ses verrous quand la liste des épreuves change (replaceExams du site) :
    /// la clé « i_… » suit l'épreuve d'identifiant anciens[i] ; celles des épreuves supprimées sont retirées.
    /// </summary>
    public static string RenumeroterPlanning(string? donnees, IReadOnlyList<string> anciens, IReadOnlyList<string> nouveaux)
    {
        if (anciens.SequenceEqual(nouveaux)) return donnees ?? "{}";
        var o = Objet(donnees);
        var idx = new Dictionary<string, int>();
        for (var i = 0; i < nouveaux.Count; i++) idx.TryAdd(nouveaux[i], i);
        foreach (var cle in new[] { "planning", "planningLocks" })
        {
            if (o[cle] is not JsonObject rec) continue;
            var sortie = new JsonObject();
            foreach (var (k, v) in rec.ToList())
            {
                var m = Prefixe().Match(k);
                if (!m.Success) { sortie[k] = v?.DeepClone(); continue; }
                var i = int.Parse(m.Groups[1].Value);
                if (i < anciens.Count && idx.TryGetValue(anciens[i], out var ni)) sortie[$"{ni}_{m.Groups[2].Value}"] = v?.DeepClone();
            }
            o[cle] = sortie;
        }
        return o.ToJsonString(WebProject.Camel);
    }

    // ------------------------------------------------------------------ planning des surveillances

    /// <summary>Planning du site : clé → nom (les valeurs vides, nulles, 0 ou false ne comptent pas, comme sur le site).</summary>
    public static Dictionary<string, string> Planning(string? donnees, string cle = "planning")
    {
        var d = new Dictionary<string, string>();
        if (Objet(donnees)[cle] is not JsonObject o) return d;
        foreach (var (k, v) in o)
            if (Renseigne(v)) d[k] = v is JsonValue x && x.GetValueKind() == System.Text.Json.JsonValueKind.String ? x.GetValue<string>() : v!.ToJsonString();
        return d;
    }

    public static Dictionary<string, bool> VerrousPlanning(string? donnees)
    {
        var d = new Dictionary<string, bool>();
        if (Objet(donnees)["planningLocks"] is JsonObject o)
            foreach (var (k, v) in o) if (Renseigne(v)) d[k] = true;
        return d;
    }

    /// <summary>Remplace le planning ; une valeur inchangée garde sa forme d'origine dans le fichier.</summary>
    public static string AvecPlanning(string? donnees, IReadOnlyDictionary<string, string> planning)
    {
        var o = Objet(donnees);
        var ancien = o["planning"] as JsonObject ?? new JsonObject();
        var avant = Planning(donnees);
        var np = new JsonObject();
        foreach (var (k, v) in planning)
        {
            if (string.IsNullOrEmpty(v)) continue;
            np[k] = avant.TryGetValue(k, out var a) && a == v && ancien[k] is { } n ? n.DeepClone() : JsonValue.Create(v);
        }
        o["planning"] = np;
        return o.ToJsonString(WebProject.Camel);
    }

    public static string AvecVerrouPlanning(string? donnees, string cle, bool verrou)
    {
        var o = Objet(donnees);
        if (o["planningLocks"] is not JsonObject l) o["planningLocks"] = l = new JsonObject();
        if (verrou) l[cle] = true; else l.Remove(cle);
        return o.ToJsonString(WebProject.Camel);
    }

    public static JsonObject? Sous(string? donnees, string cle) => Objet(donnees)[cle] as JsonObject;

    // ------------------------------------------------------------------ réglages du site conservés

    public static int SeuilSalleSeparee(Etablissement e) =>
        Objet(e.AutresParametres)["papSeuilSalle"] is JsonValue v && double.TryParse(v.ToJsonString(), System.Globalization.CultureInfo.InvariantCulture, out var d) && d >= 1
            ? (int)d : Repartition.SeuilParDefaut;

    public static void FixerSeuilSalleSeparee(Etablissement e, int seuil)
    {
        var o = Objet(e.AutresParametres);
        o["papSeuilSalle"] = Math.Max(1, seuil);
        e.AutresParametres = o.ToJsonString(WebProject.Camel);
    }

    /// <summary>Option « ne pas mélanger les classes » de la répartition (réglage partagé avec le site : config.classesSeparees).</summary>
    public static bool ClassesSeparees(Etablissement e) =>
        Objet(e.AutresParametres)["classesSeparees"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    public static void FixerClassesSeparees(Etablissement e, bool oui)
    {
        var o = Objet(e.AutresParametres);
        o["classesSeparees"] = oui;
        e.AutresParametres = o.ToJsonString(WebProject.Camel);
    }

    public static int SurveillantsParDefaut(Etablissement e) =>
        Objet(e.AutresParametres)["nbSurv"] is JsonValue v && double.TryParse(v.ToJsonString(), System.Globalization.CultureInfo.InvariantCulture, out var d) && d >= 1 ? (int)d : 2;

    [GeneratedRegex(@"^(\d+)_(.*)$", RegexOptions.Singleline)] private static partial Regex Prefixe();
}
