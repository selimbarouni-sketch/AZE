using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Contenu complet du projet, au format des tables.</summary>
public sealed class ProjetDonnees
{
    public Etablissement Etablissement { get; set; } = new();
    public List<Amenagement> Amenagements { get; } = [];
    public List<Salle> Salles { get; } = [];
    public List<Enseignant> Enseignants { get; } = [];
    public List<Session> Sessions { get; } = [];
    public List<Eleve> Eleves { get; } = [];
    public List<Epreuve> Epreuves { get; } = [];
    public List<StageCandidat> StageCandidats { get; } = [];
    public string SessionActive { get; set; } = "";
    /// <summary>Verrous d'édition du site (élèves, salles, enseignants…), JSON.</summary>
    public string Verrous { get; set; } = "{}";
    public List<JournalEntry> JournalSite { get; } = [];
    public List<string> Notes { get; } = [];
}

/// <summary>
/// Reprise du fichier « Sauvegarder Projet » (.json) de l'application web, et export dans le même format.
/// Reprend les migrations du site (src/domain/store.ts migrateDb, schéma 5) et ne perd aucune donnée :
/// les champs non encore repris en tables sont conservés tels quels et réécrits à l'export.
/// </summary>
public static class WebProject
{
    public const int SchemaVersion = 5;

    internal static readonly JsonSerializerOptions Camel = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private static readonly string[] DatasetFields =
    [
        "students", "distribution", "planning", "oralPlanning", "oralConfig", "exams", "corrections", "locked",
        "specialtyTLE", "planningLocks", "distributionLocks", "session", "incidents", "orals",
    ];

    // ------------------------------------------------------------------ lecture

    /// <summary>Vérifie que le fichier est une sauvegarde du site (config, rooms, teachers).</summary>
    public static JsonObject Parse(string json)
    {
        JsonNode? n;
        try { n = JsonNode.Parse(json, documentOptions: new JsonDocumentOptions { AllowTrailingCommas = true }); }
        catch (JsonException) { throw new InvalidDataException("Ce fichier n'est pas un fichier JSON lisible."); }
        if (n is not JsonObject o || o["config"] is not JsonObject || o["rooms"] is not JsonArray || o["teachers"] is not JsonArray)
            throw new InvalidDataException("Ce fichier n'est pas une sauvegarde valide de l'application.");
        return o;
    }

    public static ProjetDonnees Import(string json, Func<DateTime>? maintenant = null) => Import(Parse(json), maintenant);

    public static ProjetDonnees Import(JsonObject source, Func<DateTime>? maintenant = null)
    {
        var db = (JsonObject)source.DeepClone();
        var notes = new List<string>();
        Normaliser(db);
        Migrer(db, notes);

        var p = new ProjetDonnees();
        p.Notes.AddRange(notes);
        var config = (JsonObject)db["config"]!;
        LireConfig(config, p);

        var i = 0;
        foreach (var r in Arr(db["rooms"])) p.Salles.Add(LireSalle((JsonObject)r!, i++));
        i = 0;
        foreach (var t in Arr(db["teachers"])) p.Enseignants.Add(LireEnseignant((JsonObject)t!, i++));

        var ui = db["uiState"] as JsonObject;
        var active = Str(ui?["activeDataset"]) ?? "";
        p.Verrous = (ui?["locked"] as JsonObject)?.ToJsonString() ?? "{}";

        var datasets = (JsonObject)db["datasets"]!;
        if (active.Length > 0)
        {
            // Les champs du site sont relus au premier niveau ; les autres clés de la session active (ex. répartition par épreuve) sont gardées
            var actif = PickDataset(db);
            if (datasets[active] is JsonObject ancien)
                foreach (var (k, v) in ancien) if (!actif.ContainsKey(k) && !DatasetFields.Contains(k)) actif[k] = v?.DeepClone();
            datasets[active] = actif;
        }
        var ordre = 0;
        foreach (var (key, node) in datasets)
        {
            if (node is not JsonObject ds) continue;
            LireDataset(key, ds, ordre++, p, Str(config["year"]) ?? "");
        }
        p.SessionActive = p.Sessions.Any(s => s.Id == active) ? active : p.Sessions.FirstOrDefault()?.Id ?? "";

        foreach (var a in Arr(db["audit"]))
        {
            if (a is not JsonObject e) continue;
            var at = DateTime.TryParse(Str(e["at"]), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var d)
                ? d.ToLocalTime() : (maintenant ?? (() => DateTime.Now))();
            var details = Str(e["details"]) ?? "";
            var by = Str(e["by"]);
            p.JournalSite.Add(new JournalEntry
            {
                Horodatage = at,
                Action = Couper(Str(e["action"]) ?? "Action", 40),
                Objet = Couper(Str(e["dataset"]) ?? "", 200),
                Details = details + (by is null ? "" : $" (site web, par {by})"),
            });
        }
        return p;
    }

    /// <summary>Ancien format sans « datasets » (src/App.tsx loadInitialDb) et valeurs initiales du site.</summary>
    private static void Normaliser(JsonObject db)
    {
        if (db["datasets"] is not JsonObject)
        {
            if (db["datasets"] is null && (db["students"] is not null || db["exams"] is not null))
            {
                var activeType = Str((db["config"] as JsonObject)?["examType"]) ?? "DNB Blanc";
                var ds = new JsonObject
                {
                    ["students"] = db["students"]?.DeepClone() ?? new JsonArray(),
                    ["distribution"] = db["distribution"]?.DeepClone() ?? new JsonObject(),
                    ["planning"] = db["planning"]?.DeepClone() ?? new JsonObject(),
                    ["oralPlanning"] = db["oralPlanning"]?.DeepClone() ?? new JsonObject(),
                    ["exams"] = db["exams"]?.DeepClone() ?? new JsonArray(),
                    ["corrections"] = db["corrections"]?.DeepClone() ?? new JsonObject { ["settings"] = new JsonObject(), ["lots"] = new JsonObject() },
                    ["locked"] = (db["uiState"] as JsonObject)?["locked"]?.DeepClone() ?? DefaultLocked(),
                };
                db["datasets"] = new JsonObject { [activeType] = ds };
                var ui = db["uiState"] as JsonObject ?? new JsonObject();
                ui["activeDataset"] = activeType;
                db["uiState"] = ui;
            }
            else
            {
                db["datasets"] = new JsonObject { ["Examens blancs"] = EmptyDataset("Examens blancs", "", "MIXTE", StatutsSession.Preparation) };
                db["uiState"] ??= new JsonObject { ["activeDataset"] = "Examens blancs", ["locked"] = new JsonObject { ["teachers"] = false, ["rooms"] = false } };
            }
        }
        db["uiState"] ??= new JsonObject();
        var cfg = (JsonObject)db["config"]!;
        cfg["director"] ??= new JsonObject { ["civ"] = "Le chef d'établissement", ["name"] = "" };
        cfg["labels"] ??= JsonSerializer.SerializeToNode(Amenagement.ParDefaut().Select(a => new { id = a.Id, code = a.Code, color = a.Couleur, name = a.Nom }));
    }

