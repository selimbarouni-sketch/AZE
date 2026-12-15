using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Données nécessaires à la répartition de la session active.</summary>
public sealed record ContexteRepartition(
    Session Session, List<Eleve> Eleves, List<Epreuve> Epreuves, List<Salle> Salles,
    Dictionary<string, List<string>> Distribution, Dictionary<string, bool> Verrous,
    int Seuil, int SurveillantsParDefaut, List<VueSession> Autres)
{
    /// <summary>Répartitions propres à certaines épreuves (épreuve → salle → élèves).</summary>
    public Dictionary<string, Dictionary<string, List<string>>> ParEpreuve { get; init; } = [];
    /// <summary>Option « ne pas mélanger les classes » (une seule classe par salle).</summary>
    public bool ClassesSeparees { get; init; }
    public VueSession Vue => new(Session.Libelle, Eleves, Epreuves, Distribution, ParEpreuve);
    public Dictionary<string, Eleve> ParId { get; } = Eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());
}

/// <summary>Répartition des candidats dans les salles de la session active (écran « Répartition »).</summary>
public sealed class Organisation(Database database, Referentiel referentiel, Journal journal)
{
    public ContexteRepartition Charger()
    {
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var session = db.Sessions.AsNoTracking().First(s => s.Id == id);
        var etab = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        List<Eleve> Eleves(string sid) => db.Eleves.AsNoTracking().Where(e => e.SessionId == sid).OrderBy(e => e.Ordre).ToList();
        List<Epreuve> Epreuves(string sid) => db.Epreuves.AsNoTracking().Where(e => e.SessionId == sid).OrderBy(e => e.Ordre).ToList();
        var autres = db.Sessions.AsNoTracking().Where(s => s.Id != id).OrderBy(s => s.Ordre).ToList()
            .Select(s => new VueSession(string.IsNullOrEmpty(s.Libelle) ? s.Id : s.Libelle, Eleves(s.Id), Epreuves(s.Id), DonneesSession.Distribution(s.Donnees), DonneesSession.ParEpreuve(s.Donnees)))
            .ToList();
        return new ContexteRepartition(session, Eleves(id), Epreuves(id), db.Salles.AsNoTracking().OrderBy(s => s.Ordre).ToList(),
            DonneesSession.Distribution(session.Donnees), DonneesSession.VerrousRepartition(session.Donnees),
            DonneesSession.SeuilSalleSeparee(etab), DonneesSession.SurveillantsParDefaut(etab), autres)
        { ParEpreuve = DonneesSession.ParEpreuve(session.Donnees), ClassesSeparees = DonneesSession.ClassesSeparees(etab) };
    }

    /// <summary>Calcule une répartition automatique (sans l'appliquer).</summary>
    public static ResultatRepartition Calculer(ContexteRepartition c) =>
        Repartition.Repartir(c.Eleves, c.Salles, c.Epreuves, c.Distribution, c.Verrous,
            new OptionsRepartition { Mode = ModeRepartition.Reconstruire, SeuilSalleSeparee = c.Seuil, ClassesSeparees = c.ClassesSeparees },
            Repartition.OccupationAutres(c.Autres), c.ParEpreuve);

    /// <summary>Enregistre une répartition dans la session active.</summary>
    public void Enregistrer(Dictionary<string, List<string>> distribution, string? action = null, string details = "")
    {
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        var eleves = db.Eleves.AsNoTracking().Where(e => e.SessionId == id).ToList();
        s.Donnees = DonneesSession.AvecDistribution(s.Donnees, distribution, eleves);
        db.SaveChanges();
        if (action is not null) journal.Add(action, s.Libelle, details);
    }

    // ------------------------------------------------------------------ répartition propre à une épreuve

    /// <summary>Calcule la répartition d'une épreuve dans les salles choisies (sans l'appliquer).</summary>
    public static ResultatRepartition CalculerEpreuve(ContexteRepartition c, Epreuve e, IReadOnlyList<string> salles, bool regrouperParSpecialite)
    {
        var autour = RepartitionEpreuve.OccupationAutour(c.Vue, e, Repartition.OccupationAutres(c.Autres));
        var avant = Inscriptions.IndexSalles(c.Distribution, c.ParEpreuve);
        var idxAvant = c.Eleves.Where(s => Inscriptions.SalleDe(s.Id, e, avant) is not null).ToDictionary(s => s.Id, s => Inscriptions.SalleDe(s.Id, e, avant)!);
        return RepartitionEpreuve.Repartir(c.Eleves, c.Salles, e,
            new OptionsEpreuve { Salles = salles, RegrouperParSpecialite = regrouperParSpecialite, SeuilSalleSeparee = c.Seuil, ClassesSeparees = c.ClassesSeparees }, autour, idxAvant);
    }

