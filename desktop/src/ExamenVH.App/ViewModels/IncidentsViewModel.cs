using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using ExamenVH.Core.Rapports;
using ExamenVH.Core.Services;

namespace ExamenVH.App.ViewModels;

public sealed record LigneIncident(Incident I, string Date, string Type, string Ton, string Personne, string Epreuve, string Description, string SaisiPar);

/// <summary>Absences, incidents et aménagements (Incidents.tsx) : suivi daté et tracé de chaque événement de la session.</summary>
public partial class IncidentsViewModel : PageViewModel
{
    public override string Titre => "Incidents";
    public override string Icone => "";

    public static readonly Choix[] TypesIncident = Incidents.Types.Select(kv => new Choix(kv.Key, kv.Value)).ToArray();

    public ObservableCollection<Choix> Candidats { get; } = [];
    public ObservableCollection<Choix> EnseignantsListe { get; } = [];
    public ObservableCollection<Choix> EpreuvesListe { get; } = [];
    public ObservableCollection<LigneIncident> Lignes { get; } = [];

    private List<Incident> _liste = [];
    private List<Eleve> _eleves = [];
    private List<Epreuve> _epreuves = [];
    private string _sessionId = "";

    [ObservableProperty] private string _type = "absence";
    [ObservableProperty] private DateTime? _date = DateTime.Today;
    [ObservableProperty] private string _eleveId = "";
    [ObservableProperty] private string _enseignant = "";
    [ObservableProperty] private string _epreuve = "";
    [ObservableProperty] private string _description = "";
    [ObservableProperty] private string _recherche = "";
    [ObservableProperty] private string _compte = "";
    [ObservableProperty] private bool _lectureSeule;
    [ObservableProperty] private string? _dernierDocument;

    partial void OnRechercheChanged(string value) => Afficher();

    public override void Refresh()
    {
        base.Refresh();
        try
        {
            var c = AppServices.Surveillances.Charger();
            _eleves = c.Session.Eleves;
            _epreuves = c.Session.Epreuves;
            _sessionId = c.Session.Nom;
            _liste = AppServices.Incidents.Lister();
            LectureSeule = StatutsSession.LectureSeule(AppServices.Referentiel.SessionActive()?.Statut ?? "");
            Candidats.Clear();
            Candidats.Add(new Choix("", "—"));
            foreach (var s in _eleves.OrderBy(s => s.Nom, StringComparer.Create(System.Globalization.CultureInfo.GetCultureInfo("fr-FR"), false)))
                Candidats.Add(new Choix(s.Id, $"{s.Nom} {s.Prenom} ({s.Classe})"));
            EnseignantsListe.Clear();
            EnseignantsListe.Add(new Choix("", "—"));
            foreach (var t in c.Enseignants) EnseignantsListe.Add(new Choix(Surveillance.NomEnseignant(t), Surveillance.NomEnseignant(t)));
            EpreuvesListe.Clear();
            EpreuvesListe.Add(new Choix("", "—"));
            for (var i = 0; i < _epreuves.Count; i++) EpreuvesListe.Add(new Choix($"{i}", $"{_epreuves[i].Nom} ({_epreuves[i].Date})"));
        }
        catch (Exception ex) { Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}"); _liste = []; }
        Afficher();
    }

    private void Afficher()
    {
        Lignes.Clear();
        var lignes = Incidents.Lignes(_liste, _eleves, _epreuves);
        var q = (Recherche ?? "").Trim();
        for (var i = 0; i < _liste.Count; i++)
        {
            var inc = _liste[i];
            var s = _eleves.FirstOrDefault(x => x.Id == inc.EleveId);
            if (q.Length > 0 && !$"{s?.Nom ?? ""} {inc.Enseignant ?? ""} {inc.Description}".Contains(q, StringComparison.CurrentCultureIgnoreCase)) continue;
            var l = lignes[i];
            Lignes.Add(new LigneIncident(inc, l[0], l[1], inc.Type == "incident" ? "mauvais" : inc.Type == "absence" ? "attention" : "info", l[2], l[3], l[4], l[5]));
        }
        Compte = $"{_liste.Count} enregistrement(s)";
    }

    [RelayCommand]
    private void Enregistrer()
    {
        try
        {
            var inc = AppServices.Incidents.Ajouter(Type, (Date ?? DateTime.Today).ToString("yyyy-MM-dd"), EleveId, Enseignant,
                int.TryParse(Epreuve, out var k) ? k : null, Description);
            Description = ""; EleveId = ""; Enseignant = "";
            Refresh();
            Info($"{Incidents.Types[inc.Type]} enregistré(e).");
        }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Supprimer(LigneIncident? l)
    {
        if (l is null || !Dialogues.Confirmer("Supprimer cet enregistrement ?")) return;
        try { AppServices.Incidents.Supprimer(l.I.Id); Refresh(); Info("Enregistrement supprimé."); }
        catch (Exception ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private void Excel()
    {
        try
        {
            var lignes = Incidents.Lignes(_liste, _eleves, _epreuves);
            var f = Documents.Enregistrer("Incidents (Excel)", $"Incidents_{_sessionId}.xlsx", Documents.FiltreExcel,
                chemin => Tableaux.EcrireExcel(chemin, new Tableaux.Feuille("Incidents", new[] { (IEnumerable<object?>)Incidents.Entetes }.Concat(lignes.Select(l => l.Cast<object?>())))));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void Pdf()
    {
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var lignes = Incidents.Lignes(_liste, _eleves, _epreuves);
            var f = Documents.Enregistrer("Suivi des incidents", DocumentsOfficiels.NomFichier($"Suivi_incidents_{_sessionId}.pdf"), Documents.FiltrePdf,
                chemin => ExamenVH.Core.Rapports.Pdf.TableauSimple(chemin, ctx.Entete, "Suivi des incidents", Incidents.Entetes, [new SectionPdf("", lignes)], paysage: true));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand] private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
