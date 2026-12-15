using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App.Views;

/// <summary>Grilles des épreuves construites en code : colonnes horaires fusionnées selon les créneaux de chaque salle.</summary>
public partial class GrillesView : UserControl
{
    private GrillesViewModel? _vm;

    public GrillesView()
    {
        InitializeComponent();
        DataContextChanged += (_, _) =>
        {
            if (_vm is not null) _vm.GrillesChangees -= Construire;
            _vm = DataContext as GrillesViewModel;
            if (_vm is not null) _vm.GrillesChangees += Construire;
            Construire();
        };
    }

    private sealed record Choix(string Valeur, string Texte)
    {
        public override string ToString() => Texte;
    }

    private static Brush Pinceau(string hex) => (Brush)new BrushConverter().ConvertFromString(hex)!;
    private Brush Ressource(string cle) => (Brush)FindResource(cle);

    private void Construire()
    {
        Grilles.Children.Clear();
        if (_vm is null) return;
        foreach (var g in _vm.Epreuves) Grilles.Children.Add(Carte(g));
    }

    private Border Carte(GrilleEpreuve g)
    {
        var pile = new StackPanel();
        var titre = new WrapPanel { Margin = new Thickness(0, 0, 0, 8) };
        titre.Children.Add(new TextBlock { Text = g.Titre, FontSize = 16, FontWeight = FontWeights.Bold, Margin = new Thickness(0, 0, 10, 0) });
        if (!string.IsNullOrEmpty(g.Categorie))
            titre.Children.Add(new Border
            {
                Background = Pinceau(g.Categorie switch { "BAC" => "#FEF3C7", "DNB" => "#E0F2FE", "EAF" => "#D1FAE5", _ => "#F1F5F9" }),
                CornerRadius = new CornerRadius(4), Padding = new Thickness(6, 1, 6, 1), Margin = new Thickness(0, 0, 10, 0), VerticalAlignment = VerticalAlignment.Center,
                Child = new TextBlock { Text = g.Categorie, FontSize = 10, FontWeight = FontWeights.Bold },
            });
        titre.Children.Add(new TextBlock { Text = g.Date, Foreground = Ressource("TexteDiscret"), VerticalAlignment = VerticalAlignment.Center });
        pile.Children.Add(titre);

        var grille = new Grid { Background = Brushes.White };
        AutomationProperties.SetName(grille, $"Grille {g.Titre}");
        grille.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(170) });
        foreach (var _ in g.Colonnes) grille.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star), MinWidth = 170 });
        grille.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Placer(grille, Entete("Salle d'examen", HorizontalAlignment.Left), 0, 0);
        for (var i = 0; i < g.Colonnes.Count; i++) Placer(grille, Entete(g.Colonnes[i].Libelle, HorizontalAlignment.Center), 0, i + 1);

        var r = 1;
        foreach (var l in g.Lignes)
        {
            grille.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            Placer(grille, EnTeteLigne(l), r, 0);
            foreach (var cs in l.Cases)
            {
                var cell = Case(g, l, cs);
                Placer(grille, cell, r, cs.Colonne + 1, cs.Etendue);
            }
            r++;
        }
        pile.Children.Add(new ScrollViewer { HorizontalScrollBarVisibility = ScrollBarVisibility.Auto, VerticalScrollBarVisibility = ScrollBarVisibility.Disabled, Content = grille });
        return new Border { Style = (Style)FindResource("Carte"), Padding = new Thickness(14), Child = pile };
    }

    private static void Placer(Grid g, UIElement e, int ligne, int col, int etendue = 1)
    {
        Grid.SetRow(e, ligne);
        Grid.SetColumn(e, col);
        Grid.SetColumnSpan(e, etendue);
        g.Children.Add(e);
    }

    private Border Entete(string texte, HorizontalAlignment align) => new()
    {
        Background = Pinceau("#F1F5F9"), BorderBrush = Pinceau("#E2E8F0"), BorderThickness = new Thickness(0, 0, 1, 1), Padding = new Thickness(8, 6, 8, 6),
        Child = new TextBlock { Text = texte, FontSize = 11, FontWeight = FontWeights.Bold, Foreground = Ressource("TexteDiscret"), HorizontalAlignment = align },
    };

    private Border EnTeteLigne(LigneGrilleVue l)
    {
        var p = new StackPanel();
        var couleur = l.Genre switch { GenreLigne.Volants => "#047857", GenreLigne.Accompagnateurs => "#4338CA", GenreLigne.Disponibles => "#64748B", _ => "#1E293B" };
        p.Children.Add(new TextBlock { Text = l.Libelle, FontWeight = FontWeights.Bold, Foreground = Pinceau(couleur) });
        if (l.SousTitre.Length > 0) p.Children.Add(new TextBlock { Text = l.SousTitre, FontSize = 10, Foreground = Ressource("TexteDiscret") });
        var badges = new WrapPanel();
        if (l.TT) badges.Children.Add(Badge("TT", "#4F46E5"));
        if (l.Amen) badges.Children.Add(Badge("AMÉN", "#F59E0B"));
        if (badges.Children.Count > 0) p.Children.Add(badges);
        var fond = l.Genre switch { GenreLigne.Volants => "#F0FDF4", GenreLigne.Accompagnateurs => "#EEF2FF", _ => "#F8FAFC" };
        return new Border { Background = Pinceau(fond), BorderBrush = Pinceau("#E2E8F0"), BorderThickness = new Thickness(0, 0, 1, 1), Padding = new Thickness(8, 6, 8, 6), Child = p };
    }

    private static Border Badge(string t, string fond) => new()
    {
        Background = Pinceau(fond), CornerRadius = new CornerRadius(6), Padding = new Thickness(5, 0, 5, 0), Margin = new Thickness(0, 2, 4, 0),
        Child = new TextBlock { Text = t, FontSize = 9, FontWeight = FontWeights.Bold, Foreground = Brushes.White },
    };

    private Border Case(GrilleEpreuve g, LigneGrilleVue l, CaseGrilleVue cs)
    {
        var bord = new Border { BorderBrush = Pinceau("#E2E8F0"), BorderThickness = new Thickness(0, 0, 1, 1), Padding = new Thickness(6) };
        if (cs.Vide && cs.Postes.Count == 0 && l.Genre is GenreLigne.Salle or GenreLigne.Volants)
        {
            bord.Background = Pinceau("#F8FAFC");
            bord.Child = new TextBlock { Text = cs.TexteVide ?? "", Foreground = Pinceau("#CBD5E1"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, FontSize = 16 };
            return bord;
        }
        var pile = new StackPanel();
        if (l.Genre is GenreLigne.Accompagnateurs or GenreLigne.Disponibles)
        {
            var liste = new ItemsControl { ItemsSource = cs.Textes, FontSize = 10, MaxHeight = l.Genre == GenreLigne.Disponibles ? 150 : double.PositiveInfinity };
            AutomationProperties.SetName(liste, $"{g.Titre} – {l.Libelle} – {g.Colonnes[cs.Colonne].Libelle}");
            liste.ItemTemplate = (DataTemplate)System.Windows.Markup.XamlReader.Parse(
                "<DataTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'><TextBlock Text='{Binding}' TextTrimming='CharacterEllipsis' Margin='0,1' /></DataTemplate>");
            var vide = new TextBlock { Text = cs.TexteVide ?? "", FontSize = 10, FontStyle = FontStyles.Italic, Foreground = Pinceau("#94A3B8") };
            void MajVide() => vide.Visibility = cs.Textes.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            cs.Textes.CollectionChanged += (_, _) => MajVide();
            MajVide();
            pile.Children.Add(vide);
            pile.Children.Add(l.Genre == GenreLigne.Disponibles ? new ScrollViewer { Content = liste, MaxHeight = 150, VerticalScrollBarVisibility = ScrollBarVisibility.Auto } : liste);
            bord.Child = pile;
            return bord;
        }
        foreach (var p in cs.Postes) pile.Children.Add(Poste(g, l, p));
        bord.Child = pile;
        return bord;
    }

    private FrameworkElement Poste(GrilleEpreuve g, LigneGrilleVue l, PosteGrille p)
    {
        var dock = new DockPanel { Margin = new Thickness(0, 1, 0, 1) };
        var nom = $"{g.Titre} – {l.Libelle} – {p.Libelle}";
        var verrou = new Button { Width = 24, Padding = new Thickness(0), Margin = new Thickness(2, 0, 0, 0), FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), FontSize = 11 };
        AutomationProperties.SetName(verrou, $"Verrou {nom}");
        DockPanel.SetDock(verrou, Dock.Right);
        verrou.Click += (_, _) => p.BasculerVerrou();
        var combo = new ComboBox { MinWidth = 120, FontSize = 11, IsEnabled = _vm?.Modifiable == true };
        AutomationProperties.SetName(combo, nom);
        var alerte = new TextBlock { Text = "\uE7BA", FontFamily = new FontFamily("Segoe Fluent Icons, Segoe MDL2 Assets"), Foreground = Ressource("Alerte"), Margin = new Thickness(2, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
        DockPanel.SetDock(alerte, Dock.Right);
        var maj = false;

        void Afficher()
        {
            maj = true;
            combo.ItemsSource = new[] { new Choix("", p.Libelle) }.Concat(p.Valeur.Length > 0 ? [new Choix(p.Valeur, p.Valeur)] : []).ToList();
            combo.SelectedIndex = p.Valeur.Length > 0 ? 1 : 0;
            maj = false;
            combo.Foreground = p.Valeur.Length > 0 ? Pinceau(p.Volant ? "#047857" : "#3730A3") : Pinceau("#94A3B8");
            combo.FontStyle = p.Valeur.Length > 0 ? FontStyles.Normal : FontStyles.Italic;
            combo.Background = p.EnConflit ? Pinceau("#FEE2E2") : p.Valeur.Length > 0 ? Pinceau(p.Volant ? "#ECFDF5" : "#EEF2FF") : Brushes.White;
            combo.BorderBrush = p.EnConflit ? Ressource("Alerte") : Pinceau("#CBD5E1");
            combo.ToolTip = p.EnConflit ? p.Conflit : null;
            alerte.Visibility = p.EnConflit ? Visibility.Visible : Visibility.Collapsed;
            alerte.ToolTip = p.Conflit;
            verrou.Visibility = p.AVerrou ? Visibility.Visible : Visibility.Collapsed;
            verrou.Content = p.Verrouille ? "\uE72E" : "\uE785";
            verrou.Foreground = p.Verrouille ? Pinceau("#B45309") : Pinceau("#94A3B8");
            verrou.ToolTip = p.Verrouille ? "Affectation verrouillée : conservée par les optimisations" : "Verrouiller cette affectation";
        }

        combo.DropDownOpened += (_, _) =>
        {
            maj = true;
            var items = p.Choix().Select(n => new Choix(n, n.Length == 0 ? p.Libelle : n)).ToList();
            combo.ItemsSource = items;
            combo.SelectedItem = items.FirstOrDefault(x => x.Valeur == p.Valeur);
            maj = false;
        };
        combo.SelectionChanged += (_, _) =>
        {
            if (maj || combo.SelectedItem is not Choix c || c.Valeur == p.Valeur) return;
            p.Choisir(c.Valeur);
        };
        combo.DropDownClosed += (_, _) => { if (!combo.IsDropDownOpen) Dispatcher.BeginInvoke(Afficher); };
        p.PropertyChanged += (_, _) => Afficher();
        Afficher();
        if (!p.Volant) dock.Children.Add(verrou);
        dock.Children.Add(alerte);
        dock.Children.Add(combo);
        return dock;
    }
}
