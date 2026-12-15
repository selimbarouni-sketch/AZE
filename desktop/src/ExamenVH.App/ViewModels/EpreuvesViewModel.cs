using System.Collections.ObjectModel;
using System.Text.RegularExpressions;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.App.ViewModels;

public sealed partial class OngletVue(string id, string libelle) : ObservableObject
{
    public string Id { get; } = id;
    public string Libelle { get; } = libelle;
    [ObservableProperty] private int _nombre;
    public string Texte => $"{Libelle} ({Nombre})";
    partial void OnNombreChanged(int value) => OnPropertyChanged(nameof(Texte));
    public override string ToString() => Libelle;
}

public partial class LigneEpreuve(Epreuve e, Action change, Func<Epreuve, int> nbEleves) : ObservableObject
{
    public const string SpeTous = "— (tous)", Spe1 = "Spécialité 1 de l'élève", Spe2 = "Spécialité 2 de l'élève", SansSalle = "— (répartition)";
    public static readonly string[] ChoixSpecialite = [SpeTous, Spe1, Spe2];

    public Epreuve Epreuve { get; } = e;
    private void Modif(params string[] props)
    {
        foreach (var p in props) OnPropertyChanged(p);
        OnPropertyChanged(nameof(NbEleves));
        OnPropertyChanged(nameof(TexteEleves));
        change();
    }

    public string Nom { get => Epreuve.Nom; set { Epreuve.Nom = value ?? ""; Modif(); } }

    public DateTime? DateValeur
    {
        get => DateTime.TryParseExact(Epreuve.Date, "yyyy-MM-dd", null, System.Globalization.DateTimeStyles.None, out var d) ? d : null;
        set { Epreuve.Date = value?.ToString("yyyy-MM-dd") ?? ""; Modif(nameof(Jour)); }
    }
    public string Jour => ExamenVH.Core.Domain.Texte.FrDate(Epreuve.Date);

    private static string Heure_(string? v)
    {
        var t = (v ?? "").Trim().Replace('h', ':').Replace('H', ':');
        if (t.Length == 0) return "";
        var m = Regex.Match(t, @"^(\d{1,2}):?(\d{2})?$");
        if (!m.Success || int.Parse(m.Groups[1].Value) > 23 || (m.Groups[2].Success && int.Parse(m.Groups[2].Value) > 59))
            throw new ArgumentException("Heure au format HH:MM (ex. 08:30).");
        return $"{int.Parse(m.Groups[1].Value):00}:{(m.Groups[2].Success ? m.Groups[2].Value : "00")}";
    }

    /// <summary>L'heure tiers-temps suit l'heure de l'épreuve tant qu'elles sont identiques.</summary>
    public string Heure
    {
        get => Epreuve.Heure;
        set
        {
            var h = Heure_(value);
            if (Epreuve.HeureTT == Epreuve.Heure) Epreuve.HeureTT = h;
            Epreuve.Heure = h;
            Modif(nameof(HeureTT));
        }
    }
    public string HeureTT { get => Epreuve.HeureTT; set { Epreuve.HeureTT = Heure_(value); Modif(); } }

    /// <summary>La durée tiers-temps est recalculée (+ un tiers) à chaque changement de durée.</summary>
    public int DureeStd
    {
        get => (int)Epreuve.DureeStd;
        set
        {
            if (value < 0) throw new ArgumentException("Durée : nombre de minutes positif.");
            Epreuve.DureeStd = value;
            Epreuve.DureeTT = Math.Round(value * 4 / 3.0, MidpointRounding.AwayFromZero);
            Modif(nameof(DureeTT));
        }
    }
    public int DureeTT
    {
        get => (int)Epreuve.DureeTT;
        set { if (value < 0) throw new ArgumentException("Durée : nombre de minutes positif."); Epreuve.DureeTT = value; Modif(); }
    }

    public string Specialite
    {
        get => Epreuve.NumeroSpecialite switch { 1 => Spe1, 2 => Spe2, _ => SpeTous };
        set
        {
            Epreuve.NumeroSpecialite = value == Spe1 ? 1 : value == Spe2 ? 2 : null;
            Modif(nameof(Discipline), nameof(DisciplineModifiable));
        }
    }

