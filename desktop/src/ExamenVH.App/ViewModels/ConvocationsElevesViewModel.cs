using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>Choix de la spécialité passée à une épreuve de spécialité (specialtyChoice).</summary>
public sealed partial class ChoixEpreuve(string idEleve, Epreuve e, IReadOnlyList<string> options, string? valeur) : ObservableObject
{
    public string Libelle { get; } = $"{e.Nom} ({Texte.FrDate(e.Date)})";
    public IReadOnlyList<string> Options { get; } = ["", .. options];
    public string Valeur
    {
        get => valeur ?? "";
        set
        {
            if (value == (valeur ?? "")) return;
            valeur = value;
            AppServices.DocumentsSession.FixerChoixSpecialite(idEleve, e.Nom, value);
            OnPropertyChanged();
        }
    }
}

public sealed record LigneChoixSpecialite(string Nom, string Classe, IReadOnlyList<ChoixEpreuve> Epreuves);

/// <summary>
/// Convocations des élèves (ConvocStudents du site) : consignes en texte enrichi et leur mise en forme, groupe d'élèves,
/// choix des spécialités des Terminales, convocations, pochettes de salle, pochette d'organisation, PV de salle A3
/// recto-verso, convocations aux oraux ; convocations de l'oral de stage.
/// </summary>
public partial class ConvocationsElevesViewModel : DocumentsViewModelBase
{
    public override string Titre => "Convocations élèves";
    public override string Icone => "";

    public static readonly Choix[] Groupes = [new("Tous", "Tous"), new("Troisieme", "3ème (DNB)"), new("Premiere", "1ère (EAF)"), new("Terminale", "Term (BAC)"), new("Autres", "Examens blancs (autres classes)")];

    public string ConsignesParDefaut => DocumentsOfficiels.ConsignesEleves;
    public FormatConsignes Format { get; private set; } = null!;
    public ObservableCollection<LigneChoixSpecialite> ChoixTerminales { get; } = [];

    [ObservableProperty] private Choix _groupe = Groupes[0];
    [ObservableProperty, NotifyPropertyChangedFor(nameof(AStage))] private int _passagesStage;
    public bool AStage => PassagesStage > 0;
    [ObservableProperty] private string _etat = "";

    private GroupeNiveau G => Enum.Parse<GroupeNiveau>(Groupe.Valeur);
    public bool EstTerminales => G == GroupeNiveau.Terminale;

    public string Consignes
    {
        get => LireTexte("txtConvocInfo", DocumentsOfficiels.ConsignesEleves);
        set { EcrireTexte("txtConvocInfo", value, "Consignes des convocations élèves"); OnPropertyChanged(); }
    }

    public string TextePochetteOrga
    {
        get => LireTexte("txtPochetteOrga", "");
        set { EcrireTexte("txtPochetteOrga", value, "Contenu de la pochette d'organisation"); OnPropertyChanged(); }
    }

    protected override bool AvecControle => true;

    public override void Refresh()
    {
        base.Refresh();
        Format = new FormatConsignes("convocInfoFormat", 10, "#000000");
        OnPropertyChanged(nameof(Format));
        OnPropertyChanged(nameof(Consignes));
        OnPropertyChanged(nameof(TextePochetteOrga));
        if (Ctx is null) return;
        PassagesStage = (Ctx.Vue.Oraux?["stage"]?["passages"] as System.Text.Json.Nodes.JsonArray)?.Count ?? 0;
        var gen = AppServices.DocumentsSession.DateGeneration(DocumentsSession.ConvocationsEleves);
        var obs = AppServices.DocumentsSession.Obsoletes(Ctx).Eleves;
        Etat = gen is null ? "Convocations des élèves pas encore générées pour cette session."
            : $"Dernière génération le {gen:dd/MM/yyyy à HH:mm}." + (obs.Count > 0 ? $" {obs.Count} convocation(s) ont changé depuis : à régénérer." : " Toutes les convocations sont à jour.");
        AfficherChoix();
    }

    partial void OnGroupeChanged(Choix value)
    {
        OnPropertyChanged(nameof(EstTerminales));
        AfficherChoix();
    }

