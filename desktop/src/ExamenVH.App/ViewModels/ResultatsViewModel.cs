using System.Collections.ObjectModel;
using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed record LigneNotes(string Nom, string Prenom, string Classe, string MoyG, string Fr, string Math, string Hg, string Sci);
public sealed record LigneSimulation(string Nom, string Prenom, string Classe, string Epreuves, string Generale, string Finale, string Mention, string Ton);
public sealed record BarreClasse(string Classe, string Texte, double Hauteur);

public partial class TuileMatiere(StatMatiere s, Action<TuileMatiere> choisir) : ObservableObject
{
    public StatMatiere S { get; } = s;
    public string Libelle => S.Libelle;
    public string Moyenne => Resultats.Fixe(S.Moyenne, 2);
    public string Min => Resultats.Fixe(S.Min, 1);
    public string Max => Resultats.Fixe(S.Max, 1);
    [ObservableProperty] private bool _choisie;
    [RelayCommand] private void Choisir() => choisir(this);
}

/// <summary>
/// Résultats (ResultsImport, ResultsAnalysis, ResultsDatavis, ResultsReleves, ResultsSimul du site), regroupés en cinq onglets :
/// import des notes, analyse statistique, graphiques, relevés de notes et portail de simulation.
/// </summary>
public partial class ResultatsViewModel : PageViewModel
{
    public override string Titre => "Résultats";
    public override string Icone => "";

    private static readonly CultureInfo Fr = CultureInfo.GetCultureInfo("fr-FR");
    private ContexteResultats _c = new([], "DNB Blanc", false, "", "", false, false);
    private bool _chargement;

    public ObservableCollection<LigneNotes> Apercu { get; } = [];
    public ObservableCollection<TuileMatiere> Tuiles { get; } = [];
    public ObservableCollection<BarreClasse> Barres { get; } = [];
    public ObservableCollection<LigneSimulation> Simulation { get; } = [];

    [ObservableProperty] private int _onglet;
    [ObservableProperty] private bool _saisieVerrouillee;
    [ObservableProperty] private bool _simulationVerrouillee;
    [ObservableProperty] private bool _hgEmcSeparees;
    [ObservableProperty] private bool _lectureSeule;
    [ObservableProperty] private string _recherche = "";
    [ObservableProperty] private string _rechercheSimulation = "";
    [ObservableProperty] private string _titreApercu = "";
    [ObservableProperty] private bool _aucunEleve;
    [ObservableProperty] private string _typeExamen = "";
    [ObservableProperty] private TuileMatiere? _matiere;
    [ObservableProperty] private string _detailMatiere = "";
    [ObservableProperty] private int _filles;
    [ObservableProperty] private int _garcons;
    [ObservableProperty] private string _secteurFilles = "";
    [ObservableProperty] private string _secteurGarcons = "";
    [ObservableProperty] private string _legendeSexes = "";
    [ObservableProperty] private string _titreGraphique = "";
    [ObservableProperty] private string _compteSimulation = "";
    [ObservableProperty] private string? _dernierDocument;

    public string LibelleSaisie => SaisieVerrouillee ? "Saisie verrouillée" : "Saisie déverrouillée";
    public string LibelleSimulation => SimulationVerrouillee ? "Simulation verrouillée" : "Simulation déverrouillée";
    partial void OnSaisieVerrouilleeChanged(bool value) => OnPropertyChanged(nameof(LibelleSaisie));
    partial void OnSimulationVerrouilleeChanged(bool value) => OnPropertyChanged(nameof(LibelleSimulation));
    partial void OnRechercheChanged(string value) => AfficherApercu();
    partial void OnRechercheSimulationChanged(string value) => AfficherSimulation();

