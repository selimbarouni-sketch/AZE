using System.Collections.ObjectModel;
using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public enum GenreLigne { Salle, Volants, Accompagnateurs, Disponibles }

/// <summary>Poste d'une case de la grille : enseignant affecté, conflit, verrou ; liste des enseignants proposés à l'ouverture.</summary>
public sealed partial class PosteGrille(GrillesViewModel vm, string cle, string libelle, int examIdx, TypeCreneau type, int slotIdx, bool volant) : ObservableObject
{
    public string Cle { get; } = cle;
    public string Libelle { get; } = libelle;
    public bool Volant { get; } = volant;
    public int ExamIdx { get; } = examIdx;
    public TypeCreneau Type { get; } = type;
    public int SlotIdx { get; } = slotIdx;
    [ObservableProperty] private string _valeur = "";
    [ObservableProperty] private string? _conflit;
    [ObservableProperty] private bool _verrouille;
    public bool AVerrou => !Volant && Valeur.Length > 0;
    public bool EnConflit => !string.IsNullOrEmpty(Conflit);
    partial void OnValeurChanged(string value) => OnPropertyChanged(nameof(AVerrou));
    partial void OnConflitChanged(string? value) => OnPropertyChanged(nameof(EnConflit));

    /// <summary>« Poste n » (vide) puis les enseignants sans conflit (getFilteredTeachersForChoice).</summary>
    public List<string> Choix() => vm.Choix(this);
    public void Choisir(string? nom) => vm.Affecter(this, nom ?? "");
    public void BasculerVerrou() => vm.BasculerVerrou(this);
}

/// <summary>Case d'une ligne : créneau couvrant une ou plusieurs colonnes (postes), case vide, ou liste de noms.</summary>
public sealed class CaseGrilleVue(int colonne, int etendue)
{
    public int Colonne { get; } = colonne;
    public int Etendue { get; } = etendue;
    public bool Vide { get; init; }
    public List<PosteGrille> Postes { get; } = [];
    public ObservableCollection<string> Textes { get; } = [];
    public string? TexteVide { get; init; }
}

public sealed class LigneGrilleVue(string libelle, string sousTitre, GenreLigne genre)
{
    public string Libelle { get; } = libelle;
    public string SousTitre { get; } = sousTitre;
    public GenreLigne Genre { get; } = genre;
    public bool TT { get; init; }
    public bool Amen { get; init; }
    public List<CaseGrilleVue> Cases { get; } = [];
}

public sealed class GrilleEpreuve(int examIdx, string titre, string? categorie, string date, List<Colonne> colonnes)
{
    public int ExamIdx { get; } = examIdx;
    public string Titre { get; } = titre;
    public string? Categorie { get; } = categorie;
    public string Date { get; } = date;
    public List<Colonne> Colonnes { get; } = colonnes;
    public List<LigneGrilleVue> Lignes { get; } = [];
}

public sealed record ChoixFiltre(string Libelle, string Valeur)
{
    public override string ToString() => Libelle;
}

/// <summary>
/// Planning de surveillance par salle (PlanningRooms du site) : une grille par épreuve (salles × horaires), choix de
/// l'enseignant de chaque poste avec contrôle des conflits, verrous, volants, accompagnateurs, enseignants disponibles
/// triés par charge ; filtres ; auto-planning, équilibrage, effacement ; plannings PDF (jour, session, A3, par salle, heures).
/// </summary>
public partial class GrillesViewModel : PageViewModel
{
    public override string Titre => "Planning des salles";
    public override string Icone => "\uE80A";

    private ContexteSurveillance? _ctx;
    private bool _chargement;
    private Dictionary<string, int> _charges = [];