    public string ClassesTexte => (Epreuve.Classes ?? []).Count == 0
        ? (OngletsEpreuves.De(Epreuve) == "BLANC" ? "Choisir les classes…" : "Tout le niveau (auto)")
        : string.Join(", ", Epreuve.Classes!);

    public void FixerClasses(List<string> v)
    {
        Epreuve.Classes = v.Count > 0 || OngletsEpreuves.De(Epreuve) == "BLANC" ? v : null;
        Modif(nameof(ClassesTexte));
    }

    public int NbEleves => nbEleves(Epreuve);
    /// <summary>Nombre de candidats ; si les classes choisies n'ont aucun élève dans la session, indique où les importer.</summary>
    public string TexteEleves => NbEleves == 0 && Epreuve.Classes is { Count: > 0 }
        ? "0 élève : ces classes n'ont aucun élève dans la session (Import › Autres classes)"
        : $"{NbEleves} élève(s)";
    public void RafraichirNombre() { OnPropertyChanged(nameof(NbEleves)); OnPropertyChanged(nameof(TexteEleves)); }

    public bool DisciplineModifiable => Epreuve.NumeroSpecialite is not > 0;
    public string Discipline
    {
        get => Epreuve.NumeroSpecialite is > 0 ? "" : Epreuve.Discipline ?? "";
        set { Epreuve.Discipline = value; Modif(); }
    }

    public string SalleImposee
    {
        get => string.IsNullOrEmpty(Epreuve.SalleImposee) ? SansSalle : Epreuve.SalleImposee;
        set { Epreuve.SalleImposee = value == SansSalle || string.IsNullOrEmpty(value) ? null : value; Modif(); }
    }

    public bool SurveillanceAuto { get => Epreuve.ExcluAutoPlanning != true; set { Epreuve.ExcluAutoPlanning = !value; Modif(); } }
}

/// <summary>
/// Épreuves et horaires (ExamsByLevel du site) : un onglet par examen, modèles pré-remplis,
/// examens blancs par classes, duplication, salle imposée, alertes de cohérence.
/// Les surveillances déjà affectées suivent leurs épreuves (clés du planning renumérotées à l'enregistrement).
/// </summary>
public partial class EpreuvesViewModel : ListeViewModel
{
    public override string Titre => "Épreuves et horaires";
    public override string Icone => "\uE787";
    protected override bool UtiliseSession => true;

    public ObservableCollection<OngletVue> Onglets { get; } = new(OngletsEpreuves.Tous.Select(o => new OngletVue(o.Id, o.Libelle)));
    [ObservableProperty] private OngletVue? _onglet;
    public ObservableCollection<LigneEpreuve> Lignes { get; } = [];
    [ObservableProperty] private LigneEpreuve? _selection;
    public ObservableCollection<string> Avertissements { get; } = [];
    public ObservableCollection<string> SallesChoix { get; } = [];
    public string[] ChoixSpecialite => LigneEpreuve.ChoixSpecialite;
    [ObservableProperty] private DateTime? _premierJour;

    private readonly List<Epreuve> _epreuves = [];
    private List<string> _idsInitiaux = [];
    private List<Eleve> _eleves = [];
    private Session? _session;
    private readonly List<(string Action, string Details)> _journal = [];

    public bool EstBac => Onglet?.Id == "BAC";
    public bool AvecModele => Onglet?.Id is "BAC" or "DNB" or "EAF";
    public bool EstBlanc => Onglet?.Id == "BLANC";
    public string TitreListe => $"Épreuves – {Onglet?.Libelle}";
    public string TitreModele => Onglet is { Id: "BAC" or "DNB" or "EAF" } o ? $"Modèle {ModelesEpreuves.Libelles[o.Id]}" : "";
    public string AideModele => Onglet?.Id switch
    {
        "BAC" => "Philosophie le samedi de la semaine, Spécialité 1 et Spécialité 2 : chaque élève compose dans ses spécialités (renseignées à l'import des Terminales).\n"
               + "Durée selon la spécialité de l'élève : 3 h 30 pour SVT, physique-chimie et NSI ; 4 h pour mathématiques, SES, HGGSP, HLP et LLCER (+ un tiers pour les tiers-temps). Pour les autres spécialités, la durée indiquée ci-dessous s'applique.",
        "EAF" => "Français le matin (4 h), Mathématiques l'après-midi (2 h).",
        "DNB" => "Jour 1 : Français partie 1 08h30-10h00 (compréhension, grammaire et dictée), Français partie 2 10h15-11h45, Mathématiques à 14h00. Jour 2 : Histoire-géographie-EMC 08h30-10h30, Sciences 10h45-11h45. Les tiers-temps commencent la partie suivante après la fin de leur épreuve (heure TT modifiable).",
        _ => "",
    };

