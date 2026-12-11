using System.Collections.ObjectModel;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;

namespace ExamenVH.App.ViewModels;

public partial class VersionsViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Versions";
    public override string Icone => "\uE81C";

    public ObservableCollection<VersionSnapshot> Versions { get; } = [];

    [ObservableProperty] [NotifyCanExecuteChangedFor(nameof(RestaurerCommand), nameof(SupprimerCommand))]
    private VersionSnapshot? _selection;
    [ObservableProperty] private string _libelle = "";

    public override void Refresh()
    {
        Versions.Clear();
        foreach (var v in AppServices.Versions.List()) Versions.Add(v);
    }

    [RelayCommand]
    private void Creer()
    {
        var v = AppServices.Versions.Create(Libelle);
        Libelle = "";
        Refresh();
        Info($"Version « {v.Libelle} » créée.");
    }

    private bool PeutAgir() => Selection is not null;

    [RelayCommand(CanExecute = nameof(PeutAgir))]
    private void Restaurer()
    {
        if (Selection is not { } v) return;
        if (MessageBox.Show($"Restaurer la version « {v.Libelle} » du {v.CreeLe:dd/MM/yyyy HH:mm} ?\n\nL'état actuel est conservé dans une version « Avant restauration ».",
                "Restaurer une version", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) return;
        AppServices.Versions.Restore(v.Id);
        Refresh();
        main.RafraichirEnTete();
        Info($"Version « {v.Libelle} » restaurée.");
    }

    [RelayCommand(CanExecute = nameof(PeutAgir))]
    private void Supprimer()
    {
        if (Selection is not { } v) return;
        if (MessageBox.Show($"Supprimer définitivement la version « {v.Libelle} » ?", "Supprimer une version",
                MessageBoxButton.YesNo, MessageBoxImage.Warning) != MessageBoxResult.Yes) return;
        AppServices.Versions.Delete(v.Id);
        Refresh();
        Info("Version supprimée.");
    }
}
