using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace ExamenVH.Core.Domain;

/// <summary>Différence lisible entre deux versions (Change du site).</summary>
public sealed record Changement(string Type, bool Majeur, string Libelle);

/// <summary>
/// Comparaison de deux versions d'une session (diffDatasets de src/domain/versions.ts), sur les données
/// au format du site : épreuves, candidats, salles, surveillances et oraux.
/// </summary>
public static class DiffVersions
{
    private static readonly string[][] Champs =
    [
        ["name", "intitulé"], ["date", "date"], ["time", "heure"], ["timeTT", "heure TT"], ["durStd", "durée"],
        ["durTT", "durée TT"], ["forcedRoom", "salle forcée"], ["specialty", "spécialité"],
    ];

    /// <summary>String(x ?? '') de JavaScript ; null si la valeur est absente (pour « ∅ »).</summary>
    private static string? Js(JsonNode? n)
    {
        if (n is null) return null;
        if (n is JsonValue v)
        {
            return v.GetValueKind() switch
            {
                JsonValueKind.String => v.GetValue<string>(),
                JsonValueKind.Number => double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d)
                    ? (d == Math.Floor(d) && Math.Abs(d) < 1e15 ? ((long)d).ToString(CultureInfo.InvariantCulture) : d.ToString("R", CultureInfo.InvariantCulture)) : v.ToJsonString(),
                JsonValueKind.True => "true",
                JsonValueKind.False => "false",
                JsonValueKind.Null => null,
                _ => v.ToJsonString(),
            };
        }
        return n is JsonArray a ? string.Join(",", a.Select(x => Js(x) ?? "")) : "[object Object]";
    }

    private static string S(JsonNode? n) => Js(n) ?? "";
    private static string Aff(JsonNode? n) => Js(n) ?? "∅";
    private static List<JsonObject> Liste(JsonNode? n) => (n as JsonArray ?? []).OfType<JsonObject>().ToList();
    private static string Json(JsonNode? n) => n?.ToJsonString() ?? "null";

    /// <summary>Clé de chaque élève → salle (roomIndex), à partir de la répartition au format du site (salle → élèves).</summary>
    private static Dictionary<string, string> IndexSalles(JsonNode? distribution)
    {
        var r = new Dictionary<string, string>();
        if (distribution is JsonObject o)
            foreach (var (room, list) in o)
                foreach (var s in Liste(list))
                    r[S(s["id"])] = room;
        return r;
    }

    public static List<Changement> Comparer(JsonObject a, JsonObject b)
    {
        var changes = new List<Changement>();
        static string ExamKey(JsonObject e, int i) => Js(e["id"]) is { Length: > 0 } id ? id : $"{i}:{S(e["name"])}";
        var aExL = Liste(a["exams"]);
        var bExL = Liste(b["exams"]);
        var aEx = new Dictionary<string, JsonObject>();
        for (var i = 0; i < aExL.Count; i++) aEx[ExamKey(aExL[i], i)] = aExL[i];
        var bEx = new Dictionary<string, JsonObject>();
        var bOrdre = new List<string>();
        for (var i = 0; i < bExL.Count; i++) { var k = ExamKey(bExL[i], i); if (!bEx.ContainsKey(k)) bOrdre.Add(k); bEx[k] = bExL[i]; }
        foreach (var k in bOrdre)
        {
            var e = bEx[k];
            if (!aEx.TryGetValue(k, out var o))
            {
                changes.Add(new("epreuve", true, $"Épreuve ajoutée : {Aff(e["name"])} ({Aff(e["date"])} {Aff(e["time"])})"));
                continue;
            }
            foreach (var f in Champs)
                if (S(o[f[0]]) != S(e[f[0]]))
                    changes.Add(new("epreuve", f[0] != "name", $"{Aff(e["name"])} – {f[1]} : {Aff(o[f[0]])} → {Aff(e[f[0]])}"));
            if (Json(o["slots"]) != Json(e["slots"])) changes.Add(new("epreuve", true, $"{Aff(e["name"])} – créneaux modifiés"));
        }
        foreach (var (k, e) in aEx) if (!bEx.ContainsKey(k)) changes.Add(new("epreuve", true, $"Épreuve supprimée : {Aff(e["name"])}"));

        var aSt = new Dictionary<string, JsonObject>();
        foreach (var s in Liste(a["students"])) aSt[S(s["id"])] = s;
        var bSt = new Dictionary<string, JsonObject>();
        var bIds = new List<string>();
        foreach (var s in Liste(b["students"])) { var id = S(s["id"]); if (!bSt.ContainsKey(id)) bIds.Add(id); bSt[id] = s; }
        foreach (var id in bIds) if (!aSt.ContainsKey(id)) { var s = bSt[id]; changes.Add(new("candidat", true, $"Candidat ajouté : {Aff(s["nom"])} {Aff(s["prenom"])} ({Aff(s["classe"])})")); }
        foreach (var (id, s) in aSt) if (!bSt.ContainsKey(id)) changes.Add(new("candidat", true, $"Candidat retiré : {Aff(s["nom"])} {Aff(s["prenom"])}"));

        var ra = IndexSalles(a["distribution"]);
        var rb = IndexSalles(b["distribution"]);
        foreach (var id in bIds)
        {
            ra.TryGetValue(id, out var x);
            rb.TryGetValue(id, out var y);
            if (x != y) { var s = bSt[id]; changes.Add(new("salle", true, $"{Aff(s["nom"])} {Aff(s["prenom"])} : salle {(string.IsNullOrEmpty(x) ? "∅" : x)} → {(string.IsNullOrEmpty(y) ? "∅" : y)}")); }
        }

        var pa = a["planning"] as JsonObject ?? [];
        var pb = b["planning"] as JsonObject ?? [];
        var cles = pa.Select(kv => kv.Key).Concat(pb.Select(kv => kv.Key)).Distinct().ToList();
        foreach (var k in cles)
        {
            var va = S(pa[k]); var vb = S(pb[k]);
            if (va == vb) continue;
            var pk = CleSurveillance.Lire(k);
            string where;
            if (pk is null) where = k;
            else
            {
                var ex = pk.ExamIdx >= 0 && pk.ExamIdx < bExL.Count ? Aff(bExL[pk.ExamIdx]["name"]) : pk.ExamIdx >= 0 && pk.ExamIdx < aExL.Count ? Aff(aExL[pk.ExamIdx]["name"]) : "undefined";
                where = $"{ex} – {(pk.Volant ? "volant" : $"salle {pk.Salle}")}{(pk.Type == TypeCreneau.Tt ? " (TT)" : "")} poste {pk.Poste + 1}";
            }
            changes.Add(new("surveillance", true, $"{where} : {(va.Length > 0 ? va : "∅")} → {(vb.Length > 0 ? vb : "∅")}"));
        }

        static string Oral(JsonObject d) => new JsonArray(Liste(d["oralConfig"]?["juries"]).Select(j => (JsonNode)new JsonArray(
            j["name"]?.DeepClone(), j["room"]?.DeepClone(), j["teachers"]?.DeepClone(), j["slots"]?.DeepClone())).ToArray()).ToJsonString();
        if (Oral(a) != Oral(b)) changes.Add(new("oral", true, "Planning des oraux modifié"));
        foreach (var k in new[] { "stage", "eaf", "dnb" })
            if (Json(a["orals"]?[k]) != Json(b["orals"]?[k])) changes.Add(new("oral", true, $"{Oraux.Libelles[k]} modifié"));
        return changes;
    }

    /// <summary>Contenu résumé d'une version : « n élèves · n épreuves · n surveillances ».</summary>
    public static string Contenu(JsonObject d) =>
        $"{Liste(d["students"]).Count} élèves · {Liste(d["exams"]).Count} épreuves · {(d["planning"] as JsonObject ?? []).Count(kv => S(kv.Value).Length > 0)} surveillances";
}
