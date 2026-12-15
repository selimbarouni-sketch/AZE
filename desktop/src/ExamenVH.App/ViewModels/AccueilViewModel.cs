using System.Collections.ObjectModel;
using System.IO;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public partial class AccueilViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Accueil";
    public override string Icone => "\uE80F";

    [ObservableProperty] private string _nomEtablissement = "";
    [ObservableProperty] private string _anneeScolaire = "";
    [ObservableProperty] private string _chef = "";
    [ObservableProperty] private string _dossier = "";
    [ObservableProperty] private string _base = "";
    [ObservableProperty] private string _derniereSauvegarde = "";
    [ObservableProperty] private string _nombreSauvegardes = "";
    [ObservableProperty] private string _derniereCopieExterne = "";
    [ObservableProperty] private bool _copieExterneAncienne;

    public ObservableCollection<JournalEntry> DerniersEvenements { get; } = [];

    public override void Refresh()
    {
        using (var db = AppServices.Database.CreateContext())
        {
            var e = db.Etablissements.First();
            NomEtablissement = e.Nom;
            AnneeScolaire = string.IsNullOrWhiteSpace(e.AnneeScolaire) ? "" : "Année scolaire " + e.AnneeScolaire;
            Chef = string.IsNullOrWhiteSpace(e.NomChef) ? "Chef d'établissement : à renseigner" : $"{(e.TitreChef.Length > 0 ? e.TitreChef : e.CiviliteChef)} : {e.NomChef}";
        }
        Dossier = AppServices.Folders.Root;
        var fi = new FileInfo(AppServices.Database.Path);
        Base = $"{AppServices.Database.Path} ({Format.Taille(fi.Exists ? fi.Length : 0)})";

        var list = AppServices.Backups.List();
        DerniereSauvegarde = list.FirstOrDefault() is { } b ? $"{b.Date:dddd d MMMM yyyy 'à' HH:mm} ({b.Motif})" : "Aucune";
        NombreSauvegardes = $"{list.Count} sauvegarde(s) dans {AppServices.Folders.BackupDir}";

        var copie = AppServices.Settings.Get(Settings.DerniereCopieExterne);
        if (DateTime.TryParse(copie, out var d))
        {
            DerniereCopieExterne = $"Dernière copie sur clé ou disque : {d:dddd d MMMM yyyy 'à' HH:mm}";
            CopieExterneAncienne = DateTime.Now - d > TimeSpan.FromDays(7);
        }
        else
        {
            DerniereCopieExterne = "Aucune copie sur clé USB ou disque externe pour l'instant.";
            CopieExterneAncienne = true;
        }

        DerniersEvenements.Clear();
        foreach (var j in AppServices.Journal.Search(max: 8)) DerniersEvenements.Add(j);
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

    [RelayCommand]
    private void OuvrirDossier() => AppServices.OuvrirDossier(AppServices.Folders.Root);

    [RelayCommand]
    private void AllerEtablissement() => main.Aller<EtablissementViewModel>();

    [RelayCommand]
    private void AllerSauvegardes() => main.Aller<SauvegardesViewModel>();
}
