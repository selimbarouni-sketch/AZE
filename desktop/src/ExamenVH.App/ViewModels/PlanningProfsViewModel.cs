using System.Collections.ObjectModel;
using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed record LigneSynthese(string Nom, string Prenom, string Discipline, string Temps, bool Affecte, bool RefusHse, int Minutes)
{
    public string Hse => RefusHse ? "Refus HSE" : "Volontaire";
}

public sealed record LigneTache(string Date, string Horaire, string Libelle, string Salle);

/// <summary>Matrice salles × créneaux (vue « Planning ») : en-têtes, puis une ligne par salle et la ligne des volants.</summary>
public sealed record MatriceProfs(List<string> Entetes, List<(string Salle, bool Volants, List<List<string>> Cases)> Lignes);

/// <summary>
/// Vue par enseignant (PlanningProfs du site) : synthèse des charges (temps total, statut HSE), vue matricielle des
/// affectations par créneau, impression du planning global A3, et service détaillé d'un enseignant.
/// </summary>
public partial class PlanningProfsViewModel : PageViewModel
{
    public override string Titre => "Vue par enseignant";
    public override string Icone => "";

    private ContexteSurveillance? _ctx;
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;

    [ObservableProperty] private int _onglet;
    [ObservableProperty] private bool _tousLesJours;
    public ObservableCollection<LigneSynthese> Synthese { get; } = [];
    [ObservableProperty] private MatriceProfs? _matrice;
    public ObservableCollection<Enseignant> Enseignants { get; } = [];
    [ObservableProperty] private Enseignant? _enseignant;
    public ObservableCollection<LigneTache> Taches { get; } = [];
    [ObservableProperty] private string _totalEnseignant = "";
    [ObservableProperty] private string? _dernierDocument;

    partial void OnTousLesJoursChanged(bool value) => ConstruireMatrice();
    partial void OnEnseignantChanged(Enseignant? value) => AfficherService();

    private static string Duree(int m) => m == 0 ? "-" : $"{m / 60}h{m % 60:00}";

    public override void Refresh()
    {
        _ctx = AppServices.Surveillances.Charger();
        var charges = GrilleSurveillance.ChargesSynthese(_ctx);
        Synthese.Clear();
        foreach (var t in _ctx.Enseignants.OrderBy(t => t.Nom, Comparer<string>.Create((a, b) => Fr.Compare(a, b, CompareOptions.None))))
        {
            var m = charges.GetValueOrDefault(GrilleSurveillance.Nom(t));
            Synthese.Add(new LigneSynthese(t.Nom, t.Prenom, t.Matiere, Duree(m), m > 0, t.NoHSE == true, m));
        }
        var choisi = Enseignant?.Id;
        Enseignants.Clear();
        foreach (var t in _ctx.Enseignants.OrderBy(GrilleSurveillance.Nom, Comparer<string>.Create((a, b) => Fr.Compare(a, b, CompareOptions.None)))) Enseignants.Add(t);
        Enseignant = Enseignants.FirstOrDefault(t => t.Id == choisi);
        ConstruireMatrice();
        AfficherService();
    }

    private void ConstruireMatrice()
    {
        if (_ctx is null) return;
        var cr = GrilleSurveillance.CreneauxMatrice(_ctx, TousLesJours);
        var fr = CultureInfo.GetCultureInfo("fr-FR");
        var entetes = cr.Select(s => $"{(DateTime.TryParseExact(s.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("ddd d MMM", fr) : s.Date)}\n{s.Libelle}\n{s.Debut}").ToList();
        var lignes = new List<(string, bool, List<List<string>>)>();
        foreach (var r in _ctx.Salles.Where(r => r.IsSpecial != true))
            lignes.Add((r.Nom, false, cr.Select(s => GrilleSurveillance.Affectes(_ctx, r, s.ExamIdx, s.Type, s.SlotIdx).Select(GrilleSurveillance.Court).ToList()).ToList()));
        lignes.Add(("Volants (couloirs)", true, cr.Select(s => GrilleSurveillance.VolantsDe(_ctx, s.ExamIdx, s.Type, s.SlotIdx, 3).Select(GrilleSurveillance.Court).ToList()).ToList()));
        Matrice = new MatriceProfs(entetes, lignes);
    }

    private void AfficherService()
    {
        Taches.Clear();
        TotalEnseignant = "";
        if (_ctx is null || Enseignant is null) return;
        var (taches, total) = GrilleSurveillance.Taches(_ctx, Enseignant);
        foreach (var t in taches) Taches.Add(new LigneTache(Texte.FrDate(t.Date), $"{t.Debut} – {t.Fin}", t.Libelle, t.Salle));
        var volants = Surveillance.SurveillancesDe(_ctx, Surveillance.NomEnseignant(Enseignant)).Where(p => p.Volant).ToList();
        foreach (var v in volants) Taches.Add(new LigneTache(Texte.FrDate(v.Date), $"{Inscriptions.FmtHHMM(v.Debut)} – {Inscriptions.FmtHHMM(v.Fin)}", $"{v.Epreuve} (volant)", "Volant"));
        TotalEnseignant = taches.Count + volants.Count == 0 ? "Aucune surveillance ni accompagnement." : $"Temps total en salle et en accompagnement : {Duree(total)}{(volants.Count > 0 ? $" ; {volants.Count} poste(s) de volant" : "")}.";
    }

    [RelayCommand]
    private void ImprimerA3()
    {
        if (_ctx is null) return;
        try
        {
            var ok = true;
            var type = AppServices.Referentiel.SessionActive()?.TypeExamen ?? "";
            var f = Documents.Enregistrer("Planning global A3", $"Planning_Matriciel_A3_{type}.pdf", Documents.FiltrePdf,
                x => ok = RapportsSurveillance.MatriceA3(x, AppServices.Surveillances.Entete(), _ctx, TousLesJours));
            if (f is null) return;
            if (!ok) { Dialogues.Information("Aucune épreuve à imprimer."); return; }
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand]
    private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
