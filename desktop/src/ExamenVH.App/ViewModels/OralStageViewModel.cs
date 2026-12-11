using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>Onglet d'un oral : accès à l'état chargé par la page et aux messages.</summary>
public abstract partial class OngletOral(OrauxViewModel page) : ObservableObject
{
    protected OrauxViewModel Page { get; } = page;
    protected EtatOraux E => Page.Etat!;
    public bool Modifiable => Page.Etat is { LectureSeule: false };
    public void NotifierModifiable() => OnPropertyChanged(nameof(Modifiable));
    protected void Info(string t) => Page.InfoOral(t);
    protected void Erreur(string t) => Page.ErreurOral(t);

    /// <summary>Recharge l'onglet depuis l'état de la page.</summary>
    public abstract void Charger();

    /// <summary>Exécute une modification enregistrée ; une erreur est affichée sans fermer l'écran.</summary>
    protected bool Faire(Action a)
    {
        try { a(); return true; }
        catch (Exception ex) { Erreur(ex.Message); return false; }
    }

    protected static Dictionary<string, Eleve> ParId(IEnumerable<Eleve> eleves) => eleves.GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());

    protected void Exporter(string titre, string nom, string filtre, Action<string> produire)
    {
        try
        {
            var f = Documents.Enregistrer(titre, DocumentsOfficiels.NomFichier(nom), filtre, produire);
            if (f is null) return;
            Page.DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }
}

public sealed partial class LigneCandidatStage(CandidatStage c, Action<LigneCandidatStage> changer, Action<LigneCandidatStage> retirer) : ObservableObject
{
    public CandidatStage C { get; } = c;
    public string Nom { get => C.Nom; set { C.Nom = (value ?? "").ToUpperInvariant(); OnPropertyChanged(); changer(this); } }
    public string Prenom { get => C.Prenom; set { C.Prenom = value ?? ""; OnPropertyChanged(); changer(this); } }
    public string Classe { get => C.Classe; set { C.Classe = value ?? ""; OnPropertyChanged(); changer(this); } }
    public string Intitule { get => C.Intitule; set { C.Intitule = value ?? ""; OnPropertyChanged(); changer(this); } }

    [RelayCommand]
    private void Retirer() => retirer(this);
}

/// <summary>Emploi du temps lu dans un PDF Pronote, à vérifier avant enregistrement.</summary>
public sealed partial class EdtAVerifier : ObservableObject
{
    public required string Fichier { get; init; }
    public required int Page { get; init; }
    public required string Methode { get; init; }
    public required List<string> Alertes { get; init; }
    public required List<Choix> Enseignants { get; init; }
    public ObservableCollection<Choix> Creneaux { get; } = [];
    [ObservableProperty] private string _enseignant = "";

    public string Libelle => $"{Fichier} – page {Page}";
    public string Lecture => Methode == "aucune" ? "rien reconnu" : $"lecture {Methode}";
    public string Ton => Methode == "grille" ? "bon" : Methode == "liste" ? "info" : "mauvais";
    public string TexteAlertes => string.Join("\n", Alertes);
    public List<PlageHebdo> Plages { get; set; } = [];

    [RelayCommand]
    private void RetirerCreneau(Choix? c)
    {
        if (c is null) return;
        var i = Creneaux.IndexOf(c);
        if (i < 0) return;
        Creneaux.RemoveAt(i);
        Plages.RemoveAt(i);
    }
}

public sealed partial class LignePassageStage : ObservableObject
{
    private readonly OralStageViewModel _o;
    public PassageStage P { get; }
    public int Index { get; }
    public string Eleve { get; }
    public string Classe { get; }
    public string Intitule { get; }
    public bool Retire { get; }
    public List<Choix> Dates { get; }
    public List<string> Salles { get; }
    [ObservableProperty] private List<Choix> _choix1 = [];
    [ObservableProperty] private List<Choix> _choix2 = [];
    [ObservableProperty] private string? _alerte1;
    [ObservableProperty] private string? _alerte2;

