using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed record StatTuile(string Libelle, string Valeur, string Aide, string Ton);
public sealed record LigneNonCouvert(string Date, string Epreuve, string Poste, string Raisons, string Tri);
public sealed record LigneRecap(string Nom, string Discipline, string Total, string Ecart, bool EcartFort, double Part, int Minutes,
    string HeuresEnseignement, string Cible, string Volants, string Remarque);
public sealed record LigneChangement(string Creneau, string Avant, string Apres, string Tri);
public sealed record LigneIndispo(string Enseignant, string Plage, string Motif, string IdEnseignant, int Index, bool Hebdo);
public sealed record JourChoix(string Libelle, int? Jour)
{
    public override string ToString() => Libelle;
}

/// <summary>Ligne « Charge par enseignant » : maximum et exclusion modifiables, enregistrés aussitôt.</summary>
public sealed partial class LigneCharge(RapportEnseignant r, Enseignant? t, Action<Enseignant, Action<Enseignant>, string?, string> modifier) : ObservableObject
{
    public string Nom { get; } = r.Nom;
    public int Nombre { get; } = r.Nombre;
    public string Heures { get; } = Pdf.Heures(r.Minutes);
    public string Volants { get; } = r.Volants > 0 ? $"{r.Volants} ({Pdf.Heures(r.MinutesVolant)})" : "–";
    public bool Modifiable => t is not null;
    public string Maximum
    {
        get => t?.MaxSurveillances?.ToString() ?? "";
        set
        {
            if (t is null) return;
            int? v = int.TryParse(value, out var n) && value.Trim().Length > 0 ? Math.Max(0, n) : null;
            modifier(t, x => x.MaxSurveillances = v, null, "");
        }
    }
    public bool Exclu
    {
        get => t?.ExcluAutoPlanning == true;
        set { if (t is not null) modifier(t, x => x.ExcluAutoPlanning = value ? true : null, null, ""); }
    }
}

/// <summary>Ligne « Indisponibilités de surveillance » : saisie au format de l'import, enregistrée à la validation.</summary>
public sealed partial class LigneSaisieIndispo(Enseignant t, Action<Enseignant, Action<Enseignant>, string?, string> modifier) : ObservableObject
{
    public Enseignant Enseignant { get; } = t;
    public string Nom => Surveillance.NomEnseignant(Enseignant);
    public string Discipline => Enseignant.Matiere;
    private string Enregistre => Plages.Format(Enseignant.Indisponibilites, Enseignant.IndisponibilitesHebdo);
    [ObservableProperty] private string _erreur = "";
    public string Texte
    {
        get => Enregistre;
        set
        {
            if ((value ?? "").Trim() == Enregistre) { Erreur = ""; return; }
            var r = Plages.Parse(value);
            if (r.Errors.Count > 0) { Erreur = string.Join(" · ", r.Errors) + " — non enregistré."; OnPropertyChanged(); return; }
            Erreur = "";
            // Les motifs déjà saisis sont conservés pour les plages inchangées
            var anciens = Enseignant.Indisponibilites ?? [];
            var anciensH = Enseignant.IndisponibilitesHebdo ?? [];
            var slots = r.Slots.Select(u => u with { Motif = anciens.FirstOrDefault(o => o.Date == u.Date && o.Start == u.Start && o.End == u.End)?.Motif }).ToList();
            var weekly = r.Weekly.Select(w => w with { Label = anciensH.FirstOrDefault(o => o.Weekday == w.Weekday && o.Start == w.Start && o.End == w.End)?.Label }).ToList();
            modifier(Enseignant, x => { x.Indisponibilites = slots; x.IndisponibilitesHebdo = weekly; }, "Indisponibilités modifiées", Nom);
        }
    }
}

/// <summary>
/// Moteur de surveillance (SurveillanceEngine du site) : paramètres, génération ou rééquilibrage avec proposition à
/// appliquer, verrouillage, couverture et postes impossibles, récapitulatif des heures, charge et maximum par enseignant,
/// indisponibilités, exports Excel, tableau de service et émargement des surveillants.
/// </summary>
public partial class SurveillancesViewModel : PageViewModel
{
    public override string Titre => "Moteur de surveillance";
    public override string Icone => "\uE945";

