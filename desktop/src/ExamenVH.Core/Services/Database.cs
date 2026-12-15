using ExamenVH.Core.Data;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>
/// Ouvre la base SQLite de C:\examen\Donnees, la crée ou la met à niveau (avec une sauvegarde juste avant),
/// et fabrique les contextes de données.
/// </summary>
public sealed class Database
{
    public ExamFolders Folders { get; }
    public string Path => Folders.DatabasePath;
    public Func<DateTime> Maintenant { get; init; } = () => DateTime.Now;

    /// <summary>Déclenché après chaque modification de données métier (sert aux sauvegardes automatiques).</summary>
    public event Action? Modifiee;

    public Database(ExamFolders folders) { Folders = folders; }

    public ExamenDbContext CreateContext() => new(ExamenDbContext.OptionsFor(Path))
    {
        Maintenant = Maintenant,
        ApresModification = () => Modifiee?.Invoke(),
    };

    public sealed record OpenResult(bool Creee, IReadOnlyList<string> MigrationsAppliquees, string? SauvegardeAvantMiseANiveau);

    /// <summary>
    /// Crée les dossiers, puis la base si elle n'existe pas. Si la base existe et que l'application
    /// apporte de nouvelles tables, elle est d'abord sauvegardée, puis mise à niveau.
    /// </summary>
    public OpenResult Open(Backups backups)
    {
        Folders.EnsureCreated();
        var existed = File.Exists(Path) && new FileInfo(Path).Length > 0;
        if (existed)
        {
            var integrity = Backups.IntegrityCheck(Path);
            if (integrity != "ok")
                throw new InvalidDataException(
                    $"La base de données est endommagée ({integrity}). Restaurez une sauvegarde depuis {Folders.BackupDir}.");
        }

        using var db = CreateContext();
        var pending = db.Database.GetPendingMigrations().ToList();
        string? backup = null;
        if (existed && pending.Count > 0)
            backup = backups.Create("Avant mise à niveau");
        db.Database.Migrate();

        using (var cn = new SqliteConnection($"Data Source={Path};Pooling=False"))
        {
            cn.Open();
            using var cmd = cn.CreateCommand();
            cmd.CommandText = "PRAGMA journal_mode=WAL;";
            cmd.ExecuteNonQuery();
        }

        if (!db.Etablissements.Any())
        {
            db.Etablissements.Add(new Etablissement { AnneeScolaire = Etablissement.AnneeScolaireAu(Maintenant()) });
            db.SaveChanges();
        }
        Initialiser(db);
        return new OpenResult(!existed, pending, backup);
    }

    /// <summary>Valeurs de départ du site : étiquettes d'aménagement par défaut et une session « Examens blancs ».</summary>
    private static void Initialiser(ExamenDbContext db)
    {
        if (db.Reglages.Any(r => r.Cle == "initialisation.lot2")) return;
        var detaille = db.JournalDetaille;
        db.JournalDetaille = false;
        try
        {
            if (!db.Amenagements.Any()) db.Amenagements.AddRange(Amenagement.ParDefaut().Select((a, i) => { a.Ordre = i; return a; }));
            if (!db.Sessions.Any())
            {
                var annee = db.Etablissements.Select(e => e.AnneeScolaire).FirstOrDefault() ?? "";
                const string nom = "Examens blancs";
                var ds = WebProject.EmptyDataset(nom, annee, "MIXTE", StatutsSession.Preparation);
                ds.Remove("students"); ds.Remove("exams"); ds.Remove("session");
                db.Sessions.Add(new Session
                {
                    Id = nom, Libelle = nom, Annee = annee, TypeExamen = "MIXTE",
                    Statut = StatutsSession.Preparation, Donnees = ds.ToJsonString(),
                });
                db.Reglages.Add(new Reglage { Cle = Settings.SessionActive, Valeur = nom });
            }
            db.Reglages.Add(new Reglage { Cle = "initialisation.lot2", Valeur = "1" });
            db.SaveChanges();
        }
        finally { db.JournalDetaille = detaille; }
    }
}
