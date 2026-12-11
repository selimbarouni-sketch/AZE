using System.Collections.ObjectModel;
using System.Text.Json.Nodes;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;

namespace ExamenVH.App.ViewModels;

public sealed record EpreuveBac(string Nom, string Libelle);

public partial class ChoixSpecialite(LigneSpecialite ligne, string epreuve) : ObservableObject
{
    public string[] Options => ["", .. new[] { ligne.Eleve.Specialite1, ligne.Eleve.Specialite2 }.Where(s => !string.IsNullOrEmpty(s)).Select(s => s!)];
    public string Valeur
    {
        get => ligne.Eleve.ChoixSpecialite?.GetValueOrDefault(epreuve) ?? "";
        set
        {
            var d = new Dictionary<string, string>(ligne.Eleve.ChoixSpecialite ?? []) { [epreuve] = value ?? "" };
            ligne.Eleve.ChoixSpecialite = d;
            ligne.Modifie();
            OnPropertyChanged();
        }
    }
    public void Rafraichir() => OnPropertyChanged(nameof(Valeur));
}

public partial class LigneSpecialite : ObservableObject
{
    private readonly Action _change;
    public Eleve Eleve { get; }
    public string Salle { get; }
    public List<ChoixSpecialite> Choix { get; }

    public LigneSpecialite(Eleve e, string salle, IEnumerable<EpreuveBac> epreuves, Action change)
    {
        Eleve = e; Salle = salle; _change = change;
        Choix = epreuves.Select(x => new ChoixSpecialite(this, x.Nom)).ToList();
    }

    public string Eleve_ => $"{Eleve.Nom.ToUpperInvariant()} {Eleve.Prenom}";
    public string Classe => Eleve.Classe;
    public string Specialites => $"{Eleve.Specialite1 ?? "-"} / {Eleve.Specialite2 ?? "-"}";
    public string Statut => Choix.All(c => c.Valeur.Length > 0) ? "Prêt" : "Incomplet";

    public void Modifie() { _change(); OnPropertyChanged(nameof(Statut)); }
    public void Rafraichir() { foreach (var c in Choix) c.Rafraichir(); OnPropertyChanged(nameof(Statut)); }
}

/// <summary>Affectation des spécialités de Terminale aux épreuves du bac (src/components/sections/SpecialtyTLE.tsx).</summary>
public partial class SpecialitesViewModel : ListeViewModel
{
    public override string Titre => "Spécialités Tle";
    public override string Icone => "";
    protected override bool UtiliseSession => true;

    public const string ToutesSalles = "Toutes les salles";
    private readonly List<LigneSpecialite> _toutes = [];
    public List<EpreuveBac> Epreuves { get; private set; } = [];
    public ObservableCollection<LigneSpecialite> Lignes { get; } = [];
    public ObservableCollection<string> Salles { get; } = [];
    [ObservableProperty] private string _filtreSalle = ToutesSalles;
    private string _annee = "";

    /// <summary>Les colonnes d'épreuves ont changé (la vue reconstruit le tableau).</summary>
    public event Action? ColonnesChangees;

    partial void OnFiltreSalleChanged(string value) => Filtrer();

    protected override void Charger(ExamenDbContext db)
    {
        var sessionId = AppServices.Referentiel.SessionActiveId;
        var session = db.Sessions.First(s => s.Id == sessionId);
        _annee = db.Etablissements.Select(e => e.AnneeScolaire).FirstOrDefault() ?? "";
        // Toutes les épreuves BAC, sauf la philosophie (matière commune), par date
        Epreuves = db.Epreuves.Where(e => e.SessionId == sessionId).AsEnumerable()
            .Where(e => e.Categorie == "BAC" && !e.Nom.ToUpperInvariant().Contains("PHILOSOPHIE"))
            .OrderBy(e => e.Date, StringComparer.Ordinal)
            .Select(e => new EpreuveBac(e.Nom, $"{e.Nom}\n{Plages.FrDateShort(e.Date)[..Math.Min(5, Plages.FrDateShort(e.Date).Length)]} à {e.Heure}"))
            .GroupBy(e => e.Nom).Select(g => g.First()).ToList();

        var salleDe = new Dictionary<string, string>();
        var dist = JsonNode.Parse(string.IsNullOrWhiteSpace(session.Donnees) ? "{}" : session.Donnees)?["distribution"] as JsonObject;
        foreach (var (salle, liste) in dist ?? [])
            foreach (var s in (liste as JsonArray ?? []).OfType<JsonObject>())
                if (s["id"]?.ToString() is { } id) salleDe.TryAdd(id, salle);

        _toutes.Clear();
        foreach (var e in db.Eleves.Where(e => e.SessionId == sessionId).AsEnumerable().Where(e => Niveaux.Rang(e.Classe) == 30)
                     .OrderBy(e => e.Nom + e.Prenom, StringComparer.CurrentCulture))
            _toutes.Add(new LigneSpecialite(e, salleDe.GetValueOrDefault(e.Id, "-"), Epreuves, Change));
        Salles.Clear();
        Salles.Add(ToutesSalles);
        foreach (var s in (dist ?? []).Select(kv => kv.Key).Order()) Salles.Add(s);
        if (!Salles.Contains(FiltreSalle)) FiltreSalle = ToutesSalles;
        ColonnesChangees?.Invoke();
    }

