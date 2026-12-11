using System.Collections.ObjectModel;
using System.IO;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;

namespace ExamenVH.App.ViewModels;

public partial class CorrespondanceChamp(ChampImport champ, IReadOnlyList<string> colonnes, int? col, Action changer) : ObservableObject
{
    public ChampImport Champ { get; } = champ;
    public string Libelle => Champ.Libelle + (Champ.Obligatoire ? " *" : "");
    public string? Aide => Champ.Aide;
    public IReadOnlyList<string> Colonnes { get; } = colonnes;
    /// <summary>0 = aucune colonne ; n = colonne n-1.</summary>
    [ObservableProperty] private int _index = col is { } c ? c + 1 : 0;
    partial void OnIndexChanged(int value) => changer();
    public int? Colonne => Index <= 0 ? null : Index - 1;
}

/// <summary>Assistant d'import (src/components/pilotage/ImportWizard.tsx) : un import par niveau, les professeurs, l'oral de stage.</summary>
public partial class ImportViewModel : PageViewModel
{
    public override string Titre => "Import de données";
    public override string Icone => "";

    public CibleImport[] Cibles => CibleImport.Toutes;
    public string[] FiltresStatut { get; } = ["Toutes les lignes", "Nouveau", "Mise à jour", "Identique", "Erreur", "Doublon"];

    [ObservableProperty] private CibleImport _cible = CibleImport.Toutes[0];
    [ObservableProperty] private string _fichier = "";
    [ObservableProperty] private int _ligneEntete;
    [ObservableProperty] private bool _majExistants = true;
    [ObservableProperty] private string _filtreStatut = "Toutes les lignes";
    [ObservableProperty] private string _compteurs = "";
    [ObservableProperty] private string _manquants = "";
    [ObservableProperty] private string _existants = "";
    [ObservableProperty] private bool _pret;

    private List<List<string>> _rows = [];
    private PlanImport? _plan;
    private bool _remplissage;

    public ObservableCollection<string> LignesEntete { get; } = [];
    public ObservableCollection<CorrespondanceChamp> Correspondances { get; } = [];
    public ObservableCollection<LigneImport> Apercu { get; } = [];

    public string Aide => Cible.Aide + (Cible.Niveau is { } n ? $" Seules les classes de {Niveaux.Libelle(n)} sont acceptées dans cet import." : "");

    partial void OnCibleChanged(CibleImport value)
    {
        OnPropertyChanged(nameof(Aide));
        if (_rows.Count > 0) { LigneEntete = Importer.DetecterEntete(value.Type, _rows, value.Niveau, value.AutresClasses); Remapper(); }
        else Calculer();
    }
    partial void OnLigneEnteteChanged(int value) { if (!_remplissage) Remapper(); }
    partial void OnFiltreStatutChanged(string value) => RemplirApercu();

    public override void Refresh() => Calculer();

    [RelayCommand]
    private void Modele()
    {
        var nom = $"Modele_import_{Cible.Id}.xlsx";
        var f = Dialogues.Enregistrer("Enregistrer le modèle", "Classeur Excel|*.xlsx", nom, AppServices.Folders.Sub(ExamFolders.FolderFor(nom)));
        if (f is null) return;
        Tableaux.EcrireExcel(f, new Tableaux.Feuille("Modèle", Importer.Modele(Cible)));
        Info($"Modèle enregistré : {f}");
    }

    [RelayCommand]
    private void Choisir()
    {
        var f = Dialogues.Ouvrir("Fichier à importer (CSV ou Excel)", Tableaux.Filtre + "|PDF|*.pdf", AppServices.Folders.ImportsDir);
        if (f is null) return;
        try
        {
            _rows = Tableaux.Lire(f);
            Fichier = f;
            _remplissage = true;
            LignesEntete.Clear();
            for (var i = 0; i < Math.Min(10, _rows.Count); i++)
                LignesEntete.Add($"Ligne {i + 1} : {string.Join(" | ", _rows[i].Take(8))}");
            LigneEntete = Importer.DetecterEntete(Cible.Type, _rows, Cible.Niveau, Cible.AutresClasses);
            _remplissage = false;
            Remapper();
            Info($"{_rows.Count} ligne(s) lue(s) dans {Path.GetFileName(f)}. Vérifiez la correspondance des colonnes et l'aperçu, puis cliquez sur « Importer ».");
        }
        catch (Exception ex)
        {
            _remplissage = false;
            _rows = []; Fichier = ""; LignesEntete.Clear(); Correspondances.Clear();
            Calculer();
            Erreur(ex.Message);
        }
    }

