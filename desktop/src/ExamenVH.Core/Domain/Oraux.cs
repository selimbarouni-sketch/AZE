using System.Text.Json.Nodes;

namespace ExamenVH.Core.Domain;

/// <summary>Mission d'examinateur d'oral (OralDuty du site).</summary>
public sealed record MissionOral(string Nom, string Type, string Date, int Debut, int Fin, string Salle, string Libelle);

/// <summary>Horaires dérivés des oraux par examen (src/domain/oralDuties.ts), lus dans les données de session du site.</summary>
public static class Oraux
{
    public static readonly Dictionary<string, string> Libelles = new()
    {
        ["stage"] = "Oral de stage", ["eaf"] = "Oral de français (EAF)", ["dnb"] = "Oral du DNB",
    };

    private static string T(JsonNode? n) => Surveillance.Txt(n);
    private static double Num(JsonNode? n) => n is JsonValue v && double.TryParse(v.ToJsonString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d : 0;
    private static IEnumerable<JsonObject> Objets(JsonNode? n) => (n as JsonArray ?? []).OfType<JsonObject>();

    /// <summary>Toutes les missions d'examinateurs des oraux d'une session (oralDuties).</summary>
    public static List<MissionOral> Missions(JsonObject? orals, IReadOnlyCollection<string>? seulement = null)
    {
        var o = new List<MissionOral>();
        bool Veut(string k) => seulement is null || seulement.Contains(k);
        if (orals?["stage"] is JsonObject st && Veut("stage"))
            foreach (var p in Objets(st["passages"]))
                foreach (var name in (p["jury"] as JsonArray ?? []).Select(T).Where(x => x.Length > 0))
                    o.Add(new MissionOral(name, "stage", T(p["date"]), Inscriptions.MinutesSur(T(p["start"])), Inscriptions.MinutesSur(T(p["end"])), T(p["room"]), $"{Libelles["stage"]} – salle {T(p["room"])}"));
        if (orals?["eaf"] is JsonObject eaf && Veut("eaf"))
        {
            var juries = new Dictionary<string, JsonObject>();
            foreach (var j in Objets(eaf["juries"])) juries[T(j["id"])] = j;
            foreach (var p in Objets(eaf["passages"]))
            {
                if (!juries.TryGetValue(T(p["juryId"]), out var j) || T(j["examiner"]).Length == 0) continue;
                var start = Inscriptions.MinutesSur(T(p["passage"]));
                o.Add(new MissionOral(T(j["examiner"]), "eaf", T(p["date"]), start, start + (int)Num(eaf["passage"]), T(j["room"]), $"{Libelles["eaf"]} – salle {T(j["room"])}"));
            }
        }
        if (orals?["dnb"] is JsonObject dnb && Veut("dnb"))
        {
            var used = Objets(dnb["passages"]).Select(p => $"{T(p["date"])}|{T(p["creneau"])}|{T(p["room"])}").ToHashSet();
            var creneaux = Objets(dnb["creneaux"]).ToList();
            foreach (var (key, names) in dnb["juries"] as JsonObject ?? [])
            {
                if (!used.Contains(key)) continue;
                var parts = key.Split('|');
                var date = parts[0];
                var ci = parts.Length > 1 && int.TryParse(parts[1], out var x) ? x : -1;
                var room = parts.Length > 2 ? parts[2] : "";
                if (ci < 0 || ci >= creneaux.Count) continue;
                var c = creneaux[ci];
                foreach (var name in (names as JsonArray ?? []).Select(T).Where(x => x.Length > 0))
                    o.Add(new MissionOral(name, "dnb", date, Inscriptions.MinutesSur(T(c["start"])), Inscriptions.MinutesSur(T(c["end"])), room, $"{Libelles["dnb"]} – salle {room}"));
            }
        }
        return o;
    }
}
