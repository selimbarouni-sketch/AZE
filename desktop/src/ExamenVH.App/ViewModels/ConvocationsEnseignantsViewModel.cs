using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>
/// Convocations du corps enseignant (ConvocTeachers du site) : consignes des surveillants et pied de page en texte enrichi
/// avec leur mise en forme, convocations de surveillance (une page par enseignant), convocations des jurys d'oral,
/// convocations des jurés de l'oral de stage.
/// </summary>
public partial class ConvocationsEnseignantsViewModel : DocumentsViewModelBase
{
    public override string Titre => "Convocations enseignants";
    public override string Icone => "";

    public string ConsignesParDefaut => DocumentsOfficiels.ConsignesSurveillants;
    public string PiedParDefaut => DocumentsOfficiels.PiedSurveillants;
    public FormatConsignes FormatConsignes { get; private set; } = null!;
    public FormatConsignes FormatPied { get; private set; } = null!;

    [ObservableProperty, NotifyPropertyChangedFor(nameof(AStage))] private int _passagesStage;
    [ObservableProperty] private string _etat = "";
    public bool AStage => PassagesStage > 0;

    public string Consignes
    {
        get => LireTexte("txtConvocProfsInfo", DocumentsOfficiels.ConsignesSurveillants);
        set { EcrireTexte("txtConvocProfsInfo", value, "Consignes des convocations surveillants"); OnPropertyChanged(); }
    }

    public string Pied
    {
        get => LireTexte("txtConvocProfsFooter", DocumentsOfficiels.PiedSurveillants);
        set { EcrireTexte("txtConvocProfsFooter", value, "Pied de page des convocations surveillants"); OnPropertyChanged(); }
    }

    protected override bool AvecControle => true;

    public override void Refresh()
    {
        base.Refresh();
        FormatConsignes = new FormatConsignes("convocProfsInfoFormat", 10, "#000000");
        FormatPied = new FormatConsignes("convocProfsFooterFormat", 9, "#475569", alignement: false);
        OnPropertyChanged(nameof(FormatConsignes));
        OnPropertyChanged(nameof(FormatPied));
        OnPropertyChanged(nameof(Consignes));
        OnPropertyChanged(nameof(Pied));
        if (Ctx is null) return;
        PassagesStage = (Ctx.Vue.Oraux?["stage"]?["passages"] as System.Text.Json.Nodes.JsonArray)?.Count ?? 0;
        var gen = AppServices.DocumentsSession.DateGeneration(DocumentsSession.ConvocationsSurveillants);
        var obs = AppServices.DocumentsSession.Obsoletes(Ctx).Enseignants;
        Etat = gen is null ? "Convocations des surveillants pas encore générées pour cette session."
            : $"Dernière génération le {gen:dd/MM/yyyy à HH:mm}." + (obs.Count > 0 ? $" À régénérer ({obs.Count}) : {string.Join(", ", obs.Take(8))}{(obs.Count > 8 ? "…" : "")}." : " Toutes les convocations sont à jour.");
    }

    private string Libelle => string.IsNullOrEmpty(Ctx?.Session.Libelle) ? Ctx?.Etablissement.TypeEvaluation ?? "" : Ctx!.Session.Libelle;

    [RelayCommand]
    private void ConvocationsSurveillance() => Produire("Convocations des surveillants", $"Convocations_surveillants_{Libelle}.pdf",
        DocumentsOfficiels.ConvocationsSurveillants, "Aucun enseignant n'a de mission dans cette session.",
        () => { AppServices.DocumentsSession.MarquerGenere(DocumentsSession.ConvocationsSurveillants); Refresh(); });

    [RelayCommand]
    private void ConvocationsOrales()
    {
        Refresh();
        if (Ctx is null) return;
        if ((Ctx.Vue.OralConfig?["juries"] as System.Text.Json.Nodes.JsonArray)?.Count is null or 0)
        {
            Erreur("Aucun jury configuré pour les oraux. Veuillez d'abord les configurer dans l'onglet « Épreuves orales ».");
            return;
        }
        Produire("Convocations des jurys d'oral", "Convocations_Jurys_Orales.pdf", DocumentsSalles.ConvocationsJurysOraux, "Aucune convocation à générer.");
    }

    [RelayCommand]
    private void ConvocationsJuresStage() => Produire("Convocations des jurés de l'oral de stage", $"Convocations_oral_stage_jures_{Ctx?.Session.Id}.pdf",
        DocumentsOfficiels.ConvocationsOralStageJures, "Aucun juré n'est affecté à l'oral de stage.");
}
