using System.ComponentModel.DataAnnotations;

namespace ExamenVH.Core.Data;

/// <summary>Entité dont chaque création, modification ou suppression est inscrite au journal.</summary>
public interface IJournalise
{
    /// <summary>Nom lisible de l'objet dans le journal (« Établissement », « Élève Dupont »…).</summary>
    string LibelleJournal { get; }
}

/// <summary>Identité de l'établissement et du chef d'établissement (une seule ligne, Id = 1).</summary>
public class Etablissement : IJournalise
{
    public int Id { get; set; } = 1;
    [MaxLength(200)] public string Nom { get; set; } = "LFI Victor Hugo – Djerba";
    [MaxLength(100)] public string Ville { get; set; } = "Djerba";
    [MaxLength(20)] public string AnneeScolaire { get; set; } = "";
    [MaxLength(60)] public string TitreChef { get; set; } = "Le Proviseur";
    [MaxLength(20)] public string CiviliteChef { get; set; } = "M.";
    [MaxLength(120)] public string NomChef { get; set; } = "";
    public byte[]? Logo { get; set; }
    public byte[]? Signature { get; set; }
    /// <summary>Apposer la signature du chef d'établissement sur chaque document généré.</summary>
    public bool SignerTousLesDocuments { get; set; } = true;

    public string LibelleJournal => "Établissement";

    public static readonly string[] TitresChef =
    [
        "Le Principal", "La Principale", "Le Proviseur", "La Proviseure",
        "Le Chef d'Établissement", "La Cheffe d'Établissement",
    ];

    /// <summary>Année scolaire en cours à une date : 2026-2027 de septembre à août.</summary>
    public static string AnneeScolaireAu(DateTime d) =>
        d.Month >= 9 ? $"{d.Year}-{d.Year + 1}" : $"{d.Year - 1}-{d.Year}";
}

/// <summary>Ligne du journal : qui a changé quoi, quand, avec l'état avant et après.</summary>
public class JournalEntry
{
    public long Id { get; set; }
    public DateTime Horodatage { get; set; }
    [MaxLength(40)] public string Action { get; set; } = "";
    [MaxLength(200)] public string Objet { get; set; } = "";
    public string Details { get; set; } = "";
}

/// <summary>Instantané complet des données, restaurable depuis l'écran « Versions ».</summary>
public class VersionSnapshot
{
    public int Id { get; set; }
    public DateTime CreeLe { get; set; }
    [MaxLength(200)] public string Libelle { get; set; } = "";
    /// <summary>Données au format JSON (voir <see cref="Services.DataSnapshot"/>).</summary>
    public string Donnees { get; set; } = "";
}

/// <summary>Réglage de l'application (clé / valeur).</summary>
public class Reglage
{
    [Key, MaxLength(80)] public string Cle { get; set; } = "";
    public string Valeur { get; set; } = "";
}
