using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Surveillances de la session active : contexte du moteur, génération, affectations manuelles, verrous.</summary>
public sealed class Surveillances(Database database, Referentiel referentiel, Journal journal)
{
    private static int? Entier(string? autres, string cle) =>
        DonneesSession.Objet(autres)[cle] is JsonValue v && double.TryParse(v.ToJsonString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? (int)d : null;

    public static VueSurveillance Vue(Session s, IEnumerable<Eleve> eleves, IEnumerable<Epreuve> epreuves) => new()
    {
        Nom = s.Id,
        Eleves = eleves.Where(e => e.SessionId == s.Id).OrderBy(e => e.Ordre).ToList(),
        Epreuves = epreuves.Where(e => e.SessionId == s.Id).OrderBy(e => e.Ordre).ToList(),
        Distribution = DonneesSession.Distribution(s.Donnees),
        ParEpreuve = DonneesSession.ParEpreuve(s.Donnees),
        Planning = DonneesSession.Planning(s.Donnees),
        Verrous = DonneesSession.VerrousPlanning(s.Donnees),
        Oraux = DonneesSession.Sous(s.Donnees, "orals"),
        OralConfig = DonneesSession.Sous(s.Donnees, "oralConfig"),
    };

    /// <summary>Contexte du moteur (contextFromDb du site). Le nom d'une session est sa clé dans le fichier du site.</summary>
    public static ContexteSurveillance Contexte(string sessionActive, IEnumerable<Session> sessions, IReadOnlyCollection<Eleve> eleves,
        IReadOnlyCollection<Epreuve> epreuves, IEnumerable<Salle> salles, IEnumerable<Enseignant> enseignants, Etablissement etab)
    {
        var liste = sessions.OrderBy(s => s.Ordre).ToList();
        var active = liste.First(s => s.Id == sessionActive);
        return new ContexteSurveillance
        {
            Session = Vue(active, eleves, epreuves),
            Salles = salles.OrderBy(s => s.Ordre).ToList(),
            Enseignants = enseignants.OrderBy(t => t.Ordre).ToList(),
            NbSurv = Entier(etab.AutresParametres, "nbSurv"),
            NbVolants = Entier(etab.AutresParametres, "nbVolants"),
            PauseMin = Entier(etab.AutresParametres, "minBreakBetweenSurv"),
            ProrataHeures = DonneesSession.Objet(etab.AutresParametres)["balanceByTeachingHours"] is JsonValue p && p.TryGetValue<bool>(out var b) && b,
            Autres = liste.Where(s => s.Id != sessionActive).Select(s => Vue(s, eleves, epreuves)).ToList(),
            RangSession = liste.IndexOf(active),
        };
    }

    public ContexteSurveillance Charger()
    {
        using var db = database.CreateContext();
        return Contexte(referentiel.SessionActiveId, db.Sessions.AsNoTracking().ToList(), db.Eleves.AsNoTracking().ToList(),
            db.Epreuves.AsNoTracking().ToList(), db.Salles.AsNoTracking().ToList(), db.Enseignants.AsNoTracking().ToList(),
            db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement());
    }

    private Session SessionModifiable(ExamenDbContext db)
    {
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        return s;
    }

    public void Enregistrer(IReadOnlyDictionary<string, string> planning, string? action = null, string details = "", bool retirerVerrous = false)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        s.Donnees = DonneesSession.AvecPlanning(s.Donnees, planning);
        if (retirerVerrous)
        {
            var o = DonneesSession.Objet(s.Donnees);
            o["planningLocks"] = new JsonObject();
            s.Donnees = o.ToJsonString(WebProject.Camel);
        }
        db.SaveChanges();
        if (action is not null) journal.Add(action, s.Libelle, details);
    }

