using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>Oraux organisés par examen (OralsHub du site) : oral de stage, oral de français (EAF), oral du DNB.</summary>
public sealed partial class OrauxViewModel : PageViewModel
{
    private readonly MainViewModel _main;

    public OrauxViewModel(MainViewModel main)
    {
        _main = main;
        Stage = new OralStageViewModel(this);
        Eaf = new OralEafViewModel(this);
        Dnb = new OralDnbViewModel(this);
    }

    public override string Titre => "Oraux";
    public override string Icone => "";

    public OralStageViewModel Stage { get; }
    public OralEafViewModel Eaf { get; }
    public OralDnbViewModel Dnb { get; }

    public EtatOraux? Etat { get; private set; }
    [ObservableProperty] private bool _charge;
    [ObservableProperty] private bool _lectureSeule;
    [ObservableProperty] private int _onglet = -1;
    [ObservableProperty] private string _compteStage = "";
    [ObservableProperty] private string _compteEaf = "";
    [ObservableProperty] private string _compteDnb = "";
    [ObservableProperty] private string? _dernierDocument;
    [ObservableProperty] private string _session = "";

    public void InfoOral(string t) => Info(t);
    public void ErreurOral(string t) => Erreur(t);

    /// <summary>Exécute une action après la mise à jour en cours de l'interface (évite de reconstruire une liste pendant la saisie d'une de ses cases).</summary>
    public void PlusTard(Action a)
    {
        if (Application.Current?.Dispatcher is { } d) d.BeginInvoke(a);
        else a();
    }

    public override void Refresh()
    {
        base.Refresh();
        // Comme sur le site, l'onglet par défaut est recalculé à chaque ouverture de l'écran
        Onglet = -1;
        Recharger();
    }

    public void Recharger()
    {
        try
        {
            Etat = AppServices.Oraux.Charger();
        }
        catch (Exception ex)
        {
            Etat = null;
            Charge = false;
            Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}");
            return;
        }
        Charge = true;
        LectureSeule = Etat.LectureSeule;
        Session = Etat.Libelle;
        if (Onglet < 0)
        {
            // Onglet par défaut comme sur le site : EAF s'il n'y a que des Premières, DNB s'il y a des 3e, sinon stage
            var eaf = OrauxExamen.CandidatsEaf(Etat.Eleves).Count;
            var dnb = OrauxExamen.CandidatsDnb(Etat.Eleves).Count;
            Onglet = eaf > 0 && dnb == 0 ? 1 : dnb > 0 ? 2 : 0;
        }
        foreach (var o in new OngletOral[] { Stage, Eaf, Dnb })
        {
            o.NotifierModifiable();
            o.Charger();
        }
        Compteurs();
        if (LectureSeule) Info("La session est archivée : les oraux sont en lecture seule.");
    }

    /// <summary>Compteurs des onglets (passages / candidats).</summary>
    public void Compteurs()
    {
        if (Etat is null) return;
        CompteStage = $"{Etat.Stage.Passages.Count}/{Etat.Stage.Candidates.Count}";
        CompteEaf = $"{Etat.Eaf.Passages.Count}/{OrauxExamen.CandidatsEaf(Etat.Eleves).Count}";
        CompteDnb = $"{Etat.Dnb.Passages.Count}/{OrauxExamen.CandidatsDnb(Etat.Eleves).Count}";
    }

    /// <summary>Import de la liste des élèves de l'oral de stage : écran Import, cible « Oral de stage ».</summary>
    public void AllerImportStage()
    {
        var import = _main.Pages.OfType<ImportViewModel>().First();
        import.Cible = CibleImport.Toutes.First(c => c.Type == TypeImport.Stage);
        _main.Aller<ImportViewModel>();
    }

    /// <summary>Document officiel de la session (convocations) ; <paramref name="produire"/> rend faux s'il n'y a rien à imprimer.</summary>
    public void ProduireDocument(string titre, string nom, Func<ContexteDocuments, string, bool> produire, string siVide)
    {
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var vide = false;
            var f = Documents.Enregistrer(titre, DocumentsOfficiels.NomFichier(nom), Documents.FiltrePdf, chemin => vide = !produire(ctx, chemin));
            if (f is null) return;
            if (vide) { Erreur(siVide); return; }
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
