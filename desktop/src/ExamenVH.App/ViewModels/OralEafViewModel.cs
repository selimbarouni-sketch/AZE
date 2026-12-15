using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed record LigneJourneeType(bool Pause, string Texte, string Accueil, string Preparation, string Passage);

public sealed partial class LigneJuryEaf : ObservableObject
{
    private readonly OralEafViewModel _o;
    public JuryEaf J { get; }
    public string Titre { get; }
    public List<string> Salles { get; }
    public List<Choix> Examinateurs { get; }
    public ObservableCollection<CaseChoix> Dates { get; } = [];
    [ObservableProperty] private string? _alerte;

    public LigneJuryEaf(OralEafViewModel o, JuryEaf j, int k, IEnumerable<string> salles, IReadOnlyList<Enseignant> enseignants, IEnumerable<string> datesConfig, string? alerte)
    {
        _o = o; J = j; Titre = $"Jury {k + 1}"; _alerte = alerte;
        Salles = new[] { "" }.Concat(salles.Append(j.Room).Where(x => x.Length > 0).Distinct()).ToList();
        Examinateurs = OutilsOraux.ChoixEnseignants(enseignants, j.Examiner, Disciplines.EstProfFrancais);
        foreach (var d in datesConfig.Order(StringComparer.Ordinal))
            Dates.Add(new CaseChoix(d, Texte.FrDate(d), j.Dates.Contains(d), c => _o.ModifierJury(J, x => x.Dates = c.Coche ? x.Dates.Append(c.Valeur).Order(StringComparer.Ordinal).ToList() : x.Dates.Where(y => y != c.Valeur).ToList())));
    }

    public string Salle { get => J.Room; set { if ((value ?? "") != J.Room) _o.ModifierJury(J, x => x.Room = value ?? ""); } }
    public string Examinateur { get => J.Examiner; set { if ((value ?? "") != J.Examiner) _o.ModifierJury(J, x => x.Examiner = value ?? ""); } }

    [RelayCommand]
    private void Supprimer() => _o.SupprimerJury(J);
}

public sealed partial class LigneCreneauEaf : ObservableObject
{
    private readonly OralEafViewModel _o;
    private readonly JuryEaf _j;
    private readonly string _date;
    public bool Pause { get; }
    public string TextePause { get; } = "";
    public string Passage { get; } = "";
    public string Accueil { get; } = "";
    public string Preparation { get; } = "";
    public string NeLe { get; } = "";
    public string Salle { get; } = "";
    public List<Choix> Eleves { get; } = [];
    public string NomAutomation => $"Élève {Passage}";
    private readonly string _eleve = "";

    public LigneCreneauEaf(OralEafViewModel o, JuryEaf j, string date, LigneEaf r, OralEaf cfg, IReadOnlyDictionary<string, Eleve> parId, List<Choix> eleves)
    {
        _o = o; _j = j; _date = date;
        Pause = r.Pause;
        if (r.Pause) { TextePause = $"{r.Libelle} : {r.Debut} – {r.Fin}"; return; }
        var t = OrauxExamen.HorairesPassageEaf(cfg, r.Passage);
        Passage = t.Passage; Accueil = t.Accueil; Preparation = t.Prep; Salle = j.Room;
        _eleve = r.P?.StudentId ?? "";
        NeLe = Plages.FrDateShort(r.P is null ? null : parId.GetValueOrDefault(r.P.StudentId)?.DateNaissance);
        Eleves = eleves.Select(c => c.Valeur.Length > 0 && c.Valeur != _eleve && o.EstPlace(c.Valeur) ? new Choix(c.Valeur, c.Libelle + " – déjà placé") : c).ToList();
    }

    public string Eleve { get => _eleve; set { if ((value ?? "") != _eleve) _o.Affecter(_j, _date, Passage, value ?? ""); } }
}

public sealed class GroupeEaf
{
    public required string Titre { get; init; }
    public bool Proposition { get; init; }
    public List<LigneCreneauEaf> Lignes { get; init; } = [];
}

/// <summary>Oral de français (OralEaf.tsx) : horaires, journée type, jurys (professeurs de français), répartition équilibrée, plannings par jury.</summary>
public sealed partial class OralEafViewModel : OngletOral
{
    public OralEafViewModel(OrauxViewModel page) : base(page)
    {
        DatesEd = new EditeurDates(dates => Enregistrer(c =>
        {
            c.Dates = dates;
            foreach (var j in c.Juries) { var f = j.Dates.Where(dates.Contains).ToList(); j.Dates = f.Count > 0 ? f : [.. dates]; }
        }));
        PausesEd = new EditeurPauses(p => Enregistrer(c => c.Pauses = p), true);
    }

