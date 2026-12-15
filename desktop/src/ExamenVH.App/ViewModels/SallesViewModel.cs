using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;

namespace ExamenVH.App.ViewModels;

public partial class LigneSalle(Salle s, Action change) : ObservableObject
{
    public Salle Salle { get; } = s;
    public string Nom { get => Salle.Nom; set { Salle.Nom = (value ?? "").Trim(); change(); } }
    public int Capacite { get => Salle.Capacite; set { if (value <= 0) throw new ArgumentException("Capacité : nombre entier supérieur à 0."); Salle.Capacite = value; change(); } }
    public bool TiersTemps { get => Salle.IsTT; set { Salle.IsTT = value; change(); } }
    public bool Amenagee { get => Salle.IsAmen; set { Salle.IsAmen = value; change(); } }
    public bool Speciale { get => Salle.IsSpecial == true; set { Salle.IsSpecial = value; change(); } }
    public bool Accessible { get => Salle.Accessible == true; set { Salle.Accessible = value; change(); } }
    public string NbSurv
    {
        get => Salle.NbSurv?.ToString() ?? "";
        set
        {
            var v = (value ?? "").Trim();
            if (v.Length == 0) Salle.NbSurv = null;
            else if (int.TryParse(v, out var n) && n >= 1) Salle.NbSurv = n;
            else throw new ArgumentException("Surveillants : au moins 1.");
            change();
        }
    }
    public string Colonnes
    {
        get => Salle.LayoutCols?.ToString() ?? "";
        set
        {
            var v = (value ?? "").Trim();
            if (v.Length == 0) Salle.LayoutCols = null;
            else if (int.TryParse(v, out var n) && n >= 1) Salle.LayoutCols = n;
            else throw new ArgumentException("Nombre de colonnes : entier supérieur à 0.");
            change();
        }
    }
    /// <summary>Niveaux réservés (3e, 1re, Tle), séparés par « ; ». Vide = tous niveaux.</summary>
    public string Niveaux
    {
        get => string.Join(" ; ", Salle.Niveaux ?? []);
        set
        {
            var l = ExamenVH.Core.Import.Importer.SplitList(value);
            var bad = l.FirstOrDefault(x => !ExamenVH.Core.Domain.Niveaux.Tous.Contains(x));
            if (bad is not null) throw new ArgumentException($"Niveau inconnu « {bad} » : 3e, 1re ou Tle.");
            Salle.Niveaux = l.Count == 0 ? null : l;
            change();
        }
    }
    public string? Contraintes { get => Salle.Contraintes; set { Salle.Contraintes = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); } }
}

public partial class SallesViewModel : ListeViewModel
{
    public override string Titre => "Salles";
    public override string Icone => "";
    protected override string? CleVerrou => "rooms";

    public static readonly (string Id, string Libelle)[] FiltresDef = [("all", "Toutes"), ("std", "Standard"), ("tt", "Tiers-Temps"), ("amen", "Aménagements")];
    public string[] Filtres { get; } = FiltresDef.Select(f => f.Libelle).ToArray();
    public string[] Types { get; } = ["Standard", "Aménagée", "Spéciale (hors surveillance)"];

    private readonly List<LigneSalle> _toutes = [];
    public ObservableCollection<LigneSalle> Lignes { get; } = [];
    [ObservableProperty] private LigneSalle? _selection;
    [ObservableProperty] private string _filtre = "Toutes";

    // Formulaire de création (les salles ne s'importent pas : elles se créent à la main)
    [ObservableProperty] private string _formNom = "";
    [ObservableProperty] private string _formCapacite = "24";
    [ObservableProperty] private string _formType = "Standard";
    [ObservableProperty] private string _formNbSurv = "2";
    [ObservableProperty] private bool _form3e;
    [ObservableProperty] private bool _form1re;
    [ObservableProperty] private bool _formTle;
    [ObservableProperty] private bool _formAccessible;
    [ObservableProperty] private string _formContraintes = "";
    [ObservableProperty] private string _formSerieDe = "";
    [ObservableProperty] private string _formSerieA = "";

    partial void OnFiltreChanged(string value) => Filtrer();

    protected override void Charger(ExamenDbContext db)
    {
        _toutes.Clear();
        foreach (var s in db.Salles.OrderBy(s => s.Ordre)) _toutes.Add(new LigneSalle(s, Change));
        // Nombre de surveillants par défaut : règle de l'établissement (au moins 2)
        var cfg = System.Text.Json.Nodes.JsonNode.Parse(db.Etablissements.Select(e => e.AutresParametres).FirstOrDefault() is { Length: > 0 } a ? a : "{}");
        var nb = cfg?["nbSurv"] is { } n && int.TryParse(n.ToJsonString(), out var x) ? x : 2;
        FormNbSurv = Math.Max(2, nb).ToString();
    }

