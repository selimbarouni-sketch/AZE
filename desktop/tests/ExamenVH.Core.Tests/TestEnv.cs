using ExamenVH.Core;
using ExamenVH.Core.Services;

namespace ExamenVH.Core.Tests;

/// <summary>Un dossier « C:\examen » temporaire et une horloge contrôlée, propres à chaque test.</summary>
public sealed class TestEnv : IDisposable
{
    public string Root { get; } = Path.Combine(Path.GetTempPath(), "examenvh-tests", Guid.NewGuid().ToString("N"));
    public DateTime Now { get; set; } = new(2026, 12, 11, 9, 0, 0);
    public ExamFolders Folders { get; }
    public Database Db { get; }
    public Backups Backups { get; }

    public TestEnv(bool open = true)
    {
        Folders = new ExamFolders(Path.Combine(Root, "examen"));
        Db = new Database(Folders) { Maintenant = () => Now };
        Backups = new Backups(Folders) { Maintenant = () => Now };
        if (open) Db.Open(Backups);
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { Directory.Delete(Root, true); } catch { /* fichiers encore ouverts : sans conséquence */ }
    }
}
