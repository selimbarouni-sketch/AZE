using ExamenVH.Core.Services;
using Velopack;
using Velopack.Sources;

namespace ExamenVH.App.Services;

/// <summary>
/// Mises à jour automatiques (Velopack) depuis la page « Releases » d'un dépôt GitHub public
/// qui ne contient que les installeurs. Internet ne sert qu'à cela.
/// </summary>
public sealed class UpdateService(Settings settings)
{
    public string Adresse => settings.Get(Settings.AdresseMisesAJour, Settings.AdresseMisesAJourParDefaut);

    private UpdateManager Manager() => new(new GithubSource(Adresse, null, false));

    /// <summary>Faux quand l'application est lancée depuis Visual Studio ou un dossier de compilation.</summary>
    public bool Installee
    {
        get { try { return Manager().IsInstalled; } catch { return false; } }
    }

    public async Task<UpdateInfo?> RechercherAsync() => await Manager().CheckForUpdatesAsync();

    /// <summary>Télécharge la nouvelle version, sauvegarde les données, puis installe et redémarre.</summary>
    public async Task InstallerAsync(UpdateInfo info, Action<int> progression)
    {
        var mgr = Manager();
        await mgr.DownloadUpdatesAsync(info, progression);
        AppServices.Sauvegarder($"Avant mise à jour {info.TargetFullRelease.Version}");
        AppServices.Journal.Add("Mise à jour", $"Version {info.TargetFullRelease.Version}", $"Depuis la version {AppServices.Version}");
        AppServices.AutoBackup.Sauvegarde();
        mgr.ApplyUpdatesAndRestart(info);
    }
}
