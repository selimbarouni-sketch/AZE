using System.Text.Json.Nodes;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed record Choix(string Valeur, string Libelle)
{
    public override string ToString() => Libelle;
}

/// <summary>Mise en forme d'un texte de consignes (convocInfoFormat… du site) : police, taille, couleur, alignement.</summary>
public sealed partial class FormatConsignes : ObservableObject
{
    public static readonly Choix[] Polices = [new("helvetica", "Sans-serif"), new("times", "Serif"), new("courier", "Monospace")];
    public static readonly Choix[] Alignements = [new("left", "Gauche"), new("center", "Centre"), new("right", "Droite"), new("justify", "Justifié")];
    public static readonly Choix[] Couleurs = [new("#000000", "Noir"), new("#475569", "Gris ardoise"), new("#1e3a8a", "Bleu marine"), new("#b91c1c", "Rouge"), new("#047857", "Vert")];

    private readonly string _cle;
    private readonly JsonObject _o;
    private readonly double _taille;
    private readonly string _couleur;
    private readonly bool _alignement;

    public FormatConsignes(string cle, double tailleDefaut, string couleurDefaut, bool alignement = true)
    {
        _cle = cle; _taille = tailleDefaut; _couleur = couleurDefaut; _alignement = alignement;
        _o = AppServices.DocumentsSession.Parametre(cle) as JsonObject ?? new JsonObject();
    }

    public bool AvecAlignement => _alignement;
    private string T(string k) => _o[k] is JsonValue v ? Surveillance.Txt(v) : "";

    private void Ecrire(string k, JsonNode? v)
    {
        _o[k] = v;
        AppServices.DocumentsSession.FixerParametre(_cle, _o.DeepClone());
    }

    public Choix Police
    {
        get => Polices.FirstOrDefault(p => p.Valeur == T("fontName")) ?? Polices[0];
        set { if (value is not null) { Ecrire("fontName", value.Valeur); OnPropertyChanged(); } }
    }

    public string Taille
    {
        get => _o["fontSize"] is JsonValue v && double.TryParse(v.ToJsonString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? d.ToString(System.Globalization.CultureInfo.InvariantCulture) : _taille.ToString(System.Globalization.CultureInfo.InvariantCulture);
        set
        {
            // Comme le site : nombre entier entre 6 et 30
            if (int.TryParse(value, out var n) && n is >= 6 and <= 30) Ecrire("fontSize", n);
            OnPropertyChanged();
        }
    }

    public string Couleur
    {
        get => T("fontColor") is { Length: > 0 } c ? c : _couleur;
        set
        {
            var c = (value ?? "").Trim();
            if (System.Text.RegularExpressions.Regex.IsMatch(c, "^#[0-9a-fA-F]{6}$")) Ecrire("fontColor", c.ToLowerInvariant());
            OnPropertyChanged();
        }
    }

    public Choix Alignement
    {
        get => Alignements.FirstOrDefault(p => p.Valeur == T("align")) ?? Alignements[0];
        set { if (value is not null) { Ecrire("align", value.Valeur); OnPropertyChanged(); } }
    }
}

/// <summary>Écran produisant des documents de la session active.</summary>
public abstract partial class DocumentsViewModelBase : PageViewModel
{
    protected ContexteDocuments? Ctx;
    [ObservableProperty] private string? _dernierDocument;
    [ObservableProperty] private string _session = "";
    /// <summary>Bandeau « Contrôle avant impression » (PreflightBanner) des écrans de convocations.</summary>
    [ObservableProperty] private string _controle = "";
    [ObservableProperty] private bool _controleBloque;

    /// <summary>L'écran affiche le contrôle avant impression (convocations élèves et surveillants).</summary>
    protected virtual bool AvecControle => false;

    public override void Refresh()
    {
        base.Refresh();
        try
        {
            Ctx = AppServices.DocumentsSession.Charger();
            Session = Ctx.LibelleSession;
        }
        catch (Exception ex) { Ctx = null; Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}"); }
        if (AvecControle && Ctx is not null)
        {
            try { (ControleBloque, Controle) = ExamenVH.Core.Domain.Controles.AvantImpression(AppServices.Publication.Charger().Groupes); }
            catch (Exception ex) { ControleBloque = true; Controle = $"Contrôle avant impression impossible : {ex.Message}"; }
        }
    }

    [RelayCommand]
    private void VoirControle() => MainViewModel.Courant?.Aller<PublicationViewModel>();

    /// <summary>Texte enregistré (paramètre du site) ; vide = texte par défaut.</summary>
    protected static string LireTexte(string cle, string defaut) =>
        AppServices.DocumentsSession.Parametre(cle) is JsonValue v && Surveillance.Txt(v) is { Length: > 0 } s ? s : defaut;

    protected static void EcrireTexte(string cle, string? valeur, string libelle) =>
        AppServices.DocumentsSession.FixerParametre(cle, valeur is null ? null : JsonValue.Create(valeur), $"{libelle} modifié");

    /// <summary>Produit un document : choix du fichier, génération, message. <paramref name="produire"/> rend faux s'il n'y a rien à imprimer.</summary>
    protected void Produire(string titre, string nom, Func<ContexteDocuments, string, bool> produire, string siVide, Action? apres = null, Func<ContexteDocuments, string?>? verifier = null)
    {
        Refresh();
        if (Ctx is null) return;
        var ctx = Ctx;
        // Vérifications préalables avant de demander où enregistrer (alertes du site)
        if (verifier?.Invoke(ctx) is { } refus) { Erreur(refus); return; }
        try
        {
            var vide = false;
            var f = Documents.Enregistrer(titre, DocumentsOfficiels.NomFichier(nom), Documents.FiltrePdf, chemin => vide = !produire(ctx, chemin));
            if (f is null) return;
            if (vide) { Erreur(siVide); return; }
            apres?.Invoke();
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
