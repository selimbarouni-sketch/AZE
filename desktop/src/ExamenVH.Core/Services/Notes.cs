using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>Contexte des résultats : élèves de la session active et réglages du site (examType, splitHGEMC, année, ville).</summary>
public sealed record ContexteResultats(List<Eleve> Eleves, string TypeExamen, bool HgEmcSeparees, string Annee, string Ville, bool SaisieVerrouillee, bool SimulationVerrouillee);

/// <summary>
/// Notes des élèves (grades du site) : import Excel, effacement, verrous « grades » et « simul »,
/// import des notes d'oral et des moyennes générales (portail de simulation).
/// </summary>
public sealed class Notes(Database database, Referentiel referentiel, Journal journal)
{
    public const string VerrouSaisie = "grades";
    public const string VerrouSimulation = "simul";

    public ContexteResultats Charger()
    {
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var etab = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
        var eleves = db.Eleves.AsNoTracking().Where(x => x.SessionId == id).OrderBy(x => x.Ordre).ToList();
        return new ContexteResultats(eleves, string.IsNullOrEmpty(etab.TypeEvaluation) ? "DNB Blanc" : etab.TypeEvaluation, HgEmcSeparees(etab),
            etab.AnneeScolaire, etab.Ville, referentiel.Verrou(VerrouSaisie), referentiel.Verrou(VerrouSimulation));
    }

    public static bool HgEmcSeparees(Etablissement e) => DonneesSession.Objet(e.AutresParametres)["splitHGEMC"] is JsonValue v && v.TryGetValue(out bool b) && b;

    /// <summary>Réglage splitHGEMC du site : HG et EMC notées séparément (HG × 1,5 + EMC × 0,5) / 2.</summary>
    public void FixerHgEmcSeparees(bool valeur)
    {
        using var db = database.CreateContext();
        var e = db.Etablissements.FirstOrDefault();
        if (e is null) { e = new Etablissement(); db.Etablissements.Add(e); }
        var o = DonneesSession.Objet(e.AutresParametres);
        if (valeur) o["splitHGEMC"] = true; else o.Remove("splitHGEMC");
        e.AutresParametres = o.ToJsonString(WebProject.Camel);
        db.SaveChanges();
        journal.Add("Modification", "Résultats", valeur ? "HG et EMC notées séparément" : "HG/EMC : note unique");
    }

    public void Verrouiller(string cle, bool verrou)
    {
        referentiel.Verrouiller(cle, verrou);
        journal.Add(verrou ? "Verrouillage" : "Déverrouillage", "Résultats", cle == VerrouSaisie ? "Saisie des notes" : "Simulation");
    }

    private int Modifier(string verrou, Func<List<Eleve>, int> f, string action, string details)
    {
        if (referentiel.Verrou(verrou)) throw new InvalidOperationException(verrou == VerrouSaisie ? "La saisie des notes est verrouillée." : "La simulation est verrouillée.");
        using var db = database.CreateContext();
        var id = referentiel.SessionActiveId;
        var s = db.Sessions.AsNoTracking().First(x => x.Id == id);
        if (StatutsSession.LectureSeule(s.Statut)) throw new InvalidOperationException("La session est archivée : elle est en lecture seule.");
        var eleves = db.Eleves.Where(x => x.SessionId == id).OrderBy(x => x.Ordre).ToList();
        var n = f(eleves);
        foreach (var e in eleves) db.Entry(e).Property(x => x.Notes).IsModified = true;
        db.SaveChanges();
        journal.Add(action, "Résultats", string.Format(details, n));
        return n;
    }

    /// <summary>Import de masse (handleGlobalExcelImport) : nombre d'élèves mis à jour.</summary>
    public int Importer(IReadOnlyList<IReadOnlyList<string>> lignes) =>
        Modifier(VerrouSaisie, l => Resultats.ImporterNotes(lignes, l), "Import", "Notes importées : {0} élève(s)");

    /// <summary>Efface toutes les notes de tous les élèves de la session (clearAllGrades).</summary>
    public int EffacerTout() =>
        Modifier(VerrouSaisie, l => { foreach (var e in l) e.Notes = []; return l.Count; }, "Suppression", "Notes effacées : {0} élève(s)");

    /// <summary>Notes d'oral (portail de simulation, « Importer CSV »).</summary>
    public int ImporterOral(IReadOnlyList<IReadOnlyList<string>> lignes) =>
        Modifier(VerrouSimulation, l => Resultats.ImporterNote(lignes, l, "oral", "oral", "note"), "Import", "Notes d'oral importées : {0} élève(s)");

    /// <summary>Moyennes générales (portail de simulation, « Importer Excel »).</summary>
    public int ImporterMoyennes(IReadOnlyList<IReadOnlyList<string>> lignes) =>
        Modifier(VerrouSimulation, l => Resultats.ImporterNote(lignes, l, "genAvg", "moy", "générale", "generale", "annuelle"), "Import", "Moyennes générales importées : {0} élève(s)");

    /// <summary>Bordereau vide de saisie (bouton « Bordereaux vides » du site) : une ligne par élève.</summary>
    public static List<IReadOnlyList<string>> Bordereau(IEnumerable<Eleve> eleves, bool separees)
    {
        var entetes = new List<string> { "Anonymat", "Nom", "Prénom", "Classe" };
        entetes.AddRange(Resultats.Notes.Where(n => separees || n.Cle != "emc").Select(n => n.Libelle));
        var lignes = new List<IReadOnlyList<string>> { entetes };
        foreach (var e in eleves.OrderBy(x => x.Classe, StringComparer.Ordinal).ThenBy(x => x.Nom, StringComparer.Ordinal))
        {
            var l = new List<string> { e.Anonymat ?? "", e.Nom, e.Prenom, e.Classe };
            l.AddRange(Enumerable.Repeat("", entetes.Count - 4));
            lignes.Add(l);
        }
        return lignes;
    }
}
