using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ExamenVH.Core.EnLigne;

/// <summary>
/// Découpage du projet (format du site) en parties synchronisées séparément, identique au site
/// (src/cloud/parts.ts) : meta (paramètres, liste des sessions), salles, enseignants, journal,
/// et une partie « session~clé » par session. La session ouverte reste propre à chaque poste.
/// </summary>
public static class Parties
{
    public const string Meta = "meta";
    public const string Salles = "salles";
    public const string Enseignants = "enseignants";
    public const string Journal = "journal";
    public const string Supprimee = "supprime";
    private const string PrefixeSession = "session~";

    private static readonly string[] ChampsSession =
    [
        "students", "distribution", "planning", "oralPlanning", "oralConfig", "exams", "corrections", "locked",
        "specialtyTLE", "planningLocks", "distributionLocks", "session", "incidents", "orals", "distributionParEpreuve",
    ];

    private static readonly JsonSerializerOptions Compact = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false,
    };

    public static string IdSession(string cle) => PrefixeSession + EncoderComposant(cle).Replace(".", "%2E");

    public static string? CleSession(string id) =>
        id.StartsWith(PrefixeSession, StringComparison.Ordinal) ? Uri.UnescapeDataString(id[PrefixeSession.Length..]) : null;

    public static string Libelle(string id) => CleSession(id) is { } k ? $"Session « {k} »" : id switch
    {
        Meta => "Paramètres de l'établissement",
        Salles => "Salles",
        Enseignants => "Enseignants",
        Journal => "Journal",
        _ => id,
    };

    /// <summary>Même codage que encodeURIComponent (JavaScript).</summary>
    public static string EncoderComposant(string s)
    {
        var sb = new StringBuilder();
        foreach (var b in Encoding.UTF8.GetBytes(s))
        {
            var c = (char)b;
            if (b < 128 && (char.IsAsciiLetterOrDigit(c) || "-_.!~*'()".Contains(c))) sb.Append(c);
            else sb.Append('%').Append(b.ToString("X2"));
        }
        return sb.ToString();
    }

    public static string Texte(JsonNode? n) => n?.ToJsonString(Compact) ?? "null";

    /// <summary>Parties du projet (sans le journal : l'application Windows garde son propre journal).</summary>
    public static Dictionary<string, string> Decouper(JsonObject projet, bool avecJournal = false)
    {
        var datasets = projet["datasets"] as JsonObject ?? new JsonObject();
        var cles = datasets.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal).ToList();
        var meta = new JsonObject
        {
            ["config"] = projet["config"]?.DeepClone(),
            ["schemaVersion"] = projet["schemaVersion"]?.DeepClone(),
            ["datasetKeys"] = new JsonArray(cles.Select(k => (JsonNode?)JsonValue.Create(k)).ToArray()),
        };
        var r = new Dictionary<string, string>
        {
            [Meta] = Texte(meta),
            [Salles] = Texte(projet["rooms"] ?? new JsonArray()),
            [Enseignants] = Texte(projet["teachers"] ?? new JsonArray()),
        };
        if (avecJournal) r[Journal] = Texte(projet["audit"] ?? new JsonArray());
        foreach (var k in cles) r[IdSession(k)] = Texte(datasets[k]);
        return r;
    }

    /// <summary>
    /// Applique des parties reçues au projet (format du site). Une valeur null supprime la session ;
    /// une session absente de la liste « meta » est retirée. La session ouverte est gardée si elle existe encore.
    /// </summary>
    public static JsonObject Appliquer(JsonObject projet, IReadOnlyDictionary<string, string?> parties)
    {
        var p = (JsonObject)projet.DeepClone();
        var datasets = p["datasets"] as JsonObject ?? new JsonObject();
        p["datasets"] = datasets;
        if (parties.TryGetValue(Salles, out var salles) && salles is not null) p["rooms"] = JsonNode.Parse(salles);
        if (parties.TryGetValue(Enseignants, out var ens) && ens is not null) p["teachers"] = JsonNode.Parse(ens);
        if (parties.TryGetValue(Journal, out var j) && j is not null) p["audit"] = JsonNode.Parse(j);
        foreach (var (id, json) in parties)
        {
            if (CleSession(id) is not { } cle) continue;
            if (json is null) datasets.Remove(cle);
            else datasets[cle] = JsonNode.Parse(json);
        }
        if (parties.TryGetValue(Meta, out var m) && m is not null && JsonNode.Parse(m) is JsonObject meta)
        {
            p["config"] = meta["config"]?.DeepClone();
            if (meta["schemaVersion"]?.GetValue<int>() is int v && v > (p["schemaVersion"]?.GetValue<int>() ?? 0)) p["schemaVersion"] = v;
            var garder = (meta["datasetKeys"] as JsonArray ?? []).Select(x => x?.GetValue<string>()).ToHashSet();
            foreach (var k in datasets.Select(kv => kv.Key).Where(k => !garder.Contains(k)).ToList()) datasets.Remove(k);
        }
        // Vue « à plat » de la session ouverte (lue en priorité par la reprise) alignée sur la session
        var ui = p["uiState"] as JsonObject ?? new JsonObject();
        p["uiState"] = ui;
        var active = ui["activeDataset"]?.GetValue<string>();
        if (active is null || datasets[active] is null) active = datasets.Select(kv => kv.Key).OrderBy(k => k, StringComparer.Ordinal).FirstOrDefault();
        foreach (var f in ChampsSession) p.Remove(f);
        if (active is not null)
        {
            ui["activeDataset"] = active;
            if (datasets[active] is JsonObject ds) foreach (var (k, val) in ds) p[k] = val?.DeepClone();
        }
        return p;
    }

    /// <summary>Empreinte identique à hashText (site) : 53 bits sur les unités UTF-16, plus la longueur.</summary>
    public static string Empreinte(string s)
    {
        unchecked
        {
            int h1 = (int)0xdeadbeef, h2 = 0x41c6ce57;
            foreach (var ch in s)
            {
                h1 = Imul(h1 ^ ch, (int)2654435761u);
                h2 = Imul(h2 ^ ch, 1597334677);
            }
            h1 = Imul(h1 ^ (int)((uint)h1 >> 16), (int)2246822507u) ^ Imul(h2 ^ (int)((uint)h2 >> 13), (int)3266489909u);
            h2 = Imul(h2 ^ (int)((uint)h2 >> 16), (int)2246822507u) ^ Imul(h1 ^ (int)((uint)h1 >> 13), (int)3266489909u);
            var v = ((ulong)(uint)(h2 & 2097151) << 32) + (uint)h1;
            return v.ToString("x").PadLeft(14, '0') + "-" + s.Length.ToString("x");
        }
    }

    private static int Imul(int a, int b) => unchecked((int)((uint)a * (uint)b));

    /// <summary>Morceaux de 300 000 caractères au plus (≤ 900 Ko en UTF-8), sans couper un caractère.</summary>
    public static List<string> Morceaux(string s, int taille = 300_000)
    {
        var r = new List<string>();
        var i = 0;
        while (i < s.Length)
        {
            var fin = Math.Min(i + taille, s.Length);
            if (fin < s.Length && char.IsHighSurrogate(s[fin - 1])) fin--;
            r.Add(s[i..fin]);
            i = fin;
        }
        if (r.Count == 0) r.Add("");
        return r;
    }

    /// <summary>Projet sans données saisies (poste neuf) : la version du serveur est prise sans demander.</summary>
    public static bool Vierge(JsonObject projet)
    {
        static int N(JsonNode? n) => n is JsonArray a ? a.Count : 0;
        if (N(projet["rooms"]) > 0 || N(projet["teachers"]) > 0) return false;
        foreach (var (_, d) in projet["datasets"] as JsonObject ?? [])
            if (d is JsonObject ds && (N(ds["students"]) > 0 || N(ds["exams"]) > 0)) return false;
        return true;
    }
}
