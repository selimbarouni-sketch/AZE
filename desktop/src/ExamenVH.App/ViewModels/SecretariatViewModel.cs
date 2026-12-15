using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

/// <summary>
/// Secrétariat / affichages réglementaires (SecretariatAffichages du site) : pochette d'organisation, PV de salle A3,
/// récapitulatif des surveillants par salle, plans de salle, pochettes sujets, lots de copies, émargement par spécialité,
/// synthèse des effectifs, étiquettes de table et de session, listes d'affichage et procès-verbaux d'émargement.
/// </summary>
public partial class SecretariatViewModel : DocumentsViewModelBase
{
    public override string Titre => "Secrétariat / affichages";
    public override string Icone => "";

    private static readonly Choix Toutes = new("", "Toutes");

    [ObservableProperty] private List<Choix> _classes = [Toutes];
    [ObservableProperty] private List<Choix> _matieres = [Toutes];
    [ObservableProperty] private List<Choix> _salles = [Toutes];
    [ObservableProperty] private List<Choix> _jours = [Toutes];
    [ObservableProperty] private List<Choix> _epreuvesDuJour = [Toutes];
    [ObservableProperty] private Choix _classe = Toutes;
    [ObservableProperty] private Choix _matiere = Toutes;
    [ObservableProperty] private Choix _salle = Toutes;
    [ObservableProperty] private Choix _jour = Toutes;
    [ObservableProperty] private Choix _epreuveListe = Toutes;
    [ObservableProperty] private Choix _salleListe = Toutes;

    /// <summary>Contenu « Pochettes matières » (txtPochetteMatieres), conservé comme sur le site.</summary>
    public string TextePochettesMatieres
    {
        get => LireTexte("txtPochetteMatieres", "");
        set { EcrireTexte("txtPochetteMatieres", value, "Contenu des pochettes matières"); OnPropertyChanged(); }
    }

    private static Choix Garder(List<Choix> l, Choix c) => l.FirstOrDefault(x => x.Valeur == c.Valeur) ?? l[0];

    public override void Refresh()
    {
        base.Refresh();
        OnPropertyChanged(nameof(TextePochettesMatieres));
        if (Ctx is null) return;
        var v = Ctx.Vue;
        static List<Choix> L(IEnumerable<string> xs) => [Toutes, .. xs.Where(x => !string.IsNullOrEmpty(x)).Distinct().Order(StringComparer.Ordinal).Select(x => new Choix(x, x))];
        Classes = L(v.Eleves.Select(s => s.Classe)); Classe = Garder(Classes, Classe);
        Matieres = L(v.Epreuves.Select(e => e.Nom)); Matiere = Garder(Matieres, Matiere);
        Salles = L(Ctx.Contexte.Salles.Select(r => r.Nom)); Salle = Garder(Salles, Salle); SalleListe = Garder(Salles, SalleListe);
        Jours = [Toutes, .. v.Epreuves.Select(e => e.Date).Where(x => !string.IsNullOrEmpty(x)).Distinct().Order(StringComparer.Ordinal).Select(x => new Choix(x, DocumentsOfficiels.DateLongue(x)))];
        Jour = Garder(Jours, Jour);
        MajEpreuvesDuJour();
    }

    partial void OnJourChanged(Choix value) => MajEpreuvesDuJour();

    private void MajEpreuvesDuJour()
    {
        if (Ctx is null) return;
        EpreuvesDuJour = [Toutes, .. Ctx.Vue.Epreuves.Where(e => Jour.Valeur == "" || e.Date == Jour.Valeur).Select(e => e.Nom).Distinct().Order(StringComparer.Ordinal).Select(x => new Choix(x, x))];
        EpreuveListe = Garder(EpreuvesDuJour, EpreuveListe);
    }

    private static string? V(Choix c) => c.Valeur == "" ? null : c.Valeur;
    private FiltreSecretariat Filtre => new(V(Classe), V(Matiere), V(Salle));
    private string TypeExamen => Ctx?.Etablissement.TypeEvaluation ?? "";
    private string Annee => Ctx is null ? "" : string.IsNullOrEmpty(Ctx.Etablissement.AnneeScolaire) ? Ctx.Session.Annee : Ctx.Etablissement.AnneeScolaire;
    private string Libelle => string.IsNullOrEmpty(Ctx?.Session.Libelle) ? TypeExamen : Ctx!.Session.Libelle;
    private static Func<ContexteDocuments, string?> Avant(DocSecretariat d) => c => DocumentsSecretariat.Prealable(c, d);
    private const string RienFiltres = "Aucune donnée disponible pour générer ce document. Vérifiez vos filtres (classe / matière / salle) et assurez-vous que les élèves sont répartis.";

