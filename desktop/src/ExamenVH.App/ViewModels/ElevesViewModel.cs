using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;

namespace ExamenVH.App.ViewModels;

/// <summary>Ligne de la liste des élèves : tiers-temps et PAP restent synchronisés avec les étiquettes.</summary>
public partial class LigneEleve(Eleve e, Action change) : ObservableObject
{
    public Eleve Eleve { get; } = e;
    public string Nom { get => Eleve.Nom; set { Eleve.Nom = (value ?? "").ToUpperInvariant(); change(); OnPropertyChanged(); } }
    public string Prenom { get => Eleve.Prenom; set { Eleve.Prenom = value ?? ""; change(); OnPropertyChanged(); } }
    public string Classe { get => Eleve.Classe; set { Eleve.Classe = (value ?? "").Trim(); change(); OnPropertyChanged(); OnPropertyChanged(nameof(EstTerminale)); } }
    public string Sexe { get => Eleve.Sexe; set { Eleve.Sexe = value ?? ""; change(); OnPropertyChanged(); } }
    public string NeLe
    {
        get => Plages.FrDateShort(Eleve.DateNaissance);
        set
        {
            var v = (value ?? "").Trim();
            Eleve.DateNaissance = v.Length == 0 ? null : Plages.ParseDateFr(v) ?? throw new ArgumentException("Date illisible (JJ/MM/AAAA).");
            change(); OnPropertyChanged();
        }
    }
    public string? Ine { get => Eleve.Ine; set { Eleve.Ine = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); OnPropertyChanged(); } }
    public string? Mef { get => Eleve.Mef; set { Eleve.Mef = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); OnPropertyChanged(); } }
    public string? Anonymat { get => Eleve.Anonymat; set { Eleve.Anonymat = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); OnPropertyChanged(); } }
    public string? ProfRepetiteur { get => Eleve.ProfRepetiteur; set { Eleve.ProfRepetiteur = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); OnPropertyChanged(); } }
    public bool EstTerminale => Niveaux.Rang(Eleve.Classe) == 30;
    /// <summary>Spécialité : Spé 1 et Spé 2 en Terminale, spécialité unique pour les autres classes (comme le site).</summary>
    public string? Specialite { get => Eleve.Specialite; set { Eleve.Specialite = string.IsNullOrWhiteSpace(value) ? null : value; change(); OnPropertyChanged(); } }
    public string? Specialite1 { get => Eleve.Specialite1; set { Eleve.Specialite1 = string.IsNullOrWhiteSpace(value) ? null : value.ToUpperInvariant(); change(); OnPropertyChanged(); } }
    public string? Specialite2 { get => Eleve.Specialite2; set { Eleve.Specialite2 = string.IsNullOrWhiteSpace(value) ? null : value.ToUpperInvariant(); change(); OnPropertyChanged(); } }

    public bool TiersTemps
    {
        get => Eleve.TiersTemps;
        set
        {
            Eleve.TiersTemps = value;
            Eleve.Labels = Basculer(Eleve.Labels, "TTEMPS", value);
            change(); OnPropertyChanged(); OnPropertyChanged(nameof(Amenagements));
        }
    }

    public bool Pap
    {
        get => Eleve.Labels?.Contains("PAP") == true;
        set { Eleve.Labels = Basculer(Eleve.Labels, "PAP", value); change(); OnPropertyChanged(); OnPropertyChanged(nameof(Amenagements)); }
    }

    public string Amenagements => string.Join(" ", Eleve.Labels ?? []);

    public static List<string> Basculer(List<string>? labels, string code, bool actif)
    {
        var l = (labels ?? []).ToList();
        if (actif && !l.Contains(code)) l.Add(code);
        if (!actif) l.Remove(code);
        return l;
    }

    public void Rafraichir() => OnPropertyChanged(string.Empty);
}

public partial class ElevesViewModel(MainViewModel main) : ListeViewModel
{
    public override string Titre => "Élèves";
    public override string Icone => "";
    protected override string? CleVerrou => "students";
    protected override bool UtiliseSession => true;

