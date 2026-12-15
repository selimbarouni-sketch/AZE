using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Résumé d'une session pour la liste des sessions.</summary>
public sealed record ResumeSession(Session Session, int NbEleves, int NbEpreuves, string? PremiereDate, string? DerniereDate, bool Active);

/// <summary>
/// Données de référence : session active, verrous, sessions (création, copie, statuts, suppression),
/// reprise et export du fichier du site, données de test, remise à zéro.
/// </summary>
public sealed class Referentiel(Database database, Backups backups, Journal journal)
{
    public event Action? SessionActiveChangee;

    private string Reglage(ExamenDbContext db, string cle) => db.Reglages.AsNoTracking().FirstOrDefault(r => r.Cle == cle)?.Valeur ?? "";

    private static void Regler(ExamenDbContext db, string cle, string valeur)
    {
        var r = db.Reglages.FirstOrDefault(x => x.Cle == cle);
        if (r is null) db.Reglages.Add(new Reglage { Cle = cle, Valeur = valeur });
        else r.Valeur = valeur;
    }

    // ------------------------------------------------------------------ session active

    public string SessionActiveId
    {
        get
        {
            using var db = database.CreateContext();
            var id = Reglage(db, Settings.SessionActive);
            if (id.Length > 0 && db.Sessions.Any(s => s.Id == id)) return id;
            return db.Sessions.OrderBy(s => s.Ordre).Select(s => s.Id).FirstOrDefault() ?? "";
        }
    }

    public Session? SessionActive()
    {
        var id = SessionActiveId;
        using var db = database.CreateContext();
        return db.Sessions.AsNoTracking().FirstOrDefault(s => s.Id == id);
    }

    public void Activer(string id)
    {
        using var db = database.CreateContext();
        if (!db.Sessions.Any(s => s.Id == id)) throw new InvalidOperationException("Session introuvable.");
        Regler(db, Settings.SessionActive, id);
        db.SaveChanges();
        journal.Add("Changement de session active", id);
        SessionActiveChangee?.Invoke();
    }

    // ------------------------------------------------------------------ verrous

    public bool Verrou(string cle)
    {
        using var db = database.CreateContext();
        return JsonNode.Parse(Reglage(db, Settings.Verrous) is { Length: > 0 } v ? v : "{}")?[cle]?.GetValueKind() == System.Text.Json.JsonValueKind.True;
    }

    public void Verrouiller(string cle, bool verrou)
    {
        using var db = database.CreateContext();
        var o = JsonNode.Parse(Reglage(db, Settings.Verrous) is { Length: > 0 } v ? v : "{}") as JsonObject ?? new JsonObject();
        o[cle] = verrou;
        Regler(db, Settings.Verrous, o.ToJsonString());
        db.SaveChanges();
        var nom = cle switch { "students" => "élèves", "rooms" => "salles", "teachers" => "enseignants", _ => cle };
        journal.Add(verrou ? "Verrouillage" : "Déverrouillage", $"Liste des {nom}");
    }

    // ------------------------------------------------------------------ sessions

    public List<ResumeSession> Sessions()
    {
        var active = SessionActiveId;
        using var db = database.CreateContext();
        var eleves = db.Eleves.GroupBy(e => e.SessionId).Select(g => new { g.Key, N = g.Count() }).ToDictionary(x => x.Key, x => x.N);
        var epreuves = db.Epreuves.AsNoTracking().Select(e => new { e.SessionId, e.Date }).ToList();
        return db.Sessions.AsNoTracking().OrderBy(s => s.Ordre).AsEnumerable().Select(s =>
        {
            var dates = epreuves.Where(e => e.SessionId == s.Id && e.Date.Length > 0).Select(e => e.Date).Order(StringComparer.Ordinal).ToList();
            return new ResumeSession(s, eleves.GetValueOrDefault(s.Id), epreuves.Count(e => e.SessionId == s.Id),
                dates.FirstOrDefault(), dates.LastOrDefault(), s.Id == active);
        }).ToList();
    }