    private static JsonObject DefaultLocked() => new()
    {
        ["students"] = false, ["rooms"] = false, ["teachers"] = false, ["distrib"] = false, ["grades"] = false, ["simul"] = false,
    };

    public static JsonObject EmptyDataset(string label, string year, string examType, string status) => new()
    {
        ["students"] = new JsonArray(), ["distribution"] = new JsonObject(), ["planning"] = new JsonObject(),
        ["oralPlanning"] = new JsonObject(), ["exams"] = new JsonArray(),
        ["corrections"] = new JsonObject { ["settings"] = new JsonObject(), ["lots"] = new JsonObject() },
        ["locked"] = DefaultLocked(), ["planningLocks"] = new JsonObject(), ["distributionLocks"] = new JsonObject(),
        ["session"] = new JsonObject { ["label"] = label, ["year"] = year, ["examType"] = examType, ["status"] = status },
        ["incidents"] = new JsonArray(),
    };

    private static JsonObject PickDataset(JsonObject db)
    {
        var o = new JsonObject();
        foreach (var f in DatasetFields)
            if (db[f] is { } v) o[f] = v.DeepClone();
        return o;
    }

    // ------------------------------------------------------------------ migrations du site (schéma 1 → 5)

    private static void Migrer(JsonObject db, List<string> notes)
    {
        var v = (int?)Num(db["schemaVersion"]) ?? 1;
        if (v >= SchemaVersion) return;
        if (v <= 1) ToV2(db, notes);
        if (v <= 2) ToV3(db);
        if (v <= 3) ToV4(db, notes);
        ToV5(db, notes);
        if (notes.Count == 0) notes.Add("Données mises à jour vers le nouveau format (aucune perte).");
    }

    private static int _seq;
    public static string NewExamId() =>
        $"ex_{ToBase36(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds())}_{ToBase36(Interlocked.Increment(ref _seq))}";

    private static string ToBase36(long n)
    {
        const string digits = "0123456789abcdefghijklmnopqrstuvwxyz";
        if (n == 0) return "0";
        var s = "";
        while (n > 0) { s = digits[(int)(n % 36)] + s; n /= 36; }
        return s;
    }

    private static void ToV2(JsonObject db, List<string> notes)
    {
        var cfg = (JsonObject)db["config"]!;
        var ui = (JsonObject)db["uiState"]!;
        var active = Str(ui["activeDataset"]) ?? Str(cfg["examType"]) ?? "DNB Blanc";
        var datasets = (JsonObject)db["datasets"]!;

        JsonObject Fix(string name, JsonObject d)
        {
            foreach (var e in Arr(d["exams"]).OfType<JsonObject>())
                if (string.IsNullOrEmpty(Str(e["id"]))) e["id"] = NewExamId();
            var (planning, fixedCount) = NormalizeVolantKeys(d["planning"] as JsonObject ?? new JsonObject());
            if (fixedCount > 0) notes.Add($"{name} : {fixedCount} affectation(s) de volants rendues visibles (clés corrigées).");
            d["planning"] = planning;
            d["planningLocks"] ??= new JsonObject();
            d["distributionLocks"] ??= new JsonObject();
            d["incidents"] ??= new JsonArray();
            d["session"] ??= DefaultMeta(name, Str(cfg["year"]) ?? "", d);
            return d;
        }

        var flat = Fix(active, PickDataset(db));
        foreach (var f in DatasetFields) if (flat[f] is { } x) db[f] = x.DeepClone();
        foreach (var name in datasets.Select(kv => kv.Key).ToList())
            if (name != active && datasets[name] is JsonObject d) Fix(name, d);
        datasets[active] = flat.DeepClone();

        foreach (var t in Arr(db["teachers"]).OfType<JsonObject>())
        {
            var n = $"{Str(t["nom"])} {Str(t["prenom"])}".ToUpperInvariant();
            if ((n.Contains("ADDAD") || n.Contains("HAJ YEDDER")) && t["excludeFromAutoPlanning"] is null)
            {
                notes.Add($"{Str(t["nom"])} {Str(t["prenom"])} : exclusion de l'auto-planning conservée (désormais réglable dans Équipe).");
                t["excludeFromAutoPlanning"] = true;
            }
        }
        cfg["nbVolants"] ??= 2;
        cfg["ruleNoOwnSubject"] ??= true;
        cfg["minBreakBetweenSurv"] ??= 0;
        db["audit"] ??= new JsonArray();
        ui["activeDataset"] = active;
        db["schemaVersion"] = 2;
    }

    public static JsonObject DefaultMeta(string name, string year, JsonObject? d = null)
    {
        var n = name.ToUpperInvariant();
        var type = n.Contains("DNB") && !n.Contains("BAC") ? "DNB" : n.Contains("BAC") && !n.Contains("DNB") ? "BAC"
            : n.Contains("EAF") && !n.Contains("BAC") ? "EAF" : "MIXTE";
        var dates = Arr(d?["exams"]).OfType<JsonObject>().Select(e => Str(e["date"])).Where(x => !string.IsNullOrEmpty(x)).Order(StringComparer.Ordinal).ToList();
        var meta = new JsonObject { ["label"] = name, ["year"] = year, ["examType"] = type, ["status"] = StatutsSession.Preparation };
        if (dates.Count > 0) { meta["startDate"] = dates[0]; meta["endDate"] = dates[^1]; }
        return meta;
    }

