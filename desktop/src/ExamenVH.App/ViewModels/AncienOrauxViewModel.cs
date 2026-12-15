using System.Collections.ObjectModel;
using System.Globalization;
using System.Windows;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed partial class LigneDateAncien(AncienOrauxViewModel o, string date) : ObservableObject
{
    public string Date { get; } = date;
    public string Libelle => Texte.FrDate(Date);
    public DateTime? Valeur
    {
        get => DateTime.TryParseExact(Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
        set { if (value is { } d) o.ChangerDate(Date, d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)); }
    }

    [RelayCommand]
    private void Retirer() => o.RetirerDate(Date);
}

public sealed partial class LigneExaminateurAncien(AncienOrauxViewModel o, JuryOral j, int index, string nom)
{
    public string Nom { get; } = nom;

    [RelayCommand]
    private void Retirer() => o.Modifier(_ => j.Teachers.RemoveAt(index));
}

public sealed partial class CarteJuryAncien : ObservableObject
{
    private readonly AncienOrauxViewModel _o;
    public JuryOral J { get; }
    public bool AvecSpecialite { get; }
    public List<string> Specialites { get; }
    public string TitreExaminateurs { get; }
    public List<Choix> Profs { get; }
    public List<LigneExaminateurAncien> Examinateurs { get; }
    public bool AucunExaminateur => J.Teachers.Count == 0;
    [ObservableProperty] private string _saisie = "";

    public CarteJuryAncien(AncienOrauxViewModel o, JuryOral j, ConfigOrale cfg, List<string> specialites, List<Choix> profs)
    {
        _o = o; J = j;
        AvecSpecialite = cfg.Type == "Grand Oral";
        Specialites = new[] { "" }.Concat(specialites).ToList();
        TitreExaminateurs = $"Examinateurs ({OrauxModule.LibelleExaminateurs(cfg)})";
        Profs = profs;
        Examinateurs = j.Teachers.Select((t, i) => new LigneExaminateurAncien(o, j, i, t)).ToList();
    }

    public string Nom { get => J.Name; set { if ((value ?? "") != J.Name) _o.Modifier(_ => J.Name = value ?? ""); } }
    public string Salle { get => J.Room; set { if ((value ?? "") != J.Room) _o.Modifier(_ => J.Room = value ?? ""); } }
    public string Specialite { get => J.Specialty ?? ""; set { if ((value ?? "") != (J.Specialty ?? "")) _o.Modifier(_ => J.Specialty = value ?? ""); } }

    /// <summary>Choix dans la liste des enseignants (« Profs DB ») : ajouté aussitôt, la liste revient à vide.</summary>
    public string Prof
    {
        get => "";
        set
        {
            if (string.IsNullOrEmpty(value)) return;
            _o.AjouterExaminateur(J, value);
            OnPropertyChanged();
        }
    }

    [RelayCommand]
    private void Ajouter()
    {
        var v = Saisie.Trim();
        if (v.Length == 0) return;
        if (_o.AjouterExaminateur(J, v)) Saisie = "";
    }

    [RelayCommand]
    private void Supprimer() => _o.SupprimerJury(J);
}

public sealed partial class LigneCreneauAncien(AncienOrauxViewModel o, JuryOral j, int index, int total, CreneauJury s, string classe, List<Choix> choix)
{
    public int Ordre => index + 1;
    public bool PeutMonter => index > 0;
    public bool PeutDescendre => index < total - 1;
    public string? Pause { get; } = s.Start == "10:20" ? "— Pause : 09:55 à 10:20 —" : s.Start == "13:30" ? "— Pause Déjeuner : 12:05 à 13:30 —" : null;
    public List<Choix> Choix { get; } = choix;
    public string Classe { get; } = classe;
    public string Accueil { get; } = OrauxExamen.Fmt(Inscriptions.MinutesSur(s.Start) - 35);
    public string Preparation { get; } = $"{OrauxExamen.Fmt(Inscriptions.MinutesSur(s.Start) - 30)} à {s.Start}";
    public string Fin { get; } = $"Fin : {s.End}";
    public string NomAutomation => $"Candidat du créneau {index + 1}";