    private ContexteSurveillance? _ctx;
    private List<Poste> _besoins = [];
    private RapportSurveillance? _courant;
    private bool _chargement;

    [ObservableProperty] private bool _lectureSeule;
    public bool Modifiable => !LectureSeule;
    partial void OnLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));

    [ObservableProperty] private int _nbSurv = 2;
    [ObservableProperty] private int _nbVolants = 2;
    [ObservableProperty] private int _pauseMin;
    partial void OnNbSurvChanged(int value) => Parametre(() => AppServices.Surveillances.FixerParametres(nbSurv: value));
    partial void OnNbVolantsChanged(int value) => Parametre(() => AppServices.Surveillances.FixerParametres(nbVolants: value));
    partial void OnPauseMinChanged(int value) => Parametre(() => AppServices.Surveillances.FixerParametres(pauseMin: value));
    /// <summary>Option : équilibrer les heures en salle au prorata des heures d'enseignement (fiche enseignant).</summary>
    [ObservableProperty] private bool _prorataHeures;
    partial void OnProrataHeuresChanged(bool value) => Parametre(() => AppServices.Surveillances.FixerParametres(prorataHeures: value));
    [ObservableProperty] private string _periode = "";

    [ObservableProperty] private ResultatSurveillance? _proposition;
    [ObservableProperty] private string _texteProposition = "";
    /// <summary>La proposition en cours a été calculée en ignorant les verrous (ils seront retirés à l'application).</summary>
    private bool _propositionSansVerrous;
    /// <summary>Surveillances verrouillées (affectations non vides) : « Rééquilibrer » ne les déplace pas.</summary>
    [ObservableProperty] private int _nbVerrouillees;
    [ObservableProperty] private bool _aVerrous;
    [ObservableProperty] private string _avertissementVerrous = "";
    public bool AProposition => Proposition is not null;
    partial void OnPropositionChanged(ResultatSurveillance? value) { OnPropertyChanged(nameof(AProposition)); ApplicableChanged(); }
    public bool Applicable => Proposition is { Changements.Count: > 0 };
    private void ApplicableChanged() => OnPropertyChanged(nameof(Applicable));

    public ObservableCollection<StatTuile> Stats { get; } = [];
    public ObservableCollection<LigneNonCouvert> NonCouverts { get; } = [];
    [ObservableProperty] private bool _aNonCouverts;
    public ObservableCollection<StatTuile> StatsRecap { get; } = [];
    public ObservableCollection<LigneRecap> Recap { get; } = [];
    public ObservableCollection<LigneCharge> Charges { get; } = [];
    public ObservableCollection<LigneChangement> Changements { get; } = [];

    [ObservableProperty] private string _rechercheRecap = "";
    [ObservableProperty] private string _rechercheCharge = "";
    [ObservableProperty] private string _rechercheIndispo = "";
    partial void OnRechercheRecapChanged(string value) => AfficherRecap();
    partial void OnRechercheChargeChanged(string value) => AfficherRapport();
    partial void OnRechercheIndispoChanged(string value) => AfficherIndispos();

    public ObservableCollection<LigneSaisieIndispo> SaisiesIndispo { get; } = [];
    public ObservableCollection<LigneIndispo> Indispos { get; } = [];
    public ObservableCollection<Enseignant> EnseignantsTries { get; } = [];
    public List<JourChoix> Jours { get; } = [new("— ou chaque…", null), .. Enumerable.Range(1, 6).Select(d => new JourChoix(Surveillance.NomJour(d), d))];
    [ObservableProperty] private Enseignant? _indispoEnseignant;
    [ObservableProperty] private DateTime? _indispoDate;
    [ObservableProperty] private JourChoix? _indispoJour;
    [ObservableProperty] private string _indispoDebut = "08:00";
    [ObservableProperty] private string _indispoFin = "12:00";
    [ObservableProperty] private string _indispoMotif = "";
    partial void OnIndispoDateChanged(DateTime? value) { if (value is not null) IndispoJour = Jours[0]; }
    partial void OnIndispoJourChanged(JourChoix? value) { if (value?.Jour is not null) IndispoDate = null; }

    [ObservableProperty] private string? _dernierDocument;

    public SurveillancesViewModel() => _indispoJour = Jours[0];

    private void Parametre(Action a)
    {
        if (_chargement) return;
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return; }
        a();
        Proposition = null;
        Recharger();
    }

    public override void Refresh()
    {
        LectureSeule = AppServices.Surveillances.SessionLectureSeule();
        Proposition = null;
        Recharger();
    }

    private void Recharger()
    {
        _chargement = true;
        try
        {
            _ctx = AppServices.Surveillances.Charger();
            NbSurv = _ctx.NbSurv is >= 1 ? _ctx.NbSurv.Value : 2;
            NbVolants = _ctx.NbVolants ?? 2;
            PauseMin = _ctx.PauseMin ?? 0;
            ProrataHeures = _ctx.ProrataHeures;
            _besoins = Surveillance.Besoins(_ctx);
            _courant = Surveillance.Rapport(_ctx, _ctx.Session.Planning, _besoins);
            var affectees = _ctx.Session.Planning.Where(kv => !string.IsNullOrEmpty(kv.Value)).ToList();
            NbVerrouillees = affectees.Count(kv => _ctx.Session.Verrous.GetValueOrDefault(kv.Key));
            AVerrous = NbVerrouillees > 0;
            AvertissementVerrous = NbVerrouillees > 0 && NbVerrouillees * 2 >= affectees.Count
                ? $"{NbVerrouillees} surveillance(s) sur {affectees.Count} sont verrouillées : « Rééquilibrer » ne peut pas les déplacer, l'équilibre des heures reste donc bloqué. Utilisez « Rééquilibrer tout (y compris verrouillées) » ou « Tout déverrouiller »."
                : "";
            EnseignantsTries.Clear();
            foreach (var t in _ctx.Enseignants.OrderBy(Surveillance.NomEnseignant, Comparer<string>.Create((a, b) => string.Compare(a, b, System.Globalization.CultureInfo.GetCultureInfo("fr-FR"), System.Globalization.CompareOptions.None))))
                EnseignantsTries.Add(t);
        }
        finally { _chargement = false; }
        AfficherRapport();
        AfficherIndispos();
    }

    private static string Fm(int m) => Inscriptions.FmtMin(m);
    private string Poste(Poste p) => $"{p.Salle ?? "Volant"} {(p.Type == TypeCreneau.Tt ? "(TT)" : "")} n°{p.Numero + 1}";
    private static bool Contient(string texte, string recherche) => recherche.Trim().Length == 0 || texte.Contains(recherche.Trim(), StringComparison.CurrentCultureIgnoreCase);

    private void AfficherRapport()
    {
        if (_ctx is null || _courant is null) return;
        var r = Proposition?.Rapport ?? _courant;
        Stats.Clear();
        Stats.Add(new(Proposition is null ? "Couverture" : "Couverture proposée", $"{Math.Round(r.Couverture * 100, MidpointRounding.AwayFromZero)} %",
            $"{r.Couverts}/{r.Besoins} postes (volants compris)", r.Couverture >= 1 ? "bon" : "attention"));
        Stats.Add(new("Postes impossibles", r.NonCouverts.Count.ToString(), "", r.NonCouverts.Count > 0 ? "mauvais" : "bon"));
        Stats.Add(new("Enseignants non affectés", r.SansSurveillance.Count.ToString(), "", ""));
        Stats.Add(new("Heures en salle min / max", $"{Pdf.Heures(r.MinMinutes)} / {Pdf.Heures(r.MaxMinutes)}", "hors volants, hors exclus", ""));
        Stats.Add(new("Total heures", Pdf.Heures(r.ParEnseignant.Sum(t => t.Minutes + t.MinutesVolant)), "", ""));
        Stats.Add(new("Verrouillées", _ctx.Session.Verrous.Count.ToString(), "", ""));

        NonCouverts.Clear();
        foreach (var u in r.NonCouverts.OrderBy(u => $"{u.Poste.Date}{u.Poste.Debut:0000}", StringComparer.Ordinal))
            NonCouverts.Add(new($"{Texte.FrDate(u.Poste.Date)} {Fm(u.Poste.Debut)}-{Fm(u.Poste.Fin)}", u.Poste.Epreuve, Poste(u.Poste),
                string.Join(" · ", u.Raisons.OrderByDescending(kv => kv.Value).Select(kv => $"{kv.Key} ({kv.Value})")) is { Length: > 0 } s ? s : "Aucun enseignant", ""));
        ANonCouverts = NonCouverts.Count > 0;

        AfficherRecap();

        Charges.Clear();
        foreach (var x in r.ParEnseignant.Where(x => Contient(x.Nom, RechercheCharge)))
            Charges.Add(new LigneCharge(x, _ctx.Enseignants.FirstOrDefault(t => Surveillance.NomEnseignant(t) == x.Nom), ModifierEnseignant));

        Changements.Clear();
        if (Proposition is not null)
        {
            var parCle = _besoins.ToDictionary(n => n.Cle);
            foreach (var ch in Proposition.Changements)
            {
                var w = Surveillance.FenetreCle(ch.Cle, _ctx.Session, parCle);
                Changements.Add(new(w is null ? ch.Cle : $"{Texte.FrDate(w.Date)} {Fm(w.Debut)} – {w.Epreuve} – {w.Salle ?? "Volant"}{(w.Type == TypeCreneau.Tt ? " (TT)" : "")} n°{w.Numero + 1}",
                    string.IsNullOrEmpty(ch.Avant) ? "–" : ch.Avant!, string.IsNullOrEmpty(ch.Apres) ? "– (libéré)" : ch.Apres!, w is null ? ch.Cle : $"{w.Date}{w.Debut:0000}"));
            }
            TexteProposition = $"Proposition : {Proposition.Changements.Count} modification(s). Vérifiez ci-dessous puis appliquez.";
        }
    }

    /// <summary>Récapitulatif des heures : moyenne, écart-type, écart de chacun (recalculé aussi après une exclusion).</summary>
    private void AfficherRecap()
    {
        if (_ctx is null || _courant is null) return;
        var r = Proposition?.Rapport ?? _courant;
        var rc = RapportsSurveillance.Recap(_ctx, r);
        StatsRecap.Clear();
        Periode = rc.Periode;
        StatsRecap.Add(new("Moyenne en salle", Pdf.Heures(rc.Moyenne), $"{rc.Mobilisables} enseignant(s) mobilisables, volants non comptés", ""));
        StatsRecap.Add(new(rc.Prorata ? "Écart-type à la cible" : "Écart-type", Pdf.Heures(rc.EcartType),
            rc.Prorata ? "cible au prorata des heures d'enseignement" : "plus il est faible, plus la charge est équilibrée", rc.EcartType <= 60 ? "bon" : rc.EcartType <= 120 ? "attention" : "mauvais"));
        StatsRecap.Add(new("Minimum", Pdf.Heures(rc.MinMinutes), "heures en salle", ""));
        StatsRecap.Add(new("Maximum", Pdf.Heures(rc.MaxMinutes), "heures en salle", ""));
        Recap.Clear();
        var max = Math.Max(1, rc.Lignes.Select(l => l.R.Minutes).DefaultIfEmpty(0).Max());
        foreach (var x in rc.Lignes.Where(x => Contient(x.R.Nom, RechercheRecap)))
        {
            var m = x.R.Minutes;
            Recap.Add(new(x.R.Nom, x.Discipline is { Length: > 0 } dsc ? dsc : "–", Pdf.Heures(m),
                x.Mobilisable ? RapportsSurveillance.Ecart(x.Ecart) : "–", x.Mobilisable && Math.Abs(x.Ecart) > 90, Math.Min(1, m / (double)max) * 160, m,
                x.HeuresEnseignement is { } h ? $"{h:0.#} h" : "–", x.Mobilisable ? Pdf.Heures(x.Cible) : "–",
                x.R.Volants > 0 ? $"{x.R.Volants} ({Pdf.Heures(x.R.MinutesVolant)})" : "–", x.Remarque));
        }
    }

    private void AfficherIndispos()
    {
        if (_ctx is null) return;
        SaisiesIndispo.Clear();
        foreach (var t in EnseignantsTries.Where(t => Contient($"{Surveillance.NomEnseignant(t)} {t.Matiere}", RechercheIndispo)))
            SaisiesIndispo.Add(new LigneSaisieIndispo(t, ModifierEnseignant));
        Indispos.Clear();
        foreach (var t in _ctx.Enseignants)
        {
            var l = t.Indisponibilites ?? [];
            for (var i = 0; i < l.Count; i++) Indispos.Add(new(Surveillance.NomEnseignant(t), $"{Texte.FrDate(l[i].Date)} {l[i].Start}-{l[i].End}", l[i].Motif ?? "", t.Id, i, false));
        }
        foreach (var t in _ctx.Enseignants)
        {
            var l = t.IndisponibilitesHebdo ?? [];
            for (var i = 0; i < l.Count; i++)
                Indispos.Add(new(Surveillance.NomEnseignant(t), $"chaque {Surveillance.NomJour(l[i].Weekday)} {(l[i].Start == "00:00" && string.CompareOrdinal(l[i].End, "23:59") >= 0 ? "(journée)" : $"{l[i].Start}-{l[i].End}")}", l[i].Label ?? "", t.Id, i, true));
        }
    }

    private void ModifierEnseignant(Enseignant t, Action<Enseignant> modif, string? action, string details)
    {
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return; }
        AppServices.Surveillances.ModifierEnseignant(t.Id, modif, action, details);
        modif(t);
        _courant = Surveillance.Rapport(_ctx!, _ctx!.Session.Planning, _besoins);
        if (action is not null) { Recharger(); Info($"{action} : {details}"); }
        else AfficherRecap();
    }

    private bool Controle()
    {
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        if (_ctx is null) return false;
        return true;
    }

    [RelayCommand]
    private void Generer() => Lancer(ModeSurveillance.Completer);

    [RelayCommand]
    private void Reequilibrer() => Lancer(ModeSurveillance.Reequilibrer);

    [RelayCommand]
    private void ReequilibrerTout()
    {
        if (!Controle()) return;
        if (!Dialogues.Confirmer($"Rééquilibrer toutes les surveillances, y compris les {NbVerrouillees} verrouillée(s) ?\n\nLes verrous seront retirés si vous appliquez la proposition. Rien n'est modifié avant « Appliquer ».", "Rééquilibrer tout")) return;
        Lancer(ModeSurveillance.Reequilibrer, true);
    }

    private void Lancer(ModeSurveillance mode, bool ignorerVerrous = false)
    {
        if (!Controle()) return;
        _propositionSansVerrous = ignorerVerrous;
        Proposition = Surveillance.Generer(_ctx!, mode, ignorerVerrous: ignorerVerrous);
        AfficherRapport();
        Info(Proposition.Changements.Count == 0 ? "Aucune modification n'est nécessaire." : TexteProposition);
    }

    [RelayCommand]
    private void AnnulerProposition()
    {
        Proposition = null;
        AfficherRapport();
        Info("Proposition abandonnée : rien n'a été modifié.");
    }

    [RelayCommand]
    private void Appliquer()
    {
        if (Proposition is null || !Controle()) return;
        if (AppServices.Surveillances.SessionFigee() && !Dialogues.Confirmer("Session publiée : appliquer ces changements rendra des convocations obsolètes. Continuer ?", "Appliquer la proposition")) return;
        var n = Proposition.Changements.Count;
        var couv = Math.Round(Proposition.Rapport.Couverture * 100, MidpointRounding.AwayFromZero);
        AppServices.Surveillances.Appliquer(Proposition, _propositionSansVerrous ? "Rééquilibrage de toutes les surveillances (verrous retirés)" : "Application du moteur de surveillance", _propositionSansVerrous);
        _propositionSansVerrous = false;
        Proposition = null;
        Recharger();
        Info($"Proposition appliquée : {n} modification(s), couverture {couv} %.");
    }

    [RelayCommand]
    private void ToutVerrouiller() => Verrouiller(true);

    [RelayCommand]
    private void ToutDeverrouiller() => Verrouiller(false);

    private void Verrouiller(bool v)
    {
        if (!Controle()) return;
        AppServices.Surveillances.VerrouillerTout(v);
        Recharger();
        Info(v ? "Toutes les surveillances sont verrouillées." : "Toutes les surveillances sont déverrouillées.");
    }

    [RelayCommand]
    private void AjouterIndispo()
    {
        if (!Controle()) return;
        var t = IndispoEnseignant;
        var debut = IndispoDebut.Trim(); var fin = IndispoFin.Trim();
        var heureOk = System.Text.RegularExpressions.Regex.IsMatch(debut, @"^\d{2}:\d{2}$") && System.Text.RegularExpressions.Regex.IsMatch(fin, @"^\d{2}:\d{2}$");
        if (t is null || (IndispoDate is null && IndispoJour?.Jour is null) || !heureOk || string.CompareOrdinal(fin, debut) <= 0)
        {
            Erreur("Choisissez un enseignant, une date (ou un jour de la semaine) et une plage horaire valide.");
            return;
        }
        var nom = Surveillance.NomEnseignant(t);
        if (IndispoDate is { } d)
        {
            var iso = d.ToString("yyyy-MM-dd");
            ModifierEnseignant(t, x => x.Indisponibilites = [.. x.Indisponibilites ?? [], new PlageDatee { Date = iso, Start = debut, End = fin, Motif = IndispoMotif }],
                "Indisponibilité ajoutée", $"{nom} le {iso} {debut}-{fin}");
        }
        else
        {
            var j = IndispoJour!.Jour!.Value;
            ModifierEnseignant(t, x => x.IndisponibilitesHebdo = [.. x.IndisponibilitesHebdo ?? [], new PlageHebdo { Weekday = j, Start = debut, End = fin, Label = string.IsNullOrEmpty(IndispoMotif) ? null : IndispoMotif }],
                "Indisponibilité récurrente ajoutée", $"{nom} chaque {Surveillance.NomJour(j)} {debut}-{fin}");
        }
    }

    [RelayCommand]
    private void RetirerIndispo(LigneIndispo? l)
    {
        if (l is null || !Controle()) return;
        var t = _ctx!.Enseignants.First(x => x.Id == l.IdEnseignant);
        ModifierEnseignant(t, x =>
        {
            if (l.Hebdo) x.IndisponibilitesHebdo = (x.IndisponibilitesHebdo ?? []).Where((_, j) => j != l.Index).ToList();
            else x.Indisponibilites = (x.Indisponibilites ?? []).Where((_, j) => j != l.Index).ToList();
        }, "Indisponibilité retirée", $"{l.Enseignant} {l.Plage}");
    }

    private string Session => _ctx?.Session.Nom ?? "session";

    private void Exporter(string titre, string nom, string filtre, Action<string> produire)
    {
        if (_ctx is null) return;
        try
        {
            var f = Documents.Enregistrer(titre, nom, filtre, produire);
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void ExporterExcel() => Exporter("Exporter les surveillances", $"Surveillances_{Session}.xlsx", Documents.FiltreExcel,
        f => RapportsSurveillance.Excel(f, _ctx!, _courant!, _besoins));

    [RelayCommand]
    private void TableauService() => Exporter("Tableau de service", $"Tableau_service_{Session}.pdf", Documents.FiltrePdf,
        f => RapportsSurveillance.TableauService(f, AppServices.Surveillances.Entete(), _ctx!));

    [RelayCommand]
    private void Emargement() => Exporter("Émargement des surveillants", $"Emargement_surveillants_{Session}.pdf", Documents.FiltrePdf,
        f => RapportsSurveillance.Emargement(f, AppServices.Surveillances.Entete(), _ctx!, _besoins));

    [RelayCommand]
    private void RecapPdf() => Exporter("Récapitulatif des heures", $"Recapitulatif_heures_{Session}.pdf", Documents.FiltrePdf,
        f => RapportsSurveillance.RecapPdf(f, AppServices.Surveillances.Entete(), _ctx!, Proposition?.Rapport ?? _courant!));

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
