using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;

namespace ExamenVH.App.ViewModels;

public partial class LigneEnseignant(Enseignant t, Action change) : ObservableObject
{
    public Enseignant Enseignant { get; } = t;
    public string Civ { get => Enseignant.Civ; set { Enseignant.Civ = value; change(); } }
    public string Nom { get => Enseignant.Nom; set { Enseignant.Nom = (value ?? "").ToUpperInvariant(); change(); OnPropertyChanged(); } }
    public string Prenom { get => Enseignant.Prenom; set { Enseignant.Prenom = value ?? ""; change(); } }
    public string Matiere { get => Enseignant.Matiere; set { Enseignant.Matiere = value ?? ""; change(); } }
    public bool RefusHse { get => Enseignant.NoHSE == true; set { Enseignant.NoHSE = value; change(); } }
    public bool ExcluAutoPlanning { get => Enseignant.ExcluAutoPlanning == true; set { Enseignant.ExcluAutoPlanning = value ? true : (Enseignant.ExcluAutoPlanning is null ? null : false); change(); } }
    public string? Email { get => Enseignant.Email; set { Enseignant.Email = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); } }
    public string? Fonctions { get => Enseignant.Fonctions; set { Enseignant.Fonctions = string.IsNullOrWhiteSpace(value) ? null : value.Trim(); change(); } }

    /// <summary>Heures d'enseignement hebdomadaires (option d'équilibre des surveillances au prorata).</summary>
    public string HeuresEnseignement
    {
        get => Enseignant.HeuresEnseignement is { } h ? h.ToString("0.##", System.Globalization.CultureInfo.CurrentCulture) : "";
        set
        {
            var v = (value ?? "").Trim().Replace(',', '.');
            if (v.Length == 0) Enseignant.HeuresEnseignement = null;
            else if (double.TryParse(v, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var h) && h >= 0 && h <= 60) Enseignant.HeuresEnseignement = h;
            else throw new FormatException("Heures d'enseignement : un nombre entre 0 et 60 (vide = non renseigné).");
            change();
        }
    }

    public string MaxSurveillances
    {
        get => Enseignant.MaxSurveillances?.ToString() ?? "";
        set
        {
            var v = (value ?? "").Trim();
            if (v.Length == 0) Enseignant.MaxSurveillances = null;
            else if (int.TryParse(v, out var n) && n >= 0) Enseignant.MaxSurveillances = n;
            else throw new ArgumentException("Nombre entier positif attendu.");
            change();
        }
    }

    public string Classes { get => string.Join(" ; ", Enseignant.Classes ?? []); set { var l = Importer.SplitList(value); Enseignant.Classes = l.Count == 0 && Enseignant.Classes is null ? null : l; change(); } }

    /// <summary>Plages de disponibilité datées (« Libre par défaut » si vide), au format « 18/05/2026 08:00-18:00 ».</summary>
    public string Disponibilites
    {
        get => Plages.Format(Enseignant.PlagesDisponibilite, null);
        set
        {
            var r = Plages.Parse(value);
            if (r.Errors.Count > 0) throw new ArgumentException(string.Join(" ; ", r.Errors));
            if (r.Weekly.Count > 0) throw new ArgumentException("Disponibilités : indiquez des dates (ex. 18/05/2026 08:00-18:00).");
            Enseignant.PlagesDisponibilite = r.Slots;
            change(); OnPropertyChanged();
        }
    }

    /// <summary>Indisponibilités de surveillance, relues exactement comme dans le site.</summary>
    public string Indisponibilites
    {
        get => Plages.Format(Enseignant.Indisponibilites, Enseignant.IndisponibilitesHebdo);
        set
        {
            var r = Plages.Parse(value);
            if (r.Errors.Count > 0) throw new ArgumentException(string.Join(" ; ", r.Errors));
            Enseignant.Indisponibilites = r.Slots;
            Enseignant.IndisponibilitesHebdo = r.Weekly;
            change(); OnPropertyChanged();
        }
    }
}

public partial class EnseignantsViewModel(MainViewModel main) : ListeViewModel
{
    public override string Titre => "Enseignants";
    public override string Icone => "";
    protected override string? CleVerrou => "teachers";

    public string[] Civilites { get; } = ["M.", "Mme"];
    private readonly List<LigneEnseignant> _toutes = [];
    public ObservableCollection<LigneEnseignant> Lignes { get; } = [];
    [ObservableProperty] private LigneEnseignant? _selection;

    protected override void Charger(ExamenDbContext db)
    {
        _toutes.Clear();
        foreach (var t in db.Enseignants.OrderBy(t => t.Ordre)) _toutes.Add(new LigneEnseignant(t, Change));
    }

