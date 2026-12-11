using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>État des oraux de la session active, au format du site (orals, oralConfig, oralPlanning).</summary>
public sealed class EtatOraux
{
    public required ContexteSurveillance C { get; init; }
    public required string SessionId { get; init; }
    public required string Libelle { get; init; }
    public bool LectureSeule { get; init; }
    public bool Figee { get; init; }
    public required OralStage Stage { get; init; }
    public required OralEaf Eaf { get; init; }
    public required OralDnb Dnb { get; init; }
    /// <summary>Ancien module (oralConfig) ; null si la session n'en a pas.</summary>
    public ConfigOrale? Config { get; init; }
    /// <summary>Index candidat → passage de l'ancien module (oralPlanning) ; null si absent.</summary>
    public JsonObject? OralPlanning { get; init; }
    /// <summary>Spécialités des élèves de Terminale saisies sur le site (specialtyTLE : élève → spécialités).</summary>
    public Dictionary<string, List<string>> SpecialitesTle { get; init; } = [];

    public List<Eleve> Eleves => C.Session.Eleves;
    public List<Enseignant> Enseignants => C.Enseignants;

    /// <summary>Contexte des moteurs : <paramref name="exclu"/> = stage, eaf, dnb ; null pour l'ancien module.</summary>
    public EnvOral Env(string? exclu) => new() { Enseignants = C.Enseignants, Occupations = Surveillance.OccupationsExaminateurs(C, exclu), Epreuves = C.Session.Epreuves };
}

/// <summary>
/// Oraux de la session active : oral de stage (candidats en table), oral de français (EAF), oral du DNB, ancien module
/// d'oraux (jurys et créneaux, index des passages), langue de présentation des élèves, emplois du temps des enseignants.
/// </summary>
public sealed class Oraux(Database database, Referentiel referentiel, Journal journal)
{
    public EtatOraux Charger()
    {
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var sessions = db.Sessions.AsNoTracking().ToList();
        var s = sessions.First(x => x.Id == id);
        var c = Surveillances.Contexte(id, sessions, db.Eleves.AsNoTracking().ToList(), db.Epreuves.AsNoTracking().ToList(),
            db.Salles.AsNoTracking().ToList(), db.Enseignants.AsNoTracking().ToList(), db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement());
        var o = DonneesSession.Objet(s.Donnees);
        var cands = db.StageCandidats.AsNoTracking().Where(x => x.SessionId == id).OrderBy(x => x.Ordre).ToList()
            .Select(x => new CandidatStage { Id = x.Id, Nom = x.Nom, Prenom = x.Prenom, Classe = x.Classe, Intitule = x.Intitule, DateNaissance = x.DateNaissance }).ToList();
        var tle = new Dictionary<string, List<string>>();
        if (o["specialtyTLE"] is JsonObject st)
            foreach (var (k, v) in st) tle[k] = (v as JsonArray ?? []).Select(Surveillance.Txt).Where(x => x.Length > 0).ToList();
        return new EtatOraux
        {
            C = c, SessionId = id, Libelle = s.Libelle,
            LectureSeule = StatutsSession.LectureSeule(s.Statut), Figee = StatutsSession.Figee(s.Statut),
            Stage = OrauxJson.Stage(o["orals"]?["stage"], cands),
            Eaf = OrauxJson.Eaf(o["orals"]?["eaf"]),
            Dnb = OrauxJson.Dnb(o["orals"]?["dnb"]),
            Config = OrauxJson.Config(o["oralConfig"]),
            OralPlanning = o["oralPlanning"] as JsonObject,
            SpecialitesTle = tle,
        };
    }

    private Session SessionModifiable(ExamenDbContext db)
    {
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        return s;
    }

