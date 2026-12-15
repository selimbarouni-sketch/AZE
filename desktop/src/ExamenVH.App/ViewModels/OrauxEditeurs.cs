using System.Collections.ObjectModel;
using System.Globalization;
using System.Text.RegularExpressions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;

namespace ExamenVH.App.ViewModels;

/// <summary>Outils communs des écrans d'oraux : heures, noms d'enseignants, listes de choix.</summary>
public static partial class OutilsOraux
{
    [GeneratedRegex(@"^\s*(\d{1,2})\s*[:h]\s*(\d{2})\s*$")] private static partial Regex HeureRe();

    /// <summary>« 8h05 », « 08:05 » → « 08:05 » ; null si invalide.</summary>
    public static string? Heure(string? s)
    {
        var m = HeureRe().Match(s ?? "");
        if (!m.Success) return null;
        int h = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), mi = int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
        return h is >= 0 and <= 23 && mi is >= 0 and <= 59 ? $"{h:00}:{mi:00}" : null;
    }

    public static int Entier(string? s, int defaut) => int.TryParse((s ?? "").Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : defaut;

    public static string Nom(Enseignant t) => Surveillance.NomEnseignant(t);

    public static readonly Choix ADesigner = new("", "— à désigner —");

    /// <summary>Choix d'un enseignant (TeacherSelect) : « à désigner », la valeur hors liste éventuelle, puis les enseignants.</summary>
    public static List<Choix> ChoixEnseignants(IEnumerable<Enseignant> enseignants, string? valeur, Func<Enseignant, bool>? filtre = null)
    {
        var liste = enseignants.Where(t => filtre is null || filtre(t)).OrderBy(Nom, OrauxExamen.ComparerFr).ToList();
        var r = new List<Choix> { ADesigner };
        if (!string.IsNullOrEmpty(valeur) && !liste.Any(t => Nom(t) == valeur)) r.Add(new Choix(valeur, $"{valeur} (hors liste)"));
        r.AddRange(liste.Select(t => new Choix(Nom(t), $"{Nom(t)} – {t.Matiere}")));
        return r;
    }

    public static string Heures(int minutes) => ExamenVH.Core.Rapports.Pdf.Heures(minutes);
}

/// <summary>Case à cocher d'une liste (salles, jurés possibles, dates d'un jury).</summary>
public sealed partial class CaseChoix(string valeur, string libelle, bool coche, Action<CaseChoix> changer) : ObservableObject
{
    public string Valeur { get; } = valeur;
    public string Libelle { get; } = libelle;
    private bool _coche = coche;

    public bool Coche
    {
        get => _coche;
        set { if (SetProperty(ref _coche, value)) changer(this); }
    }
}

/// <summary>Éditeur de dates (DatesEditor).</summary>
public sealed partial class EditeurDates(Action<List<string>> changer) : ObservableObject
{
    private List<string> _dates = [];
    public ObservableCollection<Choix> Dates { get; } = [];
    [ObservableProperty] private DateTime? _nouvelle;
    [ObservableProperty] private bool _aucune = true;

    public void Charger(IEnumerable<string> dates)
    {
        _dates = dates.ToList();
        Dates.Clear();
        foreach (var d in _dates.Order(StringComparer.Ordinal)) Dates.Add(new Choix(d, Texte.FrDate(d)));
        Aucune = Dates.Count == 0;
    }

    [RelayCommand]
    private void Ajouter()
    {
        if (Nouvelle is { } d)
        {
            var iso = d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            if (!_dates.Contains(iso)) changer(_dates.Append(iso).Order(StringComparer.Ordinal).ToList());
        }
        Nouvelle = null;
    }

    [RelayCommand]
    private void Retirer(Choix? d)
    {
        if (d is not null) changer(_dates.Where(x => x != d.Valeur).ToList());
    }
}

public sealed partial class LignePause : ObservableObject
{
    private readonly Action _changer;
    private string _libelle, _debut, _fin;
    private bool _reprise;

    public LignePause(PauseOral p, Action changer)
    {
        _changer = changer;
        _libelle = p.Label ?? ""; _debut = p.Start; _fin = p.End; _reprise = p.Restart;
    }

