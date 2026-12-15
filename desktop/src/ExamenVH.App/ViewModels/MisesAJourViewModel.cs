using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Services;
using Velopack;

namespace ExamenVH.App.ViewModels;

public partial class MisesAJourViewModel : PageViewModel
{
    public override string Titre => "Mises à jour";
    public override string Icone => "\uE895";

    public string VersionActuelle => AppServices.Version;

    [ObservableProperty] private string _adresse = "";
    [ObservableProperty] private string _etat = "";
    [ObservableProperty] private int _progression;
    [ObservableProperty] private bool _enCours;
    [ObservableProperty] [NotifyCanExecuteChangedFor(nameof(InstallerCommand))]
    private UpdateInfo? _disponible;

    public bool Installee => AppServices.Updates.Installee;

    public override void Refresh()
    {
        Adresse = AppServices.Updates.Adresse;
        if (!Installee && Disponible is null)
            Etat = "Cette copie n'a pas été installée avec l'installeur EXAMENVH : les mises à jour automatiques ne sont pas disponibles.";
    }

    /// <summary>Renvoie le numéro de la nouvelle version, ou null (pas d'Internet, déjà à jour, copie non installée).</summary>
    public async Task<string?> RechercherSilencieusementAsync()
    {
        if (!Installee) return null;
        try
        {
            Disponible = await AppServices.Updates.RechercherAsync();
            Etat = Disponible is null ? "EXAMENVH est à jour." : $"La version {Disponible.TargetFullRelease.Version} est disponible.";
            return Disponible?.TargetFullRelease.Version.ToString();
        }
        catch { return null; }
    }

    [RelayCommand]
    private async Task Rechercher()
    {
        if (!Installee) { Refresh(); return; }
        EnCours = true;
        Etat = "Recherche en cours…";
        try
        {
            Disponible = await AppServices.Updates.RechercherAsync();
            Etat = Disponible is null ? "EXAMENVH est à jour." : $"La version {Disponible.TargetFullRelease.Version} est disponible.";
        }
        catch (Exception ex) { Etat = "Recherche impossible (pas d'accès à Internet ?) : " + ex.Message; }
        finally { EnCours = false; }
    }

    private bool PeutInstaller() => Disponible is not null;

    [RelayCommand(CanExecute = nameof(PeutInstaller))]
    private async Task Installer()
    {
        if (Disponible is null) return;
        EnCours = true;
        try
        {
            Etat = "Téléchargement…";
            await AppServices.Updates.InstallerAsync(Disponible, p => Progression = p);
        }
        catch (Exception ex) { Etat = "Installation impossible : " + ex.Message; EnCours = false; }
    }

    [RelayCommand]
    private void EnregistrerAdresse()
    {
        var a = Adresse.Trim();
        if (!Uri.TryCreate(a, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps)
        {
            Erreur("Indiquez une adresse https:// (page GitHub du dépôt des installeurs).");
            return;
        }
        AppServices.Settings.Set(Settings.AdresseMisesAJour, a);
        AppServices.Journal.Add("Réglage", "Adresse des mises à jour", a);
        Info("Adresse enregistrée.");
    }
}