    public LignePassageStage(OralStageViewModel o, PassageStage p, int index, CandidatStage? c, OralStage cfg, IReadOnlyList<Enseignant> enseignants)
    {
        _o = o; P = p; Index = index;
        Eleve = c is not null ? $"{c.Nom} {c.Prenom}" : "élève retiré";
        Retire = c is null;
        Classe = c?.Classe ?? "";
        Intitule = c?.Intitule ?? "";
        Dates = cfg.Dates.Append(p.Date).Distinct().Order(StringComparer.Ordinal).Select(d => new Choix(d, Texte.FrDate(d))).ToList();
        Salles = cfg.Rooms.Append(p.Room).Distinct().ToList();
        Choix1 = OutilsOraux.ChoixEnseignants(enseignants, Jure1);
        Choix2 = OutilsOraux.ChoixEnseignants(enseignants, Jure2);
    }

    public string Date { get => P.Date; set { if (value is null || value == P.Date) return; _o.Modifier(Index, p => p.Date = value); } }
    public string Heure
    {
        get => P.Start;
        set
        {
            if (OutilsOraux.Heure(value) is not { } h) { OnPropertyChanged(); return; }
            _o.Modifier(Index, p => { p.Start = h; p.End = OrauxExamen.Fmt(Inscriptions.MinutesSur(h) + _o.Cfg.Duration); });
        }
    }
    public string Salle { get => P.Room; set { if (value is null || value == P.Room) return; _o.Modifier(Index, p => p.Room = value); } }
    public string Jure1 { get => P.Jury.ElementAtOrDefault(0) ?? ""; set => FixerJure(0, value); }
    public string Jure2 { get => P.Jury.ElementAtOrDefault(1) ?? ""; set => FixerJure(1, value); }

    private void FixerJure(int j, string? v)
    {
        v ??= "";
        if ((P.Jury.ElementAtOrDefault(j) ?? "") == v) return;
        _o.Modifier(Index, p =>
        {
            var jury = new List<string> { p.Jury.ElementAtOrDefault(0) ?? "", p.Jury.ElementAtOrDefault(1) ?? "" };
            jury[j] = v;
            p.Jury = jury;
        });
    }

    public void Rafraichir(IReadOnlyList<Enseignant> enseignants)
    {
        OnPropertyChanged(string.Empty);
        Choix1 = OutilsOraux.ChoixEnseignants(enseignants, Jure1);
        Choix2 = OutilsOraux.ChoixEnseignants(enseignants, Jure2);
    }
}

/// <summary>Oral de stage (OralStage.tsx) : élèves de 3e et intitulés, horaires et salles, emplois du temps Pronote, planification et jurys.</summary>
public sealed partial class OralStageViewModel : OngletOral
{
    public OralStageViewModel(OrauxViewModel page) : base(page)
    {
        DatesEd = new EditeurDates(d => Enregistrer(c => c.Dates = d));
        PausesEd = new EditeurPauses(p => Enregistrer(c => c.Pauses = p), false);
        SallesEd = new EditeurSalles(r => Enregistrer(c => c.Rooms = r));
        JuresEd = new EditeurJures(j => Enregistrer(c => c.Jurors = j));
    }

    public OralStage Cfg { get; private set; } = new();
    private ResultatStage? _resultat;
    private List<PassageStage> Passages => _resultat?.Passages ?? Cfg.Passages;

    public EditeurDates DatesEd { get; }
    public EditeurPauses PausesEd { get; }
    public EditeurSalles SallesEd { get; }
    public EditeurJures JuresEd { get; }

