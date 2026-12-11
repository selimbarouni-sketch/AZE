using System.Globalization;
using System.Text.Json.Nodes;

namespace ExamenVH.Core.Domain;

/* Modèles des oraux du site (src/types.ts : StageOral, EafOral, DnbOral, OralConfig), lus et écrits au format du site.
   La lecture est tolérante (valeurs absentes ou invalides = valeurs par défaut du site) ; l'écriture repart de l'objet
   d'origine pour conserver les propriétés que l'application ne connaît pas. */

public sealed class PauseOral
{
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string? Label { get; set; }
    public bool Restart { get; set; }
}

public sealed class CandidatStage
{
    public string Id { get; set; } = "";
    public string Nom { get; set; } = "";
    public string Prenom { get; set; } = "";
    public string Classe { get; set; } = "";
    public string Intitule { get; set; } = "";
    public string? DateNaissance { get; set; }
}

public sealed class PassageStage
{
    public string CandidateId { get; set; } = "";
    public string Date { get; set; } = "";
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string Room { get; set; } = "";
    public List<string> Jury { get; set; } = [];
    public PassageStage Copie() => new() { CandidateId = CandidateId, Date = Date, Start = Start, End = End, Room = Room, Jury = [.. Jury] };
}

public sealed class OralStage
{
    public List<CandidatStage> Candidates { get; set; } = [];
    public List<string> Dates { get; set; } = [];
    public string StartTime { get; set; } = "08:30";
    public string EndTime { get; set; } = "16:30";
    public int Duration { get; set; } = 20;
    public int Gap { get; set; } = 5;
    public List<PauseOral> Pauses { get; set; } = [new() { Start = "12:00", End = "13:30", Label = "Pause déjeuner" }];
    public List<string> Rooms { get; set; } = [];
    public List<string>? Jurors { get; set; }
    public List<PassageStage> Passages { get; set; } = [];
}

public sealed class JuryEaf
{
    public string Id { get; set; } = "";
    public string Room { get; set; } = "";
    public string Examiner { get; set; } = "";
    public List<string> Dates { get; set; } = [];
}

public sealed class PassageEaf
{
    public string StudentId { get; set; } = "";
    public string JuryId { get; set; } = "";
    public string Date { get; set; } = "";
    public string Passage { get; set; } = "";
}

public sealed class OralEaf
{
    public List<string> Dates { get; set; } = [];
    public string FirstAccueil { get; set; } = "08:00";
    public string EndTime { get; set; } = "17:30";
    public int AccueilBefore { get; set; } = 5;
    public int Prep { get; set; } = 30;
    public int Passage { get; set; } = 20;
    public int Interval { get; set; } = 30;
    public List<PauseOral> Pauses { get; set; } =
    [
        new() { Start = "09:55", End = "10:20", Label = "Pause" },
        new() { Start = "12:15", End = "13:30", Label = "Pause méridienne", Restart = true },
    ];
    public List<JuryEaf> Juries { get; set; } = [];
    public List<PassageEaf> Passages { get; set; } = [];
}

public sealed class CreneauDnb
{
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
}

public sealed class PassageDnb
{
    public string StudentId { get; set; } = "";
    public string Date { get; set; } = "";
    public int Creneau { get; set; }
    public string Room { get; set; } = "";
}

public sealed class OralDnb
{
    public List<string> Dates { get; set; } = [];
    public List<CreneauDnb> Creneaux { get; set; } =
    [
        new() { Start = "08:55", End = "09:55" }, new() { Start = "10:10", End = "11:10" }, new() { Start = "11:10", End = "12:10" },
        new() { Start = "13:30", End = "14:30" }, new() { Start = "14:30", End = "15:30" }, new() { Start = "15:45", End = "16:45" },
    ];
    public List<string> Rooms { get; set; } = [];
    public int GroupSize { get; set; } = 4;
    public List<PassageDnb> Passages { get; set; } = [];
    public Dictionary<string, List<string>> Juries { get; set; } = [];
    public List<string>? Jurors { get; set; }
}

/* Ancien module d'oraux (oralConfig) */

public sealed class CreneauJury
{
    public string Date { get; set; } = "";
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public string? StudentId { get; set; }
    public CreneauJury Copie() => new() { Date = Date, Start = Start, End = End, StudentId = StudentId };
}

