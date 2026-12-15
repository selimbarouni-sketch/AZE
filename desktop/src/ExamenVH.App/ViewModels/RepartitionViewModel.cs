using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed class EleveVue(Eleve e, string? specialitePassee = null)
{
    public Eleve Eleve { get; } = e;
    public string Id => Eleve.Id;
    public string Nom => Eleve.Nom;
    public string Prenom => Eleve.Prenom;
    public string Classe => Eleve.Classe;
    public bool TiersTemps => Inscriptions.EstTT(Eleve);
    public bool Pap => Inscriptions.EstPap(Eleve);
    public string Specialites => !string.IsNullOrEmpty(specialitePassee) ? specialitePassee
        : Niveaux.De(Eleve.Classe) == Niveaux.Terminale && !string.IsNullOrEmpty(Eleve.Specialite1)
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

/// <summary>Salle cochée (ou non) pour la répartition d'une épreuve.</summary>
public sealed partial class SalleEpreuve(string nom, int capacite, bool amenagee, bool cochee, Action changement) : ObservableObject
{
    partial void OnCocheeChanged(bool value) => changement();
    public string Nom { get; } = nom;
    public string Libelle { get; } = $"{nom} ({capacite}{(amenagee ? ", aménagée" : "")})";
    [ObservableProperty] private bool _cochee = cochee;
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
    public string LibelleVerrou => Verrouille ? "Répartition figée" : "Mode édition";
    public string AideVerrou => Verrouille ? "Cliquer pour modifier la répartition" : "Cliquer pour figer la répartition";
    partial void OnVerrouilleChanged(bool value) { OnPropertyChanged(nameof(Modifiable)); OnPropertyChanged(nameof(LibelleVerrou)); OnPropertyChanged(nameof(AideVerrou)); }
    partial void OnSessionLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));

    [ObservableProperty] private int _seuil = Repartition.SeuilParDefaut;
    [ObservableProperty] private bool _classesSeparees;
    public string AideSeuil => $"Cochez les salles de chaque niveau : la répartition automatique n'utilise que ces salles et ne mélange jamais deux niveaux au même moment. "
        + $"Les salles « aménagées » accueillent en priorité les élèves à aménagements (PAP, PPS, tiers-temps, ordinateur…) lorsqu'ils sont au moins {Seuil} dans le niveau."
        + (ClassesSeparees ? " Classes séparées : chaque salle ne reçoit qu'une classe (la salle séparée des aménagements regroupe plusieurs classes) ; s'il manque des salles, une classe est complétée avec une autre et la salle est signalée." : "")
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

    // ---- Répartition propre à une épreuve (salle différente selon l'épreuve)
    public const string PorteeSession = "";
    public ObservableCollection<Choix> Portees { get; } = [];
    [ObservableProperty] private string _portee = PorteeSession;
    public ObservableCollection<SalleEpreuve> SallesEpreuve { get; } = [];
    [ObservableProperty] private bool _regrouperSpecialite;
    [ObservableProperty] private bool _optionSpecialite;
    [ObservableProperty] private string _infoEpreuve = "";
    private bool _propre;
    public bool ModeEpreuve => Portee != PorteeSession;
    public bool ModeSession => !ModeEpreuve;
    public Epreuve? EpreuveChoisie => ModeEpreuve ? _ctx?.Epreuves.FirstOrDefault(e => e.Id == Portee) : null;
    partial void OnPorteeChanged(string value)
    {
        OnPropertyChanged(nameof(ModeEpreuve)); OnPropertyChanged(nameof(ModeSession));
        if (_chargement) return;
        Recharger();
        // Onglet sans candidat de l'épreuve : on affiche tous les niveaux
        if (_ctx is not null && EpreuveChoisie is { } e && NiveauxOnglets.Count > 0 && !RepartitionEpreuve.Candidats(_ctx.Eleves, e).Any(DansNiveau))
            Niveau = NiveauxOnglets[^1];
    }

    private static string Horaire(Epreuve e) =>
        $"{(DateTime.TryParse(e.Date, out var d) ? d.ToString("ddd dd/MM", System.Globalization.CultureInfo.GetCultureInfo("fr-FR")) : e.Date)} {e.Heure}";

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

    partial void OnClassesSepareesChanged(bool value)
    {
        OnPropertyChanged(nameof(AideSeuil));
        if (_chargement || _ctx is null) return;
        if (!Modifiable) { Erreur("La répartition est figée."); Recharger(); return; }
        AppServices.Organisation.FixerClassesSeparees(value);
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
            var pAvant = Portee;
            Portees.Clear();
            Portees.Add(new Choix(PorteeSession, "Toute la session (salle habituelle de chaque élève)"));
            foreach (var e in _ctx.Epreuves.Where(e => e.Id.Length > 0 && RepartitionEpreuve.Candidats(_ctx.Eleves, e).Count > 0))
                Portees.Add(new Choix(e.Id, $"{e.Nom} – {Horaire(e)}{(_ctx.ParEpreuve.ContainsKey(e.Id) ? " · répartie à part" : "")}"));
            Portee = Portees.Any(x => x.Valeur == pAvant) ? pAvant : PorteeSession;
            ChargerPortee();
            Seuil = _ctx.Seuil;
            ClassesSeparees = _ctx.ClassesSeparees;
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
            var autres = _ctx.Eleves.Count(e => Niveaux.De(e.Classe) is null);
            if (autres > 0) NiveauxOnglets.Add(new NiveauVue(AutresClasses, $"Autres classes ({autres})"));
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

    /// <summary>Répartition affichée : celle de la session, ou celle de l'épreuve choisie (sa propre répartition,
    /// sinon la salle où chaque candidat compose aujourd'hui : salle imposée ou salle habituelle).</summary>
    private void ChargerPortee()
    {
        if (_ctx is null) return;
        SallesEpreuve.Clear();
        if (EpreuveChoisie is not { } e) { _dist = _ctx.Distribution; _propre = false; InfoEpreuve = ""; OptionSpecialite = false; return; }
        var candidats = RepartitionEpreuve.Candidats(_ctx.Eleves, e);
        _propre = _ctx.ParEpreuve.TryGetValue(e.Id, out var propre);
        if (_propre) _dist = propre!.ToDictionary(kv => kv.Key, kv => kv.Value.ToList());
        else
        {
            var idx = Inscriptions.IndexSalles(_ctx.Distribution, _ctx.ParEpreuve);
            _dist = candidats.Select(s => (s.Id, Salle: Inscriptions.SalleDe(s.Id, e, idx))).Where(x => x.Salle is not null)
                .GroupBy(x => x.Salle!).ToDictionary(g => g.Key, g => g.Select(x => x.Id).ToList());
        }
        var utilisees = _dist.Where(kv => kv.Value.Count > 0).Select(kv => kv.Key).ToHashSet();
        var niveaux = candidats.Select(s => Niveaux.De(s.Classe)).Distinct().ToList();
        var parDefaut = utilisees.Count > 0 ? utilisees
            : niveaux.SelectMany(l => Repartition.SallesDuNiveau(_ctx.Salles, l)).Select(r => r.Nom).ToHashSet();
        foreach (var r in Repartition.Triees(_ctx.Salles))
            SallesEpreuve.Add(new SalleEpreuve(r.Nom, r.Capacite, Repartition.SalleAmenagee(r), parDefaut.Contains(r.Nom), () => { if (!_chargement) Afficher(); }));
        OptionSpecialite = RepartitionEpreuve.AvecSpecialites(e, candidats);
        InfoEpreuve = (_propre
            ? $"« {e.Nom} » a sa propre répartition : ses candidats composent dans les salles ci-dessous, quelle que soit leur salle habituelle."
            : !string.IsNullOrEmpty(e.SalleImposee)
                ? $"« {e.Nom} » suit sa salle imposée ({e.SalleImposee}). Répartissez-la ou déplacez un élève pour lui donner sa propre répartition."
                : $"« {e.Nom} » suit la salle habituelle de chaque élève. Répartissez-la ou déplacez un élève pour lui donner sa propre répartition.")
            + $" {candidats.Count} candidat(s).";
    }

    private List<Eleve> Univers() => _ctx is null ? [] : EpreuveChoisie is { } e ? RepartitionEpreuve.Candidats(_ctx.Eleves, e) : _ctx.Eleves;
    private string? Passee(Eleve s) => EpreuveChoisie is { } e && Niveaux.De(s.Classe) == Niveaux.Terminale ? RepartitionEpreuve.SpecialitePassee(s, e) is { Length: > 0 } x ? x : null : null;

    private void ModifierSalle(Salle s, Action<Salle> modif)
    {
        if (!Modifiable) { Erreur(SessionLectureSeule ? "La session est archivée : elle est en lecture seule." : "La répartition est figée : cliquez sur le verrou pour la modifier."); Recharger(); return; }
        AppServices.Organisation.ModifierSalle(s.Id, modif);
        Recharger();
    }

    /// <summary>Onglet des classes hors 3e, Première et Terminale (Seconde, 4e… pour les examens blancs).</summary>
    private const string AutresClasses = "__autres";
    private bool DansNiveau(Eleve e) => Niveau?.Id is not { } l || (l == AutresClasses ? Niveaux.De(e.Classe) is null : Niveaux.De(e.Classe) == l);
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
        var univers = Univers();
        foreach (var e in univers.Where(e => !places.Contains(e.Id) && DansNiveau(e) && Filtre(e))) Attente.Add(new EleveVue(e, Passee(e)));
        TitreAttente = $"Attente répartition : {Attente.Count} élève(s)";
        AttenteVide = Attente.Count == 0;
        Salles.Clear();
        var duNiveau = ModeEpreuve ? SallesEpreuve.Where(x => x.Cochee).Select(x => x.Nom).ToHashSet()
            : Niveau?.Id is { } lv && lv != AutresClasses ? Repartition.SallesDuNiveau(_ctx.Salles, lv).Select(r => r.Nom).ToHashSet() : null;
        foreach (var r in _ctx.Salles)
        {
            var tous = (_dist.GetValueOrDefault(r.Nom) ?? []).Select(id => _ctx.ParId.GetValueOrDefault(id)).OfType<Eleve>().Where(DansNiveau).ToList();
            if (duNiveau is not null && !duNiveau.Contains(r.Nom) && tous.Count == 0) continue;
            Salles.Add(new SalleVue(r.Nom, r.Capacite, r.IsTT, r.IsAmen, tous.Where(Filtre).Select(e => new EleveVue(e, Passee(e))).ToList(), tous.Count));
        }
        var ids = univers.Select(x => x.Id).ToHashSet();
        var n = _dist.Values.Sum(l => l.Count(ids.Contains));
        Resume = EpreuveChoisie is { } ep
            ? $"{n} candidat(s) placé(s) sur {univers.Count} pour « {ep.Nom} » · session « {_ctx.Session.Libelle} »"
            : $"{n} élève(s) placé(s) sur {_ctx.Eleves.Count} · {_ctx.Epreuves.Count} épreuve(s) · session « {_ctx.Session.Libelle} »";
        // Élèves de l'onglet absents de la vue : ils ne passent pas l'épreuve choisie, ou aucune épreuve de la session
        var onglet = _ctx.Eleves.Where(DansNiveau).ToList();
        if (EpreuveChoisie is { } ch)
        {
            var hors = onglet.Count(x => !ids.Contains(x.Id));
            if (hors > 0) Resume += $"\n{hors} élève(s) de l'onglet « {Niveau?.Libelle.Split(" (")[0]} » ne passent pas « {ch.Nom} » : choisissez « Toute la session » ou leur épreuve dans « Répartir : ».";
        }
        else
        {
            var sansEpreuve = onglet.Where(x => !_ctx.Epreuves.Any(e => Inscriptions.FenetresCandidat(x, e).Count > 0)).ToList();
            if (sansEpreuve.Count > 0)
                Resume += $"\n{sansEpreuve.Count} élève(s) ne passent aucune épreuve de la session (classes {string.Join(", ", Inscriptions.ClassesDe(sansEpreuve).Take(6))}) : "
                    + "la répartition automatique ne les place pas. Cochez ces classes dans « Épreuves et horaires » (colonne Classes).";
        }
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
        if (EpreuveChoisie is { } ep) { RepartirEpreuve(ep); return; }
        var r = Organisation.Calculer(_ctx);
        var sans = _ctx.Epreuves.Select(x => Inscriptions.PourquoiPersonne(x, _ctx.Eleves)).OfType<string>().ToList();
        if (r.Places == 0 && r.NonPlaces.Count == 0)
        {
            var msg = sans.Count > 0
                ? "Aucun élève ne compose dans les épreuves de cette session, il n'y a donc personne à placer :\n\n" + string.Join("\n", sans.Take(10))
                : "Aucun élève n'est candidat dans cette session : vérifiez les épreuves (classes, date, heure).";
            Dialogues.Information(msg, "Répartition automatique");
            Erreur(sans.FirstOrDefault() ?? "Aucun candidat à placer.");
            return;
        }
        if (sans.Count > 0) r.Avertissements.InsertRange(0, sans.Select(x => "Personne ne compose : " + x));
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
        if (EpreuveChoisie is { } ep)
        {
            if (!Dialogues.Confirmer($"Remettre tous les candidats de « {ep.Nom} » en attente de répartition pour cette épreuve ?")) return;
            AppServices.Organisation.EnregistrerEpreuve(ep, [], "Réinitialisation de la répartition de l'épreuve");
            Recharger();
            Info($"Tous les candidats de « {ep.Nom} » sont en attente de répartition pour cette épreuve.");
            return;
        }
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
        if (EpreuveChoisie is { } ep)
            AppServices.Organisation.EnregistrerEpreuve(ep, Organisation.Deplacer(_dist, idEleve, vers), "Déplacement d'élève (épreuve)",
                $"{e?.Nom} {e?.Prenom} ({e?.Classe}) : {de} → {vers}");
        else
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

    // ------------------------------------------------------------------ épreuve

    private void RepartirEpreuve(Epreuve ep)
    {
        var salles = SallesEpreuve.Where(x => x.Cochee).Select(x => x.Nom).ToList();
        if (salles.Count == 0) { Erreur("Cochez au moins une salle pour cette épreuve."); return; }
        var r = Organisation.CalculerEpreuve(_ctx!, ep, salles, OptionSpecialite && RegrouperSpecialite);
        var texte = $"{r.Places} candidat(s) placé(s) dans {r.Distribution.Count} salle(s) : "
            + string.Join(", ", r.Distribution.OrderBy(kv => kv.Key, OrdreNaturel.Instance).Select(kv => $"{kv.Key} ({kv.Value.Count})")) + "."
            + (r.NonPlaces.Count > 0 ? $"\n\n{r.NonPlaces.Count} candidat(s) NON placé(s) : {r.NonPlaces[0].Raison}" : "")
            + (r.Avertissements.Count > 0 ? "\n\nÀ vérifier :\n" + string.Join("\n", r.Avertissements.Take(5)) : "");
        if (!Dialogues.Confirmer(texte + $"\n\nAppliquer cette répartition à « {ep.Nom} » ?", "Répartition de l'épreuve")) return;
        AppServices.Organisation.AppliquerEpreuve(ep, r);
        Recharger();
        if (r.NonPlaces.Count > 0) Erreur($"{r.Places} candidat(s) placé(s), {r.NonPlaces.Count} non placé(s) : {r.NonPlaces[0].Raison}");
        else Info($"« {ep.Nom} » répartie : {r.Places} candidat(s) dans {r.Distribution.Count} salle(s).");
    }

    /// <summary>Retire la répartition propre de l'épreuve : chaque candidat retrouve sa salle habituelle (ou la salle imposée).</summary>
    [RelayCommand]
    private void GarderPourSession()
    {
        if (!Controle() || _ctx is null || EpreuveChoisie is not { } ep) return;
        if (!_propre) { Info($"« {ep.Nom} » n'a pas de répartition propre : ses candidats sont déjà dans leur salle habituelle."); return; }
        if (!Dialogues.Confirmer($"Garder ces salles pour toute la session ?\n\nChaque candidat de « {ep.Nom} » aura cette salle pour toutes les épreuves de la session "
            + "(répartition « Toute la session »). Les autres élèves ne changent pas de salle.\n\nVérifiez ensuite le contrôle avant publication (capacité, niveaux).", "Répartition de l'épreuve")) return;
        var n = AppServices.Organisation.GarderPourLaSession(ep);
        Recharger();
        Info($"Salles de « {ep.Nom} » gardées pour toute la session : {n} élève(s).");
    }

    [RelayCommand]
    private void SalleHabituelle()
    {
        if (!Controle() || EpreuveChoisie is not { } ep) return;
        if (!_propre) { Info($"« {ep.Nom} » suit déjà la salle habituelle de chaque élève."); return; }
        if (!Dialogues.Confirmer($"Supprimer la répartition propre de « {ep.Nom} » ? Chaque candidat retrouvera sa salle habituelle pour cette épreuve.")) return;
        AppServices.Organisation.EnregistrerEpreuve(ep, null);
        Recharger();
        Info($"« {ep.Nom} » suit de nouveau la salle habituelle de chaque élève.");
    }
}