    private void Remapper()
    {
        Correspondances.Clear();
        if (_rows.Count == 0 || LigneEntete < 0 || LigneEntete >= _rows.Count) { Calculer(); return; }
        var head = _rows[LigneEntete];
        var mapping = Importer.AutoMap(Cible.Type, head, Cible.Niveau, Cible.AutresClasses);
        var cols = new List<string> { "(aucune colonne)" };
        cols.AddRange(head.Select((h, i) => $"{(char)('A' + Math.Min(i, 25))}{(i > 25 ? i.ToString() : "")} – {(h.Length > 0 ? h : "(sans titre)")}"));
        foreach (var f in Importer.ChampsPour(Cible))
            Correspondances.Add(new CorrespondanceChamp(f, cols, mapping.GetValueOrDefault(f.Champ), Calculer));
        Calculer();
    }

    private List<Importer.Existant> ExistantsCompares(ExamenDbContext db, string session)
    {
        switch (Cible.Type)
        {
            case TypeImport.Enseignants: return db.Enseignants.AsEnumerable().Select(Importer.VueEnseignant).ToList();
            case TypeImport.Stage: return db.StageCandidats.Where(c => c.SessionId == session).AsEnumerable().Select(Importer.VueStage).ToList();
            default:
                // Uniquement les élèves du niveau importé (jamais d'homonyme d'un autre niveau)
                return db.Eleves.Where(e => e.SessionId == session).AsEnumerable()
                    .Where(e => Niveaux.De(e.Classe) == Cible.Niveau).Select(Importer.VueEleve).ToList();
        }
    }

    private void Calculer()
    {
        using var db = AppServices.Database.CreateContext();
        var session = AppServices.Referentiel.SessionActiveId;
        var existants = ExistantsCompares(db, session);
        Existants = Cible.Type switch
        {
            TypeImport.Enseignants => $"{existants.Count} professeur(s) déjà enregistré(s).",
            TypeImport.Stage => $"{existants.Count} candidat(s) de l'oral de stage dans la session « {session} ».",
            _ => $"{existants.Count} élève(s) de ce niveau dans la session « {session} ».",
        };
        if (_rows.Count == 0 || Correspondances.Count == 0)
        {
            _plan = null; Apercu.Clear(); Compteurs = ""; Manquants = ""; Pret = false;
            return;
        }
        var mapping = Correspondances.ToDictionary(c => c.Champ.Champ, c => c.Colonne);
        var data = _rows.Skip(LigneEntete + 1).Select(r => (IReadOnlyList<string>)r).ToList();
        _plan = Importer.Plan(Cible, data, mapping, existants, LigneEntete + 2, db.Epreuves.Where(e => e.SessionId == session).ToList());
        Manquants = _plan.ObligatoiresManquants.Count > 0 ? "Colonnes obligatoires non associées : " + string.Join(", ", _plan.ObligatoiresManquants) : "";
        Compteurs = $"{_plan.Compte(StatutLigne.Nouveau)} nouveau(x) · {_plan.Compte(StatutLigne.MiseAJour)} mise(s) à jour · {_plan.Compte(StatutLigne.Identique)} identique(s) · {_plan.Compte(StatutLigne.Erreur)} erreur(s) · {_plan.Compte(StatutLigne.Doublon)} doublon(s)";
        Pret = _plan.ObligatoiresManquants.Count == 0 && (_plan.Compte(StatutLigne.Nouveau) > 0 || (MajExistants && _plan.Compte(StatutLigne.MiseAJour) > 0));
        RemplirApercu();
    }

    partial void OnMajExistantsChanged(bool value) => Calculer();