    public string Libelle { get => _libelle; set { if (SetProperty(ref _libelle, value ?? "")) _changer(); } }
    public string Debut { get => _debut; set { if (OutilsOraux.Heure(value) is { } h && SetProperty(ref _debut, h)) _changer(); else OnPropertyChanged(); } }
    public string Fin { get => _fin; set { if (OutilsOraux.Heure(value) is { } h && SetProperty(ref _fin, h)) _changer(); else OnPropertyChanged(); } }
    public bool Reprise { get => _reprise; set { if (SetProperty(ref _reprise, value)) _changer(); } }

    public PauseOral Pause(bool avecLibelleVide) => new() { Start = Debut, End = Fin, Label = Libelle.Length > 0 || avecLibelleVide ? Libelle : null, Restart = Reprise };
}

/// <summary>Éditeur de pauses (PausesEditor), avec ou sans « reprise avec accueil ».</summary>
public sealed partial class EditeurPauses(Action<List<PauseOral>> changer, bool avecReprise) : ObservableObject
{
    public bool AvecReprise { get; } = avecReprise;
    public ObservableCollection<LignePause> Pauses { get; } = [];

    public void Charger(IEnumerable<PauseOral> pauses)
    {
        Pauses.Clear();
        foreach (var p in pauses) Pauses.Add(new LignePause(p, Publier));
    }

    private void Publier() => changer(Pauses.Select(p => p.Pause(true)).ToList());

    [RelayCommand]
    private void Ajouter() => changer(Pauses.Select(p => p.Pause(true)).Append(new PauseOral { Start = "10:00", End = "10:15", Label = "Pause" }).ToList());

    [RelayCommand]
    private void Retirer(LignePause? p)
    {
        if (p is not null) changer(Pauses.Where(x => x != p).Select(x => x.Pause(true)).ToList());
    }
}

/// <summary>Choix des salles (RoomsEditor) : salles de l'établissement et salles saisies.</summary>
public sealed partial class EditeurSalles(Action<List<string>> changer) : ObservableObject
{
    private List<string> _choisies = [];
    public ObservableCollection<CaseChoix> Salles { get; } = [];
    [ObservableProperty] private string _autre = "";
    [ObservableProperty] private bool _aucune;

    public void Charger(IEnumerable<string> toutes, IEnumerable<string> choisies)
    {
        _choisies = choisies.ToList();
        Salles.Clear();
        foreach (var n in toutes.Concat(_choisies).Distinct().Order(OrauxExamen.ComparerFrNum))
            Salles.Add(new CaseChoix(n, n, _choisies.Contains(n), c => changer(c.Coche ? [.. _choisies, c.Valeur] : _choisies.Where(x => x != c.Valeur).ToList())));
        Aucune = Salles.Count == 0;
    }

    [RelayCommand]
    private void Ajouter()
    {
        var v = Autre.Trim();
        Autre = "";
        if (v.Length > 0 && !_choisies.Contains(v)) changer([.. _choisies, v]);
    }
}

/// <summary>Enseignants pouvant être jurés (JurorsPool) : aucun coché = tous.</summary>
public sealed partial class EditeurJures(Action<List<string>> changer) : ObservableObject
{
    private List<string> _choisis = [];
    public ObservableCollection<CaseChoix> Enseignants { get; } = [];
    [ObservableProperty] private bool _ouvert;
    [ObservableProperty] private string _resume = "";

    public void Charger(IEnumerable<Enseignant> enseignants, IEnumerable<string> choisis)
    {
        _choisis = choisis.ToList();
        Resume = _choisis.Count > 0 ? $"{_choisis.Count} enseignant(s) retenu(s)" : "Tous les enseignants (hors exclus de la planification automatique)";
        Enseignants.Clear();
        foreach (var t in enseignants.OrderBy(OutilsOraux.Nom, OrauxExamen.ComparerFr))
        {
            var n = OutilsOraux.Nom(t);
            Enseignants.Add(new CaseChoix(n, $"{n}  ({t.Matiere})", _choisis.Contains(n), c => changer(c.Coche ? [.. _choisis, c.Valeur] : _choisis.Where(x => x != c.Valeur).ToList())));
        }
    }

    [RelayCommand]
    private void Basculer() => Ouvert = !Ouvert;
}