    [ObservableProperty] private bool _lectureSeule;
    public bool Modifiable => !LectureSeule;
    partial void OnLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));

    public List<int> ChoixSurveillants { get; } = [1, 2, 3];
    public List<int> ChoixVolants { get; } = [0, 1, 2, 3, 4];
    public List<ChoixFiltre> Categories { get; } = [new("Toutes les catégories", "ALL"), new("DNB (3ème)", "DNB"), new("EAF (1ère)", "EAF"), new("BAC (Terminale)", "BAC")];
    public ObservableCollection<ChoixFiltre> Dates { get; } = [];

    [ObservableProperty] private int _nbSurv = 2;
    [ObservableProperty] private int _nbVolants = 2;
    [ObservableProperty] private ChoixFiltre? _categorie;
    [ObservableProperty] private bool _tousLesJours;
    [ObservableProperty] private ChoixFiltre? _date;
    [ObservableProperty] private string _recherche = "";
    [ObservableProperty] private bool _plusieursDates;
    [ObservableProperty] private string _resume = "";
    [ObservableProperty] private string? _dernierDocument;
    public bool UnSeulJour { get => !TousLesJours; set => TousLesJours = !value; }

    public ObservableCollection<GrilleEpreuve> Epreuves { get; } = [];

    /// <summary>Déclenché quand la structure des grilles change (la vue les reconstruit).</summary>
    public event Action? GrillesChangees;

    public GrillesViewModel() => _categorie = Categories[0];

    partial void OnNbSurvChanged(int value) => Parametre(() => AppServices.Surveillances.FixerParametres(nbSurv: value));
    partial void OnNbVolantsChanged(int value) => Parametre(() => AppServices.Surveillances.FixerParametres(nbVolants: value));
    /// <summary>Option du moteur : équilibrer les heures en salle au prorata des heures d'enseignement.</summary>
    [ObservableProperty] private bool _prorataHeures;
    partial void OnProrataHeuresChanged(bool value) => Parametre(() => AppServices.Surveillances.FixerParametres(prorataHeures: value));
    partial void OnCategorieChanged(ChoixFiltre? value) { if (!_chargement) Construire(); }
    partial void OnTousLesJoursChanged(bool value) { OnPropertyChanged(nameof(UnSeulJour)); if (!_chargement) Construire(); }
    partial void OnDateChanged(ChoixFiltre? value) { if (!_chargement) Construire(); }
    partial void OnRechercheChanged(string value) { if (!_chargement) MettreAJour(); }

    private void Parametre(Action a)
    {
        if (_chargement) return;
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return; }
        a();
        Recharger();
    }

    public override void Refresh()
    {
        LectureSeule = AppServices.Surveillances.SessionLectureSeule();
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
            ProrataHeures = _ctx.ProrataHeures;
            var avant = Date?.Valeur;
            Dates.Clear();
            foreach (var d in GrilleSurveillance.Dates(_ctx)) Dates.Add(new ChoixFiltre(RapportsSurveillance.DateLongue(d), d));
            Date = Dates.FirstOrDefault(d => d.Valeur == avant) ?? Dates.FirstOrDefault();
            PlusieursDates = Dates.Count > 1;
        }
        finally { _chargement = false; }
        Construire();
    }

    private List<Enseignant> Filtres => _ctx is null ? [] : GrilleSurveillance.Filtres(_ctx, Recherche);

    /// <summary>Épreuves visibles (filteredExams) : jour choisi (ou toute la session), catégorie.</summary>
    public List<int> Visibles()
    {
        if (_ctx is null) return [];
        var ex = _ctx.Session.Epreuves;
        IEnumerable<int> idx = Enumerable.Range(0, ex.Count);
        if (!TousLesJours) { var jour = Date?.Valeur ?? Dates.FirstOrDefault()?.Valeur; idx = idx.Where(i => ex[i].Date == jour); }
        var cat = Categorie?.Valeur ?? "ALL";
        if (cat != "ALL") idx = idx.Where(i => (ex[i].Categorie ?? "").ToUpperInvariant().Contains(cat));
        return idx.ToList();
    }

    /// <summary>Construit la structure des grilles (salles, colonnes, postes) puis les valeurs.</summary>
    private void Construire()
    {
        Epreuves.Clear();
        if (_ctx is null) { GrillesChangees?.Invoke(); return; }
        var salles = GrilleSurveillance.SallesActives(_ctx.Salles, _ctx.Session);
        foreach (var ei in Visibles())
        {
            var exam = _ctx.Session.Epreuves[ei];
            var cols = GrilleSurveillance.Colonnes(exam);
            var g = new GrilleEpreuve(ei, exam.Nom, exam.Categorie, RapportsSurveillance.DateLongue(exam.Date), cols);
            foreach (var r in salles)
            {
                var type = r.IsTT ? TypeCreneau.Tt : TypeCreneau.Std;
                var l = new LigneGrilleVue(r.Nom, "", GenreLigne.Salle) { TT = r.IsTT, Amen = r.IsAmen };
                foreach (var cs in GrilleSurveillance.Cases(exam, r, cols, _ctx.Session))
                {
                    if (cs.Creneau is null) { l.Cases.Add(new CaseGrilleVue(cs.Colonne, 1) { Vide = true, TexteVide = "/" }); continue; }
                    var cv = new CaseGrilleVue(cs.Colonne, cs.Etendue);
                    var si = cs.Creneau.OriginalIdx ?? 0;
                    for (var p = 0; p < GrilleSurveillance.Postes(r, _ctx); p++)
                        cv.Postes.Add(new PosteGrille(this, CleSurveillance.Salle_(ei, r.Nom, type, si, p), $"Poste {p + 1}", ei, type, si, false));
                    l.Cases.Add(cv);
                }
                g.Lignes.Add(l);
            }
            var std = Inscriptions.Creneaux(exam, TypeCreneau.Std);
            var nbv = GrilleSurveillance.Volants(_ctx);
            if (nbv > 0)
            {
                var l = new LigneGrilleVue("PROFS VOLANTS", "Soutien & absences", GenreLigne.Volants);
                for (var i = 0; i < cols.Count; i++)
                {
                    var slot = GrilleSurveillance.Couvrant(std, cols[i]);
                    if (slot is null) { l.Cases.Add(new CaseGrilleVue(i, 1) { Vide = true }); continue; }
                    var cv = new CaseGrilleVue(i, 1);
                    var si = slot.OriginalIdx ?? 0;
                    for (var v = 0; v < nbv; v++) cv.Postes.Add(new PosteGrille(this, CleSurveillance.Volant_(ei, si, v), $"Volant {v + 1}", ei, TypeCreneau.Std, si, true));
                    l.Cases.Add(cv);
                }
                g.Lignes.Add(l);
            }
            var acc = new LigneGrilleVue("Accompagnateurs", "Profs répétiteurs", GenreLigne.Accompagnateurs);
            for (var i = 0; i < cols.Count; i++) acc.Cases.Add(new CaseGrilleVue(i, 1) { TexteVide = "-" });
            g.Lignes.Add(acc);
            var dis = new LigneGrilleVue("PROFS DISPONIBLES", "Non assignés (tri par charge)", GenreLigne.Disponibles);
            for (var i = 0; i < cols.Count; i++) dis.Cases.Add(new CaseGrilleVue(i, 1) { TexteVide = "Aucun prof dispo" });
            g.Lignes.Add(dis);
            Epreuves.Add(g);
        }
        Resume = Epreuves.Count == 0 ? "Aucune épreuve pour ce filtre." : $"{Epreuves.Count} épreuve(s) affichée(s).";
        MettreAJour(structure: true);
    }

    /// <summary>Met à jour les valeurs (affectations, conflits, verrous, accompagnateurs, disponibles) sans reconstruire.</summary>
    private void MettreAJour(bool structure = false)
    {
        if (_ctx is null) return;
        _charges = GrilleSurveillance.Charges(_ctx);
        var filtres = Filtres;
        foreach (var g in Epreuves)
        {
            foreach (var l in g.Lignes)
                foreach (var cs in l.Cases)
                {
                    foreach (var p in cs.Postes)
                    {
                        p.Valeur = _ctx.Session.Planning.GetValueOrDefault(p.Cle) ?? "";
                        p.Verrouille = _ctx.Session.Verrous.GetValueOrDefault(p.Cle);
                        p.Conflit = GrilleSurveillance.Conflit(_ctx, p.Valeur, p.ExamIdx, p.Type, p.SlotIdx, p.Cle);
                    }
                    if (l.Genre == GenreLigne.Accompagnateurs)
                    {
                        cs.Textes.Clear();
                        foreach (var n in GrilleSurveillance.Accompagnateurs(_ctx, g.ExamIdx, g.Colonnes[cs.Colonne])) cs.Textes.Add(n);
                    }
                    else if (l.Genre == GenreLigne.Disponibles)
                    {
                        cs.Textes.Clear();
                        var d = GrilleSurveillance.Disponibles(_ctx, filtres, g.ExamIdx, g.Colonnes[cs.Colonne], _charges);
                        if (d is not null) foreach (var (n, m) in d) cs.Textes.Add($"{n.ToUpperInvariant()}  {m / 60}h{m % 60:00}");
                    }
                }
        }
        if (structure) GrillesChangees?.Invoke();
    }

    private void Recalculer()
    {
        _ctx = AppServices.Surveillances.Charger();
        MettreAJour();
    }

    public List<string> Choix(PosteGrille p)
    {
        if (_ctx is null) return [""];
        var l = new List<string> { "" };
        l.AddRange(GrilleSurveillance.Choix(_ctx, Filtres, p.ExamIdx, p.Type, p.SlotIdx, p.Cle, p.Valeur).Select(GrilleSurveillance.Nom));
        if (p.Valeur.Length > 0 && !l.Contains(p.Valeur)) l.Add(p.Valeur);
        return l;
    }

    public void Affecter(PosteGrille p, string nom)
    {
        if (nom == p.Valeur) return;
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); MettreAJour(); return; }
        if (p.Verrouille) { Erreur("Cette affectation est verrouillée. Déverrouillez-la avant de la modifier."); MettreAJour(); return; }
        try
        {
            AppServices.Surveillances.Modifier(p.Cle, nom);
            Recalculer();
            var c = p.Conflit;
            if (c is not null) Erreur($"{p.Libelle} : {nom} — {c}");
            else Info(nom.Length > 0 ? $"{nom} affecté(e) : {g(p)}." : $"Poste libéré : {g(p)}.");
        }
        catch (InvalidOperationException ex) { Erreur(ex.Message); Recalculer(); }
    }

    private string g(PosteGrille p)
    {
        var k = CleSurveillance.Lire(p.Cle);
        return $"{_ctx!.Session.Epreuves[p.ExamIdx].Nom}, {(p.Volant ? p.Libelle : $"salle {k?.Salle}, {p.Libelle.ToLowerInvariant()}")}";
    }

    public void BasculerVerrou(PosteGrille p)
    {
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return; }
        AppServices.Surveillances.Verrouiller(p.Cle, !p.Verrouille);
        Recalculer();
        Info(p.Verrouille ? "Affectation verrouillée : conservée par les optimisations." : "Affectation déverrouillée.");
    }

    private bool Controle()
    {
        if (_ctx is null) return false;
        if (LectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        return true;
    }

    [RelayCommand]
    private void AutoPlanning() => Lancer(ModeSurveillance.Completer);

    [RelayCommand]
    private void Equilibrer() => Lancer(ModeSurveillance.Reequilibrer);

    private void Lancer(ModeSurveillance mode)
    {
        if (!Controle()) return;
        if (_ctx!.Enseignants.Count == 0) { Dialogues.Information("Veuillez d'abord ajouter des professeurs."); return; }
        if (AppServices.Surveillances.SessionFigee() && !Dialogues.Confirmer("Cette session est publiée : toute modification rendra des convocations obsolètes. Continuer ?")) return;
        // Surveillances verrouillées : sans accord, « Équilibrer » ne les déplace pas (l'équilibre peut rester bloqué)
        var verrouillees = _ctx.Session.Planning.Count(kv => !string.IsNullOrEmpty(kv.Value) && _ctx.Session.Verrous.GetValueOrDefault(kv.Key));
        var ignorerVerrous = mode == ModeSurveillance.Reequilibrer && verrouillees > 0
            && Dialogues.Confirmer($"{verrouillees} surveillance(s) sont verrouillées : elles ne seront pas déplacées et l'équilibre des heures peut rester bloqué.\n\nOui : rééquilibrer aussi les surveillances verrouillées (les verrous seront retirés si vous appliquez).\nNon : garder les verrouillées telles quelles.", "Surveillances verrouillées");
        var res = Surveillance.Generer(_ctx, mode, ignorerVerrous: ignorerVerrous);
        var r = res.Rapport;
        var fr = CultureInfo.GetCultureInfo("fr-FR");
        var msg = string.Join("\n",
            mode == ModeSurveillance.Completer ? "Générer les surveillances" : ignorerVerrous ? "Rééquilibrer toutes les surveillances (verrous retirés)" : "Rééquilibrer les surveillances (verrous conservés)",
            "",
            $"Modifications proposées : {res.Changements.Count}",
            $"Couverture : {Math.Round(r.Couverture * 100, MidpointRounding.AwayFromZero)} % ({r.Couverts}/{r.Besoins} postes)",
            $"Postes impossibles à couvrir : {r.NonCouverts.Count}",
            $"Heures en salle par enseignant (volants non comptés{(_ctx.ProrataHeures ? ", équilibre au prorata des heures d'enseignement" : "")}) : {(Math.Round(r.MinMinutes / 60.0 * 10, MidpointRounding.AwayFromZero) / 10).ToString(fr)} h à {(Math.Round(r.MaxMinutes / 60.0 * 10, MidpointRounding.AwayFromZero) / 10).ToString(fr)} h",
            "",
            "Le détail (conflits, enseignants non affectés) est dans l'écran « Moteur de surveillance ».",
            res.Changements.Count > 0 ? "Appliquer ces modifications ?" : "");
        var titre = mode == ModeSurveillance.Completer ? "Auto-Planning" : "Équilibrer";
        if (res.Changements.Count == 0) { Dialogues.Information(msg + "\nAucune modification n'est nécessaire.", titre); return; }
        if (!Dialogues.Confirmer(msg, titre)) return;
        AppServices.Surveillances.Appliquer(res, mode == ModeSurveillance.Completer ? "Génération des surveillances"
            : ignorerVerrous ? "Rééquilibrage de toutes les surveillances (verrous retirés)" : "Rééquilibrage des surveillances", ignorerVerrous);
        Recalculer();
        Info($"{(mode == ModeSurveillance.Completer ? "Surveillances générées" : "Surveillances rééquilibrées")} : {res.Changements.Count} modification(s), couverture {Math.Round(r.Couverture * 100, MidpointRounding.AwayFromZero)} %.");
    }

    [RelayCommand]
    private void ToutEffacer()
    {
        if (!Controle()) return;
        if (!Dialogues.Confirmer("Vider le planning ? Les affectations verrouillées sont conservées.", "Tout effacer")) return;
        AppServices.Surveillances.Vider();
        Recalculer();
        Info("Planning vidé : seules les affectations verrouillées sont conservées.");
    }

    private string Type => _ctx is null ? "" : AppServices.Referentiel.SessionActive()?.TypeExamen ?? "";

    private void Exporter(string titre, string nom, Func<string, bool> produire)
    {
        if (_ctx is null) return;
        try
        {
            var ok = true;
            var f = Documents.Enregistrer(titre, nom, Documents.FiltrePdf, x => ok = produire(x));
            if (f is null) return;
            if (!ok) { Dialogues.Information("Aucune épreuve à exporter."); return; }
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void PdfJour() => Exporter("Planning matriciel (jour visible)", $"Planning_Matriciel_A4_{Type}.pdf",
        f => RapportsSurveillance.PlanningMatriciel(f, AppServices.Surveillances.Entete(), _ctx!, Visibles(), false, false));

    [RelayCommand]
    private void PdfTout() => Exporter("Planning matriciel (toute la session)", $"Planning_Matriciel_A4_{Type}.pdf",
        f => RapportsSurveillance.PlanningMatriciel(f, AppServices.Surveillances.Entete(), _ctx!, Visibles(), false, true));

    [RelayCommand]
    private void PdfA3() => Exporter("Planning matriciel A3", $"Planning_Matriciel_A3_{Type}.pdf",
        f => RapportsSurveillance.PlanningMatriciel(f, AppServices.Surveillances.Entete(), _ctx!, Visibles(), true, true));

    [RelayCommand]
    private void RecapHeures() => Exporter("Synthèse horaire des surveillances", $"Synthese_Heures_Professeurs_{Type}.pdf",
        f => { RapportsSurveillance.SyntheseHeures(f, AppServices.Surveillances.Entete(), _ctx!); return true; });

    [RelayCommand]
    private void PlanningVertical() => Exporter("Planning par salle", $"Planning_Vertical_Salles_{Type}.pdf",
        f => { RapportsSurveillance.PlanningVertical(f, AppServices.Surveillances.Entete(), _ctx!); return true; });

    /// <summary>Même document que « Convocations enseignants » (un seul modèle officiel), marqué comme généré.</summary>
    [RelayCommand]
    private void ConvocationsProfs()
    {
        if (_ctx is null) return;
        try
        {
            var d = AppServices.DocumentsSession.Charger();
            var ok = true;
            var f = Documents.Enregistrer("Convocations des surveillants", DocumentsOfficiels.NomFichier($"Convocations_surveillants_{(string.IsNullOrEmpty(d.Session.Libelle) ? d.Etablissement.TypeEvaluation : d.Session.Libelle)}.pdf"),
                Documents.FiltrePdf, x => ok = DocumentsOfficiels.ConvocationsSurveillants(d, x));
            if (f is null) return;
            if (!ok) { Erreur("Aucun enseignant n'a de mission dans cette session."); return; }
            AppServices.DocumentsSession.MarquerGenere(Core.Services.DocumentsSession.ConvocationsSurveillants);
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
