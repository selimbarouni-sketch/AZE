using System.Windows;
using System.Windows.Controls;
using Microsoft.Win32;

namespace ExamenVH.App;

/// <summary>Boîtes de dialogue communes (confirmation, saisie de contrôle, fichiers).</summary>
public static class Dialogues
{
    private static Window? Proprietaire => Application.Current?.MainWindow;

    public static bool Confirmer(string message, string titre = "EXAMENVH") =>
        MessageBox.Show(Proprietaire!, message, titre, MessageBoxButton.OKCancel, MessageBoxImage.Warning, MessageBoxResult.Cancel) == MessageBoxResult.OK;

    public static void Information(string message, string titre = "EXAMENVH") =>
        MessageBox.Show(Proprietaire!, message, titre, MessageBoxButton.OK, MessageBoxImage.Information);

    /// <summary>Demande une saisie (null si annulé).</summary>
    public static string? Saisir(string message, string titre = "Confirmation", string valeur = "")
    {
        var box = new TextBox { Text = valeur, Margin = new Thickness(0, 10, 0, 16), MinWidth = 380 };
        AutomationProperties_SetName(box, "Saisie de confirmation");
        var ok = new Button { Content = "Valider", IsDefault = true, Padding = new Thickness(16, 6, 16, 6), Margin = new Thickness(0, 0, 8, 0) };
        var annuler = new Button { Content = "Annuler", IsCancel = true, Padding = new Thickness(16, 6, 16, 6) };
        var w = new Window
        {
            Title = titre, SizeToContent = SizeToContent.WidthAndHeight, ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = WindowStartupLocation.CenterOwner, Owner = Proprietaire, ShowInTaskbar = false,
            Content = new StackPanel
            {
                Margin = new Thickness(20), MaxWidth = 560,
                Children =
                {
                    new TextBlock { Text = message, TextWrapping = TextWrapping.Wrap },
                    box,
                    new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Children = { ok, annuler } },
                },
            },
        };
        ok.Click += (_, _) => w.DialogResult = true;
        w.Loaded += (_, _) => { box.Focus(); box.SelectAll(); };
        return w.ShowDialog() == true ? box.Text : null;
    }

    /// <summary>Choix des classes d'une épreuve (ClassPicker du site) : cases à cocher, ajout libre, tout cocher.
    /// Renvoie null si annulé.</summary>
    public static List<string>? ChoisirClasses(string titre, IReadOnlyList<string> options, IEnumerable<string> actuelles)
    {
        static string Norm(string c) => ExamenVH.Core.Domain.Niveaux.NormClasse(c);
        var choisies = actuelles.ToList();
        var toutes = options.Concat(choisies.Where(c => !options.Any(o => Norm(o) == Norm(c)))).ToList();
        var grille = new WrapPanel { Orientation = Orientation.Horizontal, Width = 420 };
        var cases = new List<CheckBox>();
        void AjouterCase(string c, bool coche)
        {
            var cb = new CheckBox { Content = c, IsChecked = coche, Width = 100, Margin = new Thickness(0, 3, 0, 3) };
            AutomationProperties_SetName(cb, $"Classe {c}");
            cases.Add(cb); grille.Children.Add(cb);
        }
        foreach (var c in toutes) AjouterCase(c, choisies.Any(x => Norm(x) == Norm(c)));
        var vide = new TextBlock { Text = "Aucune classe importée. Ajoutez-en une ci-dessous.", Foreground = System.Windows.Media.Brushes.Gray, Visibility = toutes.Count == 0 ? Visibility.Visible : Visibility.Collapsed };
        var autre = new TextBox { Width = 160, Margin = new Thickness(0, 0, 8, 0) };
        AutomationProperties_SetName(autre, "Ajouter une classe");
        var ajouter = new Button { Content = "Ajouter", Padding = new Thickness(10, 4, 10, 4) };
        ajouter.Click += (_, _) =>
        {
            var c = autre.Text.Trim();
            if (c.Length == 0) return;
            var ex = cases.FirstOrDefault(x => Norm((string)x.Content) == Norm(c));
            if (ex is not null) ex.IsChecked = true; else AjouterCase(c, true);
            vide.Visibility = Visibility.Collapsed;
            autre.Text = "";
        };
        var tout = new Button { Content = "Tout cocher", Padding = new Thickness(10, 4, 10, 4), Margin = new Thickness(0, 0, 8, 0) };
        tout.Click += (_, _) => cases.ForEach(c => c.IsChecked = true);
        var rien = new Button { Content = "Tout décocher", Padding = new Thickness(10, 4, 10, 4) };
        rien.Click += (_, _) => cases.ForEach(c => c.IsChecked = false);
        var ok = new Button { Content = "Valider", IsDefault = true, Padding = new Thickness(16, 6, 16, 6), Margin = new Thickness(0, 0, 8, 0) };
        var annuler = new Button { Content = "Annuler", IsCancel = true, Padding = new Thickness(16, 6, 16, 6) };
        var w = new Window
        {
            Title = titre, SizeToContent = SizeToContent.WidthAndHeight, ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = WindowStartupLocation.CenterOwner, Owner = Proprietaire, ShowInTaskbar = false,
            Content = new StackPanel
            {
                Margin = new Thickness(20),
                Children =
                {
                    new TextBlock { Text = "Laissez tout décoché pour la règle automatique (tout le niveau de l'examen).", TextWrapping = TextWrapping.Wrap, Width = 420, Margin = new Thickness(0, 0, 0, 10) },
                    vide,
                    new ScrollViewer { Content = grille, MaxHeight = 320, VerticalScrollBarVisibility = ScrollBarVisibility.Auto },
                    new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0), Children = { autre, ajouter } },
                    new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 16), Children = { tout, rien } },
                    new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Right, Children = { ok, annuler } },
                },
            },
        };
        ok.Click += (_, _) => w.DialogResult = true;
        return w.ShowDialog() == true ? cases.Where(c => c.IsChecked == true).Select(c => (string)c.Content).ToList() : null;
    }

    /// <summary>Signature dessinée à la souris ou au stylet (SignaturePanel du site : cadre 600 × 220, trait #1e2a5a de 3,2).
    /// Renvoie l'image PNG, ou null si annulé.</summary>
    public static byte[]? DessinerSignature()
    {
        var encre = new InkCanvas { Width = 600, Height = 220, Background = System.Windows.Media.Brushes.White };
        encre.DefaultDrawingAttributes = new System.Windows.Ink.DrawingAttributes
        {
            Color = (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString("#1e2a5a"), Width = 3.2, Height = 3.2, FitToCurve = true,
        };
        AutomationProperties_SetName(encre, "Zone de signature");
        var effacer = new Button { Content = "Effacer", Padding = new Thickness(12, 6, 12, 6) };
        effacer.Click += (_, _) => encre.Strokes.Clear();
        var ok = new Button { Content = "Utiliser cette signature", IsDefault = true, Padding = new Thickness(16, 6, 16, 6), Margin = new Thickness(0, 0, 8, 0) };
        var annuler = new Button { Content = "Annuler", IsCancel = true, Padding = new Thickness(16, 6, 16, 6) };
        var w = new Window
        {
            Title = "Dessiner la signature", SizeToContent = SizeToContent.WidthAndHeight, ResizeMode = ResizeMode.NoResize,
            WindowStartupLocation = WindowStartupLocation.CenterOwner, Owner = Proprietaire, ShowInTaskbar = false,
            Content = new StackPanel
            {
                Margin = new Thickness(20),
                Children =
                {
                    new TextBlock { Text = "Signez dans le cadre avec la souris, le pavé tactile ou un stylet.", Margin = new Thickness(0, 0, 0, 10) },
                    new Border { BorderBrush = System.Windows.Media.Brushes.LightGray, BorderThickness = new Thickness(1), Child = encre },
                    new DockPanel
                    {
                        Margin = new Thickness(0, 12, 0, 0), LastChildFill = false,
                        Children = { effacer, new StackPanel { Orientation = Orientation.Horizontal, Children = { ok, annuler } } },
                    },
                },
            },
        };
        DockPanel.SetDock(effacer, Dock.Left);
        DockPanel.SetDock((UIElement)((DockPanel)((StackPanel)w.Content).Children[2]).Children[1], Dock.Right);
        ok.Click += (_, _) =>
        {
            if (encre.Strokes.Count == 0) { Information("Dessinez la signature dans le cadre."); return; }
            w.DialogResult = true;
        };
        if (w.ShowDialog() != true) return null;
        // Fond transparent, comme le canevas du site
        encre.Background = System.Windows.Media.Brushes.Transparent;
        encre.Measure(new Size(600, 220));
        encre.Arrange(new Rect(0, 0, 600, 220));
        encre.UpdateLayout();
        var rtb = new System.Windows.Media.Imaging.RenderTargetBitmap(600, 220, 96, 96, System.Windows.Media.PixelFormats.Pbgra32);
        rtb.Render(encre);
        var enc = new System.Windows.Media.Imaging.PngBitmapEncoder();
        enc.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(rtb));
        using var ms = new System.IO.MemoryStream();
        enc.Save(ms);
        return ms.ToArray();
    }

    private static void AutomationProperties_SetName(DependencyObject o, string nom) =>
        System.Windows.Automation.AutomationProperties.SetName(o, nom);

    public static string? Ouvrir(string titre, string filtre, string? dossier = null)
    {
        var dlg = new OpenFileDialog { Title = titre, Filter = filtre, InitialDirectory = dossier ?? "" };
        return dlg.ShowDialog(Proprietaire) == true ? dlg.FileName : null;
    }

    public static string[]? OuvrirPlusieurs(string titre, string filtre, string? dossier = null)
    {
        var dlg = new OpenFileDialog { Title = titre, Filter = filtre, InitialDirectory = dossier ?? "", Multiselect = true };
        return dlg.ShowDialog(Proprietaire) == true ? dlg.FileNames : null;
    }

    public static string? Enregistrer(string titre, string filtre, string nom, string? dossier = null)
    {
        var dlg = new SaveFileDialog { Title = titre, Filter = filtre, FileName = nom, InitialDirectory = dossier ?? "" };
        return dlg.ShowDialog(Proprietaire) == true ? dlg.FileName : null;
    }
}
