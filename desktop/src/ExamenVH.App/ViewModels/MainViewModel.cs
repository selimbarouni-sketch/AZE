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

    public string Version => "Version " + AppServices.Version;

    public MainViewModel()
    {
        MisesAJour = new MisesAJourViewModel();
        var accueil = new AccueilViewModel(this);
        Pages =
        [
            accueil,
            new EtablissementViewModel(this),
            new SauvegardesViewModel(),
            new VersionsViewModel(this),
            new JournalViewModel(),
            MisesAJour,
        ];
        _pageCourante = accueil;
        RafraichirEnTete();
        accueil.Refresh();
        AppServices.SauvegardeFaite += () => { if (PageCourante is AccueilViewModel or SauvegardesViewModel) PageCourante.Refresh(); };
    }

    partial void OnPageCouranteChanged(PageViewModel value)
    {
        value.Message = "";
        value.Refresh();
    }

    public void Aller<T>() where T : PageViewModel => PageCourante = Pages.OfType<T>().First();

    public void RafraichirEnTete()
    {
        using var db = AppServices.Database.CreateContext();
        var e = db.Etablissements.First();
        NomEtablissement = e.Nom;
        Logo = e.Logo;
    }

    /// <summary>Recherche discrète d'une nouvelle version au démarrage.</summary>
    public async Task VerifierMisesAJourAsync()
    {
        var v = await MisesAJour.RechercherSilencieusementAsync();
        BandeauMiseAJour = v is null ? "" : $"La version {v} d'EXAMENVH est disponible.";
    }

    [RelayCommand]
    private void OuvrirMisesAJour() => PageCourante = MisesAJour;
}