    /// <summary>Clés de volants de l'ancien auto-planning (src/domain/planningKeys.ts).</summary>
    public static (JsonObject Planning, int Fixed) NormalizeVolantKeys(JsonObject planning)
    {
        var o = new JsonObject();
        var fixedCount = 0;
        foreach (var (k, v) in planning)
        {
            var parts = k.Split('_');
            if (parts.Length == 4 && parts[1] == "VOLANT")
            {
                var nk = $"{ParseIntJs(parts[0])}_VOLANT_std_{ParseIntJs(parts[2]) ?? 0}_{ParseIntJs(parts[3]) ?? 0}";
                if (o[nk] is null && !planning.ContainsKey(nk)) { o[nk] = v?.DeepClone(); fixedCount++; }
                continue;
            }
            o[k] = v?.DeepClone();
        }
        return (o, fixedCount);
    }

    private static int? ParseIntJs(string s)
    {
        var digits = new string(s.TrimStart().TakeWhile((c, i) => char.IsAsciiDigit(c) || (i == 0 && c == '-')).ToArray());
        return int.TryParse(digits, out var n) ? n : null;
    }

    private static void ToV3(JsonObject db)
    {
        void Fix(JsonObject? d)
        {
            if (d?["session"] is JsonObject s && Str(s["status"]) == StatutsSession.Brouillon) s["status"] = StatutsSession.Preparation;
        }
        foreach (var (_, d) in (JsonObject)db["datasets"]!) Fix(d as JsonObject);
        Fix(db);
        db["schemaVersion"] = 3;
    }

    private static void ToV4(JsonObject db, List<string> notes)
    {
        var c = (JsonObject)db["config"]!;
        var nb = (int?)Num(c["nbSurv"]) ?? 1;
        if (nb < 1) nb = 1;
        if (nb < 2) notes.Add($"Règle de l'établissement appliquée : 2 surveillants par salle (au lieu de {nb}).");
        foreach (var r in Arr(db["rooms"]).OfType<JsonObject>())
            if (Num(r["nbSurv"]) is { } ns && ns < 2 && r["isSpecial"]?.GetValueKind() != JsonValueKind.True) r["nbSurv"] = 2;
        c["nbSurv"] = Math.Max(2, nb);
        c["minSurvParSalle"] ??= 2;
        c["papSeuilSalle"] ??= 4;
        db["schemaVersion"] = 4;
    }

    /// <summary>Données de l'ancien jeu de test présentes (identifiants « demo-… ») : description, ou null s'il n'y en a pas.</summary>
    public static string? DonneesDeTest(ProjetDonnees p)
    {
        var db = Export(p);
        var notes = new List<string>();
        ToV5(db, notes);
        return notes.Count == 0 ? null : notes[0].Replace("Données fictives de l'ancien jeu de test retirées (", "").TrimEnd(')', '.');
    }

    /// <summary>Retire les seules données de l'ancien jeu de test (sessions, élèves, enseignants, salles « demo-… »).</summary>
    public static ProjetDonnees SansDonneesDeTest(ProjetDonnees p)
    {
        var db = Export(p);
        ToV5(db, []);
        return Import(db);
    }

    private static bool IsDemoId(JsonNode? id, string prefix) => id?.GetValueKind() == JsonValueKind.String && id.GetValue<string>().StartsWith(prefix, StringComparison.Ordinal);
    private static readonly string[] DemoSessionKeys = ["Examens blancs – janvier 2027", "Rattrapage DNB – janvier 2027"];

    /// <summary>Schéma 5 : retrait des seules données fictives de l'ancien jeu de test (identifiants « demo-… »).</summary>
    private static void ToV5(JsonObject db, List<string> notes)
    {
        var ui = (JsonObject)db["uiState"]!;
        var active = Str(ui["activeDataset"]);
        if (string.IsNullOrEmpty(active)) { db["schemaVersion"] = 5; return; }
        var datasets = (JsonObject)db["datasets"]!;
        datasets[active] = PickDataset(db);

        var sessions = new List<string>();
        var nStud = 0;
        foreach (var (k, node) in datasets.ToList())
        {
            if (node is not JsonObject d) continue;
            var list = Arr(d["students"]).OfType<JsonObject>().ToList();
            var demo = list.Count(s => IsDemoId(s["id"], "demo-"));
            if ((list.Count > 0 && demo == list.Count) || (DemoSessionKeys.Contains(k) && demo > 0)) sessions.Add(k);
            else if (demo > 0) { nStud += demo; StripDemo(d); }
        }
        foreach (var k in sessions) datasets.Remove(k);
        var teachers = (JsonArray)db["teachers"]!;
        var nT = RemoveWhere(teachers, t => IsDemoId(t?["id"], "demo-p-"));
        var nR = RemoveWhere((JsonArray)db["rooms"]!, r => IsDemoId(r?["id"], "demo-r-"));
        var cfg = (JsonObject)db["config"]!;
        if ((Str(cfg["schoolName"]) ?? "").Contains("JEU DE TEST", StringComparison.OrdinalIgnoreCase) && sessions.Count + nStud + nT + nR > 0) cfg["schoolName"] = "";

        var key = datasets.ContainsKey(active) ? active : datasets.Select(kv => kv.Key).FirstOrDefault();
        if (key is null)
        {
            key = "Session 1";
            datasets[key] = EmptyDataset(key, Str(cfg["year"]) ?? "", "MIXTE", StatutsSession.Preparation);
        }
        foreach (var f in DatasetFields) db.Remove(f);
        foreach (var (f, v) in (JsonObject)datasets[key]!) db[f] = v?.DeepClone();
        ui["activeDataset"] = key;

        var total = sessions.Count + nStud + nT + nR;
        if (total > 0)
        {
            var parts = new[]
            {
                sessions.Count > 0 ? $"{sessions.Count} session(s)" : null, nStud > 0 ? $"{nStud} élève(s)" : null,
                nT > 0 ? $"{nT} enseignant(s)" : null, nR > 0 ? $"{nR} salle(s)" : null,
            }.Where(x => x is not null);
            notes.Add($"Données fictives de l'ancien jeu de test retirées ({string.Join(", ", parts)}).");
        }
        db["schemaVersion"] = 5;
    }

    private static void StripDemo(JsonObject d)
    {
        bool Keep(JsonNode? id) => !IsDemoId(id, "demo-");
        RemoveWhere(d["students"] as JsonArray, s => !Keep(s?["id"]));
        if (d["distribution"] is JsonObject dist)
            foreach (var (_, l) in dist) RemoveWhere(l as JsonArray, s => !Keep(s?["id"]));
        if (d["orals"] is JsonObject orals)
        {
            RemoveWhere(orals["eaf"]?["passages"] as JsonArray, p => !Keep(p?["studentId"]));
            RemoveWhere(orals["dnb"]?["passages"] as JsonArray, p => !Keep(p?["studentId"]));
        }
    }

