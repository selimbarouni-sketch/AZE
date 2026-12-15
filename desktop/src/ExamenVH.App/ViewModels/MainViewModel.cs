using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace ExamenVH.App.ViewModels;

public partial class MainViewModel : ObservableObject
{
    public ObservableCollection<PageViewModel> Pages { get; }
    public MisesAJourViewModel MisesAJour { get; }

    [ObservableProperty] private PageViewModel _pageCourante;
    [ObservableProperty] private string _nomEtablissement = "";
    [ObservableProperty] private byte[]? _logo;
    [ObservableProperty] private string _bandeauMiseAJour = "";
    [ObservableProperty] private string _sessionActive = "";
    /// <summary>État de la synchronisation en ligne (en-tête) ; vide si non connecté.</summary>
    [ObservableProperty] private string _etatEnLigne = "";
    public SynchroEnLigneViewModel EnLigne { get; }

    public string Version => "Version " + AppServices.Version;

    /// <summary>Fenêtre principale (pour les écrans qui renvoient vers un autre écran).</summary>
    public static MainViewModel? Courant { get; private set; }

    public MainViewModel()
    {
        Courant = this;
        MisesAJour = new MisesAJourViewModel();
        EnLigne = new SynchroEnLigneViewModel();
        var accueil = new AccueilViewModel(this);
        Pages =
        [
            accueil,
            new TableauDeBordViewModel(this),
            new GuideViewModel(this),
            new EtablissementViewModel(this),
            new SessionsViewModel(this),
            new ElevesViewModel(this),
            new EnseignantsViewModel(this),
            new SallesViewModel(),
            new AmenagementsViewModel(),
            new SpecialitesViewModel(),
            new EpreuvesViewModel(),
            new RepartitionViewModel(),
            new SurveillancesViewModel(),
            new GrillesViewModel(),
            new PlanningProfsViewModel(),
            new OrauxViewModel(this),
            new MoteurOrauxViewModel(this),
            new AncienOrauxViewModel(this),
            new ConvocationsElevesViewModel(),
            new ConvocationsEnseignantsViewModel(),
            new SecretariatViewModel(),
            new PublicationViewModel(this),
            new IncidentsViewModel(),
            new ResultatsViewModel(),
            new ApparenceViewModel(this),
            new ImportViewModel(),
            new RepriseViewModel(this),
            new SauvegardesViewModel(),
            EnLigne,
            new VersionsViewModel(this),
            new JournalViewModel(),
            MisesAJour,
        ];
        _pageCourante = accueil;
        RafraichirEnTete();
        accueil.Refresh();
        AppServices.SauvegardeFaite += () => { if (PageCourante is AccueilViewModel or SauvegardesViewModel) PageCourante.Refresh(); };
        AppServices.EnLigne.EtatChange += e => System.Windows.Application.Current?.Dispatcher.BeginInvoke(() =>
            EtatEnLigne = AppServices.EnLigne.Connecte ? "En ligne : " + SynchroEnLigneViewModel.Libelle(e) : "");
        // Données reçues d'un autre appareil : en-tête et écran affiché rechargés (jamais pendant une saisie : la synchro attend)
        AppServices.EnLigne.DonneesRecues += () => System.Windows.Application.Current?.Dispatcher.BeginInvoke(() =>
        {
            RafraichirEnTete();
            if (PageCourante is not ListeViewModel { Modifie: true }) PageCourante.Refresh();
        });
        if (AppServices.EnLigne.Connecte) EtatEnLigne = "En ligne : connexion…";
    }

    partial void OnPageCouranteChanging(PageViewModel value)
    {
        // Quitter une liste : proposer d'enregistrer ce qui ne l'est pas
        if (PageCourante is ListeViewModel l && l.Modifie && Dialogues.Confirmer($"« {l.Titre} » : des modifications n'ont pas été enregistrées. Les enregistrer maintenant ?"))
            l.EnregistrerCommand.Execute(null);
    }

    partial void OnPageCouranteChanged(PageViewModel value)
    {
        value.Message = "";
        value.Refresh();
    }

    /// <summary>Recrée l'écran affiché (après un changement de thème), en gardant son message.</summary>
    public void Redessiner()
    {
        var p = PageCourante;
        var (m, e) = (p.Message, p.MessageErreur);
        _pageCourante = Pages[0];
        OnPropertyChanged(nameof(PageCourante));
        _pageCourante = p;
        OnPropertyChanged(nameof(PageCourante));
        p.Message = m; p.MessageErreur = e;
    }

    public void Aller<T>() where T : PageViewModel => PageCourante = Pages.OfType<T>().First();

    public void RafraichirEnTete()
    {
        using var db = AppServices.Database.CreateContext();
        var e = db.Etablissements.First();
        NomEtablissement = e.Nom;
        Logo = e.Logo;
        // Le thème suit les données (reprise du fichier du site, restauration d'une version)
        try { Apparence.Appliquer(e.Theme, e.Accent); } catch { }
        SessionActive = AppServices.Referentiel.SessionActive()?.Libelle ?? "";
    }

    /// <summary>Recherche discrète d'une nouvelle version au démarrage.</summary>
    public async Task VerifierMisesAJourAsync()
    {
        var v = await MisesAJour.RechercherSilencieusementAsync();
        BandeauMiseAJour = v is null ? "" : $"La version {v} d'EXAMENVH est disponible.";
    }

    [RelayCommand]
    private void OuvrirMisesAJour() => PageCourante = MisesAJour;

    [RelayCommand]
    private void OuvrirEnLigne() => PageCourante = EnLigne;
}
