using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed class EleveVue(Eleve e)
{
    public Eleve Eleve { get; } = e;
    public string Id => Eleve.Id;
    public string Nom => Eleve.Nom;
    public string Prenom => Eleve.Prenom;
    public string Classe => Eleve.Classe;
    public bool TiersTemps => Inscriptions.EstTT(Eleve);
    public bool Pap => Inscriptions.EstPap(Eleve);
    public string Specialites => Niveaux.De(Eleve.Classe) == Niveaux.Terminale && !string.IsNullOrEmpty(Eleve.Specialite1)
        ? Eleve.Specialite1 + (string.IsNullOrEmpty(Eleve.Specialite2) ? "" : "/" + Eleve.Specialite2) : "";
    public string Marques => string.Join(" ", new[] { TiersTemps ? "TT" : "", Pap ? "PAP" : "", Specialites }.Where(x => x.Length > 0));
    public override string ToString() => $"{Nom} {Prenom} ({Classe})";
}

public sealed class SalleVue(string nom, int capacite, bool tt, bool amen, List<EleveVue> eleves, int total)
{
    public string Nom { get; } = nom;
    public bool TiersTemps { get; } = tt;
    public bool Amenagee { get; } = amen;
    public List<EleveVue> Eleves { get; } = eleves;
    public bool Surcapacite { get; } = total > capacite;
    public string Occupation { get; } = $"{eleves.Count} / {capacite}";
    public string Libelle => $"{Nom}{(TiersTemps ? " · TT" : "")}{(Amenagee ? " · AMEN" : "")}";
    public bool Vide => Eleves.Count == 0;
}

public sealed class NiveauVue(string? id, string libelle)
{
    public string? Id { get; } = id;
    public string Libelle { get; } = libelle;
    public override string ToString() => Libelle;
}

public sealed class StatVue(Repartition.StatNiveau s)
{
    public string Titre { get; } = $"{Repartition.Libelle(s.Niveau)} : {s.Candidats} candidats";
    public string Places { get; } = $"{s.NbSalles} salle(s), {s.Places} places{(s.PlacesAmenagees > 0 ? $" + {s.PlacesAmenagees} aménagées" : "")}";
    public string Amenages { get; } = $"{s.Amenages} élève(s) à aménagements : {(s.Separe ? "salle séparée" : "avec leur classe")}";
    public bool Insuffisant { get; } = s.Insuffisant;
    public bool SansSalleAmenagee { get; } = s.SansSalleAmenagee;
}

/// <summary>Ligne du tableau « Salles par niveau » : enregistrée à chaque modification, comme sur le site.</summary>
public sealed partial class LigneSalleNiveau(Salle s, int survDefaut, Action<Salle, Action<Salle>> modifier) : ObservableObject
{
    public Salle Salle { get; } = s;
    public string Nom => Salle.Nom;
    public int Capacite => Salle.Capacite;
    public int Surveillants
    {
        get => Salle.NbSurv is > 0 ? Salle.NbSurv.Value : survDefaut;
        set { var v = Math.Max(1, value); modifier(Salle, x => x.NbSurv = v); }
    }
    private bool A(string n) => (Salle.Niveaux ?? []).Contains(n);
    private void Basculer(string n) => modifier(Salle, x =>
    {
        var cur = x.Niveaux ?? [];
        var l = cur.Contains(n) ? cur.Where(y => y != n).ToList() : [.. cur, n];
        x.Niveaux = l;
    });
    public bool N3e { get => A(Niveaux.Troisieme); set => Basculer(Niveaux.Troisieme); }
    public bool N1re { get => A(Niveaux.Premiere); set => Basculer(Niveaux.Premiere); }
    public bool NTle { get => A(Niveaux.Terminale); set => Basculer(Niveaux.Terminale); }
    public bool Amenagee { get => Salle.IsAmen || Salle.IsTT; set => modifier(Salle, x => { x.IsAmen = value; x.IsTT = false; }); }
}