    public OralEaf Cfg { get; private set; } = new();
    private ResultatEaf? _resultat;
    private List<PassageEaf> Passages => _resultat?.Passages ?? Cfg.Passages;

    public EditeurDates DatesEd { get; }
    public EditeurPauses PausesEd { get; }
    public ObservableCollection<LigneJourneeType> JourneeType { get; } = [];
    public ObservableCollection<LigneJuryEaf> Jurys { get; } = [];
    public ObservableCollection<GroupeEaf> Groupes { get; } = [];
    public ObservableCollection<string> Messages { get; } = [];
    public ObservableCollection<string> NonPlaces { get; } = [];
    public ObservableCollection<StatTuile> Stats { get; } = [];

    [ObservableProperty] private string _accueil = "";
    [ObservableProperty] private string _fin = "";
    [ObservableProperty] private string _intervalle = "";
    [ObservableProperty] private string _avantPrep = "";
    [ObservableProperty] private string _preparation = "";
    [ObservableProperty] private string _passage = "";
    [ObservableProperty] private string _titreJourneeType = "";
    [ObservableProperty] private string _nbJurys = "3";
    [ObservableProperty] private string _texteFrancais = "";
    [ObservableProperty] private bool _aucunJury;
    [ObservableProperty] private bool _peutRepartir;
    [ObservableProperty] private bool _conserver;
    [ObservableProperty] private bool _aProposition;
    [ObservableProperty] private bool _aPassages;

    private HashSet<string> _places = [];
    public bool EstPlace(string id) => _places.Contains(id);

    public override void Charger()
    {
        Cfg = E.Eaf;
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        Messages.Clear();
        ChargerTout();
    }

    private void ChargerTout()
    {
        DatesEd.Charger(Cfg.Dates);
        PausesEd.Charger(Cfg.Pauses);
        Accueil = Cfg.FirstAccueil; Fin = Cfg.EndTime; Intervalle = Cfg.Interval.ToString(); AvantPrep = Cfg.AccueilBefore.ToString();
        Preparation = Cfg.Prep.ToString(); Passage = Cfg.Passage.ToString();
        var heures = OrauxExamen.HeuresEaf(Cfg);
        TitreJourneeType = $"Journée type d'un examinateur ({heures.Count} candidats)";
        JourneeType.Clear();
        for (var k = 0; k < heures.Count; k++)
        {
            var t = heures[k];
            var x = OrauxExamen.HorairesPassageEaf(Cfg, t);
            var pz = k > 0 ? Cfg.Pauses.FirstOrDefault(p => Inscriptions.MinutesSur(p.Start) >= Inscriptions.MinutesSur(heures[k - 1]) + Cfg.Passage - 1 && Inscriptions.MinutesSur(p.Start) < Inscriptions.MinutesSur(t)) : null;
            if (pz is not null) JourneeType.Add(new LigneJourneeType(true, $"{(string.IsNullOrEmpty(pz.Label) ? "Pause" : pz.Label)} : {pz.Start} – {pz.End}", "", "", ""));
            JourneeType.Add(new LigneJourneeType(false, "", x.Accueil, $"{x.Prep} – {x.Passage}", $"{x.Passage} – {x.Fin}"));
        }
        TexteFrancais = $"{E.Enseignants.Count(Disciplines.EstProfFrancais)} professeur(s) de français dans la liste. Seuls les professeurs de français peuvent être examinateurs.";
        ChargerJurys();
        ChargerRepartition();
    }

    private void ChargerJurys()
    {
        var env = E.Env("eaf");
        Jurys.Clear();
        for (var k = 0; k < Cfg.Juries.Count; k++)
            Jurys.Add(new LigneJuryEaf(this, Cfg.Juries[k], k, E.C.Salles.Select(r => r.Nom), E.Enseignants, Cfg.Dates, AlerteExaminateur(Cfg.Juries[k], env)));
        AucunJury = Jurys.Count == 0;
        PeutRepartir = Modifiable && Jurys.Count > 0;
    }

