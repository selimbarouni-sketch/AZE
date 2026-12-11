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
    public string[] TypesEvaluation => Etablissement.TypesEvaluation;

    [ObservableProperty] private string _nom = "";
    [ObservableProperty] private string _ville = "";
    [ObservableProperty] private string _anneeScolaire = "";
    [ObservableProperty] private string _titreChef = "";
    [ObservableProperty] private string _civiliteChef = "";
    [ObservableProperty] private string _nomChef = "";
    [ObservableProperty] private byte[]? _logo;
    [ObservableProperty] private byte[]? _signature;
    [ObservableProperty] private bool _signerTousLesDocuments;
    [ObservableProperty] private string _dateImpression = "";
    [ObservableProperty] private string _typeEvaluation = "";
    [ObservableProperty] private string _intituleEvaluation = "";
    [ObservableProperty] private string _visaLibelle = "";
    [ObservableProperty] private bool _visaMasque;
    [ObservableProperty] private bool _modifie;

    /// <summary>Comme le site : le titre choisi (« Le Proviseur »…) est aussi la formule de signature.</summary>
    partial void OnTitreChefChanged(string value) { if (!_chargement) CiviliteChef = value; }

    public bool IntitulePersonnalise => TypeEvaluation == "CUSTOM";
    partial void OnTypeEvaluationChanged(string value) => OnPropertyChanged(nameof(IntitulePersonnalise));

    private bool _chargement;

    public override void Refresh()
    {
        _chargement = true;
        using var db = AppServices.Database.CreateContext();
        var e = db.Etablissements.First();
        Nom = e.Nom; Ville = e.Ville; AnneeScolaire = e.AnneeScolaire;
        TitreChef = e.TitreChef; CiviliteChef = e.CiviliteChef; NomChef = e.NomChef;
        Logo = e.Logo; Signature = e.Signature; SignerTousLesDocuments = e.SignerTousLesDocuments;
        DateImpression = e.DateImpression; TypeEvaluation = e.TypeEvaluation; IntituleEvaluation = e.IntituleEvaluation;
        VisaLibelle = e.VisaLibelle; VisaMasque = e.VisaMasque;
        Modifie = false;
        _chargement = false;
    }

    protected override void OnPropertyChanged(System.ComponentModel.PropertyChangedEventArgs e)
    {
        base.OnPropertyChanged(e);
        if (!_chargement && e.PropertyName is not (nameof(Modifie) or nameof(Message) or nameof(MessageErreur) or nameof(IntitulePersonnalise)))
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
        e.DateImpression = DateImpression.Trim(); e.TypeEvaluation = (TypeEvaluation ?? "").Trim(); e.IntituleEvaluation = IntituleEvaluation.Trim();
        e.VisaLibelle = VisaLibelle.Trim(); e.VisaMasque = VisaMasque;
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
    private void RetirerSignature()
    {
        if (Signature is not null && Dialogues.Confirmer("Supprimer la signature ?")) Signature = null;
    }

    /// <summary>Signature dessinée (bouton « Dessiner » du site).</summary>
    [RelayCommand]
    private void DessinerSignature()
    {
        try { if (Dialogues.DessinerSignature() is { } b) { Signature = b; Info("Signature dessinée : cliquez sur « Enregistrer » pour la conserver."); } }
        catch (Exception ex) { Erreur(ex.Message); }
    }
}