    /// <summary>Nouvelle session (brouillon), vide ou reprenant les épreuves et les élèves d'une autre session.</summary>
    public Session Creer(string nom, string typeExamen, string annee, string? copierDe)
    {
        nom = nom.Trim();
        if (nom.Length == 0) throw new InvalidOperationException("Indiquez un nom de session.");
        using var db = database.CreateContext();
        if (db.Sessions.Any(s => s.Id == nom)) throw new InvalidOperationException("Une session porte déjà ce nom.");
        var ds = WebProject.EmptyDataset(nom, annee, typeExamen, StatutsSession.Brouillon);
        ds.Remove("students"); ds.Remove("exams"); ds.Remove("session");
        var session = new Session
        {
            Id = nom, Libelle = nom, Annee = annee, TypeExamen = typeExamen, Statut = StatutsSession.Brouillon,
            Ordre = (db.Sessions.Max(s => (int?)s.Ordre) ?? -1) + 1, Donnees = ds.ToJsonString(),
        };
        db.Sessions.Add(session);
        db.SaveChanges();
        int nEl = 0, nEp = 0;
        if (!string.IsNullOrEmpty(copierDe) && db.Sessions.Any(s => s.Id == copierDe))
        {
            db.JournalDetaille = false;
            foreach (var e in db.Epreuves.AsNoTracking().Where(e => e.SessionId == copierDe).OrderBy(e => e.Ordre))
            {
                e.SessionId = nom;
                e.Id = WebProject.NewExamId();
                db.Epreuves.Add(e);
                nEp++;
            }
            foreach (var el in db.Eleves.AsNoTracking().Where(e => e.SessionId == copierDe).OrderBy(e => e.Ordre))
            {
                el.SessionId = nom;
                el.Epreuves = null;
                db.Eleves.Add(el);
                nEl++;
            }
            db.SaveChanges();
        }
        journal.Add("Création de session", copierDe is { Length: > 0 } ? $"{nom} (reprise de « {copierDe} » : {nEp} épreuve(s), {nEl} élève(s))" : nom);
        return session;
    }

    public void Modifier(string id, Action<Session> modifier)
    {
        using var db = database.CreateContext();
        var s = db.Sessions.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("Session introuvable.");
        modifier(s);
        db.SaveChanges();
    }

    /// <summary>Changement de statut selon les transitions du site. La publication se fait depuis « Contrôle &amp; publication ».</summary>
    public void ChangerStatut(string id, string vers)
    {
        if (vers == StatutsSession.Publie)
            throw new InvalidOperationException("La publication se fait depuis « Contrôle & publication », après vérification.");
        using var db = database.CreateContext();
        var s = db.Sessions.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException("Session introuvable.");
        if (!StatutsSession.Possible(s.Statut, vers))
            throw new InvalidOperationException($"Passage impossible : {StatutsSession.Libelles.GetValueOrDefault(s.Statut, s.Statut)} → {StatutsSession.Libelles.GetValueOrDefault(vers, vers)}.");
        var avant = s.Statut;
        s.Statut = vers;
        db.SaveChanges();
        journal.Add("Changement de statut", $"{id} : {StatutsSession.Libelles[avant]} → {StatutsSession.Libelles[vers]}");
    }

    /// <summary>Ce que la suppression de la session effacera.</summary>
    public string ResumeSuppression(string id)
    {
        using var db = database.CreateContext();
        var s = db.Sessions.AsNoTracking().First(x => x.Id == id);
        var d = JsonNode.Parse(string.IsNullOrWhiteSpace(s.Donnees) ? "{}" : s.Donnees) as JsonObject ?? new JsonObject();
        var surv = (d["planning"] as JsonObject)?.Count(kv => kv.Value is not null && kv.Value.ToJsonString() is not ("null" or "\"\"" or "false" or "0")) ?? 0;
        var place = (d["distribution"] as JsonObject)?.Sum(kv => (kv.Value as JsonArray)?.Count ?? 0) ?? 0;
        var inc = (d["incidents"] as JsonArray)?.Count ?? 0;
        var parts = new List<string>
        {
            $"{db.Eleves.Count(e => e.SessionId == id)} élève(s)", $"{db.Epreuves.Count(e => e.SessionId == id)} épreuve(s)",
            $"{surv} surveillance(s)", $"{place} placement(s) en salle",
        };
        if (d["orals"] is not null || db.StageCandidats.Any(c => c.SessionId == id)) parts.Add("les oraux (stage, EAF, DNB)");
        if (inc > 0) parts.Add($"{inc} incident(s)");
        return string.Join(", ", parts);
    }

    /// <summary>
    /// Suppression définitive d'une session et de toutes ses données. Salles et enseignants sont conservés.
    /// Une sauvegarde est faite juste avant ; si c'était la session active, une autre est ouverte (ou une session vide créée).
    /// </summary>
    public void Supprimer(string id)
    {
        var resume = ResumeSuppression(id);
        backups.Create("Avant suppression de session");
        using var db = database.CreateContext();
        db.JournalDetaille = false;
        db.Eleves.Where(e => e.SessionId == id).ExecuteDelete();
        db.Epreuves.Where(e => e.SessionId == id).ExecuteDelete();
        db.StageCandidats.Where(e => e.SessionId == id).ExecuteDelete();
        db.Sessions.Where(e => e.Id == id).ExecuteDelete();
        if (!db.Sessions.Any())
        {
            const string nom = "Nouvelle session";
            var ds = WebProject.EmptyDataset(nom, db.Etablissements.Select(e => e.AnneeScolaire).FirstOrDefault() ?? "", "MIXTE", StatutsSession.Preparation);
            ds.Remove("students"); ds.Remove("exams"); ds.Remove("session");
            db.Sessions.Add(new Session { Id = nom, Libelle = nom, Annee = db.Etablissements.Select(e => e.AnneeScolaire).FirstOrDefault() ?? "", TypeExamen = "MIXTE", Statut = StatutsSession.Preparation, Donnees = ds.ToJsonString() });
        }
        db.SaveChanges();
        var actif = Reglage(db, Settings.SessionActive);
        if (actif == id || actif.Length == 0)
        {
            Regler(db, Settings.SessionActive, db.Sessions.OrderBy(s => s.Ordre).Select(s => s.Id).First());
            db.SaveChanges();
        }
        db.ApresModification?.Invoke();
        journal.Add("Suppression de session", $"{id} : {resume}");
        SessionActiveChangee?.Invoke();
    }