/// <summary>
/// Répartition des candidats dans les salles (Organization et RoomLevels du site) : salles par niveau et seuil
/// de salle séparée, répartition automatique avec bilan, réinitialisation, déplacements manuels
/// (glisser-déposer ou « Déplacer vers »), filtre par niveau et par spécialité, verrou de la répartition.
/// </summary>
public partial class RepartitionViewModel : PageViewModel
{
    public override string Titre => "Répartition dans les salles";
    public override string Icone => "\uE8B9";

    private ContexteRepartition? _ctx;
    private Dictionary<string, List<string>> _dist = [];
    private bool _chargement;

    [ObservableProperty] private bool _verrouille;
    [ObservableProperty] private bool _sessionLectureSeule;
    public bool Modifiable => !Verrouille && !SessionLectureSeule;
    public string LibelleVerrou => Verrouille ? "Répartition figée (cliquer pour modifier)" : "Mode édition (cliquer pour figer)";
    partial void OnVerrouilleChanged(bool value) { OnPropertyChanged(nameof(Modifiable)); OnPropertyChanged(nameof(LibelleVerrou)); }
    partial void OnSessionLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));

    [ObservableProperty] private int _seuil = Repartition.SeuilParDefaut;
    public string AideSeuil => $"Cochez les salles de chaque niveau : la répartition automatique n'utilise que ces salles et ne mélange jamais deux niveaux au même moment. "
        + $"Les salles « aménagées » accueillent en priorité les élèves à aménagements (PAP, PPS, tiers-temps, ordinateur…) lorsqu'ils sont au moins {Seuil} dans le niveau."
        + (AucunChoix ? " Aucune salle n'est encore choisie : toutes les salles sont utilisables par tous les niveaux." : "");
    public bool AucunChoix => _ctx is not null && !_ctx.Salles.Any(r => (r.Niveaux ?? []).Count > 0);
    public ObservableCollection<StatVue> Stats { get; } = [];
    public ObservableCollection<LigneSalleNiveau> SallesNiveau { get; } = [];
    [ObservableProperty] private string _sallesSpeciales = "";

    public ObservableCollection<NiveauVue> NiveauxOnglets { get; } = [];
    [ObservableProperty] private NiveauVue? _niveau;
    public ObservableCollection<string> Specialites { get; } = [];
    public const string Toutes = "Toutes", SansSpe = "Sans spécialité";
    [ObservableProperty] private string _filtreSpe = Toutes;

    public ObservableCollection<EleveVue> Attente { get; } = [];
    [ObservableProperty] private string _titreAttente = "";
    [ObservableProperty] private bool _attenteVide;
    public ObservableCollection<SalleVue> Salles { get; } = [];
    [ObservableProperty] private EleveVue? _eleveChoisi;
    public ObservableCollection<string> Destinations { get; } = [];
    [ObservableProperty] private string? _destination;
    [ObservableProperty] private string _resume = "";

    partial void OnNiveauChanged(NiveauVue? value) { if (!_chargement) Afficher(); }
    partial void OnFiltreSpeChanged(string value) { if (!_chargement) Afficher(); }
    partial void OnSeuilChanged(int value)
    {
        OnPropertyChanged(nameof(AideSeuil));
        if (_chargement || _ctx is null) return;
        if (!Modifiable) { Erreur("La répartition est figée."); return; }
        AppServices.Organisation.FixerSeuil(Math.Max(1, value));
        Recharger();
    }

    public override void Refresh()
    {
        var s = AppServices.Referentiel.SessionActive();
        SessionLectureSeule = s is not null && StatutsSession.LectureSeule(s.Statut);
        Verrouille = AppServices.Referentiel.Verrou("distrib");
        Recharger();
    }

    private void Recharger()
    {
        _chargement = true;
        try
        {
            _ctx = AppServices.Organisation.Charger();
            _dist = _ctx.Distribution;
            Seuil = _ctx.Seuil;
            Stats.Clear();
            foreach (var st in Repartition.Statistiques(_ctx.Eleves, _ctx.Salles, _ctx.Epreuves, _ctx.Seuil)) Stats.Add(new StatVue(st));
            SallesNiveau.Clear();
            foreach (var r in Repartition.Triees(_ctx.Salles.Where(r => r.IsSpecial != true)))
                SallesNiveau.Add(new LigneSalleNiveau(r, _ctx.SurveillantsParDefaut, ModifierSalle));
            var spec = _ctx.Salles.Where(r => r.IsSpecial == true).Select(r => r.Nom).ToList();
            SallesSpeciales = spec.Count > 0 ? $"Salles réservées aux épreuves à salle imposée (non utilisées par la répartition automatique) : {string.Join(", ", spec)}." : "";

            var ancien = Niveau?.Id;
            var tousAvant = Niveau is { Id: null } && NiveauxOnglets.Count > 0;
            NiveauxOnglets.Clear();
            foreach (var l in Niveaux.Tous.Where(l => _ctx.Eleves.Any(e => Niveaux.De(e.Classe) == l)))
                NiveauxOnglets.Add(new NiveauVue(l, $"{Repartition.Libelle(l)} ({_ctx.Eleves.Count(e => Niveaux.De(e.Classe) == l)})"));
            NiveauxOnglets.Add(new NiveauVue(null, "Tous les niveaux"));
            Niveau = tousAvant ? NiveauxOnglets[^1] : NiveauxOnglets.FirstOrDefault(n => n.Id == ancien && ancien is not null) ?? NiveauxOnglets[0];

            var f = FiltreSpe;
            Specialites.Clear();
            Specialites.Add(Toutes);
            foreach (var sp in _ctx.Eleves.SelectMany(e => new[] { e.Specialite, e.Specialite1, e.Specialite2 }).Where(x => !string.IsNullOrEmpty(x)).Distinct().Order(StringComparer.Ordinal)) Specialites.Add(sp!);
            Specialites.Add(SansSpe);
            FiltreSpe = Specialites.Contains(f) ? f : Toutes;

            Destinations.Clear();
            Destinations.Add(Repartition.ZoneTampon);
            foreach (var r in _ctx.Salles) Destinations.Add(r.Nom);
        }
        finally { _chargement = false; }
        OnPropertyChanged(nameof(AideSeuil));
        Afficher();
    }

    private void ModifierSalle(Salle s, Action<Salle> modif)
    {
        if (!Modifiable) { Erreur(SessionLectureSeule ? "La session est archivée : elle est en lecture seule." : "La répartition est figée : cliquez sur le verrou pour la modifier."); Recharger(); return; }
        AppServices.Organisation.ModifierSalle(s.Id, modif);
        Recharger();
    }

    private bool DansNiveau(Eleve e) => Niveau?.Id is not { } l || Niveaux.De(e.Classe) == l;
    private bool Filtre(Eleve e) => FiltreSpe switch
    {
        Toutes => true,
        SansSpe => string.IsNullOrEmpty(e.Specialite) && string.IsNullOrEmpty(e.Specialite1) && string.IsNullOrEmpty(e.Specialite2),
        var f => e.Specialite == f || e.Specialite1 == f || e.Specialite2 == f,
    };

    private void Afficher()
    {
        if (_ctx is null) return;
        var places = _dist.Values.SelectMany(x => x).ToHashSet();
        Attente.Clear();
        foreach (var e in _ctx.Eleves.Where(e => !places.Contains(e.Id) && DansNiveau(e) && Filtre(e))) Attente.Add(new EleveVue(e));
        TitreAttente = $"Attente répartition : {Attente.Count} élève(s)";
        AttenteVide = Attente.Count == 0;
        Salles.Clear();
        var duNiveau = Niveau?.Id is { } lv ? Repartition.SallesDuNiveau(_ctx.Salles, lv).Select(r => r.Nom).ToHashSet() : null;
        foreach (var r in _ctx.Salles)
        {
            var tous = (_dist.GetValueOrDefault(r.Nom) ?? []).Select(id => _ctx.ParId.GetValueOrDefault(id)).OfType<Eleve>().Where(DansNiveau).ToList();
            if (duNiveau is not null && !duNiveau.Contains(r.Nom) && tous.Count == 0) continue;
            Salles.Add(new SalleVue(r.Nom, r.Capacite, r.IsTT, r.IsAmen, tous.Where(Filtre).Select(e => new EleveVue(e)).ToList(), tous.Count));
        }
        var n = _dist.Values.Sum(l => l.Count(id => _ctx.ParId.ContainsKey(id)));
        Resume = $"{n} élève(s) placé(s) sur {_ctx.Eleves.Count} · {_ctx.Epreuves.Count} épreuve(s) · session « {_ctx.Session.Libelle} »";
    }

    private bool Controle()
    {
        if (SessionLectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        if (Verrouille) { Erreur("La répartition est figée : cliquez sur « Répartition figée » pour la modifier."); return false; }
        return true;
    }

    [RelayCommand]
    private void BasculerVerrou()
    {
        Verrouille = !Verrouille;
        AppServices.Referentiel.Verrouiller("distrib", Verrouille);
    }

    [RelayCommand]
    private void RepartitionAutomatique()
    {
        if (!Controle() || _ctx is null) return;
        var r = Organisation.Calculer(_ctx);
        if (!Dialogues.Confirmer(r.Resume() + "\n\nAppliquer cette répartition ?", "Répartition automatique")) return;
        AppServices.Organisation.Appliquer(r);
        Recharger();
        if (r.NonPlaces.Count > 0) Erreur($"{r.Places} candidat(s) placé(s), {r.NonPlaces.Count} non placé(s) : {r.NonPlaces[0].Raison}");
        else Info($"Répartition appliquée : {r.Places} candidat(s) placé(s), {r.Deplaces.Count} changement(s) de salle.");
    }

    [RelayCommand]
    private void Reinitialiser()
    {
        if (!Controle()) return;
        if (!Dialogues.Confirmer("Voulez-vous réinitialiser la répartition ? Tous les élèves seront remis en zone tampon.")) return;
        AppServices.Organisation.Enregistrer([], "Réinitialisation de la répartition");
        Recharger();
        Info("Tous les élèves sont en attente de répartition.");
    }

    /// <summary>Déplacement manuel (glisser-déposer ou bouton) ; confirmation si la salle accueille un autre niveau.</summary>
    public void Deplacer(string idEleve, string vers)
    {
        if (!Controle() || _ctx is null) return;
        var de = _dist.FirstOrDefault(kv => kv.Value.Contains(idEleve)).Key ?? Repartition.ZoneTampon;
        if (de == vers) return;
        var autres = Organisation.AutresNiveaux(_ctx, _dist, idEleve, vers);
        if (autres.Count > 0 && !Dialogues.Confirmer($"La salle {vers} accueille déjà des élèves de {string.Join(", ", autres)}.\nLes niveaux ne doivent jamais être mélangés au même moment (le contrôle avant publication le vérifie). Déplacer quand même ?")) return;
        var e = _ctx.ParId.GetValueOrDefault(idEleve);
        AppServices.Organisation.Enregistrer(Organisation.Deplacer(_dist, idEleve, vers), "Déplacement d'élève",
            $"{e?.Nom} {e?.Prenom} ({e?.Classe}) : {de} → {vers}");
        Recharger();
        Info($"{e?.Nom} {e?.Prenom} : {(vers == Repartition.ZoneTampon ? "remis en attente de répartition" : $"placé(e) en {vers}")}.");
    }

    [RelayCommand]
    private void DeplacerVers()
    {
        if (EleveChoisi is not { } e) { Erreur("Choisissez d'abord un élève dans une salle ou dans l'attente."); return; }
        if (string.IsNullOrEmpty(Destination)) { Erreur("Choisissez la salle de destination."); return; }
        Deplacer(e.Id, Destination);
    }
}
