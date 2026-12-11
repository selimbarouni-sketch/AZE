using System.Diagnostics;
using System.Windows;
using System.Windows.Threading;
using ExamenVH.Core;
using ExamenVH.Core.Services;

namespace ExamenVH.App;

/// <summary>Services partagés de l'application (un seul utilisateur, un seul poste).</summary>
public static class AppServices
{
    public static ExamFolders Folders { get; private set; } = null!;
    public static Database Database { get; private set; } = null!;
    public static Backups Backups { get; private set; } = null!;
    public static Journal Journal { get; private set; } = null!;
    public static Versions Versions { get; private set; } = null!;
    public static Settings Settings { get; private set; } = null!;
    public static Referentiel Referentiel { get; private set; } = null!;
    public static Organisation Organisation { get; private set; } = null!;
    public static Surveillances Surveillances { get; private set; } = null!;
    public static DocumentsSession DocumentsSession { get; private set; } = null!;
    public static Oraux Oraux { get; private set; } = null!;
    public static Publication Publication { get; private set; } = null!;
    public static Incidents Incidents { get; private set; } = null!;
    public static Notes Notes { get; private set; } = null!;
    public static Services.UpdateService Updates { get; private set; } = null!;

    public static readonly AutoBackupPolicy AutoBackup = new();
    public static string Version => typeof(AppServices).Assembly.GetName().Version?.ToString(3) ?? "0.0.0";

    /// <summary>Déclenché après une sauvegarde (pour rafraîchir les écrans).</summary>
    public static event Action? SauvegardeFaite;

    private static DispatcherTimer? _autoTimer;
    private static DispatcherTimer? _usbTimer;
    private static HashSet<string> _drives = [];
    private static bool _restarting;

    public static void Start()
    {
        Folders = ExamFolders.FromEnvironment();
        Database = new Database(Folders);
        Backups = new Backups(Folders);
        Journal = new Journal(Database);
        Versions = new Versions(Database);
        Settings = new Settings(Database);
        Referentiel = new Referentiel(Database, Backups, Journal);
        Organisation = new Organisation(Database, Referentiel, Journal);
        Surveillances = new Surveillances(Database, Referentiel, Journal);
        DocumentsSession = new DocumentsSession(Database, Referentiel, Journal);
        Oraux = new Oraux(Database, Referentiel, Journal);
        Publication = new Publication(Database, Referentiel, Versions, Journal);
        Incidents = new Incidents(Database, Referentiel, Journal);
        Notes = new Notes(Database, Referentiel, Journal);

        var r = Database.Open(Backups);
        if (r.Creee) Journal.Add("Installation", "Base de données", $"Base créée dans {Database.Path}");
        if (r.SauvegardeAvantMiseANiveau is { } b)
            Journal.Add("Mise à niveau", "Base de données", $"{r.MigrationsAppliquees.Count} évolution(s) appliquée(s) ; sauvegarde préalable : {System.IO.Path.GetFileName(b)}");

        Updates = new Services.UpdateService(Settings);

        // Une sauvegarde à l'ouverture si la dernière date de plus de 24 heures.
        if (Backups.Latest() is not { } last || DateTime.Now - last.Date > TimeSpan.FromHours(24))
            Sauvegarder("Ouverture", journaliser: false);

        Database.Modifiee += () => AutoBackup.Modification(DateTime.Now);

        _autoTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(20) };
        _autoTimer.Tick += (_, _) =>
        {
            if (AutoBackup.Doit(DateTime.Now)) Sauvegarder("Automatique", journaliser: false);
        };
        _autoTimer.Start();

        _drives = Backups.RemovableDrives().Select(d => d.Name).ToHashSet();
        _usbTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        _usbTimer.Tick += (_, _) => SurveillerCles();
        _usbTimer.Start();
    }

    public static void Stop()
    {
        _autoTimer?.Stop();
        _usbTimer?.Stop();
        if (!_restarting && AutoBackup.ModificationsEnAttente)
        {
            try { Sauvegarder("Fermeture", journaliser: false); } catch { /* fermeture : ne pas bloquer */ }
        }
    }

    /// <summary>Sauvegarde la base, applique la rotation, et prévient les écrans.</summary>
    public static string Sauvegarder(string motif, bool journaliser = true)
    {
        var path = Backups.Create(motif);
        AutoBackup.Sauvegarde();
        Backups.Prune(Settings.GetInt(Settings.JoursConservation, 30));
        if (journaliser) Journal.Add("Sauvegarde", motif, System.IO.Path.GetFileName(path));
        SauvegardeFaite?.Invoke();
        return path;
    }

    /// <summary>Copie les sauvegardes sur une clé ou un disque, et l'inscrit au journal.</summary>
    public static int CopierSur(string lecteur)
    {
        if (AutoBackup.ModificationsEnAttente || Backups.Latest() is null) Sauvegarder("Avant copie externe", journaliser: false);
        var n = Backups.CopyTo(lecteur);
        Settings.Set(Settings.DerniereCopieExterne, DateTime.Now.ToString("O"));
        Journal.Add("Copie externe", lecteur, $"{n} fichier(s) copié(s) dans {System.IO.Path.Combine(lecteur, ExamenVH.Core.Services.Backups.ExternalFolderName)}");
        SauvegardeFaite?.Invoke();
        return n;
    }

    private static void SurveillerCles()
    {
        var now = Backups.RemovableDrives();
        var nouveaux = now.Where(d => !_drives.Contains(d.Name)).ToList();
        _drives = now.Select(d => d.Name).ToHashSet();
        if (nouveaux.Count == 0 || !Settings.GetBool(Settings.ProposerCopieUsb, true)) return;
        foreach (var d in nouveaux)
        {
            var label = string.IsNullOrWhiteSpace(d.VolumeLabel) ? d.Name : $"{d.VolumeLabel} ({d.Name})";
            var rep = MessageBox.Show(
                $"Une clé ou un disque vient d'être branché : {label}.\n\nCopier les sauvegardes d'EXAMENVH dessus ?",
                "Copie de sécurité", MessageBoxButton.YesNo, MessageBoxImage.Question);
            if (rep != MessageBoxResult.Yes) continue;
            try
            {
                var n = CopierSur(d.Name);
                MessageBox.Show($"{n} sauvegarde(s) copiée(s) sur {label}.", "Copie de sécurité", MessageBoxButton.OK, MessageBoxImage.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("La copie a échoué : " + ex.Message, "Copie de sécurité", MessageBoxButton.OK, MessageBoxImage.Warning);
            }
        }
    }

    /// <summary>Restaure une sauvegarde puis redémarre l'application sur les données restaurées.</summary>
    public static void RestaurerEtRedemarrer(string fichier)
    {
        var securite = Backups.Restore(fichier);
        Journal.Add("Restauration", System.IO.Path.GetFileName(fichier),
            $"Sauvegarde restaurée ; état précédent conservé dans {System.IO.Path.GetFileName(securite)}");
        AutoBackup.Sauvegarde();
        _restarting = true;
        if (Environment.ProcessPath is { } exe) Process.Start(exe);
        Application.Current.Shutdown();
    }

    public static void OuvrirDossier(string path)
    {
        System.IO.Directory.CreateDirectory(path);
        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{path}\"") { UseShellExecute = true });
    }
}
