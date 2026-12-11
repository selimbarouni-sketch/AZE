using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed record CreneauMoteur(string Horaire, string Candidat, string Classe, bool Libre);
public sealed record CarteJuryMoteur(string Nom, string Salle, string Examinateurs, bool ADesigner, List<CreneauMoteur> Creneaux);

/// <summary>
/// Planification automatique des oraux de l'ancien module (OralEngine.tsx) : règles de calcul des horaires, calcul avec
/// proposition à appliquer, changement de créneau contrôlé, listes de passage Excel et PDF.
/// </summary>
public sealed partial class MoteurOrauxViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Oraux : planification auto";
    public override string Icone => "";

    public static readonly Choix[] Ordres = [new("classe", "Par classe puis alphabétique"), new("alphabetique", "Alphabétique"), new("liste", "Ordre de la liste des élèves")];
    public static readonly Choix[] Remplissages = [new("parallele", "Tous les jurys en parallèle"), new("sequentiel", "Jury par jury")];

    private EtatOraux? _etat;
    private ConfigOrale? _cfg;
    private ResultatOral? _resultat;
    private List<Eleve> _candidats = [];

    public ObservableCollection<StatTuile> Stats { get; } = [];
    public ObservableCollection<string> NonPlaces { get; } = [];
    public ObservableCollection<CarteJuryMoteur> Jurys { get; } = [];
    public ObservableCollection<Choix> ChoixCandidats { get; } = [];
    public ObservableCollection<Choix> ChoixJurys { get; } = [];
    public ObservableCollection<Choix> ChoixCreneaux { get; } = [];

    [ObservableProperty] private bool _configure;
    [ObservableProperty] private bool _nonConfigure;
    [ObservableProperty] private bool _lectureSeule;
    [ObservableProperty] private string _sousTitre = "";
    [ObservableProperty] private string _debutMidi = "12:00";
    [ObservableProperty] private string _finMidi = "13:30";
    [ObservableProperty] private string _pauseTous = "0";
    [ObservableProperty] private string _dureePause = "10";
    [ObservableProperty] private string _ordre = "classe";
    [ObservableProperty] private string _remplissage = "parallele";
    [ObservableProperty] private bool _regenerer = true;
    [ObservableProperty] private bool _eviterSonProf = true;
    [ObservableProperty] private bool _conserverPlaces;
    [ObservableProperty] private bool _aProposition;
    [ObservableProperty] private string _candidat = "";
    [ObservableProperty] private string _jury = "";
    [ObservableProperty] private string _creneau = "";
    [ObservableProperty] private string _messageDeplacement = "";
    [ObservableProperty] private bool _peutDeplacer;
    [ObservableProperty] private string? _dernierDocument;

    public bool Modifiable => !LectureSeule;
    partial void OnLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));

    private List<JuryOral> Juries => _resultat?.Juries ?? _cfg?.Juries ?? [];

    public override void Refresh()
    {
        base.Refresh();
        try
        {
            _etat = AppServices.Oraux.Charger();
        }
        catch (Exception ex)
        {
            Configure = false; NonConfigure = false;
            Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}");
            return;
        }
        _cfg = _etat.Config;
        LectureSeule = _etat.LectureSeule;
        Configure = _cfg is { Juries.Count: > 0, Dates.Count: > 0 };
        NonConfigure = !Configure;
        if (!Configure) return;
        _candidats = OrauxAnciens.Candidats(_etat.Eleves, _cfg!);
        SousTitre = $"{_cfg!.Type} – {_cfg.Dates.Count} date(s) – préparation {_cfg.DurationPrep} min, passage {_cfg.DurationPassage} min, pause {_cfg.BreakTime} min";
        Afficher();
    }

    private ReglesOral Regles() => new()
    {
        DebutMidi = OutilsOraux.Heure(DebutMidi),
        FinMidi = OutilsOraux.Heure(FinMidi),
        PauseTous = Math.Max(0, OutilsOraux.Entier(PauseTous, 0)),
        DureePause = Math.Max(0, OutilsOraux.Entier(DureePause, 0)),
        Ordre = Ordre,
        Remplissage = Remplissage,
        EviterSonProf = EviterSonProf,
        ConserverPlaces = ConserverPlaces,
    };

    private EntreeOral Entree() => new(_etat!.C.Session.Epreuves, _etat.Enseignants, Surveillance.OccupationsExaminateurs(_etat.C));

    private void Afficher()
    {
        if (_etat is null || _cfg is null) return;
        var juries = Juries;
        var parId = _etat.Eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());
        var places = juries.SelectMany(j => j.Slots.Select(s => s.StudentId)).Where(id => !string.IsNullOrEmpty(id)).ToHashSet();
        Stats.Clear();
        Stats.Add(new StatTuile("Candidats concernés", _candidats.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Placés", places.Count.ToString(), "", places.Count >= _candidats.Count ? "bon" : "attention"));
        Stats.Add(new StatTuile("Créneaux libres", juries.Sum(j => j.Slots.Count(s => string.IsNullOrEmpty(s.StudentId))).ToString(), "", ""));
        Stats.Add(new StatTuile("Jurys", juries.Count.ToString(), "", ""));
        NonPlaces.Clear();
        foreach (var (e, motif) in _resultat?.NonPlaces ?? []) NonPlaces.Add($"{e.Nom} {e.Prenom} ({e.Classe}) – {motif}");
        Jurys.Clear();
        foreach (var j in juries)
            Jurys.Add(new CarteJuryMoteur(j.Name, string.IsNullOrEmpty(j.Room) ? "salle ?" : j.Room, j.Teachers.Count > 0 ? string.Join(", ", j.Teachers) : "à désigner", j.Teachers.Count == 0,
                j.Slots.Select(s =>
                {
                    var e = string.IsNullOrEmpty(s.StudentId) ? null : parId.GetValueOrDefault(s.StudentId);
                    return new CreneauMoteur($"{(s.Date.Length >= 5 ? s.Date[5..] : s.Date)} {s.Start}-{s.End}", e is null ? "libre" : $"{e.Nom} {e.Prenom}", e?.Classe ?? "", e is null);
                }).ToList()));

        var c = Candidat; var jr = Jury;
        ChoixCandidats.Clear();
        ChoixCandidats.Add(new Choix("", "Choisir…"));
        foreach (var s in _candidats) ChoixCandidats.Add(new Choix(s.Id, $"{s.Nom} {s.Prenom} ({s.Classe}){(places.Contains(s.Id) ? "" : " – non placé")}"));
        ChoixJurys.Clear();
        ChoixJurys.Add(new Choix("", "Choisir…"));
        foreach (var j in juries) ChoixJurys.Add(new Choix(j.Id, j.Name));
        Candidat = ChoixCandidats.Any(x => x.Valeur == c) ? c : "";
        Jury = ChoixJurys.Any(x => x.Valeur == jr) ? jr : "";
        RemplirCreneaux();
    }

    private void RemplirCreneaux()
    {
        if (_etat is null) return;
        var parId = _etat.Eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());
        var cr = Creneau;
        ChoixCreneaux.Clear();
        ChoixCreneaux.Add(new Choix("", "Choisir…"));
        var j = Juries.FirstOrDefault(x => x.Id == Jury);
        if (j is not null)
            for (var i = 0; i < j.Slots.Count; i++)
            {
                var s = j.Slots[i];
                var o = string.IsNullOrEmpty(s.StudentId) ? null : parId.GetValueOrDefault(s.StudentId);
                ChoixCreneaux.Add(new Choix(i.ToString(), $"{Texte.FrDate(s.Date)} {s.Start} {(o is not null ? $"(échange avec {o.Nom})" : "(libre)")}"));
            }
        Creneau = ChoixCreneaux.Any(x => x.Valeur == cr) ? cr : "";
        MajDeplacer();
    }

    partial void OnJuryChanged(string value) { Creneau = ""; RemplirCreneaux(); }
    partial void OnCandidatChanged(string value) => MajDeplacer();
    partial void OnCreneauChanged(string value) => MajDeplacer();
    private void MajDeplacer() => PeutDeplacer = Modifiable && Candidat.Length > 0 && Jury.Length > 0 && Creneau.Length > 0;

    [RelayCommand]
    private void Calculer()
    {
        if (_etat is null || _cfg is null) return;
        MessageDeplacement = "";
        _resultat = OrauxAnciens.Planifier(_candidats, _cfg, Entree(), Regles(), Regenerer);
        AProposition = true;
        Afficher();
        Info($"Proposition : {_resultat.Places} candidat(s) placé(s). Rien n'est enregistré avant « Appliquer ».");
    }

    [RelayCommand]
    private void Annuler()
    {
        _resultat = null;
        AProposition = false;
        Afficher();
    }

    [RelayCommand]
    private void Appliquer()
    {
        if (_resultat is null) return;
        if (Enregistrer(_resultat.Juries, "Planification automatique des oraux"))
        {
            _resultat = null;
            AProposition = false;
            Afficher();
            Info("Planning des oraux enregistré.");
        }
    }

    private bool Enregistrer(List<JuryOral> next, string libelle)
    {
        if (_etat is null || _cfg is null) return false;
        if (_etat.Figee && !Dialogues.Confirmer("Session publiée : ce changement rendra des convocations obsolètes. Continuer ?")) return false;
        var sortie = OrauxModule.Copie(_cfg);
        sortie.Juries = next.Select(j => j.Copie()).ToList();
        try
        {
            AppServices.Oraux.EnregistrerConfig(sortie, OrauxJson.Planning(sortie.Juries, sortie), libelle,
                $"{sortie.Juries.Sum(j => j.Slots.Count(s => !string.IsNullOrEmpty(s.StudentId)))} candidat(s) planifié(s)");
        }
        catch (Exception ex) { Erreur(ex.Message); return false; }
        _cfg = sortie;
        return true;
    }

    [RelayCommand]
    private void Deplacer()
    {
        if (_etat is null || _cfg is null || !int.TryParse(Creneau, out var idx)) return;
        MessageDeplacement = "";
        var res = OrauxAnciens.Deplacer(Juries, Candidat, Jury, idx, _etat.Eleves, _cfg, Entree(), Regles());
        if (!res.Ok) { MessageDeplacement = res.Motif ?? "Déplacement impossible."; return; }
        if (_resultat is not null)
        {
            _resultat = _resultat with { Juries = res.Juries! };
            Afficher();
        }
        else if (Enregistrer(res.Juries!, "Changement de créneau d'oral"))
        {
            Afficher();
            MessageDeplacement = "Créneau modifié. Pensez à rééditer la convocation du candidat.";
        }
    }

    [RelayCommand]
    private void OuvrirAncienModule() => main.Aller<AncienOrauxViewModel>();

    private void Exporter(string titre, string nom, string filtre, Action<string> produire)
    {
        try
        {
            var f = Documents.Enregistrer(titre, nom, filtre, produire);
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    private Dictionary<string, Eleve> ParId() => _etat!.Eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());

    [RelayCommand]
    private void Excel()
    {
        if (_cfg is null) return;
        Exporter("Listes de passage (Excel)", "Listes_passage_oraux.xlsx", Documents.FiltreExcel, f => DocumentsOraux.ListesPassageExcel(f, _cfg, Juries, ParId()));
    }

    [RelayCommand]
    private void ListesPdf()
    {
        if (_cfg is null) return;
        Exporter("Listes de passage", "Listes_passage_oraux.pdf", Documents.FiltrePdf, f => DocumentsOraux.ListesPassagePdf(f, AppServices.DocumentsSession.Charger().Entete, _cfg, Juries, ParId()));
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