    public string Eleve { get => s.StudentId ?? ""; set { if ((value ?? "") != (s.StudentId ?? "")) o.Modifier(c => OrauxModule.Affecter(c, j, index, value), index: true); } }
    public string Debut
    {
        get => s.Start;
        set { if (OutilsOraux.Heure(value) is { } h && h != s.Start) o.Modifier(_ => s.Start = h, index: true); }
    }

    [RelayCommand]
    private void Monter() => o.Modifier(c => OrauxModule.Echanger(c, j.Id, index, index - 1), index: true);

    [RelayCommand]
    private void Descendre() => o.Modifier(c => OrauxModule.Echanger(c, j.Id, index, index + 1), index: true);

    [RelayCommand]
    private void Supprimer() => o.Modifier(_ => j.Slots.RemoveAt(index), index: true);
}

public sealed partial class PlanningJuryAncien(AncienOrauxViewModel o, JuryOral j, List<LigneCreneauAncien> lignes)
{
    public string Nom { get; } = j.Name;
    public string Salle { get; } = string.IsNullOrEmpty(j.Room) ? "???" : j.Room;
    public string Jury { get; } = j.Teachers.Count > 0 ? string.Join(" / ", j.Teachers) : "???";
    public List<LigneCreneauAncien> Lignes { get; } = lignes;

    [RelayCommand]
    private void AjouterCreneau() => o.Modifier(c => OrauxModule.AjouterCreneau(c, j));
}

/// <summary>Ligne de la vue globale : en-tête de date, pause ou passage.</summary>
public sealed record LigneGlobaleAncien(string Genre, string Texte, string Heure = "", string Jury = "", string Candidat = "", string Classe = "");