    private void AfficherChoix()
    {
        ChoixTerminales.Clear();
        if (Ctx is null || !EstTerminales) return;
        var epreuves = Ctx.Vue.Epreuves.Where(e => e.Categorie == "BAC" && e.Nom.Contains("spécialité", StringComparison.OrdinalIgnoreCase)).ToList();
        var fr = Comparer<string>.Create((a, b) => string.Compare(a, b, System.Globalization.CultureInfo.GetCultureInfo("fr-FR"), System.Globalization.CompareOptions.None));
        foreach (var s in Ctx.Vue.Eleves.Where(s => Niveaux.Rang(s.Classe) == 30).OrderBy(s => s.Nom + s.Prenom, fr))
        {
            var options = new[] { s.Specialite1, s.Specialite2 }.Where(x => !string.IsNullOrEmpty(x)).Select(x => x!).ToList();
            ChoixTerminales.Add(new($"{s.Nom} {s.Prenom}", s.Classe, epreuves.Select(e => new ChoixEpreuve(s.Id, e, options, s.ChoixSpecialite?.GetValueOrDefault(e.Nom))).ToList()));
        }
    }

    private string Libelle => string.IsNullOrEmpty(Ctx?.Session.Libelle) ? Ctx?.Etablissement.TypeEvaluation ?? "" : Ctx!.Session.Libelle;

    [RelayCommand]
    private void Convocations()
    {
        Refresh();
        if (Ctx is null) return;
        var eleves = DocumentsSalles.ElevesDuGroupe(Ctx.Vue.Eleves, G);
        if (eleves.Count == 0) { Erreur("Aucun élève correspondant au filtre."); return; }
        Produire("Convocations des candidats", $"Convocations_candidats_{Libelle}{DocumentsSalles.SuffixesFichier[G]}.pdf",
            (d, f) => DocumentsOfficiels.ConvocationsEleves(d, eleves, f), "Aucun candidat convoqué pour cette sélection.",
            () => { AppServices.DocumentsSession.MarquerGenere(DocumentsSession.ConvocationsEleves, eleves.Select(s => s.Id).ToList()); Refresh(); });
    }

    [RelayCommand]
    private void Pochettes() => Produire("Pochettes de salle", $"Pochettes_Salle_{Ctx?.Etablissement.TypeEvaluation}.pdf",
        DocumentsSalles.PochettesSalles, "Aucune salle n'a de candidat : faites d'abord la répartition.");

    [RelayCommand]
    private void PochetteOrga() => Produire("Pochette d'organisation", $"Pochette_Orga_Globale_{Ctx?.Etablissement.AnneeScolaire}.pdf",
        (d, f) => { DocumentsSalles.PochetteOrganisation(d, f); return true; }, "");

    [RelayCommand]
    private void PvSalles() => Produire("PV de salle A3 recto-verso", $"PV_Salles_RectoVerso_A3_{Ctx?.Etablissement.TypeEvaluation}.pdf",
        DocumentsSalles.PvSallesA3, "Aucun candidat dans les salles : faites d'abord la répartition.");

    [RelayCommand]
    private void ConvocationsOrales()
    {
        Refresh();
        if (Ctx is null) return;
        if ((Core.Services.DonneesSession.Objet(Ctx.Session.Donnees)["oralPlanning"] as System.Text.Json.Nodes.JsonObject)?.Count is null or 0)
        {
            Erreur("Aucun planning oral n'a été généré. Veuillez d'abord le configurer dans l'onglet « Épreuves orales ».");
            return;
        }
        Produire("Convocations aux oraux", "Convocations_Orales_Eleves.pdf", (d, f) => DocumentsSalles.ConvocationsOrales(d, G, f),
            "Aucun élève trouvé pour ce niveau dans le planning oral.");
    }

    [RelayCommand]
    private void ConvocationsStage() => Produire("Convocations à l'oral de stage", $"Convocations_oral_stage_eleves_{Ctx?.Session.Id}.pdf",
        (d, f) => DocumentsOfficiels.ConvocationsOralStageEleves(d, f), "Aucun élève n'a de passage à l'oral de stage.");
}
