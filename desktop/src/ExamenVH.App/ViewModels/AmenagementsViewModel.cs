using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.App.ViewModels;

public partial class PuceAmenagement(LigneAmenagement ligne, Amenagement a) : ObservableObject
{
    public string Code => a.Code;
    public string Nom => a.Nom;
    public string Couleur => a.Couleur;
    public bool Actif
    {
        get => ligne.Eleve.Labels?.Contains(a.Code) == true;
        set { ligne.Basculer(a.Code, value); OnPropertyChanged(); }
    }
}

public partial class LigneAmenagement : ObservableObject
{
    private readonly Action _change;
    public Eleve Eleve { get; }
    public ObservableCollection<PuceAmenagement> Puces { get; } = [];

    public LigneAmenagement(Eleve e, IEnumerable<Amenagement> labels, Action change)
    {
        Eleve = e; _change = change;
        foreach (var l in labels) Puces.Add(new PuceAmenagement(this, l));
    }

    public string Nom => Eleve.Nom;
    public string Prenom => Eleve.Prenom;
    public string Classe => Eleve.Classe;
    public string Mef => Eleve.Mef ?? "";

    /// <summary>Comme le site : l'étiquette TTEMPS règle aussi le tiers-temps.</summary>
    public void Basculer(string code, bool actif)
    {
        Eleve.Labels = LigneEleve.Basculer(Eleve.Labels, code, actif);
        if (code == "TTEMPS") Eleve.TiersTemps = actif;
        _change();
    }
}

public partial class FiltreMef(string mef, Action changer) : ObservableObject
{
    public string Mef { get; } = mef;
    [ObservableProperty] private bool _coche = true;
    partial void OnCocheChanged(bool value) => changer();
}

public partial class LigneEtiquette(Amenagement a, Action change) : ObservableObject
{
    public Amenagement Amenagement { get; } = a;
    public string Code { get => Amenagement.Code; set { if (Amenagement.Code == "TTEMPS") return; Amenagement.Code = (value ?? "").Trim().ToUpperInvariant(); change(); } }
    public string Nom { get => Amenagement.Nom; set { Amenagement.Nom = value ?? ""; change(); } }
    public string Couleur { get => Amenagement.Couleur; set { Amenagement.Couleur = value ?? "#3498db"; change(); OnPropertyChanged(); } }
}

public partial class AmenagementsViewModel : ListeViewModel
{
    public override string Titre => "Aménagements";
    public override string Icone => "";
    protected override bool UtiliseSession => true;

    private readonly List<LigneAmenagement> _toutes = [];
    private List<Amenagement> _labels = [];
    public ObservableCollection<LigneEtiquette> Etiquettes { get; } = [];
    public ObservableCollection<LigneAmenagement> Lignes { get; } = [];
    public ObservableCollection<FiltreMef> Mefs { get; } = [];

    [ObservableProperty] private LigneEtiquette? _etiquetteSelectionnee;
    [ObservableProperty] private string _nouveauCode = "";
    [ObservableProperty] private string _nouveauNom = "";
    [ObservableProperty] private string _nouvelleCouleur = "#3498db";

    protected override void Charger(ExamenDbContext db)
    {
        var session = AppServices.Referentiel.SessionActiveId;
        _labels = db.Amenagements.OrderBy(a => a.Ordre).ToList();
        Etiquettes.Clear();
        foreach (var a in _labels) Etiquettes.Add(new LigneEtiquette(a, Change));
        _toutes.Clear();
        foreach (var e in db.Eleves.Where(e => e.SessionId == session).AsEnumerable().OrderBy(e => e.Nom, StringComparer.CurrentCulture))
            _toutes.Add(new LigneAmenagement(e, _labels, Change));
        Mefs.Clear();
        foreach (var m in _toutes.Select(l => l.Mef).Where(m => m.Length > 0).Distinct().Order()) Mefs.Add(new FiltreMef(m, Filtrer));
    }

    protected override void Filtrer()
    {
        Lignes.Clear();
        var q = Recherche.Trim().ToLowerInvariant();
        var exclus = Mefs.Where(m => !m.Coche).Select(m => m.Mef).ToHashSet();
        foreach (var l in _toutes.Where(l => (q.Length == 0 || l.Nom.ToLowerInvariant().Contains(q) || l.Prenom.ToLowerInvariant().Contains(q))
                                             && !exclus.Contains(l.Mef)))
            Lignes.Add(l);
        Resume = $"{Lignes.Count} élève(s) affiché(s) sur {_toutes.Count} · {_toutes.Count(l => l.Eleve.Labels is { Count: > 0 })} avec au moins un aménagement";
    }

    protected override string? Valider()
    {
        if (_labels.Any(a => a.Code.Length == 0)) return "Une étiquette n'a pas de code.";
        var dup = _labels.GroupBy(a => a.Code).FirstOrDefault(g => g.Count() > 1);
        return dup is null ? null : $"Le code « {dup.Key} » est utilisé deux fois.";
    }

    [RelayCommand]
    private void CreerEtiquette()
    {
        if (!PeutModifier() || Db is null) return;
        var code = NouveauCode.Trim().ToUpperInvariant();
        if (code.Length == 0) { Erreur("Indiquez un code (ex. ORDI)."); return; }
        if (_labels.Any(a => a.Code == code)) { Erreur($"Le code « {code} » existe déjà."); return; }
        if (Valider() is { } err) { Erreur(err); return; }
        var a = new Amenagement { Id = Guid.NewGuid().ToString(), Code = code, Nom = NouveauNom.Trim(), Couleur = NouvelleCouleur, Ordre = _labels.Count == 0 ? 0 : _labels.Max(x => x.Ordre) + 1 };
        Db.Amenagements.Add(a);
        Db.SaveChanges();
        Modifie = false;
        NouveauCode = ""; NouveauNom = "";
        Refresh();
        Info($"Étiquette {code} créée.");
    }

    /// <summary>Supprime l'étiquette et la retire des élèves de toutes les sessions. TTEMPS ne se supprime pas.</summary>
    [RelayCommand]
    private void SupprimerEtiquette()
    {
        if (EtiquetteSelectionnee is not { } e || !PeutModifier() || Db is null) return;
        if (e.Amenagement.Code == "TTEMPS") { Erreur("Impossible de supprimer l'étiquette système TTEMPS."); return; }
        if (!Dialogues.Confirmer($"Supprimer l'étiquette {e.Code} ? Elle sera retirée des élèves qui l'ont.")) return;
        var code = e.Amenagement.Code;
        Db.Amenagements.Remove(e.Amenagement);
        var concernes = Db.Eleves.AsEnumerable().Where(x => x.Labels?.Contains(code) == true).ToList();
        foreach (var x in concernes) x.Labels = x.Labels!.Where(l => l != code).ToList();
        Db.SaveChanges();
        Modifie = false;
        Refresh();
        Info($"Étiquette {code} supprimée ({concernes.Count} élève(s) concerné(s)).");
    }

    [RelayCommand]
    private void ToutesMef() { foreach (var m in Mefs) m.Coche = true; }

    [RelayCommand]
    private void AucuneMef() { foreach (var m in Mefs) m.Coche = false; }
}
