using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.App.ViewModels;

public sealed record TuileBord(string Libelle, string Valeur, string? Aide = null, string Ton = "");
public sealed record ProblemeBord(string Badge, string Ton, string Libelle, string Detail);
public sealed record LigneCalendrier(string Horaire, string Session, string? Categorie, string Nom, string Detail);
public sealed record JourCalendrier(string Date, List<LigneCalendrier> Epreuves);

/// <summary>Tableau de bord (Dashboard.tsx) : indicateurs, problèmes à résoudre, calendrier des épreuves de toutes les sessions.</summary>
public partial class TableauDeBordViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Tableau de bord";
    public override string Icone => "";

    public static readonly Choix[] Types = [new("", "Tous types"), new("DNB", "DNB"), new("BAC", "BAC"), new("EAF", "EAF"), new("Autre", "Autre")];

    public ObservableCollection<TuileBord> Tuiles { get; } = [];
    public ObservableCollection<ProblemeBord> Problemes { get; } = [];
    public ObservableCollection<JourCalendrier> Jours { get; } = [];
    public ObservableCollection<Choix> Sessions { get; } = [];
    public ObservableCollection<Choix> Classes { get; } = [];
    public ObservableCollection<Choix> Dates { get; } = [];
    public ObservableCollection<Choix> Salles { get; } = [];
    public ObservableCollection<Choix> Enseignants { get; } = [];

    private List<EntreeCalendrier> _cal = [];
    private EtatPublication? _etat;
    private Indicateurs? _ind;
    private string _etab = "";

    [ObservableProperty] private string _sousTitre = "";
    [ObservableProperty] private string _alerte = "";
    [ObservableProperty] private bool _aucunProbleme;
    [ObservableProperty] private bool _calendrierVide;
    [ObservableProperty] private string? _dernierDocument;
    [ObservableProperty] private string _filtreSession = "";
    [ObservableProperty] private string _filtreType = "";
    [ObservableProperty] private string _filtreClasse = "";
    [ObservableProperty] private string _filtreMatiere = "";
    [ObservableProperty] private string _filtreDate = "";
    [ObservableProperty] private string _filtreSalle = "";
    [ObservableProperty] private string _filtreEnseignant = "";

    partial void OnFiltreSessionChanged(string value) => Filtrer();
    partial void OnFiltreTypeChanged(string value) => Filtrer();
    partial void OnFiltreClasseChanged(string value) => Filtrer();
    partial void OnFiltreMatiereChanged(string value) => Filtrer();
    partial void OnFiltreDateChanged(string value) => Filtrer();
    partial void OnFiltreSalleChanged(string value) => Filtrer();
    partial void OnFiltreEnseignantChanged(string value) => Filtrer();

    private static void Remplir(ObservableCollection<Choix> l, string tous, IEnumerable<string> v, Func<string, string>? libelle = null)
    {
        l.Clear();
        l.Add(new Choix("", tous));
        foreach (var x in v) l.Add(new Choix(x, libelle?.Invoke(x) ?? x));
    }

    public override void Refresh()
    {
        base.Refresh();
        Tuiles.Clear(); Problemes.Clear(); Jours.Clear();
        try
        {
            _etat = AppServices.Publication.Charger();
            using var db = AppServices.Database.CreateContext();
            var etab = db.Etablissements.AsNoTracking().FirstOrDefault() ?? new Etablissement();
            var libelles = db.Sessions.AsNoTracking().ToDictionary(x => x.Id, x => x.Libelle ?? "");
            var extra = string.IsNullOrEmpty(_etat.Session.Extra) ? new System.Text.Json.Nodes.JsonObject() : System.Text.Json.Nodes.JsonNode.Parse(_etat.Session.Extra) as System.Text.Json.Nodes.JsonObject ?? new();
            _ind = Pilotage.Calculer(_etat.Contexte, _etat.Groupes, extra, _etat.Contexte.Salles.Count);
            _cal = Pilotage.Calendrier(_etat.Contexte, libelles);
            _etab = string.IsNullOrEmpty(etab.Nom) ? "Établissement" : etab.Nom;
        }
        catch (Exception ex) { Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}"); return; }
        var e = _etat; var i = _ind;
        var statut = StatutsSession.Libelles.GetValueOrDefault(e.Session.Statut, e.Session.Statut);
        SousTitre = $"{_etab} – {e.Libelle} – {statut}";
        Alerte = e.Obsoletes is { } o && o.Eleves.Count + o.Enseignants.Count > 0
            ? $"Modification importante après publication : {o.Eleves.Count} convocation(s) candidat et {o.Enseignants.Count} convocation(s) surveillant ne correspondent plus au planning publié."
            : "";
        Tuiles.Add(new("Candidats", $"{i.Candidats}", $"{i.Eleves} élèves dans la session"));
        Tuiles.Add(new("Épreuves", $"{i.Epreuves}"));
        Tuiles.Add(new("Salles mobilisées", $"{i.SallesMobilisees}", $"{i.SallesDefinies} salles définies"));
        Tuiles.Add(new("Surveillants nécessaires", $"{i.PostesSalles}", $"+ {i.Volants} volants"));
        Tuiles.Add(new("Surveillants affectés", $"{i.Pourvus}", null, i.Couvert ? "bon" : "attention"));
        Tuiles.Add(new("Couverture", $"{i.Couverture} %", null, i.Couvert ? "bon" : "attention"));
        Tuiles.Add(new("Conflits bloquants", $"{i.Bloquants}", null, i.Bloquants > 0 ? "mauvais" : "bon"));
        Tuiles.Add(new("Avertissements", $"{i.Avertissements}", null, i.Avertissements > 0 ? "attention" : "bon"));
        Tuiles.Add(new("Convocations générées", $"{i.ConvocationsGenerees}", i.DerniereGeneration is { } d ? "Dernière : " + Pilotage.DateHeure(d) : "Aucune"));
        Tuiles.Add(new("Documents publiés", $"{i.DocumentsPublies}", i.PublieLe is { } p ? $"Publié le {Pilotage.DateHeure(p, false)}" : "Non publié"));
        foreach (var g in e.Groupes.Where(g => g.Problemes.Count > 0))
            Problemes.Add(new(g.Derogation is not null ? "Dérogation" : g.Bloquant ? "Bloquant" : "Avertissement", g.Derogation is not null ? "info" : g.Bloquant ? "mauvais" : "attention",
                g.Libelle, $"– {g.Problemes.Count} : {g.Problemes[0]}{(g.Problemes.Count > 1 ? "…" : "")}"));
        AucunProbleme = Problemes.Count == 0;
        Remplir(Sessions, "Toutes sessions", Pilotage.Options(_cal.Select(c => c.Session)));
        Remplir(Classes, "Toutes classes", Pilotage.Options(_cal.SelectMany(c => c.Classes)));
        Remplir(Dates, "Toutes dates", Pilotage.Options(_cal.Select(c => c.Date)), Texte.FrDate);
        Remplir(Salles, "Toutes salles", Pilotage.Options(_cal.SelectMany(c => c.Salles)));
        Remplir(Enseignants, "Tous enseignants", Pilotage.Options(e.Contexte.Enseignants.Select(Surveillance.NomEnseignant)));
        Filtrer();
    }

    private void Filtrer()
    {
        Jours.Clear();
        var f = _cal.Where(e =>
            (string.IsNullOrEmpty(FiltreSession) || e.Session == FiltreSession) && (string.IsNullOrEmpty(FiltreType) || e.Categorie == FiltreType) &&
            (string.IsNullOrEmpty(FiltreClasse) || e.Classes.Contains(FiltreClasse)) &&
            (string.IsNullOrEmpty(FiltreMatiere) || e.Nom.Contains(FiltreMatiere, StringComparison.CurrentCultureIgnoreCase)) &&
            (string.IsNullOrEmpty(FiltreDate) || e.Date == FiltreDate) && (string.IsNullOrEmpty(FiltreSalle) || e.Salles.Contains(FiltreSalle)) &&
            (string.IsNullOrEmpty(FiltreEnseignant) || e.Enseignants.Contains(FiltreEnseignant))).ToList();
        foreach (var g in f.GroupBy(e => e.Date))
            Jours.Add(new JourCalendrier(Texte.FrDate(g.Key), g.Select(e => new LigneCalendrier($"{Inscriptions.FmtMin(e.Debut)} – {Inscriptions.FmtMin(e.Fin)}", e.Session, e.Categorie, e.Nom,
                $"{e.Salles.Count} salle(s) · {e.Classes.Count} classe(s) · {e.Enseignants.Count} surveillant(s)")).ToList()));
        CalendrierVide = Jours.Count == 0;
    }

    [RelayCommand] private void VoirControle() => main.Aller<PublicationViewModel>();

    [RelayCommand]
    private void Recapitulatif()
    {
        if (_etat is null || _ind is null) return;
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var e = _etat; var i = _ind;
            var lignes = new List<IReadOnlyList<string>>
            {
                new[] { "Session", $"{e.Libelle} ({StatutsSession.Libelles.GetValueOrDefault(e.Session.Statut, e.Session.Statut)})" },
                new[] { "Candidats", $"{i.Candidats}" }, new[] { "Épreuves", $"{i.Epreuves}" }, new[] { "Salles mobilisées", $"{i.SallesMobilisees}" },
                new[] { "Postes de surveillance (salles)", $"{i.PostesSalles}" }, new[] { "Postes pourvus", $"{i.Pourvus}" },
                new[] { "Taux de couverture", $"{i.Couverture} %" },
                new[] { "Problèmes bloquants", $"{i.Bloquants}" }, new[] { "Avertissements", $"{i.Avertissements}" },
            };
            lignes.AddRange(e.Groupes.Select(g => (IReadOnlyList<string>)[$"Contrôle : {g.Libelle}", g.Problemes.Count > 0 ? $"{g.Problemes.Count} problème(s){(g.Derogation is not null ? " – dérogation" : "")}" : "OK"]));
            var f = Documents.Enregistrer("Récapitulatif direction", DocumentsOfficiels.NomFichier($"Recapitulatif_direction_{e.Session.Id}.pdf"), Documents.FiltrePdf,
                chemin => Pdf.TableauSimple(chemin, ctx.Entete, "Récapitulatif direction", ["Indicateur", "Valeur"], [new SectionPdf("", lignes)]));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand] private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