    /// <summary>Enregistre la répartition propre d'une épreuve ; null la retire (retour à la salle habituelle de chaque élève).</summary>
    public void EnregistrerEpreuve(Epreuve e, Dictionary<string, List<string>>? distribution, string? action = null, string details = "")
    {
        if (string.IsNullOrEmpty(e.Id)) throw new InvalidOperationException("Épreuve sans identifiant : enregistrez d'abord les épreuves.");
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        s.Donnees = DonneesSession.AvecRepartitionEpreuve(s.Donnees, e.Id, distribution);
        db.SaveChanges();
        journal.Add(action ?? (distribution is null ? "Répartition de l'épreuve retirée" : "Répartition de l'épreuve"), s.Libelle, string.IsNullOrEmpty(details) ? e.Nom : $"{e.Nom} : {details}");
    }

    /// <summary>Les salles de l'épreuve deviennent la salle habituelle de ses candidats (toute la session) ;
    /// sa répartition propre est retirée.</summary>
    public static Dictionary<string, List<string>> FusionnerDansSession(Dictionary<string, List<string>> session, IReadOnlyDictionary<string, List<string>> propre)
    {
        var d = session.ToDictionary(kv => kv.Key, kv => kv.Value.ToList());
        foreach (var (salle, ids) in propre)
            foreach (var id in ids) d = Deplacer(d, id, salle);
        return d.Where(kv => kv.Value.Count > 0).ToDictionary(kv => kv.Key, kv => kv.Value);
    }

    /// <summary>Enregistre en une fois : salles de l'épreuve → salles habituelles, puis retrait de sa répartition propre.</summary>
    public int GarderPourLaSession(Epreuve e)
    {
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        if (!DonneesSession.ParEpreuve(s.Donnees).TryGetValue(e.Id, out var propre)) return 0;
        var eleves = db.Eleves.AsNoTracking().Where(x => x.SessionId == id).ToList();
        var d = FusionnerDansSession(DonneesSession.Distribution(s.Donnees), propre);
        s.Donnees = DonneesSession.AvecRepartitionEpreuve(DonneesSession.AvecDistribution(s.Donnees, d, eleves), e.Id, null);
        db.SaveChanges();
        var n = propre.Values.Sum(l => l.Count);
        journal.Add("Répartition de l'épreuve gardée pour la session", s.Libelle, $"{e.Nom} : {n} élève(s)");
        return n;
    }

    public void AppliquerEpreuve(Epreuve e, ResultatRepartition r) =>
        EnregistrerEpreuve(e, r.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Select(x => x.Id).ToList()),
            "Répartition de l'épreuve", $"{r.Places} placé(s), {r.NonPlaces.Count} non placé(s)");

    public void Appliquer(ResultatRepartition r) =>
        Enregistrer(r.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Select(e => e.Id).ToList()),
            "Répartition automatique", $"{r.Places} placé(s), {r.NonPlaces.Count} non placé(s)");

    /// <summary>Déplace un élève (vers une salle, ou vers la zone tampon = non placé).</summary>
    public static Dictionary<string, List<string>> Deplacer(Dictionary<string, List<string>> distribution, string idEleve, string vers)
    {
        var d = distribution.ToDictionary(kv => kv.Key, kv => kv.Value.Where(x => x != idEleve).ToList());
        if (vers != Repartition.ZoneTampon)
        {
            if (!d.TryGetValue(vers, out var l)) d[vers] = l = [];
            l.Add(idEleve);
        }
        return d;
    }

    /// <summary>Niveaux déjà présents dans la salle, autres que celui de l'élève (contrôle « niveaux mélangés »).</summary>
    public static List<string> AutresNiveaux(ContexteRepartition c, Dictionary<string, List<string>> distribution, string idEleve, string salle)
    {
        if (salle == Repartition.ZoneTampon || !c.ParId.TryGetValue(idEleve, out var e)) return [];
        var lv = Niveaux.De(e.Classe);
        return (distribution.GetValueOrDefault(salle) ?? [])
            .Select(i => c.ParId.TryGetValue(i, out var x) ? Niveaux.De(x.Classe) : null)
            .Where(l => l != lv).Distinct()
            .Select(l => l is null ? "autre niveau" : Repartition.Libelle(l)).ToList();
    }

    // ------------------------------------------------------------------ salles par niveau

    public void ModifierSalle(string idSalle, Action<Salle> modif)
    {
        using var db = database.CreateContext();
        var s = db.Salles.First(x => x.Id == idSalle);
        modif(s);
        db.SaveChanges();
    }

    public void FixerSeuil(int seuil)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.First();
        DonneesSession.FixerSeuilSalleSeparee(e, seuil);
        db.SaveChanges();
    }

    /// <summary>Option « ne pas mélanger les classes » de la répartition automatique.</summary>
    public void FixerClassesSeparees(bool oui)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.First();
        DonneesSession.FixerClassesSeparees(e, oui);
        db.SaveChanges();
        journal.Add("Répartition", "Option", oui ? "Classes séparées : une seule classe par salle" : "Classes mélangées autorisées");
    }
}
