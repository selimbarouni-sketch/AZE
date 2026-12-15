using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>
/// Écran de liste modifiable : les changements sont faits en mémoire puis enregistrés en une fois
/// (« Enregistrer »), chaque modification étant inscrite au journal. Gère le verrou de la liste.
/// </summary>
public abstract partial class ListeViewModel : PageViewModel
{
    protected ExamenDbContext? Db;
    public override bool DefileSeul => true;

    /// <summary>Clé du verrou dans le site (students, rooms, teachers), ou null.</summary>
    protected virtual string? CleVerrou => null;

    [ObservableProperty] private bool _modifie;
    [ObservableProperty] private bool _verrouille;
    [ObservableProperty] private string _recherche = "";
    [ObservableProperty] private string _resume = "";

    public bool Modifiable => !Verrouille && !SessionLectureSeule;
    [ObservableProperty] private bool _sessionLectureSeule;
    public string LibelleVerrou => Verrouille ? "Liste figée" : "Mode édition";
    public string AideVerrou => Verrouille ? "Cliquer pour modifier la liste" : "Cliquer pour figer la liste";

    partial void OnVerrouilleChanged(bool value) { OnPropertyChanged(nameof(Modifiable)); OnPropertyChanged(nameof(LibelleVerrou)); OnPropertyChanged(nameof(AideVerrou)); }
    partial void OnSessionLectureSeuleChanged(bool value) => OnPropertyChanged(nameof(Modifiable));
    partial void OnRechercheChanged(string value) => Filtrer();

    public override void Refresh()
    {
        if (Modifie && Db is not null && Dialogues.Confirmer("Des modifications n'ont pas été enregistrées. Les enregistrer maintenant ?"))
            Enregistrer();
        Db?.Dispose();
        Db = AppServices.Database.CreateContext();
        Verrouille = CleVerrou is { } c && AppServices.Referentiel.Verrou(c);
        var s = AppServices.Referentiel.SessionActive();
        SessionLectureSeule = s is not null && StatutsSession.LectureSeule(s.Statut) && UtiliseSession;
        Charger(Db);
        Modifie = false;
        Filtrer();
    }

    /// <summary>L'écran porte sur la session active (les élèves) et suit son statut « archivé ».</summary>
    protected virtual bool UtiliseSession => false;

    protected abstract void Charger(ExamenDbContext db);
    protected abstract void Filtrer();
    protected virtual string? Valider() => null;

    protected void Change() { if (!Modifie) Modifie = true; }

    [RelayCommand]
    protected void Enregistrer()
    {
        if (Db is null) return;
        if (Valider() is { } err) { Erreur(err); return; }
        try
        {
            AvantEnregistrement();
            var n = Db.ChangeTracker.HasChanges();
            Db.SaveChanges();
            Modifie = false;
            Info(n ? "Modifications enregistrées et inscrites au journal." : "Aucune modification à enregistrer.");
            ApresEnregistrement();
        }
        catch (Exception ex) { Erreur("Enregistrement impossible : " + (ex.InnerException?.Message ?? ex.Message)); }
    }

    protected virtual void AvantEnregistrement() { }
    protected virtual void ApresEnregistrement() { }

    [RelayCommand]
    private void Annuler()
    {
        Modifie = false;
        Refresh();
        Info("Modifications annulées.");
    }

    [RelayCommand]
    private void BasculerVerrou()
    {
        if (CleVerrou is not { } c) return;
        if (Modifie) Enregistrer();
        Verrouille = !Verrouille;
        AppServices.Referentiel.Verrouiller(c, Verrouille);
    }

    protected bool PeutModifier()
    {
        if (SessionLectureSeule) { Erreur("La session est archivée : elle est en lecture seule."); return false; }
        if (Verrouille) { Erreur("La liste est figée : cliquez sur « Liste figée » pour la modifier."); return false; }
        return true;
    }
}