    // ------------------------------------------------------------------ projet complet

    public ProjetDonnees Lire()
    {
        using var db = database.CreateContext();
        return WebProject.Lire(db, SessionActiveId, Reglage(db, Settings.Verrous) is { Length: > 0 } v ? v : "{}");
    }

    /// <summary>Remplace toutes les données (sauvegarde « Avant … » faite d'abord), et journalise.</summary>
    public string Remplacer(ProjetDonnees p, string action, string details)
    {
        var sauvegarde = backups.Create($"Avant {action.ToLowerInvariant()}");
        using (var db = database.CreateContext())
        {
            WebProject.Remplacer(db, p);
            db.ApresModification?.Invoke();
        }
        journal.Add(action, details);
        SessionActiveChangee?.Invoke();
        return sauvegarde;
    }

    /// <summary>
    /// Données reçues de la synchronisation en ligne : remplace toutes les données et journalise.
    /// La sauvegarde préalable est décidée par l'appelant (au plus une par heure).
    /// </summary>
    public void RemplacerDepuisSynchro(ProjetDonnees p, string details, bool sauvegarder)
    {
        if (sauvegarder) backups.Create("Avant synchronisation en ligne");
        using (var db = database.CreateContext())
        {
            WebProject.Remplacer(db, p);
            db.ApresModification?.Invoke();
        }
        journal.Add("Synchronisation en ligne", "Données reçues", details);
        SessionActiveChangee?.Invoke();
    }

    /// <summary>Reprise d'un fichier « Sauvegarder Projet » du site : remplace toutes les données.</summary>
    public (ProjetDonnees Projet, string Sauvegarde) Reprendre(string cheminJson)
    {
        var p = WebProject.Import(File.ReadAllText(cheminJson), database.Maintenant);
        var details = $"{Path.GetFileName(cheminJson)} : {Resume(p)}";
        var sauvegarde = Remplacer(p, "Reprise", details);
        using (var db = database.CreateContext())
        {
            db.Journal.AddRange(p.JournalSite);
            db.SaveChanges();
        }
        foreach (var n in p.Notes) journal.Add("Reprise", n);
        return (p, sauvegarde);
    }

    public static string Resume(ProjetDonnees p) =>
        $"{p.Sessions.Count} session(s), {p.Eleves.Count} élève(s), {p.Enseignants.Count} enseignant(s), {p.Salles.Count} salle(s), {p.Epreuves.Count} épreuve(s)";

    /// <summary>Export au format du site (relisible par le site web et par l'application).</summary>
    public void Exporter(string chemin)
    {
        var json = WebProject.ToJson(WebProject.Export(Lire()));
        File.WriteAllText(chemin, json, new System.Text.UTF8Encoding(false));
        journal.Add("Export du projet", Path.GetFileName(chemin));
    }

    public string? DonneesDeTest() => WebProject.DonneesDeTest(Lire());

    public void RetirerDonneesDeTest()
    {
        var p = Lire();
        var detail = WebProject.DonneesDeTest(p);
        if (detail is null) return;
        var propre = WebProject.SansDonneesDeTest(p);
        propre.Etablissement = p.Etablissement;
        Remplacer(propre, "Suppression des données de test", detail);
    }

    /// <summary>
    /// Repartir de zéro : supprime toutes les sessions, élèves, enseignants et salles.
    /// L'établissement (nom, logo, signature, textes) et les aménagements sont conservés.
    /// </summary>
    public void RepartirDeZero()
    {
        var cur = Lire();
        var p = new ProjetDonnees { Etablissement = cur.Etablissement, Verrous = cur.Verrous, SessionActive = "Session 1" };
        p.Amenagements.AddRange(cur.Amenagements);
        var ds = WebProject.EmptyDataset("Session 1", cur.Etablissement.AnneeScolaire, "MIXTE", StatutsSession.Preparation);
        ds.Remove("students"); ds.Remove("exams"); ds.Remove("session");
        p.Sessions.Add(new Session { Id = "Session 1", Libelle = "Session 1", Annee = cur.Etablissement.AnneeScolaire, TypeExamen = "MIXTE", Statut = StatutsSession.Preparation, Donnees = ds.ToJsonString() });
        Remplacer(p, "Remise à zéro", "sessions, élèves, enseignants et salles supprimés");
    }
}
