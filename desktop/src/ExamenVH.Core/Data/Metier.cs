using System.ComponentModel.DataAnnotations;
using ExamenVH.Core.Domain;

namespace ExamenVH.Core.Data;

/// <summary>
/// Entité reprise du site : les propriétés que l'application ne connaît pas encore sont gardées
/// telles quelles dans <see cref="Extra"/> (objet JSON), pour qu'aucune donnée ne soit perdue.
/// </summary>
public interface IAvecExtra
{
    string? Extra { get; set; }
}

public static class StatutsSession
{
    public const string Brouillon = "brouillon", Preparation = "preparation", Valide = "valide",
        Publie = "publie", Termine = "termine", Archive = "archive";

    public static readonly Dictionary<string, string> Libelles = new()
    {
        [Brouillon] = "Brouillon", [Preparation] = "En préparation", [Valide] = "Validé",
        [Publie] = "Publié", [Termine] = "Terminé", [Archive] = "Archivé",
    };

    public static readonly Dictionary<string, string> Actions = new()
    {
        [Brouillon] = "Repasser en brouillon", [Preparation] = "Repasser en préparation", [Valide] = "Valider la session",
        [Publie] = "Publier", [Termine] = "Marquer terminée", [Archive] = "Archiver",
    };

    private static readonly Dictionary<string, string[]> Transitions = new()
    {
        [Brouillon] = [Preparation], [Preparation] = [Valide], [Valide] = [Preparation, Publie],
        [Publie] = [Preparation, Termine], [Termine] = [Archive, Publie], [Archive] = [Termine],
    };

    public static IReadOnlyList<string> Suivants(string from) => Transitions.GetValueOrDefault(from, []);
    public static bool Possible(string from, string to) => Suivants(from).Contains(to);
    public static bool Figee(string s) => s is Publie or Termine or Archive;
    public static bool LectureSeule(string s) => s == Archive;
    public static readonly string[] TypesExamen = ["DNB", "BAC", "EAF", "MIXTE"];
}

/// <summary>Session d'examen (un « dataset » du site) : ses élèves, épreuves, répartitions, surveillances, oraux.</summary>
public class Session : IJournalise, IAvecExtra
{
    /// <summary>Nom-clé de la session (clé du dataset dans le site).</summary>
    [Key, MaxLength(200)] public string Id { get; set; } = "";
    public int Ordre { get; set; }
    [MaxLength(200)] public string Libelle { get; set; } = "";
    [MaxLength(20)] public string Annee { get; set; } = "";
    [MaxLength(10)] public string TypeExamen { get; set; } = "MIXTE";
    [MaxLength(20)] public string Statut { get; set; } = StatutsSession.Preparation;
    [MaxLength(10)] public string? DateDebut { get; set; }
    [MaxLength(10)] public string? DateFin { get; set; }
    /// <summary>Autres informations de la session (publication, empreintes, dérogations…), JSON.</summary>
    public string? Extra { get; set; }
    /// <summary>
    /// Données de la session pas encore reprises en tables (répartition, surveillances, oraux, corrections,
    /// incidents, verrous…), JSON, conservées à l'identique jusqu'au lot qui les traite.
    /// </summary>
    public string Donnees { get; set; } = "{}";

    public string LibelleJournal => $"Session « {Libelle} »";
}

public class Eleve : IJournalise, IAvecExtra
{
    [MaxLength(200)] public string SessionId { get; set; } = "";
    [MaxLength(100)] public string Id { get; set; } = "";
    public int Ordre { get; set; }
    [MaxLength(100)] public string Nom { get; set; } = "";
    [MaxLength(100)] public string Prenom { get; set; } = "";
    [MaxLength(50)] public string Classe { get; set; } = "";
    [MaxLength(5)] public string Sexe { get; set; } = "";
    [MaxLength(60)] public string? Mef { get; set; }
    [MaxLength(60)] public string? Anonymat { get; set; }
    public bool TiersTemps { get; set; }
    /// <summary>Ancien champ « tiersTemps » du site (conservé).</summary>
    public bool? TiersTempsAncien { get; set; }
    public List<string>? Labels { get; set; }
    public Dictionary<string, double?> Notes { get; set; } = [];
    public Dictionary<string, double?>? NotesAnnuelles { get; set; }
    [MaxLength(80)] public string? Specialite { get; set; }
    [MaxLength(80)] public string? Specialite1 { get; set; }
    [MaxLength(80)] public string? Specialite2 { get; set; }
    public Dictionary<string, string>? ChoixSpecialite { get; set; }
    [MaxLength(120)] public string? ProfRepetiteur { get; set; }
    [MaxLength(60)] public string? Ine { get; set; }
    /// <summary>Inscriptions explicites (identifiants d'épreuves). Null = règles automatiques.</summary>
    public List<string>? Epreuves { get; set; }
    public List<string>? Dispenses { get; set; }
    [MaxLength(10)] public string? DateNaissance { get; set; }
    [MaxLength(20)] public string? OralLangue { get; set; }
    public string? Extra { get; set; }