    public ObservableCollection<LigneCandidatStage> Candidats { get; } = [];
    public ObservableCollection<LignePassageStage> Lignes { get; } = [];
    public ObservableCollection<EdtAVerifier> EdtLus { get; } = [];
    public ObservableCollection<string> NonPlaces { get; } = [];
    public ObservableCollection<StatTuile> Stats { get; } = [];
    public ObservableCollection<string> Charge { get; } = [];
    public ObservableCollection<Choix> EdtCreneaux { get; } = [];

    [ObservableProperty] private string _texteCandidats = "";
    [ObservableProperty] private string _alerteCandidats = "";
    [ObservableProperty] private int _manquants3e;
    [ObservableProperty] private string _debut = "";
    [ObservableProperty] private string _fin = "";
    [ObservableProperty] private string _duree = "";
    [ObservableProperty] private string _battement = "";
    [ObservableProperty] private string _capacite = "";
    [ObservableProperty] private bool _conserver;
    [ObservableProperty] private bool _aProposition;
    [ObservableProperty] private bool _aPassages;
    [ObservableProperty] private string _titrePlanning = "";
    [ObservableProperty] private string _edtMessage = "";
    [ObservableProperty] private List<Choix> _enseignants = [];
    [ObservableProperty] private Choix? _enseignantEdt;
    [ObservableProperty] private string _edtResume = "";
    [ObservableProperty] private string _jourCours = "1";
    [ObservableProperty] private string _debutCours = "08:00";
    [ObservableProperty] private string _finCours = "09:00";
    [ObservableProperty] private bool _aucunCours;
    [ObservableProperty] private bool _peutCalculer;

    public static readonly Choix[] JoursSemaine = [.. Enumerable.Range(1, 6).Select(d => new Choix(d.ToString(), Surveillance.NomJour(d)))];

    public override void Charger()
    {
        Cfg = E.Stage;
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        ChargerTout();
    }

    private void ChargerTout()
    {
        Candidats.Clear();
        foreach (var c in Cfg.Candidates.OrderBy(c => c.Classe, OrauxExamen.ComparerFrNum).ThenBy(c => c.Nom, OrauxExamen.ComparerFr))
            Candidats.Add(new LigneCandidatStage(c, _ => Enregistrer(null), RetirerCandidat));
        ChargerParametres();
        ChargerPlanning();
        Enseignants = [.. E.Enseignants.OrderBy(OutilsOraux.Nom, OrauxExamen.ComparerFr).Select(t => new Choix(t.Id, $"{OutilsOraux.Nom(t)} {((t.Edt ?? []).Count > 0 ? $"({(t.Edt ?? []).Count})" : "")}".Trim()))];
        EnseignantEdt = EnseignantEdt is null ? null : Enseignants.FirstOrDefault(x => x.Valeur == EnseignantEdt.Valeur);
        ChargerEdt();
    }

    private void ChargerParametres()
    {
        static string K(CandidatStage c) => $"{OrauxExamen.Norm(c.Nom)}|{OrauxExamen.Norm(c.Prenom)}";
        var connus = Cfg.Candidates.Select(K).ToHashSet();
        PeutCalculer = Modifiable && Cfg.Candidates.Count > 0;
        Manquants3e = E.Eleves.Count(s => OrauxExamen.Niveau(s.Classe) == "3e" && !connus.Contains($"{OrauxExamen.Norm(s.Nom)}|{OrauxExamen.Norm(s.Prenom)}"));
        TexteCandidats = $"{Cfg.Candidates.Count} élève(s). L'oral de stage concerne les élèves de 3e. Colonnes du fichier : Nom, Prénom, Classe, Intitulé du stage.";
        var hors3e = Cfg.Candidates.Where(c => c.Classe.Length > 0 && OrauxExamen.Niveau(c.Classe) != "3e").ToList();
        var sansTitre = Cfg.Candidates.Count(c => c.Intitule.Trim().Length == 0);
        AlerteCandidats = (hors3e.Count > 0 ? $"{hors3e.Count} élève(s) hors 3e ({string.Join(", ", hors3e.Take(3).Select(c => $"{c.Nom} {c.Classe}"))}). " : "")
            + (sansTitre > 0 ? $"{sansTitre} intitulé(s) de stage à compléter." : "");
        DatesEd.Charger(Cfg.Dates);
        PausesEd.Charger(Cfg.Pauses);
        SallesEd.Charger(E.C.Salles.Select(s => s.Nom), Cfg.Rooms);
        JuresEd.Charger(E.Enseignants, Cfg.Jurors ?? []);
        Debut = Cfg.StartTime; Fin = Cfg.EndTime; Duree = Cfg.Duration.ToString(); Battement = Cfg.Gap.ToString();
        var heures = OrauxExamen.HeuresStage(Cfg);
        Capacite = $"{heures.Count} passage(s) par salle et par jour ({heures.FirstOrDefault()?.Start ?? "–"} → {heures.LastOrDefault()?.End ?? "–"}), soit {heures.Count * Cfg.Rooms.Count * Cfg.Dates.Count} place(s) pour {Cfg.Candidates.Count} élève(s).";
    }

