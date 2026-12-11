using System.Collections.ObjectModel;
using System.IO;
using System.Text;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public partial class JournalViewModel : PageViewModel
{
    public override string Titre => "Journal";
    public override string Icone => "\uE7C3";

    public ObservableCollection<JournalEntry> Lignes { get; } = [];

    [ObservableProperty] private string _texte = "";
    [ObservableProperty] private DateTime? _du;
    [ObservableProperty] private DateTime? _au;
    [ObservableProperty] private string _resume = "";

    public override void Refresh() => Rechercher();

    [RelayCommand]
    private void Rechercher()
    {
        Lignes.Clear();
        foreach (var j in AppServices.Journal.Search(Texte, Du, Au)) Lignes.Add(j);
        Resume = Lignes.Count >= 3000 ? "3 000 dernières opérations affichées" : $"{Lignes.Count} opération(s)";
    }

    [RelayCommand]
    private void Effacer()
    {
        Texte = ""; Du = null; Au = null;
        Rechercher();
    }

    [RelayCommand]
    private void Exporter()
    {
        try
        {
            var path = Path.Combine(AppServices.Folders.DocumentsDir, $"Journal EXAMENVH {DateTime.Now:yyyy-MM-dd HH-mm}.csv");
            File.WriteAllText(path, Journal.ToCsv(Lignes), new UTF8Encoding(true));
            Info($"Journal exporté : {path}");
            AppServices.OuvrirDossier(AppServices.Folders.DocumentsDir);
        }
        catch (Exception ex) { Erreur("Export impossible : " + ex.Message); }
    }
}