/// <summary>
/// Ancien module d'oraux (OralExams.tsx) : type d'épreuve, dates et horaires, modèles « Oral de français » et
/// « Grand oral », jurys et examinateurs, planning par jury ou global modifiable à la main, convocations et planning global.
/// </summary>
public sealed partial class AncienOrauxViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Ancien module d'oraux";
    public override string Icone => "";

    public static readonly Choix[] Types = [new("DNB", "Oral DNB"), new("Français", "Oral de Français (EAF)"), new("Grand Oral", "Grand Oral du Bac")];

    private EtatOraux? _etat;
    private ConfigOrale? _brut;
    public ConfigOrale Cfg { get; private set; } = new();

    public ObservableCollection<LigneDateAncien> Dates { get; } = [];
    public ObservableCollection<CarteJuryAncien> Jurys { get; } = [];
    public ObservableCollection<PlanningJuryAncien> Plannings { get; } = [];
    public ObservableCollection<LigneGlobaleAncien> Globale { get; } = [];

    [ObservableProperty] private bool _charge;
    [ObservableProperty] private int _onglet;
    [ObservableProperty] private bool _vueGlobale;
    [ObservableProperty] private string _type = "DNB";
    [ObservableProperty] private DateTime? _nouvelleDate;
    [ObservableProperty] private string _debut = "";
    [ObservableProperty] private string _fin = "";
    [ObservableProperty] private string _preparation = "";
    [ObservableProperty] private string _passage = "";
    [ObservableProperty] private string _nombreJurys = "";
    [ObservableProperty] private bool _aJurys;
    [ObservableProperty] private bool _aCreneaux;
    [ObservableProperty] private bool _aIndex;
    [ObservableProperty] private string? _dernierDocument;
    private bool _chargement;

    public bool VueParJury { get => !VueGlobale; set => VueGlobale = !value; }
    partial void OnVueGlobaleChanged(bool value) => OnPropertyChanged(nameof(VueParJury));

    public override void Refresh()
    {
        base.Refresh();
        Recharger();
    }

    private void Recharger()
    {
        try
        {
            _etat = AppServices.Oraux.Charger();
        }
        catch (Exception ex)
        {
            Charge = false;
            Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}");
            return;
        }
        _brut = _etat.Config;
        Cfg = OrauxModule.Effective(_brut);
        Charge = true;
        Afficher();
    }

    private void Afficher()
    {
        if (_etat is null) return;
        _chargement = true;
        Type = Cfg.Type;
        Debut = Cfg.StartTime; Fin = Cfg.EndTime; Preparation = Cfg.DurationPrep.ToString(); Passage = Cfg.DurationPassage.ToString();
        _chargement = false;
        Dates.Clear();
        foreach (var d in Cfg.Dates) Dates.Add(new LigneDateAncien(this, d));
        NombreJurys = $"{Cfg.Juries.Count} jury(s) configuré(s)";
        AJurys = Cfg.Juries.Count > 0;
        AIndex = _etat.OralPlanning is not null;

        var specialites = _etat.SpecialitesTle.Values.SelectMany(v => v).Distinct().ToList();
        var lettresDabord = Cfg.Type == "Français";
        var profs = new List<Choix> { new("", "Profs DB") };
        var ordre = lettresDabord ? _etat.Enseignants.OrderBy(t => OrauxModule.EstProfLettres(t) ? 0 : 1).ToList() : _etat.Enseignants;
        profs.AddRange(ordre.Select(t => new Choix($"{t.Nom} {t.Prenom}", $"{(t.Matiere ?? "")[..Math.Min(10, (t.Matiere ?? "").Length)]} - {t.Nom}")));
        Jurys.Clear();
        foreach (var j in Cfg.Juries) Jurys.Add(new CarteJuryAncien(this, j, Cfg, specialites, profs));

        AfficherPlanning();
    }

    private void AfficherPlanning()
    {
        if (_etat is null) return;
        var parId = _etat.Eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());
        var proposables = OrauxModule.Proposables(_etat.Eleves, Cfg);
        var affectes = Cfg.Juries.SelectMany(j => j.Slots).Where(s => !string.IsNullOrEmpty(s.StudentId)).GroupBy(s => s.StudentId!).ToDictionary(g => g.Key, g => g.Count());
        ACreneaux = Cfg.Juries.Any(j => j.Slots.Count > 0);

        Plannings.Clear();
        foreach (var j in Cfg.Juries.Where(j => j.Slots.Count > 0))
        {
            var lignes = new List<LigneCreneauAncien>();
            for (var i = 0; i < j.Slots.Count; i++)
            {
                var s = j.Slots[i];
                var choix = new List<Choix> { new("", "(Libre)") };
                choix.AddRange(proposables.Select(e =>
                {
                    var ailleurs = affectes.GetValueOrDefault(e.Id) - (s.StudentId == e.Id ? 1 : 0) > 0;
                    return new Choix(e.Id, $"{e.Nom.ToUpperInvariant()} {e.Prenom} ({e.Classe}) {(ailleurs ? "— Déjà affecté" : "")}".TrimEnd());
                }));
                var cl = s.StudentId is { } id && parId.TryGetValue(id, out var el) ? el.Classe : "";
                lignes.Add(new LigneCreneauAncien(this, j, i, j.Slots.Count, s, cl, choix));
            }
            Plannings.Add(new PlanningJuryAncien(this, j, lignes));
        }

        Globale.Clear();
        var fr = CultureInfo.GetCultureInfo("fr-FR");
        foreach (var date in Cfg.Dates)
        {
            var titre = DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt) ? dt.ToString("dddd d MMMM", fr) : date;
            Globale.Add(new LigneGlobaleAncien("date", titre.ToUpper(fr)));
            foreach (var time in Cfg.Juries.SelectMany(j => j.Slots.Where(s => s.Date == date).Select(s => s.Start)).Distinct().Order(StringComparer.Ordinal))
            {
                if (time == "10:20") Globale.Add(new LigneGlobaleAncien("pause", "— Pause : 09:55 à 10:20 —"));
                if (time == "13:30") Globale.Add(new LigneGlobaleAncien("pause", "— Pause Déjeuner : 12:05 à 13:30 —"));
                foreach (var j in Cfg.Juries)
                {
                    var slot = j.Slots.FirstOrDefault(s => s.Date == date && s.Start == time);
                    if (slot is null) continue;
                    var e = slot.StudentId is { } id ? parId.GetValueOrDefault(id) : null;
                    Globale.Add(new LigneGlobaleAncien("passage", "", time, $"{j.Name} ({j.Room})", e is not null ? $"{e.Nom.ToUpperInvariant()} {e.Prenom}" : "Libre", e?.Classe ?? "---"));
                }
            }
        }
    }

    private void PlusTard(Action a)
    {
        if (Application.Current?.Dispatcher is { } d) d.BeginInvoke(a);
        else a();
    }

    /// <summary>
    /// Modifie la configuration et l'enregistre comme le site (updateOralConfig) : les dates d'origine (dont la date masquée)
    /// sont conservées sauf si l'opération touche aux dates ; <paramref name="index"/> reconstruit l'index des passages (syncOralPlanning).
    /// </summary>
    public bool Modifier(Action<ConfigOrale> f, bool index = false, bool dates = false, string? action = null, string details = "")
    {
        if (_etat is null) return false;
        f(Cfg);
        var sortie = OrauxModule.Copie(Cfg);
        if (!dates && _brut is not null) sortie.Dates = [.. _brut.Dates];
        try
        {
            AppServices.Oraux.EnregistrerConfig(sortie, index ? OrauxModule.Index(Cfg) : null, action, details);
        }
        catch (Exception ex)
        {
            Erreur(ex.Message);
            PlusTard(Recharger);
            return false;
        }
        _brut = sortie;
        if (index) AIndex = true;
        PlusTard(Afficher);
        return true;
    }

    partial void OnTypeChanged(string value) { if (!_chargement && !string.IsNullOrEmpty(value) && value != Cfg.Type) Modifier(c => c.Type = value); }
    partial void OnDebutChanged(string value) { if (!_chargement && OutilsOraux.Heure(value) is { } h && h != Cfg.StartTime) Modifier(c => c.StartTime = h); }
    partial void OnFinChanged(string value) { if (!_chargement && OutilsOraux.Heure(value) is { } h && h != Cfg.EndTime) Modifier(c => c.EndTime = h); }
    partial void OnPreparationChanged(string value) { if (!_chargement && int.TryParse(value?.Trim(), out var n) && n != Cfg.DurationPrep) Modifier(c => c.DurationPrep = n); }
    partial void OnPassageChanged(string value) { if (!_chargement && int.TryParse(value?.Trim(), out var n) && n != Cfg.DurationPassage) Modifier(c => c.DurationPassage = n); }

    [RelayCommand]
    private void AjouterDate()
    {
        if (NouvelleDate is not { } d) return;
        var iso = d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (!Cfg.Dates.Contains(iso)) Modifier(c => OrauxModule.AjouterDate(c, iso), dates: true);
        NouvelleDate = null;
    }

    public void ChangerDate(string ancienne, string nouvelle)
    {
        if (string.IsNullOrEmpty(nouvelle) || Cfg.Dates.Contains(nouvelle)) { PlusTard(Afficher); return; }
        Modifier(c => OrauxModule.ChangerDate(c, ancienne, nouvelle), index: true, dates: true);
    }

    public void RetirerDate(string date) => Modifier(c => c.Dates = c.Dates.Where(x => x != date).ToList(), dates: true);

    [RelayCommand]
    private void ModeleEaf()
    {
        if (_etat is null) return;
        var copie = OrauxModule.Copie(Cfg);
        if (OrauxModule.ModeleEaf(copie, _etat.Eleves, _etat.Enseignants, DateTime.UtcNow) is { } refus) { Dialogues.Information(refus); return; }
        if (!Modifier(c => { c.Type = copie.Type; c.Dates = copie.Dates; c.DurationPrep = copie.DurationPrep; c.DurationPassage = copie.DurationPassage; c.StartTime = copie.StartTime; c.EndTime = copie.EndTime; c.Juries = copie.Juries; }, dates: true)) return;
        Onglet = 1;
        Dialogues.Information("Template EAF appliqué. Utilisez Planifier > Oraux : planification auto pour répartir les élèves.");
    }

    [RelayCommand]
    private void ModeleGrandOral()
    {
        if (_etat is null) return;
        var copie = OrauxModule.Copie(Cfg);
        if (OrauxModule.ModeleGrandOral(copie, _etat.Eleves, DateTime.UtcNow) is { } refus) { Dialogues.Information(refus); return; }
        if (!Modifier(c => { c.Type = copie.Type; c.Dates = copie.Dates; c.StartTime = copie.StartTime; c.EndTime = copie.EndTime; c.DurationPrep = copie.DurationPrep; c.DurationPassage = copie.DurationPassage; c.BreakTime = copie.BreakTime; c.Juries = copie.Juries; }, dates: true)) return;
        Onglet = 1;
        Dialogues.Information("Template Grand Oral appliqué avec début à 08:00. Configurez vos jurys puis générez le planning.");
    }

    [RelayCommand]
    private void GererJurys() => Onglet = 1;

    [RelayCommand]
    private void Vider()
    {
        if (_etat is null || !Dialogues.Confirmer("Voulez-vous vraiment vider tout le planning (jurys et créneaux) ?")) return;
        try
        {
            var sortie = OrauxModule.Copie(Cfg);
            if (_brut is not null) sortie.Dates = [.. _brut.Dates];
            AppServices.Oraux.ViderAncien(sortie);
            _brut = sortie;
            Cfg.Juries = [];
            AIndex = true;
        }
        catch (Exception ex) { Erreur(ex.Message); }
        PlusTard(Afficher);
    }

    [RelayCommand]
    private void AjouterJury() => Modifier(c => c.Juries.Add(OrauxModule.NouveauJury(c)));

    public void SupprimerJury(JuryOral j) => Modifier(c => c.Juries.Remove(j));

    public bool AjouterExaminateur(JuryOral j, string nom)
    {
        if (nom.Trim().Length == 0 || j.Teachers.Count >= OrauxModule.MaxExaminateurs(Cfg)) return false;
        return Modifier(c => OrauxModule.AjouterExaminateur(c, j, nom));
    }

    [RelayCommand]
    private void OuvrirMoteur() => main.Aller<MoteurOrauxViewModel>();

    private void Produire(string titre, string nom, Func<ContexteDocuments, string, bool> produire, string siVide)
    {
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var vide = false;
            var f = Documents.Enregistrer(titre, DocumentsOfficiels.NomFichier(nom), Documents.FiltrePdf, chemin => vide = !produire(ctx, chemin));
            if (f is null) return;
            if (vide) { Erreur(siVide); return; }
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void PlanningGlobal() => Produire("Planning global des oraux", $"Planning_Global_{Cfg.Type}.pdf",
        (d, f) => DocumentsOraux.PlanningGlobalAncien(d, Cfg, f), "Aucun jury n'est défini.");

    [RelayCommand]
    private void ConvocationsProfs() => Produire("Convocations des examinateurs", $"Convocations_Profs_{Cfg.Type}.pdf",
        (d, f) => DocumentsOraux.ConvocationsProfsAncien(d, Cfg, f), "Aucun examinateur n'est affecté aux jurys.");

    [RelayCommand]
    private void ConvocationsEleves()
    {
        var planning = AppServices.Oraux.Charger().OralPlanning;
        Produire("Convocations des élèves aux oraux", $"Convocations_Eleves_{Cfg.Type}.pdf",
            (d, f) => DocumentsOraux.ConvocationsElevesAncien(d, Cfg, planning, f), "Aucun planning généré.");
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