    private void ChargerPlanning()
    {
        var cand = Cfg.Candidates.GroupBy(c => c.Id).ToDictionary(g => g.Key, g => g.First());
        Lignes.Clear();
        var ps = Passages;
        for (var i = 0; i < ps.Count; i++) Lignes.Add(new LignePassageStage(this, ps[i], i, cand.GetValueOrDefault(ps[i].CandidateId), Cfg, E.Enseignants));
        AlertesJures();
        Statistiques();
    }

    private void Statistiques()
    {
        var ps = Passages;
        APassages = ps.Count > 0;
        OnPropertyChanged(nameof(AConvocations));
        OnPropertyChanged(nameof(TexteConvocations));
        TitrePlanning = _resultat is not null ? "Planning proposé (non appliqué)" : "Planning de l'oral de stage";
        var charge = new Dictionary<string, (int N, int Min)>();
        foreach (var p in ps)
            foreach (var n in p.Jury.Where(x => x.Length > 0))
            {
                var c = charge.GetValueOrDefault(n);
                charge[n] = (c.N + 1, c.Min + Inscriptions.MinutesSur(p.End) - Inscriptions.MinutesSur(p.Start));
            }
        Charge.Clear();
        foreach (var (n, v) in charge.OrderByDescending(kv => kv.Value.Min)) Charge.Add($"{n} : {v.N} passage(s), {OutilsOraux.Heures(v.Min)}");
        var planifies = ps.Select(p => p.CandidateId).Distinct().Count();
        Stats.Clear();
        Stats.Add(new StatTuile("Élèves", Cfg.Candidates.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Planifiés", planifies.ToString(), "", planifies >= Cfg.Candidates.Count && Cfg.Candidates.Count > 0 ? "bon" : "attention"));
        Stats.Add(new StatTuile("Jurés mobilisés", charge.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Charge min / max", charge.Count > 0 ? $"{OutilsOraux.Heures(charge.Values.Min(v => v.Min))} / {OutilsOraux.Heures(charge.Values.Max(v => v.Min))}" : "–", "", ""));
    }

    /// <summary>Conflits des jurés d'un passage (conflictOf) : disponibilité, emploi du temps, double affectation.</summary>
    private void AlertesJures()
    {
        var env = E.Env("stage");
        var ps = Passages;
        string? Conflit(PassageStage p, string name, int idx)
        {
            if (string.IsNullOrEmpty(name)) return null;
            var t = E.Enseignants.FirstOrDefault(x => OutilsOraux.Nom(x) == name);
            if (t is null) return "Enseignant inconnu";
            var w = new Plage(p.Date, Inscriptions.MinutesSur(p.Start), Inscriptions.MinutesSur(p.End));
            if (OrauxExamen.ConflitJure(t, w, env, true) is { } c) return c;
            var other = ps.Where((q, k) => k != idx && q.Date == p.Date && q.Room != p.Room && q.Jury.Any(n => OrauxExamen.MemeNom(n, name))
                && Math.Max(Inscriptions.MinutesSur(q.Start), w.Debut) < Math.Min(Inscriptions.MinutesSur(q.End), w.Fin)).FirstOrDefault();
            if (other is not null) return $"Déjà juré salle {other.Room} à {other.Start}";
            if (p.Jury.Count(n => OrauxExamen.MemeNom(n, name)) > 1) return "Deux fois dans le même jury";
            return null;
        }
        foreach (var l in Lignes)
        {
            l.Alerte1 = Conflit(l.P, l.Jure1, l.Index);
            l.Alerte2 = Conflit(l.P, l.Jure2, l.Index);
        }
    }

    /// <summary>Modifie un passage : dans la proposition si elle est en cours, sinon enregistré.</summary>
    public void Modifier(int index, Action<PassageStage> f)
    {
        var ps = Passages;
        if (index < 0 || index >= ps.Count) return;
        f(ps[index]);
        if (_resultat is null && !Enregistrer(null, recharger: false)) return;
        Lignes[index].Rafraichir(E.Enseignants);
        AlertesJures();
        Statistiques();
    }

    private bool Enregistrer(Action<OralStage>? f, string? action = null, string details = "", bool recharger = true)
    {
        if (!Modifiable) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        f?.Invoke(Cfg);
        if (!Faire(() => AppServices.Oraux.EnregistrerStage(Cfg, action, details))) return false;
        if (recharger) Page.PlusTard(() => { ChargerParametres(); if (f is not null) ChargerPlanning(); });
        Page.Compteurs();
        return true;
    }

    partial void OnDebutChanged(string value) { if (OutilsOraux.Heure(value) is { } h && h != Cfg.StartTime) Enregistrer(c => c.StartTime = h); }
    partial void OnFinChanged(string value) { if (OutilsOraux.Heure(value) is { } h && h != Cfg.EndTime) Enregistrer(c => c.EndTime = h); }
    partial void OnDureeChanged(string value) { var n = Math.Max(5, OutilsOraux.Entier(value, 5)); if (n != Cfg.Duration) Enregistrer(c => c.Duration = n); }
    partial void OnBattementChanged(string value) { var n = Math.Max(0, OutilsOraux.Entier(value, 0)); if (n != Cfg.Gap) Enregistrer(c => c.Gap = n); }

    /* ------------------------------------------------------------------ candidats */

    private void RetirerCandidat(LigneCandidatStage l)
    {
        if (!Dialogues.Confirmer($"Retirer {l.C.Nom} {l.C.Prenom} de l'oral de stage ?")) return;
        if (Enregistrer(c => { c.Candidates.Remove(l.C); c.Passages = c.Passages.Where(p => p.CandidateId != l.C.Id).ToList(); })) Candidats.Remove(l);
    }

    [RelayCommand]
    private void Reprendre3e()
    {
        static string K(string n, string p) => $"{OrauxExamen.Norm(n)}|{OrauxExamen.Norm(p)}";
        var connus = Cfg.Candidates.Select(c => K(c.Nom, c.Prenom)).ToHashSet();
        var manquants = E.Eleves.Where(s => OrauxExamen.Niveau(s.Classe) == "3e" && !connus.Contains(K(s.Nom, s.Prenom))).ToList();
        if (manquants.Count == 0) return;
        if (Enregistrer(c => c.Candidates.AddRange(manquants.Select(s => new CandidatStage { Id = s.Id, Nom = s.Nom, Prenom = s.Prenom, Classe = s.Classe, Intitule = "", DateNaissance = s.DateNaissance })),
            "Oral de stage : reprise des élèves de 3e", $"{manquants.Count} élève(s)"))
            ChargerTout();
    }

    [RelayCommand]
    private void AjouterEleve()
    {
        if (Enregistrer(c => c.Candidates.Add(new CandidatStage { Id = $"st-{DateTimeOffset.Now.ToUnixTimeMilliseconds():x}" }))) ChargerTout();
    }

    [RelayCommand]
    private void ImporterListe() => Page.AllerImportStage();

    /* ------------------------------------------------------------------ emplois du temps */

    private void ChargerEdt()
    {
        EdtCreneaux.Clear();
        var t = EnseignantEdt is null ? null : E.Enseignants.FirstOrDefault(x => x.Id == EnseignantEdt.Valeur);
        foreach (var s in t?.Edt ?? []) EdtCreneaux.Add(new Choix($"{EdtCreneaux.Count}", $"{Surveillance.NomJour(s.Weekday)} {s.Start}-{s.End}{(string.IsNullOrEmpty(s.Label) ? "" : $" {s.Label}")}"));
        AucunCours = t is not null && EdtCreneaux.Count == 0;
        EdtResume = $"{E.Enseignants.Count(x => (x.Edt ?? []).Count > 0)} / {E.Enseignants.Count} enseignant(s) ont un emploi du temps enregistré.";
    }

    partial void OnEnseignantEdtChanged(Choix? value) => ChargerEdt();

    [RelayCommand]
    private void LirePdf()
    {
        var fichiers = Dialogues.OuvrirPlusieurs("PDF d'emploi du temps (Pronote)", "Document PDF (*.pdf)|*.pdf");
        if (fichiers is not { Length: > 0 }) return;
        EdtMessage = "Lecture des PDF…";
        EdtLus.Clear();
        var noms = E.Enseignants.Select(t => new NomEnseignantPdf(t.Nom, t.Prenom, OutilsOraux.Nom(t))).ToList();
        try
        {
            foreach (var f in fichiers)
                foreach (var r in Pronote.Analyser(LecturePdf.Pages(f), noms))
                {
                    var choix = OutilsOraux.ChoixEnseignants(E.Enseignants, r.Enseignant);
                    var v = new EdtAVerifier { Fichier = System.IO.Path.GetFileName(f), Page = r.Page, Methode = r.Methode, Alertes = r.Alertes, Enseignants = choix, Enseignant = r.Enseignant ?? "", Plages = r.Creneaux };
                    foreach (var s in r.Creneaux) v.Creneaux.Add(new Choix("", $"{Surveillance.NomJour(s.Weekday)} {s.Start}-{s.End}"));
                    EdtLus.Add(v);
                }
            EdtMessage = $"{EdtLus.Count} emploi(s) du temps lu(s) : vérifiez l'enseignant et les créneaux avant d'enregistrer.";
        }
        catch (Exception ex)
        {
            EdtMessage = $"Lecture impossible : {ex.Message}. Vérifiez qu'il s'agit d'un PDF exporté de Pronote (et non d'un document scanné).";
        }
    }

    [RelayCommand]
    private void IgnorerEdt(EdtAVerifier? v) { if (v is not null) EdtLus.Remove(v); }

    [RelayCommand]
    private void EnregistrerEdt()
    {
        var ok = EdtLus.Where(r => r.Enseignant.Length > 0 && r.Plages.Count > 0).ToList();
        if (ok.Count == 0) { Dialogues.Information("Associez chaque emploi du temps à un enseignant."); return; }
        var lus = ok.Select(r => (Id: E.Enseignants.FirstOrDefault(t => OutilsOraux.Nom(t) == r.Enseignant)?.Id ?? "", Nom: r.Enseignant, r.Plages)).Where(x => x.Id.Length > 0).ToList();
        if (!Faire(() => AppServices.Oraux.ImporterEdt(lus))) return;
        EdtLus.Clear();
        EdtMessage = $"{ok.Count} emploi(s) du temps enregistré(s).";
        Page.Recharger();
    }

    [RelayCommand]
    private void AjouterCours()
    {
        var t = EnseignantEdt is null ? null : E.Enseignants.FirstOrDefault(x => x.Id == EnseignantEdt.Valeur);
        if (t is null) return;
        if (OutilsOraux.Heure(DebutCours) is not { } d || OutilsOraux.Heure(FinCours) is not { } f || string.CompareOrdinal(f, d) <= 0) { Erreur("Heures du cours invalides (fin après le début)."); return; }
        var l = (t.Edt ?? []).Append(new PlageHebdo { Weekday = OutilsOraux.Entier(JourCours, 1), Start = d, End = f }).ToList();
        if (Faire(() => AppServices.Oraux.FixerEdt(t.Id, l))) Page.Recharger();
    }

    [RelayCommand]
    private void RetirerCours(Choix? c)
    {
        var t = EnseignantEdt is null ? null : E.Enseignants.FirstOrDefault(x => x.Id == EnseignantEdt.Valeur);
        if (t is null || c is null) return;
        var i = EdtCreneaux.IndexOf(c);
        var l = (t.Edt ?? []).Where((_, k) => k != i).ToList();
        if (Faire(() => AppServices.Oraux.FixerEdt(t.Id, l))) Page.Recharger();
    }

    /* ------------------------------------------------------------------ planification */

    [RelayCommand]
    private void Calculer()
    {
        _resultat = OrauxExamen.PlanifierStage(Cfg, E.Env("stage"), Conserver);
        AProposition = true;
        var cand = Cfg.Candidates.GroupBy(c => c.Id).ToDictionary(g => g.Key, g => g.First());
        NonPlaces.Clear();
        foreach (var u in _resultat.NonPlaces) NonPlaces.Add($"{(cand.GetValueOrDefault(u.Id) is { } c ? $"{c.Nom} {c.Prenom}" : u.Id)} : {u.Motif}");
        foreach (var m in _resultat.Incomplets) NonPlaces.Add(m);
        ChargerPlanning();
        Info($"Proposition : {_resultat.Passages.Count} passage(s). Rien n'est enregistré avant « Appliquer ».");
    }

    [RelayCommand]
    private void Annuler()
    {
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        ChargerPlanning();
    }

    [RelayCommand]
    private void Appliquer()
    {
        if (_resultat is null) return;
        var ps = _resultat.Passages;
        if (!Enregistrer(c => c.Passages = ps, "Planification de l'oral de stage", $"{ps.Count} passage(s)")) return;
        Annuler();
        Info("Planning de l'oral de stage enregistré.");
    }

    [RelayCommand]
    private void Excel() => Exporter("Oral de stage (Excel)", "Oral_de_stage.xlsx", Documents.FiltreExcel, f => DocumentsOraux.StageExcel(f, Cfg, Passages));

    [RelayCommand]
    private void PlanningPdf() => Exporter("Oral de stage – planning", "Oral_de_stage.pdf", Documents.FiltrePdf, f => DocumentsOraux.StagePdf(f, AppServices.DocumentsSession.Charger().Entete, Cfg, Passages));

    [RelayCommand]
    private void ConvocationsEleves() => Page.ProduireDocument("Convocations à l'oral de stage", $"Convocations_oral_stage_eleves_{E.SessionId}.pdf",
        (d, f) => DocumentsOfficiels.ConvocationsOralStageEleves(d, f), "Aucun élève n'a de passage à l'oral de stage.");

    [RelayCommand]
    private void ConvocationsJures() => Page.ProduireDocument("Convocations des jurés de l'oral de stage", $"Convocations_oral_stage_jures_{E.SessionId}.pdf",
        (d, f) => DocumentsOfficiels.ConvocationsOralStageJures(d, f), "Aucun juré n'est désigné dans le planning de l'oral de stage.");

    public bool AConvocations => Cfg.Passages.Count > 0;
    public string TexteConvocations => $"Oral de stage (3e) : {Cfg.Passages.Count} passage(s) planifié(s)";
}