    [RelayCommand]
    private void PochetteOrganisation() => Produire("Pochette d'organisation", $"Pochette_Organisation_{TypeExamen}.pdf", DocumentsSecretariat.PochettePilotage, "");

    [RelayCommand]
    private void PvSallesA3() => Produire("PV de salle A3", $"PV_SALLES_A3_STYLED_{TypeExamen}.pdf",
        (c, f) => DocumentsSecretariat.PvSallesA3Couverture(c, Filtre, f), RienFiltres, verifier: Avant(DocSecretariat.PvA3Couverture));

    [RelayCommand]
    private void RecapSurveillants() => Produire("Récapitulatif des surveillants par salle", $"Recap_Journalier_Surveillants_Par_Salle_{TypeExamen}.pdf",
        DocumentsSecretariat.RecapSurveillantsParSalle, "Aucune épreuve datée dans cette session.", verifier: Avant(DocSecretariat.RecapSurveillants));

    [RelayCommand]
    private void PlansDeSalle() => Produire("Plans de salle", $"Plans_de_Salle_{TypeExamen}.pdf",
        DocumentsSecretariat.PlansDeSalle, "Aucun élève à placer pour les catégories des épreuves.", verifier: Avant(DocSecretariat.PlansDeSalle));

    [RelayCommand]
    private void PochettesMatieres() => Produire("Pochettes sujets / copies", $"Pochettes_Matieres_{TypeExamen}.pdf",
        DocumentsSecretariat.PochettesMatieres, "Aucune pochette à produire pour les catégories des épreuves.", verifier: Avant(DocSecretariat.PochettesMatieres));

    [RelayCommand]
    private void LotsCopies() => Produire("Lots de copies", $"Lots_Copies_{TypeExamen}.pdf", DocumentsSecretariat.BordereauLots, "");

    [RelayCommand]
    private void EmargementSpecialites() => Produire("Émargement par spécialité", $"Emargement_Specialites_{Annee}.pdf",
        (c, f) => DocumentsSecretariat.EmargementSpecialites(c, Filtre, f), RienFiltres, verifier: Avant(DocSecretariat.EmargementSpecialites));

    [RelayCommand]
    private void SyntheseSalles() => Produire("Synthèse des effectifs", $"Recapitulatif_Effectifs_{TypeExamen}.pdf",
        DocumentsSecretariat.SyntheseSalles, "", verifier: Avant(DocSecretariat.Synthese));

    [RelayCommand]
    private void EtiquettesMatiere() => Produire("Étiquettes de table", $"Etiquettes_Salles_{Annee}.pdf",
        (c, f) => DocumentsSecretariat.EtiquettesSalles(c, Filtre, f), RienFiltres, verifier: Avant(DocSecretariat.EtiquettesSalles));

    [RelayCommand]
    private void EtiquettesSession(string categorie)
    {
        var cat = Enum.TryParse<CategorieEtiquettes>(categorie, out var x) ? x : CategorieEtiquettes.ALL;
        Produire("Étiquettes de session", $"Etiquettes_Globales_{cat}_{Annee}.pdf",
            (c, f) => DocumentsSecretariat.EtiquettesSession(c, cat, Filtre, f), "Aucun élève trouvé pour cette sélection.", verifier: Avant(DocSecretariat.EtiquettesSession));
    }

    [RelayCommand]
    private void ListesAffichage()
    {
        var suffixe = string.Join("_", new[] { V(Jour), V(EpreuveListe), V(SalleListe) is { } s ? $"salle {s}" : null }.Where(x => x is not null));
        Produire("Listes d'affichage", $"Listes_Affichage_Salles_{Libelle}{(suffixe.Length > 0 ? "_" + suffixe : "")}.pdf",
            (c, f) => DocumentsOfficiels.ListesAffichage(c, new FiltreAffichage(V(Jour), V(EpreuveListe), V(SalleListe)), f),
            "Aucun candidat ne correspond à ces filtres.", verifier: Avant(DocSecretariat.ListesAffichage));
    }

    [RelayCommand]
    private void Emargements() => Produire("PV de présence et d'émargement", $"PV_presence_{Libelle}.pdf",
        (c, f) => DocumentsOfficiels.ProcesVerbaux(c, new FiltrePv(V(Matiere), V(Classe)), f), "Aucun candidat ne correspond à ces filtres.");
}
