using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed class LigneLangueDnb(OralDnbViewModel o, Eleve s)
{
    public Eleve S { get; } = s;
    public string Nom => $"{S.Nom} {S.Prenom}";
    public string Classe => S.Classe;
    public string NomAutomation => $"Langue de {S.Nom}";
    public static string[] Langues => Disciplines.Langues;
    public string Langue { get => OrauxExamen.Langue(S); set { if (!string.IsNullOrEmpty(value) && value != OrauxExamen.Langue(S)) o.FixerLangue(S, value); } }
}

public sealed partial class FiltreLangue(string valeur, string libelle, bool actif) : ObservableObject
{
    public string Valeur { get; } = valeur;
    public string Libelle { get; } = libelle;
    public bool Actif { get; } = actif;
}

public sealed class LigneCreneauDnb(OralDnbViewModel o, int index, CreneauDnb c)
{
    public int Index { get; } = index;
    public string Libelle => OrauxExamen.LibelleCreneau(c);
    public string Debut { get => c.Start; set { if (OutilsOraux.Heure(value) is { } h && h != c.Start) o.ModifierCreneau(Index, x => x.Start = h); } }
    public string Fin { get => c.End; set { if (OutilsOraux.Heure(value) is { } h && h != c.End) o.ModifierCreneau(Index, x => x.End = h); } }
}

public sealed class LigneEleveDnb(OralDnbViewModel o, string eleveId, string nom, string classe, string langue, string cle, List<Choix> cellules)
{
    public string Nom { get; } = nom;
    public string Classe { get; } = classe;
    public string Langue { get; } = langue;
    public bool Etrangere => Langue.Length > 0 && Langue != "français";
    public List<Choix> Cellules { get; } = cellules;
    public string Cellule { get => cle; set { if ((value ?? "") != cle) o.Deplacer(eleveId, value ?? ""); } }
}

public sealed class GroupeDnb
{
    private readonly OralDnbViewModel _o;
    public string Cle { get; }
    public string Jour { get; init; } = "";
    public string Creneau { get; init; } = "";
    public string Salle { get; init; } = "";
    public List<Choix> Choix1 { get; init; } = [];
    public List<Choix> Choix2 { get; init; } = [];
    public string? Alerte1 { get; init; }
    public string? Alerte2 { get; init; }
    public string? LanguesManquantes { get; init; }
    public List<LigneEleveDnb> Eleves { get; init; } = [];
    private readonly List<string> _jures;

    public GroupeDnb(OralDnbViewModel o, string cle, List<string> jures) { _o = o; Cle = cle; _jures = jures; }

    public string Jure1 { get => _jures.ElementAtOrDefault(0) ?? ""; set { if ((value ?? "") != Jure1) _o.FixerJure(Cle, 0, value ?? ""); } }
    public string Jure2 { get => _jures.ElementAtOrDefault(1) ?? ""; set { if ((value ?? "") != Jure2) _o.FixerJure(Cle, 1, value ?? ""); } }
}

/// <summary>Oral du DNB (OralDnb.tsx) : langue de présentation, dates, créneaux et salles, groupes et jurys de deux enseignants.</summary>
public sealed partial class OralDnbViewModel : OngletOral
{
    public OralDnbViewModel(OrauxViewModel page) : base(page)
    {
        DatesEd = new EditeurDates(d => Enregistrer(c => c.Dates = d));
        SallesEd = new EditeurSalles(r => Enregistrer(c => c.Rooms = r));
        JuresEd = new EditeurJures(j => Enregistrer(c => c.Jurors = j));
    }

    public OralDnb Cfg { get; private set; } = new();
    private ResultatDnb? _resultat;
    private List<PassageDnb> Passages => _resultat?.Passages ?? Cfg.Passages;
    private Dictionary<string, List<string>> Juries => _resultat?.Juries ?? Cfg.Juries;

