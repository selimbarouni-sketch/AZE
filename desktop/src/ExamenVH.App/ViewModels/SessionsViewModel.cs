using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed record ActionStatut(string Vers, string Libelle, LigneSession Ligne);

public partial class LigneSession(ResumeSession r, SessionsViewModel vm) : ObservableObject
{
    public Session Session { get; } = r.Session;
    public string Cle => Session.Id;
    public bool Active => r.Active;
    public string Statut => StatutsSession.Libelles.GetValueOrDefault(Session.Statut, Session.Statut);
    public string Type => Session.TypeExamen;
    public string Details =>
        $"Année {(Session.Annee.Length > 0 ? Session.Annee : "–")} · {r.NbEleves} élèves · {r.NbEpreuves} épreuves · " +
        (r.PremiereDate is null ? "pas de dates" : $"{Plages.FrDateShort(r.PremiereDate)} → {Plages.FrDateShort(r.DerniereDate)}");

    private string _libelle = r.Session.Libelle;
    /// <summary>Nom affiché (modifiable ; la clé de la session ne change pas).</summary>
    public string Libelle
    {
        get => _libelle;
        set { if (SetProperty(ref _libelle, value)) vm.Renommer(this, value); }
    }

    public IEnumerable<ActionStatut> Actions => StatutsSession.Suivants(Session.Statut)
        .Select(s => new ActionStatut(s, StatutsSession.Actions[s], this));
}

public partial class SessionsViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Sessions";
    public override string Icone => "";

    public ObservableCollection<LigneSession> Sessions { get; } = [];
    public string[] Types => StatutsSession.TypesExamen;
    public ObservableCollection<string> Sources { get; } = [];

    [ObservableProperty] private string _nouveauNom = "";
    [ObservableProperty] private string _nouveauType = "DNB";
    [ObservableProperty] private string _nouvelleAnnee = "";
    [ObservableProperty] private string _copierDe = SessionVide;
    [ObservableProperty] private string _donneesDeTest = "";
    [ObservableProperty] private bool _aDesDonneesDeTest;

    public const string SessionVide = "(session vide)";

    public override void Refresh()
    {
        Sessions.Clear();
        foreach (var r in AppServices.Referentiel.Sessions()) Sessions.Add(new LigneSession(r, this));
        Sources.Clear(); Sources.Add(SessionVide);
        foreach (var s in Sessions) Sources.Add(s.Cle);
        if (!Sources.Contains(CopierDe)) CopierDe = SessionVide;
        using (var db = AppServices.Database.CreateContext())
            if (NouvelleAnnee.Length == 0) NouvelleAnnee = db.Etablissements.Select(e => e.AnneeScolaire).FirstOrDefault() ?? "";
        var t = AppServices.Referentiel.DonneesDeTest();
        ADesDonneesDeTest = t is not null;
        DonneesDeTest = t is null ? "Aucune donnée de l'ancien jeu de test n'est présente." : $"Données de test détectées : {t}.";
    }

    internal void Renommer(LigneSession l, string libelle)
    {
        try { AppServices.Referentiel.Modifier(l.Cle, s => s.Libelle = libelle); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Creer()
    {
        try
        {
            var s = AppServices.Referentiel.Creer(NouveauNom, NouveauType, NouvelleAnnee.Trim(), CopierDe == SessionVide ? null : CopierDe);
            NouveauNom = "";
            Refresh();
            Info($"Session « {s.Id} » créée (brouillon). Cliquez sur « Ouvrir » pour y travailler.");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Ouvrir(LigneSession? l)
    {
        if (l is null) return;
        AppServices.Referentiel.Activer(l.Cle);
        main.RafraichirEnTete();
        Refresh();
        Info($"Session « {l.Libelle} » ouverte.");
    }

    [RelayCommand]
    private void ChangerStatut(ActionStatut? a)
    {
        if (a is null) return;
        if (a.Ligne.Session.Statut == StatutsSession.Publie &&
            !Dialogues.Confirmer("Repasser une session publiée en préparation : les convocations diffusées pourront devenir obsolètes. Continuer ?")) return;
        try
        {
            AppServices.Referentiel.ChangerStatut(a.Ligne.Cle, a.Vers);
            Refresh();
            Info($"« {a.Ligne.Libelle} » : {StatutsSession.Libelles[a.Vers]}.");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    /// <summary>Suppression définitive, après une double confirmation explicite (nom de la session à saisir).</summary>
    [RelayCommand]
    private void Supprimer(LigneSession? l)
    {
        if (l is null) return;
        var resume = AppServices.Referentiel.ResumeSuppression(l.Cle);
        if (!Dialogues.Confirmer($"Supprimer DÉFINITIVEMENT la session « {l.Libelle} » ?\n\nSeront supprimés : {resume}.\nLes salles et les enseignants (communs à toutes les sessions) sont conservés.\n\nUne sauvegarde complète est faite juste avant.")) return;
        var saisi = Dialogues.Saisir($"Pour confirmer, saisissez exactement le nom de la session :\n{l.Cle}");
        if (saisi is null) return;
        if (saisi.Trim() != l.Cle) { Erreur("Nom différent : la session n'a pas été supprimée."); return; }
        AppServices.Referentiel.Supprimer(l.Cle);
        main.RafraichirEnTete();
        Refresh();
        Info($"Session « {l.Cle} » supprimée (sauvegarde faite avant).");
    }

    [RelayCommand]
    private void RetirerDonneesDeTest()
    {
        if (!ADesDonneesDeTest) return;
        if (!Dialogues.Confirmer($"Supprimer les données de test ?\n\n{DonneesDeTest}\n\nVos vraies données ne sont pas touchées. Une sauvegarde est faite d'abord.")) return;
        AppServices.Referentiel.RetirerDonneesDeTest();
        main.RafraichirEnTete();
        Refresh();
        Info("Données de test supprimées (sauvegarde faite avant).");
    }

    [RelayCommand]
    private void RepartirDeZero()
    {
        if (!Dialogues.Confirmer("Repartir de zéro ?\n\nToutes les sessions, tous les élèves, enseignants et salles seront supprimés. Les paramètres de l'établissement (nom, logo, signature, textes des documents) et les étiquettes d'aménagement sont conservés.\n\nUne sauvegarde est faite d'abord.")) return;
        var saisi = Dialogues.Saisir("Pour confirmer, saisissez EFFACER");
        if (saisi is null) return;
        if (saisi.Trim().ToUpperInvariant() != "EFFACER") { Erreur("Confirmation incorrecte : rien n'a été supprimé."); return; }
        AppServices.Referentiel.RepartirDeZero();
        main.RafraichirEnTete();
        Refresh();
        Info("Toutes les données ont été effacées (sauvegarde faite avant).");
    }
}