    private static int RemoveWhere(JsonArray? a, Func<JsonNode?, bool> pred)
    {
        if (a is null) return 0;
        var n = 0;
        for (var i = a.Count - 1; i >= 0; i--) if (pred(a[i])) { a.RemoveAt(i); n++; }
        return n;
    }

    // ------------------------------------------------------------------ correspondance JSON ↔ tables

    private static IEnumerable<JsonNode?> Arr(JsonNode? n) => n as JsonArray ?? [];

    private static string? Str(JsonNode? n) => n switch
    {
        null => null,
        JsonValue v when v.GetValueKind() == JsonValueKind.String => v.GetValue<string>(),
        JsonValue v when v.GetValueKind() is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False => v.ToJsonString(),
        _ => null,
    };

    private static double? Num(JsonNode? n) => n switch
    {
        JsonValue v when v.GetValueKind() == JsonValueKind.Number => double.Parse(v.ToJsonString(), CultureInfo.InvariantCulture),
        JsonValue v when v.GetValueKind() == JsonValueKind.String && double.TryParse(v.GetValue<string>(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) => d,
        _ => null,
    };

    private static bool? Bool(JsonNode? n) => n?.GetValueKind() switch
    {
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.Number => double.Parse(n.ToJsonString(), CultureInfo.InvariantCulture) != 0,
        JsonValueKind.String => n.GetValue<string>().Length > 0,
        _ => null,
    };

    private static List<string>? Strings(JsonNode? n) => n is JsonArray a ? a.Select(Str).Where(x => x is not null).Select(x => x!).ToList() : null;

    private static T? Deser<T>(JsonNode? n) where T : class
    {
        if (n is null) return null;
        try { return n.Deserialize<T>(Camel); } catch (JsonException) { return null; }
    }

    private static string Couper(string s, int max) => s.Length > max ? s[..max] : s;

    /// <summary>Retire les clés lues ; ce qui reste est conservé dans Extra.</summary>
    private sealed class Lecteur(JsonObject source)
    {
        private readonly JsonObject _o = (JsonObject)source.DeepClone();
        public JsonNode? this[string key]
        {
            get { var v = _o[key]; _o.Remove(key); return v; }
        }
        public string? Reste => _o.Count == 0 ? null : _o.ToJsonString(Camel);
    }

    private static void Extra(JsonObject o, string? extra)
    {
        if (string.IsNullOrEmpty(extra) || JsonNode.Parse(extra) is not JsonObject e) return;
        foreach (var (k, v) in e) if (!o.ContainsKey(k)) o[k] = v?.DeepClone();
    }

    private static JsonNode? Id(string id, bool numerique) =>
        numerique && double.TryParse(id, NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? Nombre(d) : JsonValue.Create(id);

    // ---- établissement

    private static readonly string[] ConfigLus =
    [
        "schoolName", "city", "year", "logo", "director", "headTitle", "signatureImage", "signAllDocs",
        "printDate", "examType", "customExamName", "visaLabel", "hideVisa", "theme", "accent", "labels",
    ];

    private static void LireConfig(JsonObject c, ProjetDonnees p)
    {
        var e = p.Etablissement;
        e.Nom = Str(c["schoolName"]) ?? "";
        e.Ville = Str(c["city"]) ?? "";
        e.AnneeScolaire = Str(c["year"]) ?? "";
        var dir = c["director"] as JsonObject;
        e.CiviliteChef = Str(dir?["civ"]) ?? "";
        e.NomChef = Str(dir?["name"]) ?? "";
        e.TitreChef = Str(c["headTitle"]) ?? "";
        e.SignerTousLesDocuments = Bool(c["signAllDocs"]) ?? true;
        e.DateImpression = Str(c["printDate"]) ?? "";
        e.TypeEvaluation = Str(c["examType"]) ?? "";
        e.IntituleEvaluation = Str(c["customExamName"]) ?? "";
        e.VisaLibelle = Str(c["visaLabel"]) ?? "";
        e.VisaMasque = Bool(c["hideVisa"]) ?? false;
        e.Theme = Str(c["theme"]) ?? "";
        e.Accent = Str(c["accent"]) ?? "";

        var autres = new JsonObject();
        foreach (var (k, v) in c) if (!ConfigLus.Contains(k)) autres[k] = v?.DeepClone();
        if (dir is not null && dir.Count > 2)
            foreach (var (k, v) in dir) if (k is not ("civ" or "name")) autres[$"director.{k}"] = v?.DeepClone();
        // Images : data URL → octets ; tout autre contenu est conservé tel quel
        e.Logo = Image(Str(c["logo"]), "logo", autres);
        e.Signature = Image(Str(c["signatureImage"]), "signatureImage", autres);
        if (c["headTitle"] is null) autres["__sansHeadTitle"] = true;
        if (c["signAllDocs"] is null) autres["__sansSignAllDocs"] = true;
        e.AutresParametres = autres.ToJsonString(Camel);

        var i = 0;
        foreach (var l in Arr(c["labels"]).OfType<JsonObject>())
        {
            var r = new Lecteur(l);
            p.Amenagements.Add(new Amenagement
            {
                Id = Str(r["id"]) ?? Guid.NewGuid().ToString(),
                Code = Str(r["code"]) ?? "",
                Nom = Str(r["name"]) ?? "",
                Couleur = Str(r["color"]) ?? "#3498db",
                Ordre = i++,
                Extra = r.Reste,
            });
        }
    }

    private static byte[]? Image(string? v, string cle, JsonObject autres)
    {
        if (string.IsNullOrEmpty(v)) return null;
        var i = v.IndexOf(";base64,", StringComparison.Ordinal);
        if (v.StartsWith("data:image/", StringComparison.Ordinal) && i > 0)
        {
            try { return Convert.FromBase64String(v[(i + 8)..]); } catch (FormatException) { }
        }
        autres[$"__{cle}"] = v;
        return null;
    }

    public static string DataUrl(byte[] b)
    {
        var mime = b switch
        {
            [0x89, 0x50, 0x4E, 0x47, ..] => "image/png",
            [0xFF, 0xD8, ..] => "image/jpeg",
            [0x47, 0x49, 0x46, ..] => "image/gif",
            [0x42, 0x4D, ..] => "image/bmp",
            [0x52, 0x49, 0x46, 0x46, _, _, _, _, 0x57, 0x45, 0x42, 0x50, ..] => "image/webp",
            _ => "image/png",
        };
        return $"data:{mime};base64,{Convert.ToBase64String(b)}";
    }

    private static JsonObject EcrireConfig(Etablissement e, IEnumerable<Amenagement> labels)
    {
        var autres = JsonNode.Parse(string.IsNullOrWhiteSpace(e.AutresParametres) ? "{}" : e.AutresParametres) as JsonObject ?? new JsonObject();
        var c = new JsonObject
        {
            ["schoolName"] = e.Nom,
            ["year"] = e.AnneeScolaire,
            ["logo"] = e.Logo is { Length: > 0 } ? DataUrl(e.Logo) : Str(autres["__logo"]) ?? "",
            ["director"] = new JsonObject { ["civ"] = e.CiviliteChef, ["name"] = e.NomChef },
            ["city"] = e.Ville,
            ["examType"] = e.TypeEvaluation,
        };
        if (e.Signature is { Length: > 0 }) c["signatureImage"] = DataUrl(e.Signature);
        else if (Str(autres["__signatureImage"]) is { } sig) c["signatureImage"] = sig;
        if (autres["__sansSignAllDocs"] is null || !e.SignerTousLesDocuments) c["signAllDocs"] = e.SignerTousLesDocuments;
        if (autres["__sansHeadTitle"] is null || e.TitreChef.Length > 0) c["headTitle"] = e.TitreChef;
        if (e.DateImpression.Length > 0) c["printDate"] = e.DateImpression;
        if (e.IntituleEvaluation.Length > 0) c["customExamName"] = e.IntituleEvaluation;
        if (e.VisaLibelle.Length > 0) c["visaLabel"] = e.VisaLibelle;
        if (e.VisaMasque) c["hideVisa"] = true;
        if (e.Theme.Length > 0) c["theme"] = e.Theme;
        if (e.Accent.Length > 0) c["accent"] = e.Accent;
        foreach (var (k, v) in autres)
        {
            if (k.StartsWith("__", StringComparison.Ordinal)) continue;
            if (k.StartsWith("director.", StringComparison.Ordinal)) { ((JsonObject)c["director"]!)[k[9..]] = v?.DeepClone(); continue; }
            c[k] = v?.DeepClone();
        }
        var arr = new JsonArray();
        foreach (var l in labels.OrderBy(x => x.Ordre))
        {
            var o = new JsonObject { ["id"] = l.Id, ["code"] = l.Code, ["color"] = l.Couleur, ["name"] = l.Nom };
            Extra(o, l.Extra);
            arr.Add(o);
        }
        c["labels"] = arr;
        return c;
    }

    // ---- salles

    private static Salle LireSalle(JsonObject o, int ordre)
    {
        var r = new Lecteur(o);
        var id = r["id"];
        return new Salle
        {
            Id = Str(id) ?? Guid.NewGuid().ToString(),
            IdNumerique = id?.GetValueKind() == JsonValueKind.Number,
            Ordre = ordre,
            Nom = Str(r["nom"]) ?? "",
            Capacite = (int)(Num(r["capacite"]) ?? 0),
            IsTT = Bool(r["isTT"]) ?? false,
            IsAmen = Bool(r["isAmen"]) ?? false,
            NbSurv = Num(r["nbSurv"]) is { } n ? (int)n : null,
            IsSpecial = Bool(r["isSpecial"]),
            LayoutCols = Num(r["layoutCols"]) is { } lc ? (int)lc : null,
            Accessible = Bool(r["accessible"]),
            Contraintes = Str(r["contraintes"]),
            Niveaux = Strings(r["niveaux"]),
            Extra = r.Reste,
        };
    }

    private static JsonObject EcrireSalle(Salle s)
    {
        var o = new JsonObject { ["id"] = Id(s.Id, s.IdNumerique), ["nom"] = s.Nom, ["capacite"] = s.Capacite, ["isTT"] = s.IsTT, ["isAmen"] = s.IsAmen };
        if (s.NbSurv is { } n) o["nbSurv"] = n;
        if (s.IsSpecial is { } sp) o["isSpecial"] = sp;
        if (s.LayoutCols is { } lc) o["layoutCols"] = lc;
        if (s.Accessible is { } a) o["accessible"] = a;
        if (s.Contraintes is not null) o["contraintes"] = s.Contraintes;
        if (s.Niveaux is not null) o["niveaux"] = new JsonArray(s.Niveaux.Select(x => (JsonNode?)x).ToArray());
        Extra(o, s.Extra);
        return o;
    }

    // ---- enseignants

    private static Enseignant LireEnseignant(JsonObject o, int ordre)
    {
        var r = new Lecteur(o);
        var id = r["id"];
        return new Enseignant
        {
            Id = Str(id) ?? Guid.NewGuid().ToString(),
            IdNumerique = id?.GetValueKind() == JsonValueKind.Number,
            Ordre = ordre,
            Civ = Str(r["civ"]) ?? "M.",
            Nom = Str(r["nom"]) ?? "",
            Prenom = Str(r["prenom"]) ?? "",
            Matiere = Str(r["matiere"]) ?? "",
            NoHSE = Bool(r["noHSE"]),
            Disponibilite = Str(r["availability"]),
            PlagesDisponibilite = Deser<List<PlageDatee>>(r["availabilitySlots"]),
            Indisponibilites = Deser<List<PlageDatee>>(r["unavailabilitySlots"]),
            MaxSurveillances = Num(r["maxSurveillances"]) is { } m ? (int)m : null,
            Classes = Strings(r["classes"]),
            Fonctions = Str(r["fonctions"]),
            ExcluAutoPlanning = Bool(r["excludeFromAutoPlanning"]),
            Email = Str(r["email"]),
            IndisponibilitesHebdo = Deser<List<PlageHebdo>>(r["weeklyUnavailability"]),
            Edt = Deser<List<PlageHebdo>>(r["edt"]),
            Extra = r.Reste,
        };
    }

    private static JsonObject EcrireEnseignant(Enseignant t)
    {
        var o = new JsonObject { ["id"] = Id(t.Id, t.IdNumerique), ["civ"] = t.Civ, ["nom"] = t.Nom, ["prenom"] = t.Prenom, ["matiere"] = t.Matiere };
        if (t.NoHSE is { } h) o["noHSE"] = h;
        if (t.Disponibilite is not null) o["availability"] = t.Disponibilite;
        if (t.PlagesDisponibilite is not null) o["availabilitySlots"] = JsonSerializer.SerializeToNode(t.PlagesDisponibilite, Camel);
        if (t.Indisponibilites is not null) o["unavailabilitySlots"] = JsonSerializer.SerializeToNode(t.Indisponibilites, Camel);
        if (t.MaxSurveillances is { } m) o["maxSurveillances"] = m;
        if (t.Classes is not null) o["classes"] = new JsonArray(t.Classes.Select(x => (JsonNode?)x).ToArray());
        if (t.Fonctions is not null) o["fonctions"] = t.Fonctions;
        if (t.ExcluAutoPlanning is { } x) o["excludeFromAutoPlanning"] = x;
        if (t.Email is not null) o["email"] = t.Email;
        if (t.IndisponibilitesHebdo is not null) o["weeklyUnavailability"] = JsonSerializer.SerializeToNode(t.IndisponibilitesHebdo, Camel);
        if (t.Edt is not null) o["edt"] = JsonSerializer.SerializeToNode(t.Edt, Camel);
        Extra(o, t.Extra);
        return o;
    }

    // ---- sessions, élèves, épreuves

    private static readonly string[] DatasetLus = ["students", "exams", "session"];

    private static void LireDataset(string key, JsonObject ds, int ordre, ProjetDonnees p, string year)
    {
        var meta = ds["session"] as JsonObject ?? DefaultMeta(key, year, ds);
        var m = new Lecteur(meta);
        var session = new Session
        {
            Id = key,
            Ordre = ordre,
            Libelle = Str(m["label"]) ?? key,
            Annee = Str(m["year"]) ?? "",
            TypeExamen = Str(m["examType"]) ?? "MIXTE",
            Statut = Str(m["status"]) ?? StatutsSession.Preparation,
            DateDebut = Str(m["startDate"]),
            DateFin = Str(m["endDate"]),
            Extra = m.Reste,
        };
        if (ds["session"] is null) session.Extra = Fusion(session.Extra, "__sansSession", true);

        var reste = new JsonObject();
        foreach (var (k, v) in ds) if (!DatasetLus.Contains(k)) reste[k] = v?.DeepClone();
        // Candidats de l'oral de stage : en table ; le reste de la configuration de l'oral reste dans les données
        if (reste["orals"]?["stage"] is JsonObject stage && stage["candidates"] is JsonArray cands)
        {
            var i = 0;
            foreach (var c in cands.OfType<JsonObject>())
            {
                var r = new Lecteur(c);
                p.StageCandidats.Add(new StageCandidat
                {
                    SessionId = key, Ordre = i++,
                    Id = Str(r["id"]) ?? Guid.NewGuid().ToString(),
                    Nom = Str(r["nom"]) ?? "", Prenom = Str(r["prenom"]) ?? "", Classe = Str(r["classe"]) ?? "",
                    Intitule = Str(r["intitule"]) ?? "", DateNaissance = Str(r["dateNaissance"]), Extra = r.Reste,
                });
            }
            stage.Remove("candidates");
        }
        session.Donnees = reste.ToJsonString(Camel);
        p.Sessions.Add(session);

        var ids = new HashSet<string>();
        var n = 0;
        foreach (var s in Arr(ds["students"]).OfType<JsonObject>())
        {
            var e = LireEleve(s, key, n++);
            // Un identifiant en double dans le site : on en attribue un nouveau, l'ancien est gardé dans Extra
            if (!ids.Add(e.Id)) { e.Extra = Fusion(e.Extra, "__idOriginal", e.Id); e.Id = Guid.NewGuid().ToString(); ids.Add(e.Id); }
            p.Eleves.Add(e);
        }
        var exIds = new HashSet<string>();
        n = 0;
        foreach (var x in Arr(ds["exams"]).OfType<JsonObject>())
        {
            var e = LireEpreuve(x, key, n++);
            if (!exIds.Add(e.Id)) { e.Extra = Fusion(e.Extra, "__idOriginal", e.Id); e.Id = NewExamId(); exIds.Add(e.Id); }
            p.Epreuves.Add(e);
        }
    }

    private static string Fusion(string? extra, string key, JsonNode? value)
    {
        var o = string.IsNullOrEmpty(extra) ? new JsonObject() : JsonNode.Parse(extra) as JsonObject ?? new JsonObject();
        o[key] = value;
        return o.ToJsonString(Camel);
    }

    private static Eleve LireEleve(JsonObject o, string session, int ordre)
    {
        var r = new Lecteur(o);
        return new Eleve
        {
            SessionId = session,
            Id = Str(r["id"]) ?? Guid.NewGuid().ToString(),
            Ordre = ordre,
            Nom = Str(r["nom"]) ?? "",
            Prenom = Str(r["prenom"]) ?? "",
            Classe = Str(r["classe"]) ?? "",
            Sexe = Str(r["sexe"]) ?? "",
            Mef = Str(r["mef"]),
            Anonymat = Str(r["anonymat"]),
            TiersTemps = Bool(r["tt"]) ?? false,
            TiersTempsAncien = Bool(r["tiersTemps"]),
            Labels = Strings(r["labels"]),
            Notes = Deser<Dictionary<string, double?>>(r["grades"]) ?? [],
            NotesAnnuelles = Deser<Dictionary<string, double?>>(r["annualGrades"]),
            Specialite = Str(r["specialty"]),
            Specialite1 = Str(r["specialty1"]),
            Specialite2 = Str(r["specialty2"]),
            ChoixSpecialite = Deser<Dictionary<string, string>>(r["specialtyChoice"]),
            ProfRepetiteur = Str(r["profRepetiteur"]),
            Ine = Str(r["ine"]),
            Epreuves = Strings(r["epreuves"]),
            Dispenses = Strings(r["dispenses"]),
            DateNaissance = Str(r["dateNaissance"]),
            OralLangue = Str(r["oralLangue"]),
            Extra = r.Reste,
        };
    }

    public static JsonObject EcrireEleve(Eleve s)
    {
        var o = new JsonObject { ["id"] = s.Id, ["nom"] = s.Nom, ["prenom"] = s.Prenom, ["classe"] = s.Classe, ["sexe"] = s.Sexe };
        if (s.Mef is not null) o["mef"] = s.Mef;
        if (s.Anonymat is not null) o["anonymat"] = s.Anonymat;
        o["tt"] = s.TiersTemps;
        if (s.Labels is not null) o["labels"] = new JsonArray(s.Labels.Select(x => (JsonNode?)x).ToArray());
        o["grades"] = JsonSerializer.SerializeToNode(s.Notes ?? [], Camel);
        if (s.NotesAnnuelles is not null) o["annualGrades"] = JsonSerializer.SerializeToNode(s.NotesAnnuelles, Camel);
        if (s.TiersTempsAncien is { } tt) o["tiersTemps"] = tt;
        if (s.Specialite is not null) o["specialty"] = s.Specialite;
        if (s.Specialite1 is not null) o["specialty1"] = s.Specialite1;
        if (s.Specialite2 is not null) o["specialty2"] = s.Specialite2;
        if (s.ChoixSpecialite is not null) o["specialtyChoice"] = JsonSerializer.SerializeToNode(s.ChoixSpecialite, Camel);
        if (s.ProfRepetiteur is not null) o["profRepetiteur"] = s.ProfRepetiteur;
        if (s.Ine is not null) o["ine"] = s.Ine;
        if (s.Epreuves is not null) o["epreuves"] = new JsonArray(s.Epreuves.Select(x => (JsonNode?)x).ToArray());
        if (s.Dispenses is not null) o["dispenses"] = new JsonArray(s.Dispenses.Select(x => (JsonNode?)x).ToArray());
        if (s.DateNaissance is not null) o["dateNaissance"] = s.DateNaissance;
        if (s.OralLangue is not null) o["oralLangue"] = s.OralLangue;
        Extra(o, s.Extra);
        if (o["__idOriginal"] is { } orig) { o["id"] = orig.DeepClone(); o.Remove("__idOriginal"); }
        return o;
    }

    private static Epreuve LireEpreuve(JsonObject o, string session, int ordre)
    {
        var r = new Lecteur(o);
        var slots = r["slots"] as JsonObject;
        return new Epreuve
        {
            SessionId = session,
            Ordre = ordre,
            Nom = Str(r["name"]) ?? "",
            Date = Str(r["date"]) ?? "",
            Heure = Str(r["time"]) ?? "",
            HeureTT = Str(r["timeTT"]) ?? "",
            DureeStd = Num(r["durStd"]) ?? 0,
            DureeTT = Num(r["durTT"]) ?? 0,
            Creneaux = new CreneauxEpreuve
            {
                Std = Deser<List<Creneau>>(slots?["std"]) ?? [],
                Tt = Deser<List<Creneau>>(slots?["tt"]) ?? [],
            },
            Specialite = Str(r["specialty"]),
            Categorie = Str(r["category"]),
            SalleImposee = Str(r["forcedRoom"]),
            ExcluAutoPlanning = Bool(r["excludeFromAutoPlanning"]),
            Id = Str(r["id"]) ?? NewExamId(),
            Discipline = Str(r["discipline"]),
            NumeroSpecialite = Num(r["specialtySlot"]) is { } n ? (int)n : null,
            Classes = Strings(r["classes"]),
            Extra = slots is not null && slots.Count > 2 ? Fusion(r.Reste, "__slotsExtra", Sans(slots, "std", "tt")) : r.Reste,
        };
    }

    private static JsonObject Sans(JsonObject o, params string[] keys)
    {
        var c = (JsonObject)o.DeepClone();
        foreach (var k in keys) c.Remove(k);
        return c;
    }

    public static JsonObject EcrireEpreuve(Epreuve e)
    {
        var slots = new JsonObject
        {
            ["std"] = JsonSerializer.SerializeToNode(e.Creneaux.Std, Camel),
            ["tt"] = JsonSerializer.SerializeToNode(e.Creneaux.Tt, Camel),
        };
        var o = new JsonObject
        {
            ["name"] = e.Nom, ["date"] = e.Date, ["time"] = e.Heure, ["timeTT"] = e.HeureTT,
            ["durStd"] = Nombre(e.DureeStd), ["durTT"] = Nombre(e.DureeTT), ["slots"] = slots,
        };
        if (e.Specialite is not null) o["specialty"] = e.Specialite;
        if (e.Categorie is not null) o["category"] = e.Categorie;
        if (e.SalleImposee is not null) o["forcedRoom"] = e.SalleImposee;
        if (e.ExcluAutoPlanning is { } x) o["excludeFromAutoPlanning"] = x;
        o["id"] = e.Id;
        if (e.Discipline is not null) o["discipline"] = e.Discipline;
        if (e.NumeroSpecialite is { } n) o["specialtySlot"] = n;
        if (e.Classes is not null) o["classes"] = new JsonArray(e.Classes.Select(c => (JsonNode?)c).ToArray());
        Extra(o, e.Extra);
        if (o["__slotsExtra"] is JsonObject se) { foreach (var (k, v) in se) slots[k] = v?.DeepClone(); o.Remove("__slotsExtra"); }
        if (o["__idOriginal"] is { } orig) { o["id"] = orig.DeepClone(); o.Remove("__idOriginal"); }
        return o;
    }

    private static JsonNode Nombre(double d) => d % 1 == 0 && Math.Abs(d) < 1e15 ? JsonValue.Create((long)d) : JsonValue.Create(d);

    private static JsonObject EcrireStage(StageCandidat c)
    {
        var o = new JsonObject { ["id"] = c.Id, ["nom"] = c.Nom, ["prenom"] = c.Prenom, ["classe"] = c.Classe, ["intitule"] = c.Intitule };
        if (c.DateNaissance is not null) o["dateNaissance"] = c.DateNaissance;
        Extra(o, c.Extra);
        return o;
    }

    /// <summary>Configuration par défaut de l'oral de stage (src/domain/oralDuties.ts DEFAULT_STAGE).</summary>
    public static JsonObject DefaultStage() => new()
    {
        ["candidates"] = new JsonArray(), ["dates"] = new JsonArray(), ["startTime"] = "08:30", ["endTime"] = "16:30",
        ["duration"] = 20, ["gap"] = 5,
        ["pauses"] = new JsonArray(new JsonObject { ["start"] = "12:00", ["end"] = "13:30", ["label"] = "Pause déjeuner" }),
        ["rooms"] = new JsonArray(), ["passages"] = new JsonArray(),
    };

    private static JsonObject EcrireDataset(Session s, IEnumerable<Eleve> eleves, IEnumerable<Epreuve> epreuves, IEnumerable<StageCandidat> stage)
    {
        var reste = JsonNode.Parse(string.IsNullOrWhiteSpace(s.Donnees) ? "{}" : s.Donnees) as JsonObject ?? new JsonObject();
        var o = new JsonObject
        {
            ["students"] = new JsonArray(eleves.OrderBy(e => e.Ordre).Select(e => (JsonNode?)EcrireEleve(e)).ToArray()),
        };
        foreach (var (k, v) in reste) if (k is not "exams") o[k] = v?.DeepClone();
        o["exams"] = new JsonArray(epreuves.OrderBy(e => e.Ordre).Select(e => (JsonNode?)EcrireEpreuve(e)).ToArray());

        var extra = string.IsNullOrEmpty(s.Extra) ? new JsonObject() : JsonNode.Parse(s.Extra) as JsonObject ?? new JsonObject();
        if (extra["__sansSession"] is null)
        {
            var meta = new JsonObject { ["label"] = s.Libelle, ["year"] = s.Annee, ["examType"] = s.TypeExamen, ["status"] = s.Statut };
            if (s.DateDebut is not null) meta["startDate"] = s.DateDebut;
            if (s.DateFin is not null) meta["endDate"] = s.DateFin;
            foreach (var (k, v) in extra) if (!k.StartsWith("__", StringComparison.Ordinal)) meta[k] = v?.DeepClone();
            o["session"] = meta;
        }

        var cands = stage.OrderBy(c => c.Ordre).ToList();
        if (o["orals"]?["stage"] is JsonObject st)
            st["candidates"] = new JsonArray(cands.Select(c => (JsonNode?)EcrireStage(c)).ToArray());
        else if (cands.Count > 0)
        {
            var orals = o["orals"] as JsonObject ?? new JsonObject();
            var def = DefaultStage();
            def["candidates"] = new JsonArray(cands.Select(c => (JsonNode?)EcrireStage(c)).ToArray());
            orals["stage"] = def;
            o["orals"] = orals;
        }
        return o;
    }

    /// <summary>Fichier au format « Sauvegarder Projet » du site (schéma 5), relisible par le site et par l'application.</summary>
    public static JsonObject Export(ProjetDonnees p)
    {
        var datasets = new JsonObject();
        foreach (var s in p.Sessions.OrderBy(x => x.Ordre))
            datasets[s.Id] = EcrireDataset(s, p.Eleves.Where(e => e.SessionId == s.Id), p.Epreuves.Where(e => e.SessionId == s.Id), p.StageCandidats.Where(c => c.SessionId == s.Id));

        var active = p.Sessions.Any(s => s.Id == p.SessionActive) ? p.SessionActive : p.Sessions.OrderBy(s => s.Ordre).FirstOrDefault()?.Id ?? "";
        var locked = JsonNode.Parse(string.IsNullOrWhiteSpace(p.Verrous) ? "{}" : p.Verrous) as JsonObject ?? new JsonObject();
        var db = new JsonObject
        {
            ["config"] = EcrireConfig(p.Etablissement, p.Amenagements),
            ["rooms"] = new JsonArray(p.Salles.OrderBy(s => s.Ordre).Select(s => (JsonNode?)EcrireSalle(s)).ToArray()),
            ["teachers"] = new JsonArray(p.Enseignants.OrderBy(t => t.Ordre).Select(t => (JsonNode?)EcrireEnseignant(t)).ToArray()),
            ["datasets"] = datasets,
            ["uiState"] = new JsonObject { ["activeDataset"] = active, ["locked"] = locked, ["isAdmin"] = true },
            ["audit"] = new JsonArray(),
            ["schemaVersion"] = SchemaVersion,
        };
        if (datasets[active] is JsonObject act)
            foreach (var (k, v) in act) db[k] = v?.DeepClone();
        return db;
    }

    public static string ToJson(JsonObject db, bool indent = true) =>
        db.ToJsonString(new JsonSerializerOptions(Camel) { WriteIndented = indent });

    // ------------------------------------------------------------------ base de données

    public static ProjetDonnees Lire(ExamenDbContext db, string sessionActive, string verrous)
    {
        var p = new ProjetDonnees
        {
            Etablissement = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement(),
            SessionActive = sessionActive,
            Verrous = verrous,
        };
        p.Amenagements.AddRange(db.Amenagements.AsNoTracking());
        p.Salles.AddRange(db.Salles.AsNoTracking());
        p.Enseignants.AddRange(db.Enseignants.AsNoTracking());
        p.Sessions.AddRange(db.Sessions.AsNoTracking());
        p.Eleves.AddRange(db.Eleves.AsNoTracking());
        p.Epreuves.AddRange(db.Epreuves.AsNoTracking());
        p.StageCandidats.AddRange(db.StageCandidats.AsNoTracking());
        return p;
    }

    /// <summary>
    /// Remplace toutes les données par celles du projet. L'établissement est modifié sur place
    /// (le journal garde l'avant / après) ; les listes sont remplacées en une seule opération.
    /// </summary>
    public static void Remplacer(ExamenDbContext db, ProjetDonnees p)
    {
        var cur = db.Etablissements.FirstOrDefault();
        var src = p.Etablissement;
        src.Id = 1;
        if (cur is null) db.Etablissements.Add(src);
        else db.Entry(cur).CurrentValues.SetValues(src);
        db.SaveChanges();

        var detaille = db.JournalDetaille;
        db.JournalDetaille = false;
        try
        {
            db.ChangeTracker.Clear();
            db.Eleves.ExecuteDelete();
            db.Epreuves.ExecuteDelete();
            db.StageCandidats.ExecuteDelete();
            db.Sessions.ExecuteDelete();
            db.Salles.ExecuteDelete();
            db.Enseignants.ExecuteDelete();
            db.Amenagements.ExecuteDelete();
            db.Amenagements.AddRange(p.Amenagements);
            db.Salles.AddRange(p.Salles);
            db.Enseignants.AddRange(p.Enseignants);
            db.Sessions.AddRange(p.Sessions);
            db.Eleves.AddRange(p.Eleves);
            db.Epreuves.AddRange(p.Epreuves);
            db.StageCandidats.AddRange(p.StageCandidats);
            SetReglage(db, Settings.SessionActive, p.SessionActive);
            SetReglage(db, Settings.Verrous, p.Verrous);
            db.SaveChanges();
        }
        finally { db.JournalDetaille = detaille; }
    }

    private static void SetReglage(ExamenDbContext db, string cle, string valeur)
    {
        var r = db.Reglages.FirstOrDefault(x => x.Cle == cle);
        if (r is null) db.Reglages.Add(new Reglage { Cle = cle, Valeur = valeur });
        else r.Valeur = valeur;
    }
}