    partial void OnHgEmcSepareesChanged(bool value)
    {
        if (_chargement) return;
        try { AppServices.Notes.FixerHgEmcSeparees(value); Refresh(); Info(value ? "HG et EMC sont notées séparément (HG × 1,5 + EMC × 0,5) / 2." : "HG/EMC : note unique."); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    public override void Refresh()
    {
        base.Refresh();
        _chargement = true;
        try
        {
            _c = AppServices.Notes.Charger();
            SaisieVerrouillee = _c.SaisieVerrouillee;
            SimulationVerrouillee = _c.SimulationVerrouillee;
            HgEmcSeparees = _c.HgEmcSeparees;
            TypeExamen = _c.TypeExamen;
            LectureSeule = StatutsSession.LectureSeule(AppServices.Referentiel.SessionActive()?.Statut ?? "");
        }
        catch (Exception ex) { Erreur($"Les notes n'ont pas pu être lues : {ex.Message}"); _c = _c with { Eleves = [] }; }
        finally { _chargement = false; }
        AucunEleve = _c.Eleves.Count == 0;
        AfficherApercu();
        AfficherAnalyse();
        AfficherGraphiques();
        AfficherSimulation();
    }

    private static string Js(double? v) => v is { } d ? Resultats.Js(d) : "-";
    private static double? N(Eleve s, string k) => s.Notes is not null && s.Notes.TryGetValue(k, out var v) ? v : null;

    private bool Correspond(Eleve s, string q) =>
        q.Length == 0 || $"{s.Nom} {s.Prenom} {s.Classe} {s.Anonymat}".Contains(q, StringComparison.CurrentCultureIgnoreCase);

    private void AfficherApercu()
    {
        Apercu.Clear();
        var q = (Recherche ?? "").Trim();
        foreach (var s in _c.Eleves.Where(s => Correspond(s, q)))
        {
            var sci = Resultats.Sciences(s);
            var moy = Resultats.MoyenneGeneraleApercu(s, _c.HgEmcSeparees);
            Apercu.Add(new LigneNotes(s.Nom, s.Prenom, s.Classe, moy is { } m ? Resultats.Fixe(m, 2) : "-", Js(N(s, "fr")), Js(N(s, "math")),
                Js(Resultats.NoteHgEmc(s, _c.HgEmcSeparees)), sci is { } x ? Resultats.Fixe(x, 1) : "-"));
        }
        TitreApercu = q.Length == 0 ? $"Aperçu de la base ({_c.Eleves.Count} élèves)" : $"Aperçu de la base ({Apercu.Count} sur {_c.Eleves.Count} élèves)";
    }

    private void AfficherAnalyse()
    {
        var id = Matiere?.S.Id ?? "fr";
        Tuiles.Clear();
        foreach (var s in Resultats.Statistiques(_c.Eleves, _c.HgEmcSeparees)) Tuiles.Add(new TuileMatiere(s, t => Matiere = t));
        Matiere = Tuiles.FirstOrDefault(t => t.S.Id == id) ?? Tuiles.FirstOrDefault();
    }

    partial void OnMatiereChanged(TuileMatiere? value)
    {
        foreach (var t in Tuiles) t.Choisie = t == value;
        DetailMatiere = value is null ? "" : value.S.Nombre == 0 ? $"{value.Libelle} : aucune note saisie."
            : $"{value.Libelle} : moyenne {value.Moyenne}/20 · médiane {Resultats.Fixe(value.S.Mediane, 2)} · minimum {value.Min} · maximum {value.Max} · {value.S.Nombre} note(s).";
    }

    private void AfficherGraphiques()
    {
        Barres.Clear();
        TitreGraphique = $"Moyenne Générale {_c.TypeExamen}";
        foreach (var (classe, moy) in Resultats.MoyennesParClasse(_c.Eleves, _c.HgEmcSeparees))
            Barres.Add(new BarreClasse(classe, Resultats.Fixe(moy, 2), Math.Max(0, Math.Min(20, moy)) / 20 * 220));
        (Filles, Garcons) = Resultats.Sexes(_c.Eleves);
        var total = Filles + Garcons;
        LegendeSexes = total == 0 ? "Aucun sexe renseigné." : $"Filles : {Filles} ({Math.Round(100.0 * Filles / total)} %) · Garçons : {Garcons} ({Math.Round(100.0 * Garcons / total)} %)";
        SecteurFilles = total == 0 ? "" : Secteur(0, (double)Filles / total);
        SecteurGarcons = total == 0 ? "" : Secteur((double)Filles / total, 1);
    }

    /// <summary>Géométrie d'un secteur du camembert (rayon 90, centre 100,100), de la fraction a à b.</summary>
    public static string Secteur(double a, double b)
    {
        if (b - a <= 0) return "";
        if (b - a >= 0.9999) return "M 100,10 A 90,90 0 1 1 99.99,10 Z";
        static (double X, double Y) P(double f) => (100 + 90 * Math.Sin(2 * Math.PI * f), 100 - 90 * Math.Cos(2 * Math.PI * f));
        var (x1, y1) = P(a); var (x2, y2) = P(b);
        return string.Format(CultureInfo.InvariantCulture, "M 100,100 L {0:0.##},{1:0.##} A 90,90 0 {4} 1 {2:0.##},{3:0.##} Z", x1, y1, x2, y2, b - a > 0.5 ? 1 : 0);
    }

    private List<Eleve> ElevesSimulation()
    {
        var q = (RechercheSimulation ?? "").Trim().ToLower(Fr);
        return _c.Eleves.Where(s => s.Nom.ToLower(Fr).Contains(q) || s.Prenom.ToLower(Fr).Contains(q))
            .OrderBy(s => s.Nom, StringComparer.Create(Fr, false)).ToList();
    }

    private void AfficherSimulation()
    {
        Simulation.Clear();
        var l = ElevesSimulation();
        foreach (var (s, r) in l.Zip(DocumentsResultats.LignesSimulation(l, _c.HgEmcSeparees, _c.TypeExamen)))
            Simulation.Add(new LigneSimulation(s.Nom, s.Prenom, s.Classe, r[2], r[3], r[4], r[5], Resultats.Mention(Resultats.FinaleSimul(s, _c.HgEmcSeparees, _c.TypeExamen)).Ton));
        CompteSimulation = l.Count == 0 ? "Aucun résultat trouvé" : $"{l.Count} candidat(s)";
    }

    // ------------------------------------------------------------------ import

    [RelayCommand]
    private void BasculerSaisie()
    {
        try { AppServices.Notes.Verrouiller(Notes.VerrouSaisie, !SaisieVerrouillee); SaisieVerrouillee = !SaisieVerrouillee; Info(LibelleSaisie + "."); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void BasculerSimulation()
    {
        try { AppServices.Notes.Verrouiller(Notes.VerrouSimulation, !SimulationVerrouillee); SimulationVerrouillee = !SimulationVerrouillee; Info(LibelleSimulation + "."); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    private void Importer(string titre, Func<IReadOnlyList<IReadOnlyList<string>>, int> f, string message)
    {
        var chemin = Dialogues.Ouvrir(titre, Tableaux.Filtre, AppServices.Folders.ImportsDir);
        if (chemin is null) return;
        try
        {
            var lignes = Tableaux.Lire(chemin).Select(l => (IReadOnlyList<string>)l).ToList();
            var n = f(lignes);
            Refresh();
            Info(string.Format(message, n));
        }
        catch (Exception ex) { Erreur($"Le fichier n'a pas pu être importé : {ex.Message}"); }
    }

    [RelayCommand] private void ImporterClasseur() => Importer("Importer les notes (Excel ou CSV)", AppServices.Notes.Importer, "{0} notes d'élèves mises à jour.");
    [RelayCommand] private void ImporterOral() => Importer("Importer les notes d'oral (CSV ou Excel)", AppServices.Notes.ImporterOral, "{0} note(s) d'oral importée(s).");
    [RelayCommand] private void ImporterMoyennes() => Importer("Importer les moyennes générales (Excel ou CSV)", AppServices.Notes.ImporterMoyennes, "{0} moyenne(s) générale(s) importée(s).");

    [RelayCommand]
    private void EffacerNotes()
    {
        if (!Dialogues.Confirmer("Voulez-vous effacer TOUTES les notes de TOUS les élèves ? Cette action est irréversible.")) return;
        try { var n = AppServices.Notes.EffacerTout(); Refresh(); Info($"Notes effacées pour {n} élève(s)."); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    private void Produire(string titre, string nom, string filtre, Func<string, bool> produire, string vide = "Aucun élève dans la session.")
    {
        if (_c.Eleves.Count == 0) { Erreur(vide); return; }
        try
        {
            var f = Documents.Enregistrer(titre, nom, filtre, chemin => produire(chemin));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    private static Tableaux.Feuille Feuille(string nom, IEnumerable<IReadOnlyList<string>> lignes) =>
        new(nom, lignes.Select(l => l.Cast<object?>()));

    [RelayCommand]
    private void BordereauxVides() => Produire("Bordereau de notes vierge", "Bordereau_notes.xlsx", Documents.FiltreExcel,
        chemin => { Tableaux.EcrireExcel(chemin, Feuille("Notes", Notes.Bordereau(_c.Eleves, _c.HgEmcSeparees))); return true; });

    // ------------------------------------------------------------------ analyse et documents

    private EntetePdf Entete() => AppServices.DocumentsSession.Charger().Entete;

    [RelayCommand]
    private void ExporterRapport() => Produire("Rapport d'analyse statistique", DocumentsOfficiels.NomFichier("Analyse_statistique.pdf"), Documents.FiltrePdf,
        chemin => DocumentsResultats.RapportStatistiques(chemin, Entete(), _c.Eleves, _c.HgEmcSeparees));

    [RelayCommand]
    private void GenererPochettes() => Produire("Pochettes divisionnelles", DocumentsOfficiels.NomFichier($"Pochettes_Divisionnelles_{_c.TypeExamen}.pdf"), Documents.FiltrePdf,
        chemin => DocumentsResultats.Pochettes(chemin, Entete(), _c.Eleves, _c.TypeExamen, _c.Annee));

    [RelayCommand]
    private void GenererReleves() => Produire("Relevés de notes", DocumentsOfficiels.NomFichier($"Releves_Notes_{_c.TypeExamen}.pdf"), Documents.FiltrePdf,
        chemin => DocumentsResultats.Releves(chemin, Entete(), _c.Eleves, _c.HgEmcSeparees, _c.TypeExamen, _c.Annee, _c.Ville));

    [RelayCommand]
    private void FichesPdf() => Produire("Fiches de simulation", DocumentsOfficiels.NomFichier($"Fiches_Simulation_{_c.TypeExamen}.pdf"), Documents.FiltrePdf,
        chemin => DocumentsResultats.FichesSimulation(chemin, Entete(), ElevesSimulation(), _c.HgEmcSeparees, _c.TypeExamen, _c.Annee));

    [RelayCommand]
    private void ExporterXls() => Produire("Simulation (Excel)", $"Simulation_{_c.TypeExamen}.xlsx", Documents.FiltreExcel, chemin =>
    {
        var l = ElevesSimulation();
        Tableaux.EcrireExcel(chemin, Feuille("Simulation", new[] { (IReadOnlyList<string>)DocumentsResultats.EntetesSimulation }
            .Concat(DocumentsResultats.LignesSimulation(l, _c.HgEmcSeparees, _c.TypeExamen))));
        return true;
    });

    [RelayCommand] private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