    public bool EstTT => TiersTemps || TiersTempsAncien == true;
    public bool EstPap => Labels?.Contains("PAP") == true;
    public string LibelleJournal => $"Élève {Nom} {Prenom} ({Classe})";
}

public class Enseignant : IJournalise, IAvecExtra
{
    [Key, MaxLength(100)] public string Id { get; set; } = "";
    /// <summary>Identifiant numérique dans le site (pour le réécrire à l'identique).</summary>
    public bool IdNumerique { get; set; }
    public int Ordre { get; set; }
    [MaxLength(10)] public string Civ { get; set; } = "M.";
    [MaxLength(100)] public string Nom { get; set; } = "";
    [MaxLength(100)] public string Prenom { get; set; } = "";
    [MaxLength(120)] public string Matiere { get; set; } = "Divers";
    public bool? NoHSE { get; set; }
    [MaxLength(20)] public string? Disponibilite { get; set; }
    public List<PlageDatee>? PlagesDisponibilite { get; set; }
    public List<PlageDatee>? Indisponibilites { get; set; }
    public List<PlageHebdo>? IndisponibilitesHebdo { get; set; }
    public int? MaxSurveillances { get; set; }
    public List<string>? Classes { get; set; }
    [MaxLength(200)] public string? Fonctions { get; set; }
    public bool? ExcluAutoPlanning { get; set; }
    [MaxLength(200)] public string? Email { get; set; }
    public List<PlageHebdo>? Edt { get; set; }
    public string? Extra { get; set; }

    /// <summary>Heures d'enseignement hebdomadaires (clé « teachingHours » du site), rangées dans Extra pour rester
    /// identiques au fichier du site sans changer la base.</summary>
    [System.ComponentModel.DataAnnotations.Schema.NotMapped]
    public double? HeuresEnseignement
    {
        get => string.IsNullOrEmpty(Extra) || System.Text.Json.Nodes.JsonNode.Parse(Extra) is not System.Text.Json.Nodes.JsonObject o
               || o["teachingHours"] is not System.Text.Json.Nodes.JsonValue v || !v.TryGetValue<double>(out var h) ? null : h;
        set
        {
            var o = string.IsNullOrEmpty(Extra) ? new System.Text.Json.Nodes.JsonObject() : System.Text.Json.Nodes.JsonNode.Parse(Extra) as System.Text.Json.Nodes.JsonObject ?? new();
            if (value is { } h && h > 0) o["teachingHours"] = h; else o.Remove("teachingHours");
            Extra = o.Count == 0 ? null : o.ToJsonString();
        }
    }

    public string LibelleJournal => $"Enseignant {Civ} {Nom} {Prenom}";
}

public class Salle : IJournalise, IAvecExtra
{
    [Key, MaxLength(100)] public string Id { get; set; } = "";
    public bool IdNumerique { get; set; }
    public int Ordre { get; set; }
    [MaxLength(100)] public string Nom { get; set; } = "";
    public int Capacite { get; set; }
    public bool IsTT { get; set; }
    public bool IsAmen { get; set; }
    public int? NbSurv { get; set; }
    public bool? IsSpecial { get; set; }
    public int? LayoutCols { get; set; }
    public bool? Accessible { get; set; }
    [MaxLength(300)] public string? Contraintes { get; set; }
    public List<string>? Niveaux { get; set; }
    public string? Extra { get; set; }

    public string LibelleJournal => $"Salle {Nom}";
}

/// <summary>Étiquette d'aménagement (PAP, TTEMPS, ORDI…).</summary>
public class Amenagement : IJournalise, IAvecExtra
{
    [Key, MaxLength(100)] public string Id { get; set; } = "";
    public int Ordre { get; set; }
    [MaxLength(30)] public string Code { get; set; } = "";
    [MaxLength(120)] public string Nom { get; set; } = "";
    [MaxLength(20)] public string Couleur { get; set; } = "#3498db";
    public string? Extra { get; set; }