    private void Oral(string cle, Func<JsonObject?, JsonObject> ecrire, string? action, string details, Action<ExamenDbContext, Session>? aussi = null)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        var o = DonneesSession.Objet(s.Donnees);
        if (o["orals"] is not JsonObject orals) o["orals"] = orals = new JsonObject();
        orals[cle] = ecrire(orals[cle] as JsonObject);
        s.Donnees = o.ToJsonString(WebProject.Camel);
        aussi?.Invoke(db, s);
        db.SaveChanges();
        if (action is not null) journal.Add(action, s.Libelle, details);
    }

    /// <summary>Enregistre l'oral de stage : la configuration dans les données de session, les candidats en table.</summary>
    public void EnregistrerStage(OralStage cfg, string? action = null, string details = "") =>
        Oral("stage", origine => OrauxJson.Ecrire(cfg, origine), action, details, (db, s) =>
        {
            var existants = db.StageCandidats.Where(x => x.SessionId == s.Id).ToList();
            var parId = existants.GroupBy(x => x.Id).ToDictionary(g => g.Key, g => g.First());
            var gardes = new HashSet<string>();
            var ordre = 0;
            foreach (var c in cfg.Candidates)
            {
                if (string.IsNullOrEmpty(c.Id) || !gardes.Add(c.Id)) continue;
                if (!parId.TryGetValue(c.Id, out var e))
                {
                    e = new StageCandidat { SessionId = s.Id, Id = c.Id };
                    db.StageCandidats.Add(e);
                }
                e.Ordre = ordre++;
                e.Nom = c.Nom;
                e.Prenom = c.Prenom;
                e.Classe = c.Classe;
                e.Intitule = c.Intitule;
                e.DateNaissance = c.DateNaissance;
            }
            db.StageCandidats.RemoveRange(existants.Where(x => !gardes.Contains(x.Id)));
        });

    public void EnregistrerEaf(OralEaf cfg, string? action = null, string details = "") => Oral("eaf", origine => OrauxJson.Ecrire(cfg, origine), action, details);

    public void EnregistrerDnb(OralDnb cfg, string? action = null, string details = "") => Oral("dnb", origine => OrauxJson.Ecrire(cfg, origine), action, details);

    /// <summary>Ancien module : enregistre la configuration et, si fourni, remplace l'index des passages (oralPlanning).</summary>
    public void EnregistrerConfig(ConfigOrale cfg, JsonObject? planning = null, string? action = null, string details = "")
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        var o = DonneesSession.Objet(s.Donnees);
        o["oralConfig"] = OrauxJson.Ecrire(cfg, o["oralConfig"] as JsonObject);
        if (planning is not null) o["oralPlanning"] = planning.DeepClone();
        s.Donnees = o.ToJsonString(WebProject.Camel);
        db.SaveChanges();
        if (action is not null) journal.Add(action, s.Libelle, details);
    }

    /// <summary>Vider le planning de l'ancien module : jurys et créneaux supprimés, index des passages vidé (clearAllPlanning).</summary>
    public void ViderAncien(ConfigOrale cfg)
    {
        cfg.Juries = [];
        EnregistrerConfig(cfg, new JsonObject(), "Oraux : planning vidé", "Jurys et créneaux supprimés");
    }

    /// <summary>Langue de présentation de l'oral du DNB (le français n'est pas enregistré, comme sur le site).</summary>
    public void FixerLangue(string eleveId, string langue)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        var e = db.Eleves.First(x => x.SessionId == s.Id && x.Id == eleveId);
        e.OralLangue = langue == "français" ? null : langue;
        db.SaveChanges();
    }

    /// <summary>Remplace l'emploi du temps d'un enseignant.</summary>
    public void FixerEdt(string enseignantId, List<PlageHebdo> creneaux)
    {
        using var db = database.CreateContext();
        var t = db.Enseignants.First(x => x.Id == enseignantId);
        t.Edt = creneaux.Select(x => x with { }).ToList();
        db.SaveChanges();
    }

    /// <summary>Enregistre les emplois du temps lus dans des PDF Pronote (enseignant → créneaux, ceux d'un même enseignant cumulés).</summary>
    public int ImporterEdt(IReadOnlyList<(string EnseignantId, string Nom, List<PlageHebdo> Creneaux)> lus)
    {
        var ok = lus.Where(r => !string.IsNullOrEmpty(r.EnseignantId) && r.Creneaux.Count > 0).ToList();
        if (ok.Count == 0) return 0;
        using var db = database.CreateContext();
        foreach (var g in ok.GroupBy(r => r.EnseignantId))
        {
            var t = db.Enseignants.FirstOrDefault(x => x.Id == g.Key);
            if (t is not null) t.Edt = g.SelectMany(r => r.Creneaux).Select(x => x with { }).ToList();
        }
        db.SaveChanges();
        journal.Add("Import des emplois du temps (PDF Pronote)", referentiel.SessionActive()?.Libelle ?? "", string.Join(" ; ", ok.Select(r => $"{r.Nom} : {r.Creneaux.Count} créneau(x)")));
        return ok.Count;
    }
}