    private readonly List<LigneEleve> _toutes = [];
    private string _sessionId = "";
    public ObservableCollection<LigneEleve> Lignes { get; } = [];
    public ObservableCollection<string> Classes { get; } = [];
    public ObservableCollection<string> Specialites { get; } = [];
    public static string Toutes => "Toutes";

    [ObservableProperty] private string _filtreClasse = Toutes;
    [ObservableProperty] private string _filtreSpecialite = Toutes;
    [ObservableProperty] private LigneEleve? _selection;

    partial void OnFiltreClasseChanged(string value) => Filtrer();
    partial void OnFiltreSpecialiteChanged(string value) => Filtrer();

    protected override void Charger(ExamenDbContext db)
    {
        _sessionId = AppServices.Referentiel.SessionActiveId;
        _toutes.Clear();
        foreach (var e in db.Eleves.Where(e => e.SessionId == _sessionId).OrderBy(e => e.Ordre))
            _toutes.Add(new LigneEleve(e, Change));
        RemplirFiltres();
    }

    private void RemplirFiltres()
    {
        var c = FiltreClasse; var s = FiltreSpecialite;
        Classes.Clear(); Classes.Add(Toutes);
        foreach (var x in _toutes.Select(l => l.Classe).Distinct().Order(StringComparer.CurrentCulture)) Classes.Add(x);
        Specialites.Clear(); Specialites.Add(Toutes);
        foreach (var x in _toutes.SelectMany(l => new[] { l.Eleve.Specialite, l.Eleve.Specialite1, l.Eleve.Specialite2 }).Where(x => !string.IsNullOrEmpty(x)).Distinct().Order()) Specialites.Add(x!);
        FiltreClasse = Classes.Contains(c) ? c : Toutes;
        FiltreSpecialite = Specialites.Contains(s) ? s : Toutes;
    }

    protected override void Filtrer()
    {
        Lignes.Clear();
        var q = Recherche.Trim().ToLowerInvariant();
        foreach (var l in _toutes.Where(l =>
                     (q.Length == 0 || l.Nom.ToLowerInvariant().Contains(q) || l.Prenom.ToLowerInvariant().Contains(q))
                     && (FiltreClasse == Toutes || l.Classe == FiltreClasse)
                     && (FiltreSpecialite == Toutes || l.Eleve.Specialite == FiltreSpecialite || l.Eleve.Specialite1 == FiltreSpecialite || l.Eleve.Specialite2 == FiltreSpecialite)))
            Lignes.Add(l);
        Resume = $"{Lignes.Count} élève(s) affiché(s) sur {_toutes.Count} · {_toutes.Count(l => l.TiersTemps)} tiers-temps · {_toutes.Count(l => l.Pap)} PAP";
    }

    protected override string? Valider()
    {
        var vide = _toutes.FirstOrDefault(l => string.IsNullOrWhiteSpace(l.Nom));
        return vide is null ? null : "Un élève n'a pas de nom : complétez-le ou supprimez la ligne.";
    }

    protected override void ApresEnregistrement() => RemplirFiltres();

    [RelayCommand]
    private void Ajouter()
    {
        if (!PeutModifier() || Db is null) return;
        var e = new Eleve
        {
            SessionId = _sessionId, Id = Guid.NewGuid().ToString(), Nom = "NOUVEAU", Prenom = "Élève", Classe = "3A", Sexe = "M",
            Ordre = (_toutes.Count == 0 ? 0 : _toutes.Max(x => x.Eleve.Ordre) + 1), Notes = [],
        };
        Db.Eleves.Add(e);
        var l = new LigneEleve(e, Change);
        _toutes.Add(l);
        Change();
        Recherche = ""; FiltreClasse = Toutes; FiltreSpecialite = Toutes;
        Filtrer();
        Selection = l;
    }

    [RelayCommand]
    private void Supprimer()
    {
        if (Selection is not { } l || !PeutModifier() || Db is null) return;
        if (!Dialogues.Confirmer($"Supprimer l'élève {l.Nom} {l.Prenom} ({l.Classe}) ?")) return;
        Db.Eleves.Remove(l.Eleve);
        _toutes.Remove(l);
        Change();
        Filtrer();
    }