    private string? AlerteExaminateur(JuryEaf j, EnvOral env)
    {
        if (string.IsNullOrEmpty(j.Examiner)) return null;
        var t = E.Enseignants.FirstOrDefault(x => OutilsOraux.Nom(x) == j.Examiner);
        if (t is null) return "Enseignant inconnu";
        if (!Disciplines.EstProfFrancais(t)) return "Pas professeur de français";
        foreach (var d in j.Dates)
            foreach (var p in Passages.Where(p => p.JuryId == j.Id && p.Date == d))
            {
                var s = Inscriptions.MinutesSur(p.Passage);
                if (OrauxExamen.ConflitJure(t, new Plage(d, s, s + Cfg.Passage), env) is { } c) return $"{Texte.FrDate(d)} {p.Passage} : {c}";
            }
        return null;
    }

    private void ChargerRepartition()
    {
        var candidats = OrauxExamen.CandidatsEaf(E.Eleves);
        var parId = ParId(E.Eleves);
        _places = Passages.Select(p => p.StudentId).ToHashSet();
        var heures = OrauxExamen.HeuresEaf(Cfg);
        var capacite = Cfg.Juries.Sum(j => j.Dates.Count * heures.Count);
        Stats.Clear();
        Stats.Add(new StatTuile("Candidats (Première)", candidats.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Placés", _places.Count.ToString(), "", _places.Count >= candidats.Count && candidats.Count > 0 ? "bon" : "attention"));
        Stats.Add(new StatTuile("Places disponibles", capacite.ToString(), "", capacite >= candidats.Count ? "bon" : "mauvais"));
        Stats.Add(new StatTuile("Jurys", Cfg.Juries.Count.ToString(), "", ""));
        APassages = Passages.Count > 0;
        var choix = new List<Choix> { new("", "— libre —") };
        choix.AddRange(candidats.OrderBy(c => c.Nom, OrauxExamen.ComparerFr).Select(c => new Choix(c.Id, $"{c.Nom} {c.Prenom} ({c.Classe})")));
        Groupes.Clear();
        foreach (var j in Cfg.Juries)
            foreach (var d in j.Dates.Order(StringComparer.Ordinal))
            {
                var rows = DocumentsOraux.LignesJuryEaf(Cfg, Passages, j, d, true);
                if (rows.Count == 0) continue;
                Groupes.Add(new GroupeEaf
                {
                    Titre = $"{Texte.FrDate(d)} – salle {(string.IsNullOrEmpty(j.Room) ? "?" : j.Room)} – examinateur : {(string.IsNullOrEmpty(j.Examiner) ? "à désigner" : j.Examiner)}",
                    Proposition = _resultat is not null,
                    Lignes = rows.Select(r => new LigneCreneauEaf(this, j, d, r, Cfg, parId, choix)).ToList(),
                });
            }
    }

    private bool Enregistrer(Action<OralEaf> f, string? action = null)
    {
        if (!Modifiable) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        f(Cfg);
        if (!Faire(() => AppServices.Oraux.EnregistrerEaf(Cfg, action))) return false;
        Page.Compteurs();
        Page.PlusTard(ChargerTout);
        return true;
    }

    partial void OnAccueilChanged(string value) { if (OutilsOraux.Heure(value) is { } h && h != Cfg.FirstAccueil) Enregistrer(c => c.FirstAccueil = h); }
    partial void OnFinChanged(string value) { if (OutilsOraux.Heure(value) is { } h && h != Cfg.EndTime) Enregistrer(c => c.EndTime = h); }
    partial void OnIntervalleChanged(string value) { var n = Math.Max(5, OutilsOraux.Entier(value, 5)); if (n != Cfg.Interval) Enregistrer(c => c.Interval = n); }
    partial void OnAvantPrepChanged(string value) { var n = Math.Max(0, OutilsOraux.Entier(value, 0)); if (n != Cfg.AccueilBefore) Enregistrer(c => c.AccueilBefore = n); }
    partial void OnPreparationChanged(string value) { var n = Math.Max(0, OutilsOraux.Entier(value, 0)); if (n != Cfg.Prep) Enregistrer(c => c.Prep = n); }
    partial void OnPassageChanged(string value) { var n = Math.Max(5, OutilsOraux.Entier(value, 5)); if (n != Cfg.Passage) Enregistrer(c => c.Passage = n); }

    public void ModifierJury(JuryEaf j, Action<JuryEaf> f) => Enregistrer(_ => f(j));

    public void SupprimerJury(JuryEaf j)
    {
        if (!Dialogues.Confirmer("Supprimer ce jury et ses passages ?")) return;
        Enregistrer(c => { c.Juries.Remove(j); c.Passages = c.Passages.Where(p => p.JuryId != j.Id).ToList(); });
    }

    [RelayCommand]
    private void AjouterJury() => Enregistrer(c => c.Juries.Add(new JuryEaf { Id = $"eaf-{DateTimeOffset.Now.ToUnixTimeMilliseconds():x}", Dates = [.. c.Dates] }));

    [RelayCommand]
    private void Proposer()
    {
        var n = Math.Clamp(OutilsOraux.Entier(NbJurys, 1), 1, 20);
        var salles = E.C.Salles.Where(x => x.IsSpecial != true).Select(x => x.Nom).Where(s => !Cfg.Juries.Any(j => j.Room == s)).ToList();
        var (juries, alertes) = OrauxExamen.ProposerJurysEaf(Cfg, E.Env("eaf"), n, salles);
        if (Cfg.Juries.Count > 0 && !Dialogues.Confirmer("Remplacer les jurys actuels par une proposition automatique ?")) return;
        if (!Enregistrer(c => { c.Juries = juries; c.Passages = []; }, "Proposition de jurys d'EAF")) return;
        Messages.Clear();
        foreach (var m in alertes) Messages.Add(m);
    }

    [RelayCommand]
    private void Repartir()
    {
        _resultat = OrauxExamen.PlanifierEaf(Cfg, E.Eleves, E.Env("eaf"), Conserver);
        AProposition = true;
        Messages.Clear();
        foreach (var m in _resultat.Alertes) Messages.Add(m);
        var parId = ParId(E.Eleves);
        NonPlaces.Clear();
        foreach (var u in _resultat.NonPlaces) NonPlaces.Add($"{(parId.GetValueOrDefault(u.Id) is { } s ? $"{s.Nom} {s.Prenom} ({s.Classe})" : u.Id)} : {u.Motif}");
        ChargerJurys();
        ChargerRepartition();
        Info($"Proposition : {_resultat.Passages.Count} passage(s). Rien n'est enregistré avant « Appliquer ».");
    }

    [RelayCommand]
    private void Annuler()
    {
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        ChargerJurys();
        ChargerRepartition();
    }

    [RelayCommand]
    private void Appliquer()
    {
        if (_resultat is null) return;
        var ps = _resultat.Passages;
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        if (Enregistrer(c => c.Passages = ps, "Planification de l'oral de français (EAF)")) Info("Planning de l'oral de français enregistré.");
    }

    /// <summary>Choix d'un élève pour un créneau ; l'élève remplacé prend l'ancien créneau de l'élève déplacé (échange).</summary>
    public void Affecter(JuryEaf j, string date, string passage, string eleveId)
    {
        var ps = Passages;
        var list = ps.Where(p => !(p.JuryId == j.Id && p.Date == date && p.Passage == passage)).ToList();
        var current = ps.FirstOrDefault(p => p.JuryId == j.Id && p.Date == date && p.Passage == passage);
        if (eleveId.Length > 0)
        {
            var prev = list.FirstOrDefault(p => p.StudentId == eleveId);
            list = list.Where(p => p.StudentId != eleveId).ToList();
            if (prev is not null && current is not null) list.Add(new PassageEaf { StudentId = current.StudentId, JuryId = prev.JuryId, Date = prev.Date, Passage = prev.Passage });
            list.Add(new PassageEaf { StudentId = eleveId, JuryId = j.Id, Date = date, Passage = passage });
        }
        if (_resultat is not null)
        {
            _resultat = _resultat with { Passages = list };
            Page.PlusTard(() => { ChargerJurys(); ChargerRepartition(); });
        }
        else Enregistrer(c => c.Passages = list);
    }

    [RelayCommand]
    private void Excel() => Exporter("Planning de l'oral EAF (Excel)", "Planning_oral_EAF.xlsx", Documents.FiltreExcel, f => DocumentsOraux.EafExcel(f, Cfg, Passages, ParId(E.Eleves)));

    [RelayCommand]
    private void Imprimer() => Exporter("Planning EAF – oral", "Planning_EAF_oral.pdf", Documents.FiltrePdf, f => DocumentsOraux.EafPdf(f, AppServices.DocumentsSession.Charger().Entete, Cfg, Passages, ParId(E.Eleves)));
}
