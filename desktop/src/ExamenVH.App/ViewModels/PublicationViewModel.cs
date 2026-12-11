using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

/// <summary>Un groupe de contrôles de l'écran « Contrôle avant publication ».</summary>
public sealed partial class LigneControle(GroupeControle g, PublicationViewModel page) : ObservableObject
{
    public GroupeControle G { get; } = g;
    public string Libelle => G.Libelle;
    public string Gravite => G.Gravite;
    public List<string> Problemes => G.Problemes;
    public bool Conforme => G.Conforme;
    public string Statut => G.Conforme ? "Conforme" : $"{G.Problemes.Count} problème(s)";
    /// <summary>Ton du badge : bon (conforme), info (dérogation), mauvais (bloquant), attention (avertissement).</summary>
    public string Ton => G.Conforme ? "bon" : G.Derogation is not null ? "info" : G.Bloquant ? "mauvais" : "attention";
    public string Symbole => G.Conforme ? "" : G.Derogation is not null ? "" : G.Bloquant ? "" : "";
    public bool PeutDeroger => G.Bloquant && !G.Conforme && G.Derogation is null;
    public bool ADerogation => G.Bloquant && !G.Conforme && G.Derogation is not null;
    public string TexteDerogation => G.Derogation is { } d
        ? $"Dérogation accordée par {d.Par} le {(DateTime.TryParse(d.Le, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.RoundtripKind, out var t) ? t.ToLocalTime().ToString("dd/MM/yyyy HH:mm:ss") : d.Le)} : « {d.Justification} »"
        : "";
    public bool Detail => Ouvert && !G.Conforme;

    [ObservableProperty] [NotifyPropertyChangedFor(nameof(Detail))] private bool _ouvert;
    [ObservableProperty] private string _justification = "";

    [RelayCommand] private void Basculer() => Ouvert = !Ouvert;
    [RelayCommand] private void Deroger() => page.Deroger(this);
    [RelayCommand] private void Retirer() => page.Retirer(this);
}