    partial void OnOngletChanged(OngletVue? value)
    {
        foreach (var p in new[] { nameof(EstBac), nameof(AvecModele), nameof(EstBlanc), nameof(TitreListe), nameof(TitreModele), nameof(AideModele) }) OnPropertyChanged(p);
        Filtrer();
    }

    protected override void Charger(ExamenDbContext db)
    {
        var id = AppServices.Referentiel.SessionActiveId;
        _session = db.Sessions.First(s => s.Id == id);
        _epreuves.Clear();
        _epreuves.AddRange(db.Epreuves.Where(e => e.SessionId == id).OrderBy(e => e.Ordre));
        _idsInitiaux = _epreuves.Select(e => e.Id).ToList();
        _eleves = db.Eleves.AsNoTracking().Where(e => e.SessionId == id).OrderBy(e => e.Ordre).ToList();
        SallesChoix.Clear();
        SallesChoix.Add(LigneEpreuve.SansSalle);
        foreach (var s in db.Salles.AsNoTracking().OrderBy(s => s.Ordre)) SallesChoix.Add(s.Nom);
        _journal.Clear();
        Onglet ??= Onglets[0];
    }

    private int NbEleves(Epreuve e) => _eleves.Count(s => Inscriptions.Passe(s, e));
    private void Modification() { Change(); MajAvertissements(); }

    protected override void Filtrer()
    {
        foreach (var o in Onglets) o.Nombre = _epreuves.Count(e => OngletsEpreuves.De(e) == o.Id);
        Lignes.Clear();
        if (Onglet is null) return;
        foreach (var e in OngletsEpreuves.Trier(_epreuves.Where(e => OngletsEpreuves.De(e) == Onglet.Id)))
            Lignes.Add(new LigneEpreuve(e, Modification, NbEleves));
        MajAvertissements();
        Resume = $"{_epreuves.Count} épreuve(s) dans la session · {_eleves.Count} élève(s)";
    }

    private void MajAvertissements()
    {
        Avertissements.Clear();
        if (Onglet is null) return;
        foreach (var w in OngletsEpreuves.Avertissements(OngletsEpreuves.Trier(_epreuves.Where(e => OngletsEpreuves.De(e) == Onglet.Id)))) Avertissements.Add(w);
    }

    private int Surveillances(IEnumerable<Epreuve> l) =>
        DonneesSession.Surveillances(_session?.Donnees, l.Select(e => _idsInitiaux.IndexOf(e.Id)).Where(i => i >= 0));

    [RelayCommand]
    private void AppliquerModele()
    {
        if (!PeutModifier() || Db is null || Onglet is not { Id: "BAC" or "DNB" or "EAF" } o) return;
        if (PremierJour is not { } jour) { Erreur("Choisissez la date du premier jour d'épreuves."); return; }
        var day = jour.ToString("yyyy-MM-dd");
        var existantes = _epreuves.Where(e => OngletsEpreuves.De(e) == o.Id).ToList();
        var n = Surveillances(existantes);
        if (existantes.Count > 0 && !Dialogues.Confirmer($"Remplacer les {existantes.Count} épreuve(s) « {ModelesEpreuves.Libelles[o.Id]} » par le modèle ?"
                + (n > 0 ? $"\n\n{n} surveillance(s) affectée(s) à ces épreuves seront retirées." : "") + "\nLes autres examens ne sont pas modifiés.")) return;
        foreach (var e in existantes) { _epreuves.Remove(e); Db.Epreuves.Remove(e); }
        foreach (var e in ModelesEpreuves.Modele(o.Id, day)) Ajouter(e);
        _journal.Add(("Modèle d'épreuves appliqué", $"{ModelesEpreuves.Libelles[o.Id]} à partir du {day}"));
        Change();
        Filtrer();
        Info("Modèle appliqué : vérifiez les horaires puis enregistrez.");
    }

