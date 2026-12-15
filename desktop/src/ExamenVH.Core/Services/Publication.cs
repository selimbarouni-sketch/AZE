using System.Globalization;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>État de la session active vu par « Contrôle avant publication ».</summary>
public sealed class EtatPublication
{
    public required Session Session { get; init; }
    public required ContexteSurveillance Contexte { get; init; }
    public required List<GroupeControle> Groupes { get; init; }
    public required Empreintes Actuelles { get; init; }
    /// <summary>publishedFingerprints, si la session a déjà été publiée.</summary>
    public Empreintes? Publiees { get; init; }
    public bool Publiable => Controles.PeutPublier(Groupes);
    public (int Bloquants, int Avertissements) Comptes => Controles.Compter(Groupes);
    public string Libelle => string.IsNullOrEmpty(Session.Libelle) ? Session.Id : Session.Libelle;
    public (List<string> Eleves, List<string> Enseignants)? Obsoletes =>
        Publiees is null ? null : Convocations.Obsoletes(Publiees, Actuelles) is var o ? (o.Eleves, o.Enseignants) : null;
}

/// <summary>
/// Contrôle avant publication (src/components/pilotage/PublicationControl.tsx) : contrôles de cohérence,
/// dérogations motivées (journalisées), validation de la session et publication officielle des convocations,
/// avec une version conservée à chaque étape.
/// </summary>
public sealed class Publication(Database database, Referentiel referentiel, Versions versions, Journal journal)
{
    /// <summary>Longueur minimale d'une justification de dérogation.</summary>
    public const int JustificationMin = 10;

    private static JsonObject Extra(Session s) => string.IsNullOrEmpty(s.Extra) ? new JsonObject() : JsonNode.Parse(s.Extra) as JsonObject ?? new JsonObject();

