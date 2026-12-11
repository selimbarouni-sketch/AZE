using System.IO;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using Microsoft.Win32;

namespace ExamenVH.App.ViewModels;

public partial class EtablissementViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Établissement";
    public override string Icone => "\uE825";

    public string[] TitresChef => Etablissement.TitresChef;
    public string[] Civilites { get; } = ["M.", "Mme"];

    [ObservableProperty] private string _nom = "";
    [ObservableProperty] private string _ville = "";
    [ObservableProperty] private string _anneeScolaire = "";
    [ObservableProperty] private string _titreChef = "";
    [ObservableProperty] private string _civiliteChef = "";
    [ObservableProperty] private string _nomChef = "";
    [ObservableProperty] private byte[]? _logo;
    [ObservableProperty] private byte[]? _signature;
    [ObservableProperty] private bool _signerTousLesDocuments;
    [ObservableProperty] private bool _modifie;

    private bool _chargement;

    public override void Refresh()
    {
        _chargement = true;
        using var db = AppServices.Database.CreateContext();
        var e = db.Etablissements.First();
        Nom = e.Nom; Ville = e.Ville; AnneeScolaire = e.AnneeScolaire;
        TitreChef = e.TitreChef; CiviliteChef = e.CiviliteChef; NomChef = e.NomChef;
        Logo = e.Logo; Signature = e.Signature; SignerTousLesDocuments = e.SignerTousLesDocuments;
        Modifie = false;
        _chargement = false;
    }

    protected override void OnPropertyChanged(System.ComponentModel.PropertyChangedEventArgs e)
    {
        base.OnPropertyChanged(e);
        if (!_chargement && e.PropertyName is not (nameof(Modifie) or nameof(Message) or nameof(MessageErreur)))
            Modifie = true;
    }

    [RelayCommand]
    private void Enregistrer()
    {
        if (string.IsNullOrWhiteSpace(Nom)) { Erreur("Le nom de l'établissement est obligatoire."); return; }
        using var db = AppServices.Database.CreateContext();
        var e = db.Etablissements.First();
        e.Nom = Nom.Trim(); e.Ville = Ville.Trim(); e.AnneeScolaire = AnneeScolaire.Trim();
        e.TitreChef = TitreChef; e.CiviliteChef = CiviliteChef; e.NomChef = NomChef.Trim();
        e.Logo = Logo; e.Signature = Signature; e.SignerTousLesDocuments = SignerTousLesDocuments;
        db.SaveChanges();
        Refresh();
        main.RafraichirEnTete();
        Info("Modifications enregistrées et inscrites au journal.");
    }

    [RelayCommand]
    private void Annuler() { Refresh(); Info("Modifications annulées."); }

    private static byte[]? ChoisirImage(string titre)
    {
        var dlg = new OpenFileDialog { Title = titre, Filter = "Images|*.png;*.jpg;*.jpeg;*.bmp;*.gif" };
        if (dlg.ShowDialog() != true) return null;
        var bytes = File.ReadAllBytes(dlg.FileName);
        if (bytes.Length > 5 * 1024 * 1024) throw new InvalidDataException("Image trop lourde (5 Mo au maximum).");
        return bytes;
    }

    [RelayCommand]
    private void ChoisirLogo()
    {
        try { if (ChoisirImage("Logo de l'établissement") is { } b) Logo = b; }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void RetirerLogo() => Logo = null;

    [RelayCommand]
    private void ChoisirSignature()
    {
        try { if (ChoisirImage("Signature du chef d'établissement") is { } b) Signature = b; }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void RetirerSignature() => Signature = null;
}