public sealed class JuryOral
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Room { get; set; } = "";
    public string? Specialty { get; set; }
    public List<string> Teachers { get; set; } = [];
    public List<CreneauJury> Slots { get; set; } = [];
    public JuryOral Copie() => new() { Id = Id, Name = Name, Room = Room, Specialty = Specialty, Teachers = [.. Teachers], Slots = Slots.Select(s => s.Copie()).ToList() };
}

public sealed class ConfigOrale
{
    public string Type { get; set; } = "DNB";
    public List<string> Dates { get; set; } = [];
    public string StartTime { get; set; } = "08:00";
    public string EndTime { get; set; } = "17:30";
    public int DurationPrep { get; set; } = 20;
    public int DurationPassage { get; set; } = 20;
    public int BreakTime { get; set; } = 5;
    public List<JuryOral> Juries { get; set; } = [];
}

/// <summary>Lecture et écriture des oraux au format JSON du site.</summary>
public static class OrauxJson
{
    private static string T(JsonNode? n) => Surveillance.Txt(n);
    private static string? To(JsonNode? n) => n is null ? null : Surveillance.Txt(n);

    private static int I(JsonNode? n, int defaut)
    {
        if (n is not JsonValue v) return defaut;
        if (v.TryGetValue<double>(out var d) && !double.IsNaN(d)) return (int)Math.Truncate(d);
        if (v.TryGetValue<string>(out var s) && double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var d2)) return (int)Math.Truncate(d2);
        return defaut;
    }

    private static List<string> Liste(JsonNode? n) => (n as JsonArray ?? []).Select(T).ToList();
    private static IEnumerable<JsonObject> Objets(JsonNode? n) => (n as JsonArray ?? []).OfType<JsonObject>();
    private static JsonArray Tableau(IEnumerable<string> l) => new(l.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());

    private static List<PauseOral> Pauses(JsonNode? n, List<PauseOral> defaut) => n is JsonArray a
        ? a.OfType<JsonObject>().Select(p => new PauseOral { Start = T(p["start"]), End = T(p["end"]), Label = To(p["label"]), Restart = p["restart"] is JsonValue r && r.TryGetValue<bool>(out var b) && b }).ToList()
        : defaut;

    private static JsonArray Pauses(List<PauseOral> l) => new(l.Select(p =>
    {
        var o = new JsonObject { ["start"] = p.Start, ["end"] = p.End };
        if (p.Label is not null) o["label"] = p.Label;
        if (p.Restart) o["restart"] = true;
        return (JsonNode?)o;
    }).ToArray());

    /* --------------------------------------------------------------------------- stage */

    public static OralStage Stage(JsonNode? n, IEnumerable<CandidatStage>? candidats = null)
    {
        var d = new OralStage();
        if (n is JsonObject o)
        {
            d.Dates = o["dates"] is JsonArray ? Liste(o["dates"]) : d.Dates;
            d.StartTime = o["startTime"] is null ? d.StartTime : T(o["startTime"]);
            d.EndTime = o["endTime"] is null ? d.EndTime : T(o["endTime"]);
            d.Duration = I(o["duration"], d.Duration);
            d.Gap = I(o["gap"], d.Gap);
            d.Pauses = Pauses(o["pauses"], d.Pauses);
            d.Rooms = o["rooms"] is JsonArray ? Liste(o["rooms"]) : d.Rooms;
            d.Jurors = o["jurors"] is JsonArray ? Liste(o["jurors"]) : null;
            d.Passages = Objets(o["passages"]).Select(p => new PassageStage
            {
                CandidateId = T(p["candidateId"]), Date = T(p["date"]), Start = T(p["start"]), End = T(p["end"]), Room = T(p["room"]), Jury = Liste(p["jury"]),
            }).ToList();
            d.Candidates = Objets(o["candidates"]).Select(c => new CandidatStage
            {
                Id = T(c["id"]), Nom = T(c["nom"]), Prenom = T(c["prenom"]), Classe = T(c["classe"]), Intitule = T(c["intitule"]), DateNaissance = To(c["dateNaissance"]),
            }).ToList();
        }
        if (candidats is not null) d.Candidates = candidats.ToList();
        return d;
    }

    /// <summary>Écrit la configuration de l'oral de stage (sans les candidats, gardés en table).</summary>
    public static JsonObject Ecrire(OralStage d, JsonObject? origine)
    {
        var o = (JsonObject?)origine?.DeepClone() ?? new JsonObject();
        o.Remove("candidates");
        o["dates"] = Tableau(d.Dates);
        o["startTime"] = d.StartTime;
        o["endTime"] = d.EndTime;
        o["duration"] = d.Duration;
        o["gap"] = d.Gap;
        o["pauses"] = Pauses(d.Pauses);
        o["rooms"] = Tableau(d.Rooms);
        if (d.Jurors is not null) o["jurors"] = Tableau(d.Jurors); else o.Remove("jurors");
        o["passages"] = new JsonArray(d.Passages.Select(p => (JsonNode?)new JsonObject
        {
            ["candidateId"] = p.CandidateId, ["date"] = p.Date, ["start"] = p.Start, ["end"] = p.End, ["room"] = p.Room, ["jury"] = Tableau(p.Jury),
        }).ToArray());
        return o;
    }

    /* ----------------------------------------------------------------------------- EAF */

    public static OralEaf Eaf(JsonNode? n)
    {
        var d = new OralEaf();
        if (n is not JsonObject o) return d;
        d.Dates = o["dates"] is JsonArray ? Liste(o["dates"]) : d.Dates;
        d.FirstAccueil = o["firstAccueil"] is null ? d.FirstAccueil : T(o["firstAccueil"]);
        d.EndTime = o["endTime"] is null ? d.EndTime : T(o["endTime"]);
        d.AccueilBefore = I(o["accueilBefore"], d.AccueilBefore);
        d.Prep = I(o["prep"], d.Prep);
        d.Passage = I(o["passage"], d.Passage);
        d.Interval = I(o["interval"], d.Interval);
        d.Pauses = Pauses(o["pauses"], d.Pauses);
        d.Juries = Objets(o["juries"]).Select(j => new JuryEaf { Id = T(j["id"]), Room = T(j["room"]), Examiner = T(j["examiner"]), Dates = Liste(j["dates"]) }).ToList();
        d.Passages = Objets(o["passages"]).Select(p => new PassageEaf { StudentId = T(p["studentId"]), JuryId = T(p["juryId"]), Date = T(p["date"]), Passage = T(p["passage"]) }).ToList();
        return d;
    }

    public static JsonObject Ecrire(OralEaf d, JsonObject? origine)
    {
        var o = (JsonObject?)origine?.DeepClone() ?? new JsonObject();
        o["dates"] = Tableau(d.Dates);
        o["firstAccueil"] = d.FirstAccueil;
        o["endTime"] = d.EndTime;
        o["accueilBefore"] = d.AccueilBefore;
        o["prep"] = d.Prep;
        o["passage"] = d.Passage;
        o["interval"] = d.Interval;
        o["pauses"] = Pauses(d.Pauses);
        o["juries"] = new JsonArray(d.Juries.Select(j => (JsonNode?)new JsonObject { ["id"] = j.Id, ["room"] = j.Room, ["examiner"] = j.Examiner, ["dates"] = Tableau(j.Dates) }).ToArray());
        o["passages"] = new JsonArray(d.Passages.Select(p => (JsonNode?)new JsonObject { ["studentId"] = p.StudentId, ["juryId"] = p.JuryId, ["date"] = p.Date, ["passage"] = p.Passage }).ToArray());
        return o;
    }

    /* ----------------------------------------------------------------------------- DNB */

    public static OralDnb Dnb(JsonNode? n)
    {
        var d = new OralDnb();
        if (n is not JsonObject o) return d;
        d.Dates = o["dates"] is JsonArray ? Liste(o["dates"]) : d.Dates;
        if (o["creneaux"] is JsonArray) d.Creneaux = Objets(o["creneaux"]).Select(c => new CreneauDnb { Start = T(c["start"]), End = T(c["end"]) }).ToList();
        d.Rooms = o["rooms"] is JsonArray ? Liste(o["rooms"]) : d.Rooms;
        d.GroupSize = I(o["groupSize"], d.GroupSize);
        d.Passages = Objets(o["passages"]).Select(p => new PassageDnb { StudentId = T(p["studentId"]), Date = T(p["date"]), Creneau = I(p["creneau"], 0), Room = T(p["room"]) }).ToList();
        d.Juries = (o["juries"] as JsonObject ?? []).ToDictionary(kv => kv.Key, kv => Liste(kv.Value));
        d.Jurors = o["jurors"] is JsonArray ? Liste(o["jurors"]) : null;
        return d;
    }

    public static JsonObject Ecrire(OralDnb d, JsonObject? origine)
    {
        var o = (JsonObject?)origine?.DeepClone() ?? new JsonObject();
        o["dates"] = Tableau(d.Dates);
        o["creneaux"] = new JsonArray(d.Creneaux.Select(c => (JsonNode?)new JsonObject { ["start"] = c.Start, ["end"] = c.End }).ToArray());
        o["rooms"] = Tableau(d.Rooms);
        o["groupSize"] = d.GroupSize;
        o["passages"] = new JsonArray(d.Passages.Select(p => (JsonNode?)new JsonObject { ["studentId"] = p.StudentId, ["date"] = p.Date, ["creneau"] = p.Creneau, ["room"] = p.Room }).ToArray());
        var j = new JsonObject();
        foreach (var (k, v) in d.Juries) j[k] = Tableau(v);
        o["juries"] = j;
        if (d.Jurors is not null) o["jurors"] = Tableau(d.Jurors); else o.Remove("jurors");
        return o;
    }

    /* ----------------------------------------------------------------- ancien module */

    public static ConfigOrale? Config(JsonNode? n)
    {
        if (n is not JsonObject o) return null;
        var d = new ConfigOrale();
        d.Type = o["type"] is null ? d.Type : T(o["type"]);
        d.Dates = o["dates"] is JsonArray ? Liste(o["dates"]) : d.Dates;
        d.StartTime = o["startTime"] is null ? d.StartTime : T(o["startTime"]);
        d.EndTime = o["endTime"] is null ? d.EndTime : T(o["endTime"]);
        d.DurationPrep = I(o["durationPrep"], 0);
        d.DurationPassage = I(o["durationPassage"], 0);
        d.BreakTime = I(o["breakTime"], 0);
        d.Juries = Objets(o["juries"]).Select(j => new JuryOral
        {
            Id = T(j["id"]), Name = T(j["name"]), Room = T(j["room"]), Specialty = To(j["specialty"]), Teachers = Liste(j["teachers"]),
            Slots = Objets(j["slots"]).Select(s => new CreneauJury { Date = T(s["date"]), Start = T(s["start"]), End = T(s["end"]), StudentId = s["studentId"] is null ? null : T(s["studentId"]) }).ToList(),
        }).ToList();
        return d;
    }

    public static JsonObject Ecrire(ConfigOrale d, JsonObject? origine)
    {
        var o = (JsonObject?)origine?.DeepClone() ?? new JsonObject();
        o["type"] = d.Type;
        o["dates"] = Tableau(d.Dates);
        o["startTime"] = d.StartTime;
        o["endTime"] = d.EndTime;
        o["durationPrep"] = d.DurationPrep;
        o["durationPassage"] = d.DurationPassage;
        o["breakTime"] = d.BreakTime;
        o["juries"] = new JsonArray(d.Juries.Select(j =>
        {
            var x = new JsonObject { ["id"] = j.Id, ["name"] = j.Name, ["room"] = j.Room };
            if (j.Specialty is not null) x["specialty"] = j.Specialty;
            x["teachers"] = Tableau(j.Teachers);
            x["slots"] = new JsonArray(j.Slots.Select(s =>
            {
                var so = new JsonObject { ["date"] = s.Date, ["start"] = s.Start, ["end"] = s.End };
                if (!string.IsNullOrEmpty(s.StudentId)) so["studentId"] = s.StudentId;
                return (JsonNode?)so;
            }).ToArray());
            return (JsonNode?)x;
        }).ToArray());
        return o;
    }

    /// <summary>Index candidat → passage de l'ancien module (oralPlanningFromJuries / syncOralPlanning).</summary>
    public static JsonObject Planning(IEnumerable<JuryOral> juries, ConfigOrale cfg, bool avecPreparation = true)
    {
        var o = new JsonObject();
        foreach (var j in juries)
            foreach (var s in j.Slots)
            {
                if (string.IsNullOrEmpty(s.StudentId)) continue;
                var e = new JsonObject
                {
                    ["studentId"] = s.StudentId, ["time"] = s.Start, ["room"] = j.Room, ["jury"] = Tableau(j.Teachers), ["type"] = cfg.Type, ["date"] = s.Date,
                };
                if (avecPreparation) e["prepStart"] = OrauxExamen.Fmt(Inscriptions.MinutesSur(s.Start) - cfg.DurationPrep);
                o[s.StudentId] = e;
            }
        return o;
    }
}