    protected override void Filtrer()
    {
        Lignes.Clear();
        var q = Recherche.Trim().ToLowerInvariant();
        foreach (var l in _toutes.Where(l => q.Length == 0 || l.Nom.ToLowerInvariant().Contains(q) || l.Prenom.ToLowerInvariant().Contains(q) || l.Matiere.ToLowerInvariant().Contains(q)))
            Lignes.Add(l);
        Resume = $"{Lignes.Count} enseignant(s) affiché(s) sur {_toutes.Count}";
    }

    protected override string? Valider() =>
        _toutes.Any(l => string.IsNullOrWhiteSpace(l.Nom)) ? "Un enseignant n'a pas de nom : complétez-le ou supprimez la ligne." : null;

    [RelayCommand]
    private void Ajouter()
    {
        if (!PeutModifier() || Db is null) return;
        var t = new Enseignant
        {
            Id = Guid.NewGuid().ToString(), Civ = "M.", Nom = "NOUVEAU", Prenom = "Enseignant", Matiere = "Divers",
            NoHSE = false, Disponibilite = "full", PlagesDisponibilite = [], Ordre = _toutes.Count == 0 ? 0 : _toutes.Max(x => x.Enseignant.Ordre) + 1,
        };
        Db.Enseignants.Add(t);
        var l = new LigneEnseignant(t, Change);
        _toutes.Add(l);
        Change();
        Recherche = "";
        Filtrer();
        Selection = l;
    }

    [RelayCommand]
    private void Supprimer()
    {
        if (Selection is not { } l || !PeutModifier() || Db is null) return;
        if (!Dialogues.Confirmer($"Supprimer l'enseignant {l.Civ} {l.Nom} {l.Prenom} ?")) return;
        Db.Enseignants.Remove(l.Enseignant);
        _toutes.Remove(l);
        Change();
        Filtrer();
    }

    [RelayCommand]
    private void Vider()
    {
        if (!PeutModifier() || Db is null || _toutes.Count == 0) return;
        if (!Dialogues.Confirmer($"Vider toute l'équipe ({_toutes.Count} enseignants) ?\n\nUne sauvegarde est faite avant.")) return;
        AppServices.Sauvegarder("Avant vidage de l'équipe");
        Db.JournalDetaille = false;
        Db.Enseignants.RemoveRange(_toutes.Select(l => l.Enseignant));
        Db.SaveChanges();
        Db.JournalDetaille = true;
        AppServices.Journal.Add("Vidage de l'équipe", "Enseignants", $"{_toutes.Count} enseignant(s) supprimé(s)");
        Modifie = false;
        Refresh();
        Info("Équipe vidée (sauvegarde faite avant).");
    }

    /// <summary>Import rapide (bouton Excel du site) : ajoute les enseignants absents, ignore les doublons.</summary>
    [RelayCommand]
    private void ImportRapide()
    {
        if (!PeutModifier() || Db is null) return;
        var f = Dialogues.Ouvrir("Importer des enseignants (Excel ou CSV)", Tableaux.Filtre, AppServices.Folders.ImportsDir);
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
                    if (mots.Contains("nom") && (h.Contains("prénom") || h.Contains("prenom") || h.Contains("first"))) continue;
                    if (mots.Any(m => h.Contains(m))) return i;
                }
                return -1;
            }
            int cCiv = Col("civ", "genre", "titre", "civilite"), cNom = Col("nom", "name", "last"), cPrenom = Col("prénom", "prenom", "first"), cMat = Col("matiere", "discipline", "subject");
            string V(List<string> r, int c) => c >= 0 && c < r.Count ? r[c].Trim() : "";
            var connus = _toutes.Select(l => $"{l.Nom}|{l.Prenom}".ToUpperInvariant()).ToHashSet();
            int lus = 0, ajoutes = 0;
            var ordre = _toutes.Count == 0 ? 0 : _toutes.Max(x => x.Enseignant.Ordre) + 1;
            foreach (var r in rows.Skip(1))
            {
                var nom = V(r, cNom).ToUpperInvariant();
                if (nom.Length == 0) continue;
                lus++;
                var civ = V(r, cCiv);
                var t = new Enseignant
                {
                    Id = Guid.NewGuid().ToString(), Ordre = ordre, Nom = nom, Prenom = V(r, cPrenom),
                    Civ = civ.StartsWith('F') || civ.ToLowerInvariant().Contains("mme") ? "Mme" : "M.",
                    Matiere = V(r, cMat) is { Length: > 0 } m ? m : "Divers", NoHSE = false, Disponibilite = "full", PlagesDisponibilite = [],
                };
                if (!connus.Add($"{t.Nom}|{t.Prenom}".ToUpperInvariant())) continue;
                Db.Enseignants.Add(t);
                _toutes.Add(new LigneEnseignant(t, Change));
                ordre++; ajoutes++;
            }
            Change();
            Filtrer();
            Info($"{ajoutes} enseignant(s) ajouté(s) — cliquez sur « Enregistrer »." + (ajoutes < lus ? $" {lus - ajoutes} doublon(s) ignoré(s)." : ""));
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void OuvrirImport() => main.Aller<ImportViewModel>();
}
