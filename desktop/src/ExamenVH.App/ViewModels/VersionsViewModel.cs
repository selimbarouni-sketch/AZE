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
    /// <summary>Choix de comparaison : versions (valeur = identifiant) ; « État actuel » en tête de la seconde liste.</summary>
    public ObservableCollection<Choix> ChoixA { get; } = [];
    public ObservableCollection<Choix> ChoixB { get; } = [];
    public ObservableCollection<ExamenVH.Core.Domain.Changement> Differences { get; } = [];
    [ObservableProperty] private string _versionA = "";
    [ObservableProperty] private string _versionB = "actuel";
    [ObservableProperty] private string _resultatComparaison = "";
    [ObservableProperty] private string _contenuSelection = "";

    partial void OnVersionAChanged(string value) => Comparer();
    partial void OnVersionBChanged(string value) => Comparer();
    partial void OnSelectionChanged(VersionSnapshot? value)
    {
        var id = AppServices.Referentiel.SessionActiveId;
        ContenuSelection = value is null ? "" : AppServices.Versions.Session(value.Id, id) is { } d
            ? $"Session active dans cette version : {ExamenVH.Core.Domain.DiffVersions.Contenu(d)}" : "La session active n'existe pas dans cette version.";
    }

    private void Comparer()
    {
        Differences.Clear();
        ResultatComparaison = "";
        if (!int.TryParse(VersionA, out var a)) return;
        int? b = VersionB == "actuel" || string.IsNullOrEmpty(VersionB) ? null : int.TryParse(VersionB, out var x) ? x : null;
        try
        {
            var diff = AppServices.Versions.Comparer(a, b, AppServices.Referentiel.SessionActiveId);
            if (diff is null) { ResultatComparaison = "La session active n'existe pas dans l'une des deux versions."; return; }
            foreach (var d in diff) Differences.Add(d);
            ResultatComparaison = diff.Count == 0 ? "Aucune différence." : $"{diff.Count} différence(s)";
        }
        catch (Exception ex) { ResultatComparaison = $"Comparaison impossible : {ex.Message}"; }
    }

    [RelayCommand(CanExecute = nameof(PeutAgir))]
    private void ComparerActuel()
    {
        if (Selection is not { } v) return;
        VersionB = "actuel";
        VersionA = $"{v.Id}";
        Comparer();
    }

    [ObservableProperty] [NotifyCanExecuteChangedFor(nameof(RestaurerCommand), nameof(SupprimerCommand), nameof(ComparerActuelCommand))]
    private VersionSnapshot? _selection;
    [ObservableProperty] private string _libelle = "";

    public override void Refresh()
    {
        Versions.Clear();
        foreach (var v in AppServices.Versions.List()) Versions.Add(v);
        var a = VersionA; var b = VersionB;
        ChoixA.Clear(); ChoixB.Clear();
        ChoixA.Add(new Choix("", "Choisir…"));
        ChoixB.Add(new Choix("actuel", "État actuel"));
        foreach (var v in Versions)
        {
            var c = new Choix($"{v.Id}", $"{v.CreeLe:dd/MM/yyyy HH:mm} – {v.Libelle}");
            ChoixA.Add(c); ChoixB.Add(c);
        }
        VersionA = ChoixA.Any(c => c.Valeur == a) ? a : "";
        VersionB = ChoixB.Any(c => c.Valeur == b) ? b : "actuel";
        Comparer();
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