/// <summary>
/// Contrôle avant publication (PublicationControl.tsx) : contrôles de cohérence, dérogations motivées,
/// validation et publication officielle des convocations, convocations publiées devenues obsolètes, rapport PDF.
/// </summary>
public partial class PublicationViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Contrôle & publication";
    public override string Icone => "";

    public ObservableCollection<LigneControle> Groupes { get; } = [];
    public ObservableCollection<string> ObsoletesEleves { get; } = [];
    public ObservableCollection<string> ObsoletesEnseignants { get; } = [];

    private EtatPublication? _etat;
    [ObservableProperty] private string _sousTitre = "";
    [ObservableProperty] private bool _charge;
    [ObservableProperty] private bool _publiable;
    [ObservableProperty] private string _resume = "";
    [ObservableProperty] private string _avertissements = "";
    [ObservableProperty] private bool _peutValider;
    [ObservableProperty] private bool _peutPublierStatut;
    [ObservableProperty] private string _textePublier = "Publier";
    [ObservableProperty] private bool _brouillon;
    [ObservableProperty] private bool _aPublication;
    [ObservableProperty] private bool _publicationAJour;
    [ObservableProperty] private string _texteObsEleves = "";
    [ObservableProperty] private string _texteObsEnseignants = "";
    [ObservableProperty] private string? _dernierDocument;

    public override void Refresh()
    {
        base.Refresh();
        Recharger();
    }

    private void Recharger(string? ouvert = null)
    {
        var ouverts = Groupes.Where(g => g.Ouvert).Select(g => g.G.Id).ToHashSet();
        if (ouvert is not null) ouverts.Add(ouvert);
        Groupes.Clear();
        ObsoletesEleves.Clear();
        ObsoletesEnseignants.Clear();
        try { _etat = AppServices.Publication.Charger(); }
        catch (Exception ex)
        {
            _etat = null;
            Charge = false;
            Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}");
            return;
        }
        var e = _etat;
        Charge = true;
        SousTitre = $"Session {e.Libelle} – statut : {StatutsSession.Libelles.GetValueOrDefault(e.Session.Statut, e.Session.Statut)}";
        foreach (var g in e.Groupes) Groupes.Add(new LigneControle(g, this) { Ouvert = ouverts.Contains(g.Id) });
        var (b, w) = e.Comptes;
        Publiable = e.Publiable;
        Resume = Publiable ? "Publication possible" : $"Publication bloquée : {b} problème(s) bloquant(s)";
        Avertissements = $"{w} avertissement(s) – ils n'empêchent pas la publication.";
        PeutValider = e.Session.Statut == StatutsSession.Preparation;
        PeutPublierStatut = e.Session.Statut is StatutsSession.Valide or StatutsSession.Publie;
        TextePublier = e.Session.Statut == StatutsSession.Publie ? "Republier" : "Publier";
        Brouillon = e.Session.Statut == StatutsSession.Brouillon;
        PublierCommand.NotifyCanExecuteChanged();
        var obs = e.Obsoletes;
        APublication = obs is not null;
        if (obs is { } o)
        {
            PublicationAJour = o.Eleves.Count + o.Enseignants.Count == 0;
            var noms = e.Contexte.Session.Eleves.GroupBy(s => s.Id).ToDictionary(x => x.Key, x => x.First());
            foreach (var id in o.Eleves) ObsoletesEleves.Add(noms.TryGetValue(id, out var s) ? $"{s.Nom} {s.Prenom} ({s.Classe})" : $"Candidat retiré ({id})");
            foreach (var n in o.Enseignants) ObsoletesEnseignants.Add(n);
            TexteObsEleves = $"{o.Eleves.Count} candidat(s)";
            TexteObsEnseignants = $"{o.Enseignants.Count} surveillant(s)";
        }
    }

    public void Deroger(LigneControle l)
    {
        var j = (l.Justification ?? "").Trim();
        if (j.Length < Publication.JustificationMin) { Erreur("Rédigez une justification d'au moins 10 caractères."); return; }
        try
        {
            AppServices.Publication.Deroger(l.G.Id, j);
            Recharger(l.G.Id);
            Info($"Dérogation accordée : {l.Libelle}");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    public void Retirer(LigneControle l)
    {
        try
        {
            AppServices.Publication.RetirerDerogation(l.G.Id);
            Recharger(l.G.Id);
            Info($"Dérogation retirée : {l.Libelle}");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Valider()
    {
        if (!Dialogues.Confirmer("Valider la session ? Une copie de la version validée sera conservée.")) return;
        try
        {
            AppServices.Publication.Valider();
            Recharger();
            main.RafraichirEnTete();
            Info("Session validée. La version validée est conservée dans « Versions ».");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    private bool PeutPublier() => Publiable && PeutPublierStatut;

    [RelayCommand(CanExecute = nameof(PeutPublier))]
    private void Publier()
    {
        var republication = _etat?.Session.Statut == StatutsSession.Publie;
        if (!Dialogues.Confirmer(republication
                ? "Republier : les convocations actuelles deviennent la référence officielle. Les anciennes convocations diffusées doivent être remplacées."
                : "Publier officiellement les convocations de cette session ?")) return;
        try
        {
            AppServices.Publication.Publier();
            Recharger();
            main.RafraichirEnTete();
            Info(republication ? "Session republiée." : "Session publiée : les convocations actuelles sont la référence officielle.");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Rapport()
    {
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var etat = AppServices.Publication.Charger();
            var f = Documents.Enregistrer("Rapport de contrôle", DocumentsOfficiels.NomFichier($"Rapport_controle_{etat.Session.Id}.pdf"), Documents.FiltrePdf,
                chemin => Publication.Rapport(chemin, ctx.Entete, etat));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand] private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
    [RelayCommand] private void AllerConvocationsEleves() => main.Aller<ConvocationsElevesViewModel>();
    [RelayCommand] private void AllerConvocationsSurveillants() => main.Aller<ConvocationsEnseignantsViewModel>();
}
