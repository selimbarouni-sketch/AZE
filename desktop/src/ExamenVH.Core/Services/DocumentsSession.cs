using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>
/// Documents de la session active : chargement des données, textes des consignes (paramètres du site),
/// marquage des convocations générées (markGenerated : empreintes et date de génération) et convocations obsolètes.
/// </summary>
public sealed class DocumentsSession(Database database, Referentiel referentiel, Journal journal)
{
    public const string ConvocationsEleves = "convocations-eleves", ConvocationsSurveillants = "convocations-surveillants";

    public ContexteDocuments Charger()
    {
        using var db = database.CreateContext();
        var sessions = db.Sessions.AsNoTracking().ToList();
        var etab = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        var id = referentiel.SessionActiveId;
        var c = Surveillances.Contexte(id, sessions, db.Eleves.AsNoTracking().ToList(), db.Epreuves.AsNoTracking().ToList(),
            db.Salles.AsNoTracking().ToList(), db.Enseignants.AsNoTracking().ToList(), etab);
        var s = sessions.First(x => x.Id == id);
        return new ContexteDocuments
        {
            Contexte = c, Etablissement = etab, Session = s,
            Entete = new EntetePdf(etab.Nom, string.IsNullOrEmpty(s.Libelle) ? s.Id : s.Libelle, string.IsNullOrEmpty(s.Annee) ? etab.AnneeScolaire : s.Annee, s.TypeExamen,
                s.Statut == StatutsSession.Publie, etab.Logo, etab.NomChef, etab.CiviliteChef, etab.Signature, etab.TitreChef, etab.SignerTousLesDocuments),
            Libelles = sessions.ToDictionary(x => x.Id, x => string.IsNullOrEmpty(x.Libelle) ? x.Id : x.Libelle),
            Stage = db.StageCandidats.AsNoTracking().Where(x => x.SessionId == id).OrderBy(x => x.Ordre).ToList(),
        };
    }

    /// <summary>Paramètre du site (texte des consignes, format…), tel qu'il est enregistré.</summary>
    public JsonNode? Parametre(string cle)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        return DonneesSession.Objet(e.AutresParametres)[cle]?.DeepClone();
    }

    /// <summary>Enregistre un paramètre du site (null : retour à la valeur par défaut).</summary>
    public void FixerParametre(string cle, JsonNode? valeur, string? action = null)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.FirstOrDefault();
        if (e is null) { e = new Etablissement(); db.Etablissements.Add(e); }
        var o = DonneesSession.Objet(e.AutresParametres);
        if (valeur is null) o.Remove(cle); else o[cle] = valeur;
        e.AutresParametres = o.ToJsonString();
        db.SaveChanges();
        if (action is not null) journal.Add(action, "Paramètres des documents", cle);
    }

    private static JsonObject Extra(Session s) => string.IsNullOrEmpty(s.Extra) ? new JsonObject() : JsonNode.Parse(s.Extra) as JsonObject ?? new JsonObject();

    /// <summary>
    /// Convocations générées (markGenerated) : les empreintes des convocations incluses sont mémorisées
    /// (toutes si <paramref name="ids"/> est null) avec la date de génération, et l'action est journalisée.
    /// </summary>
    public void MarquerGenere(string type, IReadOnlyCollection<string>? ids = null)
    {
        var fp = Convocations.Calculer(Charger().Contexte);
        using var db = database.CreateContext();
        var s = db.Sessions.First(x => x.Id == referentiel.SessionActiveId);
        var ex = Extra(s);
        var avant = Convocations.Lire(ex["generatedFingerprints"]);
        var eleves = type == ConvocationsEleves;
        var source = eleves ? fp.Eleves : fp.Enseignants;
        var fusion = ids is not null ? new Dictionary<string, string>(eleves ? avant.Eleves : avant.Enseignants) : [];
        foreach (var id in ids ?? source.Keys.ToList())
            if (source.TryGetValue(id, out var h)) fusion[id] = h; else fusion.Remove(id);
        var nouveau = eleves ? avant with { Eleves = fusion } : avant with { Enseignants = fusion };
        ex["generatedFingerprints"] = Convocations.Ecrire(nouveau);
        var dates = ex["documentsGeneratedAt"] as JsonObject ?? new JsonObject();
        dates[type] = database.Maintenant().ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", System.Globalization.CultureInfo.InvariantCulture);
        ex["documentsGeneratedAt"] = dates;
        s.Extra = ex.ToJsonString();
        db.SaveChanges();
        journal.Add("Génération de documents", s.Libelle, eleves ? "Convocations des candidats" : "Convocations des surveillants");
    }

    /// <summary>Date de la dernière génération d'un type de document, ou null.</summary>
    public DateTime? DateGeneration(string type)
    {
        using var db = database.CreateContext();
        var s = db.Sessions.AsNoTracking().FirstOrDefault(x => x.Id == referentiel.SessionActiveId);
        if (s is null) return null;
        return Extra(s)["documentsGeneratedAt"]?[type] is JsonValue v && DateTime.TryParse(Surveillance.Txt(v), System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var d) ? d.ToLocalTime() : null;
    }

    /// <summary>Convocations dont le contenu a changé depuis leur dernière génération (élèves : identifiants ; enseignants : noms).</summary>
    public (List<string> Eleves, List<string> Enseignants) Obsoletes(ContexteDocuments d)
    {
        var ex = Extra(d.Session);
        if (ex["generatedFingerprints"] is null) return ([], []);
        var o = Convocations.Obsoletes(Convocations.Lire(ex["generatedFingerprints"]), Convocations.Calculer(d.Contexte));
        // Seuls les types déjà générés sont signalés
        var dates = ex["documentsGeneratedAt"] as JsonObject;
        return (dates?[ConvocationsEleves] is null ? [] : o.Eleves, dates?[ConvocationsSurveillants] is null ? [] : o.Enseignants);
    }

    /// <summary>Choix de spécialité d'un élève de Terminale pour une épreuve (specialtyChoice).</summary>
    public void FixerChoixSpecialite(string idEleve, string epreuve, string? specialite)
    {
        using var db = database.CreateContext();
        var e = db.Eleves.First(x => x.SessionId == referentiel.SessionActiveId && x.Id == idEleve);
        var ch = new Dictionary<string, string>(e.ChoixSpecialite ?? []) { [epreuve] = specialite ?? "" };
        e.ChoixSpecialite = ch;
        db.SaveChanges();
        journal.Add("Choix de spécialité", e.LibelleJournal, $"{epreuve} : {(string.IsNullOrEmpty(specialite) ? "aucun" : specialite)}");
    }
}