    protected override void Filtrer()
    {
        var q = Recherche.Trim().ToLowerInvariant();
        Lignes.Clear();
        foreach (var l in _toutes.Where(l => (q.Length == 0 || l.Eleve.Nom.ToLowerInvariant().Contains(q) || l.Eleve.Prenom.ToLowerInvariant().Contains(q) || l.Classe.ToLowerInvariant().Contains(q))
                                             && (FiltreSalle == ToutesSalles || l.Salle == FiltreSalle)))
            Lignes.Add(l);
        Resume = Epreuves.Count == 0
            ? "Aucune épreuve de catégorie BAC (hors philosophie) dans la session active."
            : $"{Lignes.Count} élève(s) de Terminale · {_toutes.Count(l => l.Statut == "Prêt")} prêt(s) · {_toutes.Count(l => l.Statut != "Prêt")} incomplet(s)";
    }

    /// <summary>Spécialité 1 au jour 1 et spécialité 2 au jour 2, pour tous les élèves de Terminale.</summary>
    [RelayCommand]
    private void AutoS1S2()
    {
        if (!PeutModifier()) return;
        if (!Dialogues.Confirmer("Voulez-vous affecter automatiquement la Spécialité 1 au Jour 1 et Spécialité 2 au Jour 2 pour tous les élèves ?")) return;
        foreach (var l in _toutes)
        {
            var d = new Dictionary<string, string>(l.Eleve.ChoixSpecialite ?? []);
            if (Epreuves.Count > 0 && !string.IsNullOrEmpty(l.Eleve.Specialite1)) d[Epreuves[0].Nom] = l.Eleve.Specialite1;
            if (Epreuves.Count > 1 && !string.IsNullOrEmpty(l.Eleve.Specialite2)) d[Epreuves[1].Nom] = l.Eleve.Specialite2;
            l.Eleve.ChoixSpecialite = d;
            l.Rafraichir();
        }
        Change();
        Filtrer();
        Info("Affectation faite : vérifiez puis cliquez sur « Enregistrer ».");
    }

    [RelayCommand]
    private void ExporterCsv()
    {
        var nom = $"Affectations_Specialites_TLE_{_annee}.csv";
        var f = Dialogues.Enregistrer("Exporter les affectations", "Fichier CSV|*.csv", ExamFolders.SafeName(nom), AppServices.Folders.Sub(ExamFolders.FolderFor(nom)));
        if (f is null) return;
        var lignes = new List<IEnumerable<object?>> { new object?[] { "Nom", "Prénom", "Classe", "Spécialité 1", "Spécialité 2" }.Concat(Epreuves.Select(e => (object?)$"Choix {e.Nom}")) };
        foreach (var l in Lignes)
            lignes.Add(new object?[] { l.Eleve.Nom, l.Eleve.Prenom, l.Classe, l.Eleve.Specialite1 ?? "", l.Eleve.Specialite2 ?? "" }
                .Concat(Epreuves.Select(e => (object?)(l.Eleve.ChoixSpecialite?.GetValueOrDefault(e.Nom) ?? ""))));
        Tableaux.EcrireCsv(f, lignes);
        Info($"Export enregistré : {f}");
    }
}