    /// <summary>Dérogations enregistrées dans les informations de session.</summary>
    public static List<Derogation> Derogations(JsonObject extra) =>
        (extra["derogations"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(d => new Derogation(Surveillance.Txt(d["checkId"]), Surveillance.Txt(d["justification"]), Surveillance.Txt(d["by"]), Surveillance.Txt(d["at"])))
            .Where(d => d.CheckId.Length > 0).ToList();

    /// <summary>Données d'entrée des contrôles pour une session (contexte, réglages de l'établissement, oral de stage, informations de session).</summary>
    public static EntreeControles Entree(ContexteSurveillance c, IEnumerable<Session> sessions, Etablissement etab, IEnumerable<StageCandidat> stage, Session s)
    {
        var ex = Extra(s);
        var autres = DonneesSession.Objet(etab.AutresParametres);
        var min = autres["minSurvParSalle"] is JsonValue v && double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? (int)d : 2;
        return new EntreeControles
        {
            Contexte = c,
            Libelles = sessions.ToDictionary(x => x.Id, x => x.Libelle ?? ""),
            SeuilPap = DonneesSession.SeuilSalleSeparee(etab),
            MinSurvParSalle = min,
            CandidatsStage = stage.Where(x => x.SessionId == s.Id).OrderBy(x => x.Ordre)
                .Select(x => new CandidatStage { Id = x.Id, Nom = x.Nom, Prenom = x.Prenom, Classe = x.Classe, Intitule = x.Intitule, DateNaissance = x.DateNaissance }).ToList(),
            Derogations = Derogations(ex),
            DocumentsGeneres = ex["documentsGeneratedAt"] as JsonObject,
            EmpreintesGenerees = ex["generatedFingerprints"] is JsonObject g ? Convocations.Lire(g) : null,
        };
    }

    public EtatPublication Charger()
    {
        using var db = database.CreateContext();
        var sessions = db.Sessions.AsNoTracking().ToList();
        var etab = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        var id = referentiel.SessionActiveId;
        var s = sessions.First(x => x.Id == id);
        var c = Surveillances.Contexte(id, sessions, db.Eleves.AsNoTracking().ToList(), db.Epreuves.AsNoTracking().ToList(),
            db.Salles.AsNoTracking().ToList(), db.Enseignants.AsNoTracking().ToList(), etab);
        var e = Entree(c, sessions, etab, db.StageCandidats.AsNoTracking().Where(x => x.SessionId == id).ToList(), s);
        var ex = Extra(s);
        return new EtatPublication
        {
            Session = s, Contexte = c, Groupes = Controles.Executer(e), Actuelles = Convocations.Calculer(c),
            Publiees = ex["publishedFingerprints"] is JsonObject p ? Convocations.Lire(p) : null,
        };
    }

    private void ModifierExtra(Action<Session, JsonObject> f)
    {
        using var db = database.CreateContext();
        var s = db.Sessions.First(x => x.Id == referentiel.SessionActiveId);
        var ex = Extra(s);
        f(s, ex);
        s.Extra = ex.ToJsonString();
        db.SaveChanges();
    }

    private static string Maintenant() => DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
    private static string Utilisateur() => string.IsNullOrWhiteSpace(Environment.UserName) ? "?" : Environment.UserName;

    /// <summary>Accorde (ou remplace) une dérogation motivée à un contrôle ; tracée dans le journal.</summary>
    public void Deroger(string checkId, string justification)
    {
        var j = (justification ?? "").Trim();
        if (j.Length < JustificationMin) throw new InvalidOperationException("Rédigez une justification d'au moins 10 caractères.");
        ModifierExtra((_, ex) =>
        {
            var arr = new JsonArray();
            foreach (var d in (ex["derogations"] as JsonArray ?? []).OfType<JsonObject>())
                if (Surveillance.Txt(d["checkId"]) != checkId) arr.Add(d.DeepClone());
            arr.Add(new JsonObject { ["checkId"] = checkId, ["justification"] = j, ["by"] = Utilisateur(), ["at"] = Maintenant() });
            ex["derogations"] = arr;
        });
        journal.Add("Dérogation", "Contrôle avant publication", $"{checkId} : {j}");
    }

    public void RetirerDerogation(string checkId)
    {
        ModifierExtra((_, ex) =>
        {
            var arr = new JsonArray();
            foreach (var d in (ex["derogations"] as JsonArray ?? []).OfType<JsonObject>())
                if (Surveillance.Txt(d["checkId"]) != checkId) arr.Add(d.DeepClone());
            ex["derogations"] = arr;
        });
        journal.Add("Dérogation retirée", "Contrôle avant publication", checkId);
    }

    /// <summary>Validation de la session (depuis « en préparation ») : une version « Version validée » est conservée.</summary>
    public void Valider()
    {
        var s = referentiel.SessionActive() ?? throw new InvalidOperationException("Aucune session active.");
        if (s.Statut != StatutsSession.Preparation) throw new InvalidOperationException("Seule une session en préparation peut être validée.");
        versions.Create("Version validée");
        referentiel.ChangerStatut(s.Id, StatutsSession.Valide);
        journal.Add("Validation de la session", s.Id);
    }

    /// <summary>
    /// Publication (ou republication) officielle des convocations : possible seulement si aucun contrôle bloquant
    /// ne reste sans dérogation. Une version est conservée, puis les empreintes publiées deviennent la référence.
    /// </summary>
    public void Publier()
    {
        var etat = Charger();
        if (!etat.Publiable) throw new InvalidOperationException("Publication impossible : des contrôles bloquants restent à corriger ou à justifier.");
        var avant = etat.Session.Statut;
        if (avant != StatutsSession.Valide && avant != StatutsSession.Publie) throw new InvalidOperationException("Validez d'abord la session.");
        var republication = avant == StatutsSession.Publie;
        versions.Create(republication ? "Republication" : "Publication");
        ModifierExtra((s, ex) =>
        {
            s.Statut = StatutsSession.Publie;
            ex["publishedAt"] = Maintenant();
            ex["publishedBy"] = Utilisateur();
            ex["publishedFingerprints"] = Convocations.Ecrire(etat.Actuelles);
        });
        journal.Add(republication ? "Republication" : "Publication", etat.Session.Id,
            $"{etat.Actuelles.Eleves.Count} convocations candidats, {etat.Actuelles.Enseignants.Count} surveillants");
    }

    /// <summary>Rapport des conflits (PDF, paysage) : Rapport_controle_{session}.pdf sur le site.</summary>
    public static void Rapport(string chemin, EntetePdf e, EtatPublication etat)
    {
        var (b, w) = etat.Comptes;
        Pdf.TableauSimple(chemin, e, "Rapport de contrôle", ["Contrôle", "Gravité", "Statut", "Détail"],
            [new SectionPdf("", Controles.LignesRapport(etat.Groupes))], paysage: true, sousTitre: $"{b} bloquant(s), {w} avertissement(s)");
    }
}
