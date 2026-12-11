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

    private static void AutomationProperties_SetName(DependencyObject o, string nom) =>
        System.Windows.Automation.AutomationProperties.SetName(o, nom);

    public static string? Ouvrir(string titre, string filtre, string? dossier = null)
    {
        var dlg = new OpenFileDialog { Title = titre, Filter = filtre, InitialDirectory = dossier ?? "" };
        return dlg.ShowDialog(Proprietaire) == true ? dlg.FileName : null;
    }

    public static string? Enregistrer(string titre, string filtre, string nom, string? dossier = null)
    {
        var dlg = new SaveFileDialog { Title = titre, Filter = filtre, FileName = nom, InitialDirectory = dossier ?? "" };
        return dlg.ShowDialog(Proprietaire) == true ? dlg.FileName : null;
    }
}