    public EditeurDates DatesEd { get; }
    public EditeurSalles SallesEd { get; }
    public EditeurJures JuresEd { get; }
    public ObservableCollection<FiltreLangue> Filtres { get; } = [];
    public ObservableCollection<LigneLangueDnb> Langues { get; } = [];
    public ObservableCollection<LigneCreneauDnb> Creneaux { get; } = [];
    public ObservableCollection<GroupeDnb> Groupes { get; } = [];
    public ObservableCollection<LigneEleveDnb> SansPassage { get; } = [];
    public ObservableCollection<string> Messages { get; } = [];
    public ObservableCollection<string> NonPlaces { get; } = [];
    public ObservableCollection<StatTuile> Stats { get; } = [];
    public ObservableCollection<string> Charge { get; } = [];

    [ObservableProperty] private string _filtre = "tous";
    [ObservableProperty] private string _texteEleves = "";
    [ObservableProperty] private string _tailleGroupe = "4";
    [ObservableProperty] private string _capacite = "";
    [ObservableProperty] private bool _conserverJurys;
    [ObservableProperty] private bool _aProposition;
    [ObservableProperty] private bool _aPassages;
    [ObservableProperty] private bool _aCandidats;
    [ObservableProperty] private bool _peutCalculer;
    [ObservableProperty] private string _titrePlanning = "";
    [ObservableProperty] private string _textePlanification = "";

    private List<Eleve> _candidats = [];

    public override void Charger()
    {
        Cfg = E.Dnb;
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        Messages.Clear();
        ChargerTout();
    }

    private void ChargerTout()
    {
        _candidats = OrauxExamen.CandidatsDnb(E.Eleves).OrderBy(s => s.Classe, OrauxExamen.ComparerFrNum).ThenBy(s => s.Nom, OrauxExamen.ComparerFr).ToList();
        ACandidats = _candidats.Count > 0;
        PeutCalculer = Modifiable && ACandidats;
        ChargerLangues();
        DatesEd.Charger(Cfg.Dates);
        SallesEd.Charger(E.C.Salles.Select(s => s.Nom), Cfg.Rooms);
        JuresEd.Charger(E.Enseignants, Cfg.Jurors ?? []);
        Creneaux.Clear();
        for (var i = 0; i < Cfg.Creneaux.Count; i++) Creneaux.Add(new LigneCreneauDnb(this, i, Cfg.Creneaux[i]));
        TailleGroupe = Cfg.GroupSize.ToString();
        var groupes = Cfg.Dates.Count * Cfg.Creneaux.Count * Cfg.Rooms.Count;
        Capacite = $"Capacité : {groupes} groupe(s), soit {groupes * Cfg.GroupSize} élève(s) pour {_candidats.Count}.";
        TextePlanification = $"Groupes d'environ {Cfg.GroupSize} élèves par créneau et par salle (élèves d'une même langue regroupés), puis 2 jurés par groupe : disponibles (indisponibilités, surveillances, autres jurys), le moins chargés possible, le même jury d'un créneau à l'autre dans une salle quand c'est possible, et un professeur de la langue de présentation si besoin. Tout reste modifiable ci-dessous.";
        ChargerPlanning();
    }

    private void ChargerLangues()
    {
        var etrangers = _candidats.Count(s => OrauxExamen.Langue(s) != "français");
        TexteEleves = $"{_candidats.Count} élève(s) de 3e, dont {etrangers} présentant dans une autre langue que le français. Quand la langue n'est pas le français, un professeur de cette langue est privilégié parmi les deux jurés.";
        Filtres.Clear();
        Filtres.Add(new FiltreLangue("tous", $"Tous ({_candidats.Count})", Filtre == "tous"));
        foreach (var l in Disciplines.Langues) Filtres.Add(new FiltreLangue(l, $"{l} ({_candidats.Count(s => OrauxExamen.Langue(s) == l)})", Filtre == l));
        Langues.Clear();
        foreach (var s in _candidats.Where(s => Filtre == "tous" || OrauxExamen.Langue(s) == Filtre)) Langues.Add(new LigneLangueDnb(this, s));
    }