    public void Verrouiller(string cle, bool verrou)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        s.Donnees = DonneesSession.AvecVerrouPlanning(s.Donnees, cle, verrou);
        db.SaveChanges();
    }

    public void Modifier(string cle, string? nom)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        if (DonneesSession.VerrousPlanning(s.Donnees).GetValueOrDefault(cle))
            throw new InvalidOperationException("Cette affectation est verrouillée. Déverrouillez-la avant de la modifier.");
        var p = DonneesSession.Planning(s.Donnees);
        var avant = p.GetValueOrDefault(cle);
        if (string.IsNullOrEmpty(nom)) p.Remove(cle); else p[cle] = nom;
        s.Donnees = DonneesSession.AvecPlanning(s.Donnees, p);
        db.SaveChanges();
        journal.Add("Surveillance modifiée", s.Libelle, $"{cle} : {avant ?? "—"} → {(string.IsNullOrEmpty(nom) ? "—" : nom)}");
    }

    /// <summary>Session publiée : toute modification rend des convocations obsolètes (confirmation demandée).</summary>
    public bool SessionFigee()
    {
        var s = referentiel.SessionActive();
        return s is not null && StatutsSession.Figee(s.Statut);
    }

    public bool SessionLectureSeule()
    {
        var s = referentiel.SessionActive();
        return s is not null && StatutsSession.LectureSeule(s.Statut);
    }

    /// <summary>Paramètres du moteur (config du site) : surveillants par salle, volants par créneau, pause minimale.</summary>
    public void FixerParametres(int? nbSurv = null, int? nbVolants = null, int? pauseMin = null, bool? prorataHeures = null)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.First();
        var o = DonneesSession.Objet(e.AutresParametres);
        if (nbSurv is { } a) o["nbSurv"] = Math.Max(1, a);
        if (nbVolants is { } b) o["nbVolants"] = Math.Max(0, b);
        if (pauseMin is { } c) o["minBreakBetweenSurv"] = Math.Max(0, c);
        if (prorataHeures is { } d) o["balanceByTeachingHours"] = d;
        e.AutresParametres = o.ToJsonString(WebProject.Camel);
        db.SaveChanges();
    }

    /// <summary>Application d'une proposition du moteur (ou du bouton « Auto-Planning » / « Équilibrer » de la grille).</summary>
    /// <param name="retirerVerrous">Proposition calculée en ignorant les verrous : ils sont retirés à l'application.</param>
    public void Appliquer(ResultatSurveillance r, string action, bool retirerVerrous = false) =>
        Enregistrer(r.Planning, action, $"{r.Changements.Count} modification(s), couverture {Math.Round(r.Rapport.Couverture * 100, MidpointRounding.AwayFromZero)} %", retirerVerrous);

    /// <summary>Tout verrouiller (affectations non vides) ou tout déverrouiller.</summary>
    public void VerrouillerTout(bool verrou)
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        var o = DonneesSession.Objet(s.Donnees);
        var locks = new JsonObject();
        if (verrou)
            foreach (var (k, v) in DonneesSession.Planning(s.Donnees))
                if (!string.IsNullOrEmpty(v)) locks[k] = true;
        o["planningLocks"] = locks;
        s.Donnees = o.ToJsonString(WebProject.Camel);
        db.SaveChanges();
        journal.Add(verrou ? "Verrouillage de toutes les surveillances" : "Déverrouillage de toutes les surveillances", s.Libelle, "");
    }

    /// <summary>Vider le planning : seules les affectations verrouillées sont conservées.</summary>
    public void Vider()
    {
        using var db = database.CreateContext();
        var s = SessionModifiable(db);
        var locks = DonneesSession.VerrousPlanning(s.Donnees);
        var p = DonneesSession.Planning(s.Donnees).Where(kv => locks.GetValueOrDefault(kv.Key)).ToDictionary(kv => kv.Key, kv => kv.Value);
        s.Donnees = DonneesSession.AvecPlanning(s.Donnees, p);
        db.SaveChanges();
        journal.Add("Planning vidé", s.Libelle, "Affectations non verrouillées supprimées");
    }

    /// <summary>Modification d'un enseignant depuis l'écran des surveillances (maximum, exclusion, indisponibilités).</summary>
    public void ModifierEnseignant(string id, Action<Enseignant> modif, string? action = null, string details = "")
    {
        using var db = database.CreateContext();
        var t = db.Enseignants.First(x => x.Id == id);
        modif(t);
        db.SaveChanges();
        if (action is not null) journal.Add(action, referentiel.SessionActive()?.Libelle ?? "", details);
    }

    /// <summary>Identité imprimée sur les documents de la session active.</summary>
    public Rapports.EntetePdf Entete()
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        var s = db.Sessions.AsNoTracking().FirstOrDefault(x => x.Id == referentiel.SessionActiveId);
        return new Rapports.EntetePdf(e.Nom, s?.Libelle ?? s?.Id ?? "", string.IsNullOrEmpty(s?.Annee) ? e.AnneeScolaire : s!.Annee, s?.TypeExamen ?? "",
            s?.Statut == StatutsSession.Publie, e.Logo, e.NomChef, e.CiviliteChef, e.Signature, e.TitreChef, e.SignerTousLesDocuments);
    }
}