    private void Ajouter(Epreuve e, int? position = null)
    {
        e.SessionId = _session!.Id;
        if (position is { } p) _epreuves.Insert(p, e); else _epreuves.Add(e);
        Db!.Epreuves.Add(e);
    }

    [RelayCommand]
    private void AjouterEpreuve()
    {
        if (!PeutModifier() || Db is null || Onglet is null) return;
        var blanc = Onglet.Id == "BLANC";
        var e = new Epreuve
        {
            Id = WebProject.NewExamId(), Nom = blanc ? "Examen blanc" : "Nouvelle épreuve",
            Date = OngletsEpreuves.DateNouvelleEpreuve(Lignes.Select(l => l.Epreuve), _epreuves, _session?.DateDebut, DateTime.Today),
            Heure = "08:00", HeureTT = "08:00", DureeStd = 120, DureeTT = 160, Categorie = Onglet.Id, Classes = blanc ? [] : null,
        };
        Ajouter(e);
        Change();
        Filtrer();
        Selection = Lignes.FirstOrDefault(l => l.Epreuve == e);
    }

    /// <summary>Copie de l'épreuve (mêmes réglages) pour un autre horaire ou d'autres classes.</summary>
    [RelayCommand]
    private void Dupliquer()
    {
        if (Selection is not { } l || !PeutModifier() || Db is null) return;
        var s = l.Epreuve;
        var c = new Epreuve
        {
            Id = WebProject.NewExamId(), Nom = s.Nom, Date = s.Date, Heure = s.Heure, HeureTT = s.HeureTT, DureeStd = s.DureeStd, DureeTT = s.DureeTT,
            Creneaux = new CreneauxEpreuve(), Specialite = s.Specialite, Categorie = s.Categorie, SalleImposee = s.SalleImposee,
            ExcluAutoPlanning = s.ExcluAutoPlanning, Discipline = s.Discipline, NumeroSpecialite = s.NumeroSpecialite,
            Classes = s.Classes is null ? null : [], Extra = s.Extra,
        };
        Ajouter(c, _epreuves.IndexOf(s) + 1);
        _journal.Add(("Épreuve dupliquée", s.Nom));
        Change();
        Filtrer();
        Selection = Lignes.FirstOrDefault(x => x.Epreuve == c);
    }

    [RelayCommand]
    private void Supprimer()
    {
        if (Selection is not { } l || !PeutModifier() || Db is null) return;
        var n = Surveillances([l.Epreuve]);
        if (!Dialogues.Confirmer($"Supprimer l'épreuve « {l.Epreuve.Nom} » ?" + (n > 0 ? $"\n{n} surveillance(s) affectée(s) seront retirées." : ""))) return;
        _epreuves.Remove(l.Epreuve);
        Db.Epreuves.Remove(l.Epreuve);
        Change();
        Filtrer();
    }

    [RelayCommand]
    private void ChoisirClasses(LigneEpreuve? l)
    {
        l ??= Selection;
        if (l is null || !PeutModifier()) return;
        var r = Dialogues.ChoisirClasses($"Classes – {l.Epreuve.Nom}", Inscriptions.ClassesDe(_eleves), l.Epreuve.Classes ?? []);
        if (r is not null) l.FixerClasses(r);
    }

    protected override void AvantEnregistrement()
    {
        if (_session is null) return;
        for (var i = 0; i < _epreuves.Count; i++) _epreuves[i].Ordre = i;
        var ids = _epreuves.Select(e => e.Id).ToList();
        var d = DonneesSession.RenumeroterPlanning(_session.Donnees, _idsInitiaux, ids);
        if (d != _session.Donnees) _session.Donnees = d;
    }

    protected override void ApresEnregistrement()
    {
        _idsInitiaux = _epreuves.Select(e => e.Id).ToList();
        foreach (var (a, d) in _journal) AppServices.Journal.Add(a, _session?.Libelle ?? "", d);
        _journal.Clear();
    }

    protected override string? Valider()
    {
        if (_epreuves.FirstOrDefault(e => string.IsNullOrWhiteSpace(e.Nom)) is not null) return "Une épreuve n'a pas de nom.";
        return null;
    }
}
