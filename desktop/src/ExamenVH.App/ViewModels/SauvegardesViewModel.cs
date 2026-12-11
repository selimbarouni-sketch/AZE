using System.Collections.ObjectModel;
using System.IO;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Services;
using Microsoft.Win32;

namespace ExamenVH.App.ViewModels;

public sealed record LigneSauvegarde(BackupInfo Info)
{
    public string Date => Info.Date.ToString("dd/MM/yyyy HH:mm:ss");
    public string Motif => Info.Motif;
    public string Taille => Format.Taille(Info.Taille);
    public string Chemin => Info.Chemin;
}

public sealed record Lecteur(string Racine, string Libelle);

public partial class SauvegardesViewModel : PageViewModel
{
    public override string Titre => "Sauvegardes";
    public override string Icone => "\uE7B8";

    public ObservableCollection<LigneSauvegarde> Sauvegardes { get; } = [];
    public ObservableCollection<Lecteur> Lecteurs { get; } = [];

    [ObservableProperty] [NotifyCanExecuteChangedFor(nameof(RestaurerCommand), nameof(VerifierCommand))]
    private LigneSauvegarde? _selection;
    [ObservableProperty] [NotifyCanExecuteChangedFor(nameof(CopierCommand))]
    private Lecteur? _lecteurChoisi;
    [ObservableProperty] private int _joursConservation;
    [ObservableProperty] private bool _proposerCopieUsb;
    [ObservableProperty] private string _resume = "";

    public string Dossier => AppServices.Folders.BackupDir;

    public override void Refresh()
    {
        Sauvegardes.Clear();
        foreach (var b in AppServices.Backups.List()) Sauvegardes.Add(new LigneSauvegarde(b));
        Resume = $"{Sauvegardes.Count} sauvegarde(s), {Format.Taille(Sauvegardes.Sum(s => s.Info.Taille))} au total";
        JoursConservation = AppServices.Settings.GetInt(Settings.JoursConservation, 30);
        ProposerCopieUsb = AppServices.Settings.GetBool(Settings.ProposerCopieUsb, true);
        ActualiserLecteurs();
    }

    [RelayCommand]
    private void ActualiserLecteurs()
    {
        var garde = LecteurChoisi?.Racine;
        Lecteurs.Clear();
        foreach (var d in Backups.RemovableDrives())
            Lecteurs.Add(new Lecteur(d.Name, string.IsNullOrWhiteSpace(d.VolumeLabel) ? d.Name : $"{d.VolumeLabel} ({d.Name})"));
        LecteurChoisi = Lecteurs.FirstOrDefault(l => l.Racine == garde) ?? Lecteurs.FirstOrDefault();
    }

    [RelayCommand]
    private void Sauvegarder()
    {
        try
        {
            var p = AppServices.Sauvegarder("Sauvegarde manuelle");
            Refresh();
            Info($"Sauvegarde créée : {Path.GetFileName(p)}");
        }
        catch (Exception ex) { Erreur("La sauvegarde a échoué : " + ex.Message); }
    }

    private bool PeutAgir() => Selection is not null;

    [RelayCommand(CanExecute = nameof(PeutAgir))]
    private void Verifier()
    {
        if (Selection is null) return;
        var r = Backups.IntegrityCheck(Selection.Chemin);
        if (r == "ok") Info($"La sauvegarde du {Selection.Date} est intacte.");
        else Erreur($"La sauvegarde du {Selection.Date} est endommagée : {r}");
    }

    [RelayCommand(CanExecute = nameof(PeutAgir))]
    private void Restaurer()
    {
        if (Selection is not null) Restaurer(Selection.Chemin, $"la sauvegarde du {Selection.Date} ({Selection.Motif})");
    }

    [RelayCommand]
    private void RestaurerDepuisFichier()
    {
        var dlg = new OpenFileDialog
        {
            Title = "Restaurer une sauvegarde EXAMENVH",
            Filter = "Sauvegarde EXAMENVH (*.db)|*.db",
            InitialDirectory = AppServices.Folders.BackupDir,
        };
        if (dlg.ShowDialog() == true) Restaurer(dlg.FileName, Path.GetFileName(dlg.FileName));
    }

    private void Restaurer(string fichier, string libelle)
    {
        var rep = MessageBox.Show(
            $"Restaurer {libelle} ?\n\nLes données actuelles seront remplacées. Elles sont d'abord sauvegardées (« Avant restauration »), " +
            "vous pourrez donc revenir en arrière.\n\nEXAMENVH redémarrera ensuite.",
            "Restaurer une sauvegarde", MessageBoxButton.YesNo, MessageBoxImage.Warning);
        if (rep != MessageBoxResult.Yes) return;
        try { AppServices.RestaurerEtRedemarrer(fichier); }
        catch (Exception ex) { Erreur("Restauration impossible : " + ex.Message); }
    }

    private bool PeutCopier() => LecteurChoisi is not null;

    [RelayCommand(CanExecute = nameof(PeutCopier))]
    private void Copier()
    {
        if (LecteurChoisi is null) return;
        try
        {
            var n = AppServices.CopierSur(LecteurChoisi.Racine);
            Refresh();
            Info($"{n} fichier(s) copié(s) dans {Path.Combine(LecteurChoisi.Racine, Backups.ExternalFolderName)}.");
        }
        catch (Exception ex) { Erreur("Copie impossible : " + ex.Message); }
    }

    [RelayCommand]
    private void CopierVersDossier()
    {
        var dlg = new OpenFolderDialog { Title = "Copier les sauvegardes vers…" };
        if (dlg.ShowDialog() != true) return;
        try
        {
            var n = AppServices.CopierSur(dlg.FolderName);
            Refresh();
            Info($"{n} fichier(s) copié(s) dans {Path.Combine(dlg.FolderName, Backups.ExternalFolderName)}.");
        }
        catch (Exception ex) { Erreur("Copie impossible : " + ex.Message); }
    }

    [RelayCommand]
    private void EnregistrerReglages()
    {
        if (JoursConservation is < 1 or > 3650) { Erreur("La durée de conservation doit être comprise entre 1 et 3 650 jours."); return; }
        AppServices.Settings.Set(Settings.JoursConservation, JoursConservation.ToString());
        AppServices.Settings.Set(Settings.ProposerCopieUsb, ProposerCopieUsb.ToString());
        var supprimees = AppServices.Backups.Prune(JoursConservation);
        Refresh();
        Info(supprimees.Count == 0 ? "Réglages enregistrés." : $"Réglages enregistrés ; {supprimees.Count} ancienne(s) sauvegarde(s) supprimée(s).");
    }

    [RelayCommand]
    private void OuvrirDossier() => AppServices.OuvrirDossier(AppServices.Folders.BackupDir);
}
