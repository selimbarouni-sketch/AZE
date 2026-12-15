namespace ExamenVH.Core;

/// <summary>
/// Dossier de travail C:\examen et ses sous-dossiers, créés automatiquement.
/// Les noms reprennent ceux de l'application web (src/lib/examFolder.ts), plus « Donnees » pour la base.
/// </summary>
public sealed class ExamFolders
{
    public const string DefaultRoot = @"C:\examen";

    public static readonly string[] SubFolders =
    [
        "ConvocationsProfs", "ConvocationsEleves", "Documents", "Plannings",
        "Resultats", "Imports", "Sauvegardes", "Donnees",
    ];

    public string Root { get; }

    public ExamFolders(string? root = null)
    {
        Root = Path.GetFullPath(string.IsNullOrWhiteSpace(root) ? DefaultRoot : root);
    }

    /// <summary>Dossier choisi par variable d'environnement (tests, poste particulier) sinon C:\examen.</summary>
    public static ExamFolders FromEnvironment() =>
        new(Environment.GetEnvironmentVariable("EXAMENVH_ROOT"));

    public string Sub(string name) => Path.Combine(Root, name);
    public string DataDir => Sub("Donnees");
    public string BackupDir => Sub("Sauvegardes");
    public string DocumentsDir => Sub("Documents");
    public string ImportsDir => Sub("Imports");

    /// <summary>Sous-dossier d'un fichier produit, d'après son nom (src/lib/examFolder.ts folderFor).</summary>
    public static string FolderFor(string filename)
    {
        var n = filename.ToLowerInvariant();
        if (n.EndsWith(".json") || n.Contains("sauvegarde")) return "Sauvegardes";
        if (n.Contains("convoc"))
            return new[] { "prof", "surveill", "jury", "enseign", "examinat" }.Any(n.Contains) ? "ConvocationsProfs" : "ConvocationsEleves";
        if (n.Contains("import") || n.Contains("modele_")) return "Imports";
        if (new[] { "releve", "resultat", "note", "pochettes_divisionnelles", "simul" }.Any(n.Contains)) return "Resultats";
        if (new[] { "planning", "surveillance", "synthese_heures", "recap_journalier", "recapitulatif_des_heures", "heures" }.Any(n.Contains)) return "Plannings";
        return "Documents";
    }

    /// <summary>Nom de fichier sans caractères interdits par Windows.</summary>
    public static string SafeName(string name) =>
        new string(name.Select(c => c < 32 || "<>:\"/\\|?*".Contains(c) ? '_' : c).ToArray()).Trim();

    /// <summary>Chemin proposé pour enregistrer un fichier produit : C:\examen\&lt;sous-dossier&gt;\&lt;nom&gt;.</summary>
    public string CheminPour(string filename) => Path.Combine(Sub(FolderFor(filename)), SafeName(filename));
    public string DatabasePath => Path.Combine(DataDir, "examenvh.db");

    /// <summary>Crée le dossier racine et tous les sous-dossiers manquants. Renvoie ceux qui ont été créés.</summary>
    public IReadOnlyList<string> EnsureCreated()
    {
        var created = new List<string>();
        if (!Directory.Exists(Root)) { Directory.CreateDirectory(Root); created.Add(Root); }
        foreach (var s in SubFolders)
        {
            var p = Sub(s);
            if (!Directory.Exists(p)) { Directory.CreateDirectory(p); created.Add(p); }
        }
        return created;
    }
}
