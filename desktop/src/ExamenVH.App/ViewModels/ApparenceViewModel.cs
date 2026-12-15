using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Domain;

namespace ExamenVH.App.ViewModels;

public sealed record CarteTheme(Theme T, bool Actif, string Fond, string Bandeau, string Accent)
{
    public string Libelle => T.Libelle;
}

public sealed record PastilleAccent(string Couleur, bool Actif)
{
    public string Nom => $"Accent {Couleur}";
}

/// <summary>Apparence (thème) : thème de l'interface et couleur d'accent (section « apparence » de Configuration.tsx).</summary>
public partial class ApparenceViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Apparence (thème)";
    public override string Icone => "";

    public ObservableCollection<CarteTheme> Cartes { get; } = [];
    public ObservableCollection<PastilleAccent> Pastilles { get; } = [];
    [ObservableProperty] private bool _accentDuTheme;
    [ObservableProperty] private string _accentLibre = "";

    private string _theme = "";
    private string _accent = "";

    public override void Refresh()
    {
        base.Refresh();
        using (var db = AppServices.Database.CreateContext())
        {
            var e = db.Etablissements.First();
            _theme = e.Theme ?? "";
            _accent = e.Accent ?? "";
        }
        Construire();
    }

    private void Construire()
    {
        var actif = Themes.De(_theme);
        Cartes.Clear();
        foreach (var t in new[] { Themes.Examenvh }.Concat(Themes.Tous))
            Cartes.Add(new CarteTheme(t, t.Id == actif.Id, t.Dark ? t.Bg : t.Surface, t.Id.Length == 0 || t.SideDark ? t.Side : t.Surface, t.Accent));
        Pastilles.Clear();
        foreach (var c in Themes.Accents) Pastilles.Add(new PastilleAccent(c, string.Equals(c, _accent, StringComparison.OrdinalIgnoreCase)));
        AccentDuTheme = _accent.Length == 0;
        AccentLibre = _accent.Length > 0 && !Themes.Accents.Contains(_accent.ToLowerInvariant()) ? _accent : "";
    }

    private void Enregistrer(string theme, string accent, string details)
    {
        try
        {
            using (var db = AppServices.Database.CreateContext())
            {
                var e = db.Etablissements.First();
                e.Theme = theme;
                e.Accent = accent;
                db.SaveChanges();
            }
            AppServices.Journal.Add("Apparence", "Thème de l'interface", details);
            _theme = theme; _accent = accent;
            Apparence.Appliquer(theme, accent);
            Construire();
            main.Redessiner();
            Info($"Apparence enregistrée : {details}.");
        }
        catch (Exception ex) { Erreur($"L'apparence n'a pas pu être enregistrée : {ex.Message}"); }
    }

    [RelayCommand] private void ChoisirTheme(CarteTheme? c) { if (c is not null) Enregistrer(c.T.Id, _accent, $"thème {c.T.Libelle}"); }
    [RelayCommand] private void ChoisirAccent(PastilleAccent? p) { if (p is not null) Enregistrer(_theme, p.Couleur, $"accent {p.Couleur}"); }
    [RelayCommand] private void AccentTheme() => Enregistrer(_theme, "", "accent du thème");

    [RelayCommand]
    private void AppliquerAccentLibre()
    {
        var c = (AccentLibre ?? "").Trim();
        if (!c.StartsWith('#')) c = "#" + c;
        if (!Themes.CouleurValide(c)) { Erreur("Couleur libre : saisissez un code de 6 chiffres hexadécimaux, par exemple #1F3A5F."); return; }
        Enregistrer(_theme, c.ToLowerInvariant(), $"accent {c.ToLowerInvariant()}");
    }
}
