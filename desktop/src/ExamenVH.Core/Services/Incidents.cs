using System.Globalization;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Absence, retard, incident ou aménagement de la session (Incident du site).</summary>
public sealed record Incident(string Id, string Date, string Type, string? EleveId, string? Enseignant, int? EpreuveIdx,
    string Description, string CreeLe, string CreePar);

/// <summary>
/// Absences, incidents et aménagements (src/components/pilotage/Incidents.tsx) : suivi daté et tracé de chaque
/// événement de la session, conservé dans les données de la session (« incidents » du site).
/// </summary>
public sealed class Incidents(Database database, Referentiel referentiel, Journal journal)
{
    public static readonly Dictionary<string, string> Types = new()
    {
        ["absence"] = "Absence", ["retard"] = "Retard", ["incident"] = "Incident", ["amenagement"] = "Aménagement",
    };

    public static readonly string[] Entetes = ["Date", "Type", "Personne", "Épreuve", "Description", "Saisi par"];

    private static string? T(JsonNode? n) => n is JsonValue ? Surveillance.Txt(n) is { Length: > 0 } s ? s : null : null;

    public static List<Incident> Lire(string? donnees) =>
        (DonneesSession.Objet(donnees)["incidents"] as JsonArray ?? []).OfType<JsonObject>().Select(o => new Incident(
            T(o["id"]) ?? "", T(o["date"]) ?? "", T(o["type"]) ?? "incident", T(o["studentId"]), T(o["teacherName"]),
            o["examIdx"] is JsonValue v && double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? (int)d : null,
            T(o["description"]) ?? "", T(o["createdAt"]) ?? "", T(o["createdBy"]) ?? "")).ToList();

    public List<Incident> Lister()
    {
        using var db = database.CreateContext();
        return Lire(db.Sessions.AsNoTracking().First(x => x.Id == referentiel.SessionActiveId).Donnees);
    }

    private void Modifier(Func<JsonArray, JsonArray> f)
    {
        using var db = database.CreateContext();
        var s = db.Sessions.First(x => x.Id == referentiel.SessionActiveId);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        var o = DonneesSession.Objet(s.Donnees);
        o["incidents"] = f(o["incidents"] as JsonArray ?? []);
        s.Donnees = o.ToJsonString();
        db.SaveChanges();
    }

    /// <summary>Nouvel enregistrement, placé en tête de liste. Mêmes contrôles que le site.</summary>
    public Incident Ajouter(string type, string date, string? eleveId, string? enseignant, int? epreuveIdx, string description)
    {
        var desc = (description ?? "").Trim();
        if (desc.Length == 0 && type != "absence") throw new InvalidOperationException("Décrivez l'événement.");
        if (string.IsNullOrEmpty(eleveId) && string.IsNullOrEmpty(enseignant)) throw new InvalidOperationException("Choisissez un candidat ou un enseignant.");
        if (!Types.ContainsKey(type)) throw new InvalidOperationException("Type d'événement inconnu.");
        var inc = new Incident($"{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds():x}{Guid.NewGuid().ToString("N")[..4]}", date, type,
            string.IsNullOrEmpty(eleveId) ? null : eleveId, string.IsNullOrEmpty(enseignant) ? null : enseignant, epreuveIdx, desc,
            DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
            string.IsNullOrWhiteSpace(Environment.UserName) ? "?" : Environment.UserName);
        Modifier(a =>
        {
            var o = new JsonObject { ["id"] = inc.Id, ["type"] = inc.Type, ["date"] = inc.Date };
            if (inc.EleveId is not null) o["studentId"] = inc.EleveId;
            if (inc.Enseignant is not null) o["teacherName"] = inc.Enseignant;
            if (inc.EpreuveIdx is not null) o["examIdx"] = inc.EpreuveIdx;
            o["description"] = inc.Description;
            o["createdAt"] = inc.CreeLe;
            o["createdBy"] = inc.CreePar;
            var n = new JsonArray { o };
            foreach (var x in a) n.Add(x?.DeepClone());
            return n;
        });
        journal.Add($"{Types[type]} enregistré(e)", "Incidents", inc.Description);
        return inc;
    }

    public void Supprimer(string id)
    {
        var desc = "";
        Modifier(a =>
        {
            var n = new JsonArray();
            foreach (var x in a)
                if (x is JsonObject o && Surveillance.Txt(o["id"]) == id) desc = Surveillance.Txt(o["description"]);
                else n.Add(x?.DeepClone());
            return n;
        });
        journal.Add("Incident supprimé", "Incidents", desc);
    }

    /// <summary>Lignes des exports (Excel et PDF) : date, type, personne, épreuve, description, saisi par.</summary>
    public static List<IReadOnlyList<string>> Lignes(IEnumerable<Incident> liste, IReadOnlyList<Eleve> eleves, IReadOnlyList<Epreuve> epreuves) =>
        liste.Select(i =>
        {
            var s = eleves.FirstOrDefault(x => x.Id == i.EleveId);
            return (IReadOnlyList<string>)[Texte.FrDate(i.Date), Types.GetValueOrDefault(i.Type, i.Type), s is not null ? $"{s.Nom} {s.Prenom} ({s.Classe})" : i.Enseignant ?? "",
                i.EpreuveIdx is { } k && k >= 0 && k < epreuves.Count ? epreuves[k].Nom : "", i.Description, $"{i.CreePar} – {Pilotage.DateHeure(i.CreeLe)}"];
        }).ToList();
}