    private void RemplirApercu()
    {
        Apercu.Clear();
        if (_plan is null) return;
        foreach (var l in _plan.Lignes.Where(l => FiltreStatut == FiltresStatut[0] || l.LibelleStatut == FiltreStatut).Take(2000))
            Apercu.Add(l);
    }

    [RelayCommand]
    private void Importer_()
    {
        if (_plan is null || !Pret) return;
        var session = AppServices.Referentiel.SessionActive();
        if (Cible.Type != TypeImport.Enseignants && session is not null && StatutsSession.LectureSeule(session.Statut))
        { Erreur("La session active est archivée : import impossible."); return; }
        if (Cible.Type == TypeImport.Eleves && AppServices.Referentiel.Verrou("students")) { Erreur("La liste des élèves est figée (écran Élèves)."); return; }
        if (Cible.Type == TypeImport.Enseignants && AppServices.Referentiel.Verrou("teachers")) { Erreur("La liste des enseignants est figée (écran Enseignants)."); return; }
        var n = _plan.Compte(StatutLigne.Nouveau);
        var u = MajExistants ? _plan.Compte(StatutLigne.MiseAJour) : 0;
        if (!Dialogues.Confirmer($"Importer {n} nouvel(s) enregistrement(s){(u > 0 ? $" et mettre à jour {u} fiche(s) existante(s)" : "")} ?\n\nRien n'est supprimé. Une sauvegarde est faite avant.")) return;
        try
        {
            AppServices.Sauvegarder("Avant import");
            using var db = AppServices.Database.CreateContext();
            db.JournalDetaille = false;
            var sid = session?.Id ?? "";
            ResultatImport r;
            switch (Cible.Type)
            {
                case TypeImport.Enseignants:
                {
                    var l = db.Enseignants.ToList();
                    var avant = l.ToHashSet();
                    r = Importer.AppliquerEnseignants(_plan, l, MajExistants);
                    db.Enseignants.AddRange(l.Where(x => !avant.Contains(x)));
                    break;
                }
                case TypeImport.Stage:
                {
                    var l = db.StageCandidats.Where(c => c.SessionId == sid).ToList();
                    var avant = l.ToHashSet();
                    r = Importer.AppliquerStage(_plan, l, sid, MajExistants);
                    db.StageCandidats.AddRange(l.Where(x => !avant.Contains(x)));
                    break;
                }
                default:
                {
                    var l = db.Eleves.Where(e => e.SessionId == sid).ToList();
                    var avant = l.ToHashSet();
                    r = Importer.AppliquerEleves(_plan, l, sid, MajExistants);
                    db.Eleves.AddRange(l.Where(x => !avant.Contains(x)));
                    break;
                }
            }
            db.SaveChanges();
            AppServices.Journal.Add("Import", Cible.Libelle, $"{Path.GetFileName(Fichier)} : {r.Ajoutes} ajouté(s), {r.MisAJour} mis à jour, {r.Ignores} ignoré(s)");
            Info($"Import terminé : {r.Ajoutes} ajouté(s), {r.MisAJour} mis à jour, {r.Ignores} ligne(s) ignorée(s).");
            Calculer();
        }
        catch (Exception ex) { Erreur("Import impossible : " + (ex.InnerException?.Message ?? ex.Message)); }
    }

    [RelayCommand]
    private void Rapport()
    {
        if (_plan is null) return;
        var nom = $"Rapport_import_{Cible.Id}.xlsx";
        var f = Dialogues.Enregistrer("Enregistrer le rapport d'import", "Classeur Excel|*.xlsx", nom, AppServices.Folders.Sub(ExamFolders.FolderFor(nom)));
        if (f is null) return;
        var lignes = new List<IEnumerable<object?>> { new object?[] { "Ligne", "Statut", "Nom", "Prénom", "Classe", "Détail" } };
        lignes.AddRange(_plan.Lignes.Select(l => new object?[] { l.Ligne, l.LibelleStatut, l.Nom, l.Prenom, l.Classe, l.Detail }));
        Tableaux.EcrireExcel(f, new Tableaux.Feuille("Rapport", lignes));
        Info($"Rapport enregistré : {f}");
    }
}