    public string LibelleJournal => $"Aménagement {Code}";

    /// <summary>Étiquettes par défaut du site (src/lib/utils.ts DEFAULT_LABELS).</summary>
    public static Amenagement[] ParDefaut() =>
    [
        new() { Id = "_l1", Code = "TTEMPS", Couleur = "#8e44ad", Nom = "Tiers-Temps" },
        new() { Id = "_l2", Code = "DNBPRO", Couleur = "#88f10f", Nom = "DNB Pro" },
        new() { Id = "_l3", Code = "SEGPA", Couleur = "#0f31f1", Nom = "SEGPA" },
        new() { Id = "_l4", Code = "ULIS", Couleur = "#e6f10f", Nom = "ULIS" },
        new() { Id = "_l5", Code = "ORDI", Couleur = "#e67e22", Nom = "Ordinateur" },
        new() { Id = "_l6", Code = "LECT", Couleur = "#27ae60", Nom = "Assistant Lecteur" },
        new() { Id = "_l7", Code = "AESH", Couleur = "#c0392b", Nom = "Présence AESH" },
        new() { Id = "_l8", Code = "DICT", Couleur = "#f1c40f", Nom = "Dictée Aménagée" },
        new() { Id = "_l9", Code = "SCRIPT", Couleur = "#16a085", Nom = "Scripteur" },
        new() { Id = "_l10", Code = "SORT", Couleur = "#95a5a6", Nom = "Sortie 1ère Heure" },
        new() { Id = "_l11", Code = "TPSDECOMP", Couleur = "#2c3e50", Nom = "Temps Décompté" },
        new() { Id = "_l12", Code = "PAP", Couleur = "#5b6b7f", Nom = "PAP / PPS" },
    ];
}

/// <summary>Créneaux d'une épreuve : standard et tiers-temps.</summary>
public sealed class CreneauxEpreuve
{
    public List<Creneau> Std { get; set; } = [];
    public List<Creneau> Tt { get; set; } = [];
}

public sealed class Creneau
{
    public string Start { get; set; } = "";
    public string End { get; set; } = "";
    public int? OriginalIdx { get; set; }
    public string? Label { get; set; }
}

/// <summary>Épreuve d'une session. L'ordre compte : les surveillances du site y font référence par position.</summary>
public class Epreuve : IJournalise, IAvecExtra
{
    [MaxLength(200)] public string SessionId { get; set; } = "";
    [MaxLength(100)] public string Id { get; set; } = "";
    public int Ordre { get; set; }
    [MaxLength(200)] public string Nom { get; set; } = "";
    [MaxLength(10)] public string Date { get; set; } = "";
    [MaxLength(10)] public string Heure { get; set; } = "";
    [MaxLength(10)] public string HeureTT { get; set; } = "";
    public double DureeStd { get; set; }
    public double DureeTT { get; set; }
    public CreneauxEpreuve Creneaux { get; set; } = new();
    [MaxLength(80)] public string? Specialite { get; set; }
    [MaxLength(10)] public string? Categorie { get; set; }
    [MaxLength(100)] public string? SalleImposee { get; set; }
    public bool? ExcluAutoPlanning { get; set; }
    [MaxLength(80)] public string? Discipline { get; set; }
    public int? NumeroSpecialite { get; set; }
    public List<string>? Classes { get; set; }
    public string? Extra { get; set; }

    public string LibelleJournal => $"Épreuve {Nom}";
}

/// <summary>Candidat de l'oral de stage (liste importée, indépendante des inscriptions aux écrits).</summary>
public class StageCandidat : IJournalise, IAvecExtra
{
    [MaxLength(200)] public string SessionId { get; set; } = "";
    [MaxLength(100)] public string Id { get; set; } = "";
    public int Ordre { get; set; }
    [MaxLength(100)] public string Nom { get; set; } = "";
    [MaxLength(100)] public string Prenom { get; set; } = "";
    [MaxLength(50)] public string Classe { get; set; } = "";
    [MaxLength(300)] public string Intitule { get; set; } = "";
    [MaxLength(10)] public string? DateNaissance { get; set; }
    public string? Extra { get; set; }

    public string LibelleJournal => $"Candidat de stage {Nom} {Prenom}";
}
