using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App.Views;

public partial class PlanningProfsView : UserControl
{
    private PlanningProfsViewModel? _vm;

    public PlanningProfsView()
    {
        InitializeComponent();
        DataContextChanged += (_, _) =>
        {
            if (_vm is not null) _vm.PropertyChanged -= Changement;
            _vm = DataContext as PlanningProfsViewModel;
            if (_vm is not null) _vm.PropertyChanged += Changement;
            Construire();
        };
    }

    private void Changement(object? s, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(PlanningProfsViewModel.Matrice)) Construire();
    }

    private static Brush P(string hex) => (Brush)new BrushConverter().ConvertFromString(hex)!;

    private void Construire()
    {
        Matrice.Children.Clear();
        Matrice.ColumnDefinitions.Clear();
        Matrice.RowDefinitions.Clear();
        if (_vm?.Matrice is not { } m) return;
        Matrice.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(170) });
        foreach (var _ in m.Entetes) Matrice.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, MinWidth = 160 });
        Matrice.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Ajouter(Cellule("Créneaux / Salles", "#F1F5F9", true), 0, 0);
        for (var i = 0; i < m.Entetes.Count; i++) Ajouter(Cellule(m.Entetes[i], "#F1F5F9", true, HorizontalAlignment.Center), 0, i + 1);
        var r = 1;
        foreach (var (salle, volants, cases) in m.Lignes)
        {
            Matrice.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            Ajouter(Cellule(salle, volants ? "#FFFBEB" : "#FFFFFF", true, couleur: volants ? "#B45309" : "#475569"), r, 0);
            for (var i = 0; i < cases.Count; i++)
            {
                var noms = cases[i];
                Ajouter(Cellule(noms.Count > 0 ? string.Join("\n", noms) : volants ? "-" : "Libre", volants ? "#FFFDF5" : "#FFFFFF", noms.Count > 0, HorizontalAlignment.Center,
                    noms.Count > 0 ? (volants ? "#B45309" : "#4338CA") : "#CBD5E1", italique: noms.Count == 0), r, i + 1);
            }
            r++;
        }
    }

    private void Ajouter(UIElement e, int ligne, int col)
    {
        Grid.SetRow(e, ligne);
        Grid.SetColumn(e, col);
        Matrice.Children.Add(e);
    }

    private static Border Cellule(string texte, string fond, bool gras, HorizontalAlignment align = HorizontalAlignment.Left, string couleur = "#1E293B", bool italique = false) => new()
    {
        Background = P(fond), BorderBrush = P("#E2E8F0"), BorderThickness = new Thickness(0, 0, 1, 1), Padding = new Thickness(8, 5, 8, 5),
        Child = new TextBlock
        {
            Text = texte, FontSize = 11, FontWeight = gras ? FontWeights.SemiBold : FontWeights.Normal, Foreground = P(couleur), HorizontalAlignment = align,
            TextAlignment = align == HorizontalAlignment.Center ? TextAlignment.Center : TextAlignment.Left, FontStyle = italique ? FontStyles.Italic : FontStyles.Normal,
        },
    };
}