    [RelayCommand]
    private void Vider()
    {
        if (!PeutModifier() || Db is null || _toutes.Count == 0) return;
        if (!Dialogues.Confirmer($"Vider toute la liste ({_toutes.Count} élèves de la session) ?\n\nUne sauvegarde est faite avant.")) return;
        AppServices.Sauvegarder("Avant vidage de la liste des élèves");
        Db.JournalDetaille = false;
        Db.Eleves.RemoveRange(_toutes.Select(l => l.Eleve));
        Db.SaveChanges();
        Db.JournalDetaille = true;
        AppServices.Journal.Add("Vidage de la liste des élèves", _sessionId, $"{_toutes.Count} élève(s) supprimé(s)");
        Modifie = false;
        Refresh();
        Info("Liste vidée (sauvegarde faite avant).");
    }

    /// <summary>Import rapide (comme le bouton Excel du site) : ajoute les élèves absents, ignore les doublons.</summary>
    [RelayCommand]
    private void ImportRapide()
    {
        if (!PeutModifier() || Db is null) return;
        var f = Dialogues.Ouvrir("Importer des élèves (Excel ou CSV)", Tableaux.Filtre, AppServices.Folders.ImportsDir);
        if (f is null) return;
        try
        {
            var rows = Tableaux.Lire(f);
            var head = rows[0];
            int Col(params string[] mots)
            {
                for (var i = 0; i < head.Count; i++)
                {
                    var h = head[i].ToLowerInvariant();
                    var prenom = h.Contains("prénom") || h.Contains("prenom") || h.Contains("first");
                    if (mots.Contains("nom") && prenom) continue;
                    if (mots.Any(m => h.Contains(m))) return i;
                }
                return -1;
            }
            int cNom = Col("nom", "name"), cPrenom = Col("prénom", "prenom", "firstname"), cClasse = Col("classe", "division", "groupe"),
                cSexe = Col("sexe", "gender", "civilite"), cMef = Col("mef", "module"), cAno = Col("anonymat", "numéro", "code"),
                cSpec = Col("spécialité", "speciality", "option", "spec"), cRep = Col("répétiteur", "repetiteur", "prof", "secrétaire");
            string V(List<string> r, int c) => c >= 0 && c < r.Count ? r[c].Trim() : "";
            var connus = _toutes.Select(l => $"{l.Nom}|{l.Prenom}|{l.Classe}".ToUpperInvariant()).ToHashSet();
            int lus = 0, ajoutes = 0;
            var ordre = _toutes.Count == 0 ? 0 : _toutes.Max(x => x.Eleve.Ordre) + 1;
            foreach (var r in rows.Skip(1))
            {
                var nom = V(r, cNom).ToUpperInvariant();
                if (nom.Length == 0) continue;
                lus++;
                var e = new Eleve
                {
                    SessionId = _sessionId, Id = Guid.NewGuid().ToString(), Ordre = ordre, Nom = nom, Prenom = V(r, cPrenom),
                    Classe = V(r, cClasse) is { Length: > 0 } c ? c : "Non Classé",
                    Sexe = V(r, cSexe).ToUpperInvariant().StartsWith('F') ? "F" : "M",
                    Mef = V(r, cMef), Anonymat = V(r, cAno), Specialite = V(r, cSpec), ProfRepetiteur = V(r, cRep), Notes = [],
                };
                if (!connus.Add($"{e.Nom}|{e.Prenom}|{e.Classe}".ToUpperInvariant())) continue;
                Db.Eleves.Add(e);
                _toutes.Add(new LigneEleve(e, Change));
                ordre++; ajoutes++;
            }
            Change();
            RemplirFiltres();
            Filtrer();
            Info($"{ajoutes} élève(s) ajouté(s) — cliquez sur « Enregistrer »." + (ajoutes < lus ? $" {lus - ajoutes} doublon(s) ignoré(s). Pour mettre à jour des fiches existantes, utilisez « Import de données »." : ""));
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void OuvrirImport() => main.Aller<ImportViewModel>();

    [RelayCommand]
    private void OuvrirAmenagements() => main.Aller<AmenagementsViewModel>();
}