    protected override void Filtrer()
    {
        var id = FiltresDef.FirstOrDefault(f => f.Libelle == Filtre).Id ?? "all";
        Lignes.Clear();
        var q = Recherche.Trim().ToLowerInvariant();
        foreach (var l in _toutes.Where(l => id switch
                 {
                     "std" => !l.Salle.IsTT && !l.Salle.IsAmen,
                     "tt" => l.Salle.IsTT,
                     "amen" => l.Salle.IsAmen,
                     _ => true,
                 } && (q.Length == 0 || l.Nom.ToLowerInvariant().Contains(q))))
            Lignes.Add(l);
        Resume = $"{Lignes.Count} salle(s) affichée(s) sur {_toutes.Count} · capacité totale {_toutes.Where(l => l.Salle.IsSpecial != true).Sum(l => l.Capacite)} places";
    }

    protected override string? Valider()
    {
        if (_toutes.Any(l => string.IsNullOrWhiteSpace(l.Nom))) return "Une salle n'a pas de nom.";
        var dup = _toutes.GroupBy(l => l.Nom.Trim().ToUpperInvariant()).FirstOrDefault(g => g.Count() > 1);
        return dup is null ? null : $"Deux salles portent le nom « {dup.First().Nom} ».";
    }

    /// <summary>Création d'une salle ou d'une série (ex. 101 à 110), avec les contrôles du site.</summary>
    [RelayCommand]
    private void Creer()
    {
        if (!PeutModifier() || Db is null) return;
        if (!int.TryParse(FormCapacite, out var cap) || cap <= 0) { Erreur("Capacité : nombre entier supérieur à 0."); return; }
        if (!int.TryParse(FormNbSurv, out var surv) || surv < 1) { Erreur("Surveillants : au moins 1."); return; }
        List<string> noms;
        var prefixe = FormNom.Trim();
        if (FormSerieDe.Length > 0 || FormSerieA.Length > 0)
        {
            if (!int.TryParse(FormSerieDe, out var a) || !int.TryParse(FormSerieA, out var b) || b < a || b - a > 60)
            { Erreur("Série : indiquez deux numéros (ex. 101 à 110, 60 salles au maximum)."); return; }
            var largeur = FormSerieDe.Trim().Length;
            noms = Enumerable.Range(a, b - a + 1).Select(i => $"{prefixe}{(prefixe.Length > 0 ? " " : "")}{i.ToString().PadLeft(largeur, '0')}").ToList();
        }
        else
        {
            if (prefixe.Length == 0) { Erreur("Indiquez le nom ou le numéro de la salle."); return; }
            noms = [prefixe];
        }
        var pris = _toutes.Select(l => l.Nom.Trim().ToUpperInvariant()).ToHashSet();
        var dup = noms.Where(n => pris.Contains(n.ToUpperInvariant())).ToList();
        if (dup.Count > 0) { Erreur($"Salle(s) déjà existante(s) : {string.Join(", ", dup)}."); return; }
        var niveaux = new List<string>();
        if (Form3e) niveaux.Add(Niveaux.Troisieme);
        if (Form1re) niveaux.Add(Niveaux.Premiere);
        if (FormTle) niveaux.Add(Niveaux.Terminale);
        var ordre = _toutes.Count == 0 ? 0 : _toutes.Max(l => l.Salle.Ordre) + 1;
        foreach (var nom in noms)
        {
            var s = new Salle
            {
                Id = Guid.NewGuid().ToString(), Ordre = ordre++, Nom = nom, Capacite = cap, NbSurv = surv,
                IsTT = false, IsAmen = FormType == Types[1], IsSpecial = FormType == Types[2],
                Niveaux = niveaux.Count > 0 ? niveaux : null, Accessible = FormAccessible,
                Contraintes = FormContraintes.Trim() is { Length: > 0 } c ? c : null,
            };
            Db.Salles.Add(s);
            _toutes.Add(new LigneSalle(s, Change));
        }
        Db.SaveChanges();
        Modifie = false;
        FormNom = ""; FormSerieDe = ""; FormSerieA = ""; FormContraintes = ""; FormAccessible = false;
        Filtrer();
        Info($"{noms.Count} salle(s) créée(s) : {string.Join(", ", noms)}.");
    }

    [RelayCommand]
    private void Supprimer()
    {
        if (Selection is not { } l || !PeutModifier() || Db is null) return;
        if (!Dialogues.Confirmer($"Supprimer la salle {l.Nom} ?")) return;
        Db.Salles.Remove(l.Salle);
        _toutes.Remove(l);
        Change();
        Filtrer();
    }

    [RelayCommand]
    private void Vider()
    {
        if (!PeutModifier() || Db is null || _toutes.Count == 0) return;
        if (!Dialogues.Confirmer($"Vider toutes les salles ({_toutes.Count}) ?\n\nUne sauvegarde est faite avant.")) return;
        AppServices.Sauvegarder("Avant vidage des salles");
        Db.JournalDetaille = false;
        Db.Salles.RemoveRange(_toutes.Select(l => l.Salle));
        Db.SaveChanges();
        Db.JournalDetaille = true;
        AppServices.Journal.Add("Vidage des salles", "Salles", $"{_toutes.Count} salle(s) supprimée(s)");
        Modifie = false;
        Refresh();
        Info("Salles supprimées (sauvegarde faite avant).");
    }
}
