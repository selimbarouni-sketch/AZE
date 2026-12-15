using System.Globalization;
using Microsoft.Data.Sqlite;

namespace ExamenVH.Core.Services;

public sealed record BackupInfo(string Chemin, DateTime Date, string Motif, long Taille)
{
    public string Nom => System.IO.Path.GetFileName(Chemin);
}

/// <summary>
/// Sauvegardes de la base dans C:\examen\Sauvegardes : copies horodatées
/// « 2026-12-11 14-05-00 - Motif.db », vérification, rotation, restauration et copie sur clé USB.
/// </summary>
public sealed class Backups(ExamFolders folders)
{
    public const string ExternalFolderName = "EXAMENVH Sauvegardes";
    private const string DateFormat = "yyyy-MM-dd HH-mm-ss";

    public ExamFolders Folders { get; } = folders;
    public Func<DateTime> Maintenant { get; init; } = () => DateTime.Now;

    public static string IntegrityCheck(string dbPath)
    {
        using var cn = new SqliteConnection($"Data Source={dbPath};Mode=ReadOnly;Pooling=False");
        cn.Open();
        using var cmd = cn.CreateCommand();
        cmd.CommandText = "PRAGMA integrity_check;";
        return Convert.ToString(cmd.ExecuteScalar()) ?? "inconnu";
    }

    private static string Clean(string motif)
    {
        var bad = System.IO.Path.GetInvalidFileNameChars().Concat(['\\', '/', ':', '*', '?', '"', '<', '>', '|']).ToHashSet();
        var s = new string(motif.Select(c => bad.Contains(c) ? ' ' : c).ToArray()).Trim();
        return s.Length == 0 ? "Sauvegarde" : s.Length > 60 ? s[..60] : s;
    }

    /// <summary>Copie cohérente de la base (même pendant son utilisation). Renvoie le chemin du fichier créé.</summary>
    public string Create(string motif)
    {
        Folders.EnsureCreated();
        var stamp = Maintenant();
        var name = $"{stamp.ToString(DateFormat, CultureInfo.InvariantCulture)} - {Clean(motif)}.db";
        var dest = System.IO.Path.Combine(Folders.BackupDir, name);
        for (var i = 2; File.Exists(dest); i++)
            dest = System.IO.Path.Combine(Folders.BackupDir, $"{System.IO.Path.GetFileNameWithoutExtension(name)} ({i}).db");

        using (var src = new SqliteConnection($"Data Source={Folders.DatabasePath};Pooling=False"))
        using (var dst = new SqliteConnection($"Data Source={dest};Pooling=False"))
        {
            src.Open();
            dst.Open();
            src.BackupDatabase(dst);
        }
        return dest;
    }

    public static BackupInfo? Parse(string path)
    {
        var name = System.IO.Path.GetFileNameWithoutExtension(path);
        if (name.Length < DateFormat.Length) return null;
        if (!DateTime.TryParseExact(name[..DateFormat.Length], DateFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            return null;
        var motif = name.Length > DateFormat.Length + 3 ? name[(DateFormat.Length + 3)..] : "";
        return new BackupInfo(path, d, motif, new FileInfo(path).Length);
    }

    /// <summary>Sauvegardes du dossier, de la plus récente à la plus ancienne.</summary>
    public IReadOnlyList<BackupInfo> List(string? dir = null)
    {
        dir ??= Folders.BackupDir;
        if (!Directory.Exists(dir)) return [];
        return Directory.GetFiles(dir, "*.db")
            .Select(Parse).OfType<BackupInfo>()
            .OrderByDescending(b => b.Date).ThenByDescending(b => b.Nom, StringComparer.Ordinal)
            .ToList();
    }

    public BackupInfo? Latest() => List().FirstOrDefault();

    /// <summary>
    /// Supprime les sauvegardes plus anciennes que <paramref name="joursConservation"/> jours,
    /// en gardant toujours les <paramref name="minimum"/> plus récentes et la dernière de chaque mois.
    /// </summary>
    public IReadOnlyList<string> Prune(int joursConservation, int minimum = 10)
    {
        var all = List();
        var limite = Maintenant().AddDays(-Math.Max(1, joursConservation));
        var keepMonthly = all.GroupBy(b => (b.Date.Year, b.Date.Month)).Select(g => g.First().Chemin).ToHashSet();
        var removed = new List<string>();
        foreach (var b in all.Skip(minimum))
        {
            if (b.Date >= limite || keepMonthly.Contains(b.Chemin)) continue;
            File.Delete(b.Chemin);
            removed.Add(b.Chemin);
        }
        return removed;
    }

    /// <summary>
    /// Remplace la base par une sauvegarde après l'avoir vérifiée. L'état actuel est d'abord
    /// sauvegardé (« Avant restauration »), pour pouvoir revenir en arrière.
    /// </summary>
    public string Restore(string backupPath)
    {
        if (!File.Exists(backupPath)) throw new FileNotFoundException("Sauvegarde introuvable.", backupPath);
        var check = IntegrityCheck(backupPath);
        if (check != "ok") throw new InvalidDataException($"Cette sauvegarde est endommagée ({check}).");

        var safety = File.Exists(Folders.DatabasePath) ? Create("Avant restauration") : "";
        SqliteConnection.ClearAllPools();
        using (var src = new SqliteConnection($"Data Source={backupPath};Mode=ReadOnly;Pooling=False"))
        using (var dst = new SqliteConnection($"Data Source={Folders.DatabasePath};Pooling=False"))
        {
            src.Open();
            dst.Open();
            src.BackupDatabase(dst);
        }
        return safety;
    }

    /// <summary>Copie les sauvegardes absentes de la destination (clé USB, disque externe). Renvoie le nombre de fichiers copiés.</summary>
    public int CopyTo(string driveOrFolder, int maxFichiers = 20)
    {
        var target = System.IO.Path.Combine(driveOrFolder, ExternalFolderName);
        Directory.CreateDirectory(target);
        var n = 0;
        foreach (var b in List().Take(maxFichiers))
        {
            var dest = System.IO.Path.Combine(target, b.Nom);
            if (File.Exists(dest) && new FileInfo(dest).Length == b.Taille) continue;
            File.Copy(b.Chemin, dest, overwrite: true);
            n++;
        }
        return n;
    }

    /// <summary>Lecteurs amovibles prêts (clés USB, disques externes).</summary>
    public static IReadOnlyList<DriveInfo> RemovableDrives() =>
        DriveInfo.GetDrives().Where(d => d.IsReady && d.DriveType == DriveType.Removable).ToList();
}
