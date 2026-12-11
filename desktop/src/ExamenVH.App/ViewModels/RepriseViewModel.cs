using System.IO;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>Reprise du fichier « Sauvegarder Projet » (.json) de l'application web, et export dans ce format.</summary>
public partial class RepriseViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Reprise du site (.json)";
    public override string Icone => "";

    [ObservableProperty] private string _fichier = "";
    [ObservableProperty] private string _apercu = "";
    [ObservableProperty] private bool _pret;

    public string Actuel { get; private set; } = "";

    public override void Refresh()
    {
        Actuel = "Données actuelles : " + Referentiel.Resume(AppServices.Referentiel.Lire());
        OnPropertyChanged(nameof(Actuel));
    }

    [RelayCommand]
    private void Choisir()
    {
        var f = Dialogues.Ouvrir("Fichier de sauvegarde du site (.json)", "Sauvegarde EXAMENVH (*.json)|*.json|Tous les fichiers|*.*", AppServices.Folders.BackupDir);
        if (f is null) return;
        try
        {
            var p = WebProject.Import(File.ReadAllText(f));
            Fichier = f;
            var lignes = new List<string>
            {
                $"Établissement : {(p.Etablissement.Nom.Length > 0 ? p.Etablissement.Nom : "(sans nom)")} – année {p.Etablissement.AnneeScolaire}",
                $"Contenu : {Referentiel.Resume(p)}, {p.StageCandidats.Count} candidat(s) de l'oral de stage, {p.Amenagements.Count} étiquette(s) d'aménagement.",
                $"Session active : {p.SessionActive}",
                "Sessions : " + string.Join(" ; ", p.Sessions.Select(s => $"{s.Libelle} ({s.TypeExamen}, {s.Statut}, {p.Eleves.Count(e => e.SessionId == s.Id)} élèves)")),
            };
            if (p.JournalSite.Count > 0) lignes.Add($"Journal du site : {p.JournalSite.Count} ligne(s), reprises dans le journal.");
            lignes.AddRange(p.Notes.Select(n => "• " + n));
            Apercu = string.Join("\n", lignes);
            Pret = true;
            Info("Vérifiez l'aperçu, puis cliquez sur « Remplacer les données par ce fichier ».");
        }
        catch (Exception ex) { Fichier = ""; Apercu = ""; Pret = false; Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Reprendre()
    {
        if (!Pret || Fichier.Length == 0) return;
        if (!Dialogues.Confirmer("Remplacer TOUTES les données de l'application par celles de ce fichier ?\n\nUne sauvegarde complète des données actuelles est faite juste avant (restaurable dans l'écran Sauvegardes).")) return;
        try
        {
            var (p, sauvegarde) = AppServices.Referentiel.Reprendre(Fichier);
            main.RafraichirEnTete();
            Pret = false;
            Refresh();
            Info($"Reprise terminée : {Referentiel.Resume(p)}. Sauvegarde préalable : {Path.GetFileName(sauvegarde)}.");
        }
        catch (Exception ex) { Erreur("Reprise impossible : " + (ex.InnerException?.Message ?? ex.Message)); }
    }

    [RelayCommand]
    private void Exporter()
    {
        var nom = $"{DateTime.Now:yyyy-MM-dd} - Sauvegarde EXAMENVH.json";
        var f = Dialogues.Enregistrer("Exporter au format du site", "Sauvegarde EXAMENVH (*.json)|*.json", nom, AppServices.Folders.Sub(ExamFolders.FolderFor(nom)));
        if (f is null) return;
        try
        {
            AppServices.Referentiel.Exporter(f);
            Info($"Export enregistré : {f}. Il se recharge dans le site (« Charger Projet ») ou dans l'application.");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }
}