    [RelayCommand]
    private void Filtrer(string? l)
    {
        Filtre = l ?? "tous";
        ChargerLangues();
    }

    private void ChargerPlanning()
    {
        var ps = Passages;
        var juries = Juries;
        var parId = ParId(E.Eleves);
        var env = E.Env("dnb");
        var groupes = DocumentsOraux.GroupesDnb(ps);
        var effectif = ps.GroupBy(p => OrauxExamen.CleJuryDnb(p.Date, p.Creneau, p.Room)).ToDictionary(g => g.Key, g => g.Count());
        var cellules = new List<Choix>();
        foreach (var d in Cfg.Dates.Order(StringComparer.Ordinal))
            for (var ci = 0; ci < Cfg.Creneaux.Count; ci++)
                foreach (var r in Cfg.Rooms)
                {
                    var k = OrauxExamen.CleJuryDnb(d, ci, r);
                    cellules.Add(new Choix(k, $"{OrauxExamen.JourDnb(d)} · {OrauxExamen.LibelleCreneau(Cfg.Creneaux[ci])} · {r} ({effectif.GetValueOrDefault(k)})"));
                }
        var deplacer = new List<Choix> { new("", "— retirer du planning —") };
        deplacer.AddRange(cellules);
        var placer = new List<Choix> { new("", "Placer dans…") };
        placer.AddRange(cellules);

        string? Alerte(string key, string name, int idx)
        {
            if (string.IsNullOrEmpty(name)) return null;
            var t = E.Enseignants.FirstOrDefault(x => OutilsOraux.Nom(x) == name);
            if (t is null) return "Enseignant inconnu";
            var parts = key.Split('|');
            var c = Cfg.Creneaux.ElementAtOrDefault(int.Parse(parts[1]));
            if (c is null) return null;
            var w = new Plage(parts[0], Inscriptions.MinutesSur(c.Start), Inscriptions.MinutesSur(c.End));
            if (OrauxExamen.ConflitJure(t, w, env) is { } conflit) return conflit;
            var other = groupes.FirstOrDefault(k => k != key && k.Split('|')[0] == parts[0] && k.Split('|')[1] == parts[1] && juries.GetValueOrDefault(k)?.Any(n => OrauxExamen.MemeNom(n, name)) == true);
            if (other is not null) return $"Déjà juré en salle {other.Split('|')[2]}";
            if ((juries.GetValueOrDefault(key) ?? []).Where((n, k) => k != idx && OrauxExamen.MemeNom(n, name)).Any()) return "Deux fois dans le même jury";
            return null;
        }

        Groupes.Clear();
        foreach (var k in groupes)
        {
            var parts = k.Split('|');
            var jures = juries.GetValueOrDefault(k) ?? [];
            var liste = ps.Where(p => OrauxExamen.CleJuryDnb(p.Date, p.Creneau, p.Room) == k).ToList();
            var langues = liste.Select(p => parId.GetValueOrDefault(p.StudentId)).Where(s => s is not null).Select(s => OrauxExamen.Langue(s!)).Distinct().Where(l => l != "français").ToList();
            var jury = jures.Select(n => E.Enseignants.FirstOrDefault(t => OutilsOraux.Nom(t) == n)).Where(t => t is not null).ToList();
            var manquantes = langues.Where(l => !jury.Any(t => Disciplines.EnseigneLangue(t!, l))).ToList();
            var j1 = jures.ElementAtOrDefault(0) ?? "";
            var j2 = jures.ElementAtOrDefault(1) ?? "";
            Groupes.Add(new GroupeDnb(this, k, jures)
            {
                Jour = OrauxExamen.JourDnb(parts[0]),
                Creneau = OrauxExamen.LibelleCreneau(Cfg.Creneaux.ElementAtOrDefault(int.Parse(parts[1]))),
                Salle = parts[2],
                Choix1 = OutilsOraux.ChoixEnseignants(E.Enseignants, j1),
                Choix2 = OutilsOraux.ChoixEnseignants(E.Enseignants, j2),
                Alerte1 = Alerte(k, j1, 0),
                Alerte2 = Alerte(k, j2, 1),
                LanguesManquantes = manquantes.Count > 0 ? $"Pas de professeur d'{string.Join(", ", manquantes)}" : null,
                Eleves = liste.Select(p =>
                {
                    var s = parId.GetValueOrDefault(p.StudentId);
                    return new LigneEleveDnb(this, p.StudentId, s is not null ? $"{s.Nom} {s.Prenom}" : "élève retiré", s?.Classe ?? "", s is null ? "" : OrauxExamen.Langue(s), k, deplacer);
                }).ToList(),
            });
        }
        var places = ps.Select(p => p.StudentId).ToHashSet();
        SansPassage.Clear();
        foreach (var s in _candidats.Where(s => !places.Contains(s.Id)))
            SansPassage.Add(new LigneEleveDnb(this, s.Id, $"{s.Nom} {s.Prenom} ({s.Classe})", s.Classe, OrauxExamen.Langue(s), "", placer));
        var charge = new Dictionary<string, int>();
        var ordre = new List<string>();
        foreach (var k in groupes)
            foreach (var n in (juries.GetValueOrDefault(k) ?? []).Where(x => x.Length > 0))
            {
                if (!charge.ContainsKey(n)) ordre.Add(n);
                charge[n] = charge.GetValueOrDefault(n) + 1;
            }
        Charge.Clear();
        foreach (var n in ordre.OrderByDescending(n => charge[n])) Charge.Add($"{n} : {charge[n]} groupe(s)");
        APassages = ps.Count > 0;
        TitrePlanning = _resultat is not null ? "Planning proposé (non appliqué)" : "Planning de l'oral du DNB";
        Stats.Clear();
        Stats.Add(new StatTuile("Élèves de 3e", _candidats.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Placés", places.Count.ToString(), "", places.Count >= _candidats.Count && _candidats.Count > 0 ? "bon" : "attention"));
        Stats.Add(new StatTuile("Groupes", groupes.Count.ToString(), "", ""));
        Stats.Add(new StatTuile("Jurés mobilisés", charge.Count.ToString(), charge.Count > 0 ? $"{charge.Values.Min()} à {charge.Values.Max()} groupe(s) chacun" : "", ""));
    }

    private bool Enregistrer(Action<OralDnb> f, string? action = null)
    {
        if (!Modifiable) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        f(Cfg);
        if (!Faire(() => AppServices.Oraux.EnregistrerDnb(Cfg, action))) return false;
        Page.Compteurs();
        Page.PlusTard(ChargerTout);
        return true;
    }

    public void FixerLangue(Eleve s, string langue)
    {
        if (!Modifiable) { Erreur("La session est archivée : elle est en lecture seule."); return; }
        if (!Faire(() => AppServices.Oraux.FixerLangue(s.Id, langue))) return;
        s.OralLangue = langue == "français" ? null : langue;
        Page.PlusTard(() => { ChargerLangues(); ChargerPlanning(); });
    }

    public void ModifierCreneau(int i, Action<CreneauDnb> f) => Enregistrer(c => f(c.Creneaux[i]));

    [RelayCommand]
    private void SupprimerCreneau(LigneCreneauDnb? l)
    {
        if (l is null) return;
        if (Passages.Any(p => p.Creneau >= l.Index) && !Dialogues.Confirmer("Supprimer ce créneau ? Les passages planifiés seront à recalculer.")) return;
        Enregistrer(c => { c.Creneaux.RemoveAt(l.Index); c.Passages = []; c.Juries = []; });
    }

    [RelayCommand]
    private void AjouterCreneau()
    {
        var last = Cfg.Creneaux.LastOrDefault();
        var s = last is not null ? last.End : "08:00";
        var h = int.TryParse(s.AsSpan(0, Math.Min(2, s.Length)), out var n) ? n : 8;
        var e = $"{Math.Min(23, h + 1):00}{(s.Length > 2 ? s[2..] : ":00")}";
        Enregistrer(c => c.Creneaux.Add(new CreneauDnb { Start = s, End = e }));
    }

    partial void OnTailleGroupeChanged(string value)
    {
        var v = OutilsOraux.Entier(value, 0);
        var n = v == 0 ? 4 : Math.Max(1, v);
        if (n != Cfg.GroupSize) Enregistrer(c => c.GroupSize = n);
    }

    private void FixerTout(List<PassageDnb> p, Dictionary<string, List<string>> j)
    {
        if (_resultat is not null)
        {
            _resultat = _resultat with { Passages = p, Juries = j };
            Page.PlusTard(ChargerPlanning);
        }
        else Enregistrer(c => { c.Passages = p; c.Juries = j; });
    }

    public void Deplacer(string eleveId, string cle)
    {
        var list = Passages.Where(p => p.StudentId != eleveId).ToList();
        if (cle.Length > 0)
        {
            var parts = cle.Split('|');
            list.Add(new PassageDnb { StudentId = eleveId, Date = parts[0], Creneau = int.Parse(parts[1]), Room = parts[2] });
        }
        FixerTout(list, Juries);
    }

    public void FixerJure(string cle, int idx, string nom)
    {
        var j = new List<string>(Juries.GetValueOrDefault(cle) ?? ["", ""]);
        while (j.Count < 2) j.Add("");
        j[idx] = nom;
        var all = new Dictionary<string, List<string>>(Juries) { [cle] = j };
        FixerTout(Passages, all);
    }

    [RelayCommand]
    private void Calculer()
    {
        _resultat = OrauxExamen.PlanifierDnb(Cfg, E.Eleves, E.Env("dnb"), conserverJurys: ConserverJurys);
        AProposition = true;
        var parId = ParId(E.Eleves);
        NonPlaces.Clear();
        foreach (var u in _resultat.NonPlaces) NonPlaces.Add($"{(parId.GetValueOrDefault(u.Id) is { } s ? $"{s.Nom} {s.Prenom}" : u.Id)} : {u.Motif}");
        Messages.Clear();
        foreach (var w in _resultat.Alertes) Messages.Add(w);
        ChargerPlanning();
        Info($"Proposition : {_resultat.Passages.Count} passage(s). Rien n'est enregistré avant « Appliquer ».");
    }

    [RelayCommand]
    private void Annuler()
    {
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        Messages.Clear();
        ChargerPlanning();
    }

    [RelayCommand]
    private void Appliquer()
    {
        if (_resultat is null) return;
        var r = _resultat;
        _resultat = null;
        AProposition = false;
        NonPlaces.Clear();
        Messages.Clear();
        if (Enregistrer(c => { c.Passages = r.Passages; c.Juries = r.Juries; }, "Planification de l'oral du DNB")) Info("Planning de l'oral du DNB enregistré.");
    }

    [RelayCommand]
    private void Excel() => Exporter("Oral du DNB (Excel)", "Oral_DNB.xlsx", Documents.FiltreExcel, f => DocumentsOraux.DnbExcel(f, Cfg, Passages, Juries, ParId(E.Eleves)));

    [RelayCommand]
    private void Imprimer() => Exporter("Oral du DNB", "Oral_DNB.pdf", Documents.FiltrePdf, f => DocumentsOraux.DnbPdf(f, AppServices.DocumentsSession.Charger().Entete, Cfg, Passages, Juries, ParId(E.Eleves)));
}
