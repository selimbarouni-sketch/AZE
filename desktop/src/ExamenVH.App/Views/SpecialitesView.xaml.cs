using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App.Views;

public partial class SpecialitesView : UserControl
{
    private SpecialitesViewModel? _vm;

    public SpecialitesView()
    {
        InitializeComponent();
        DataContextChanged += (_, _) =>
        {
            if (_vm is not null) _vm.ColonnesChangees -= Construire;
            _vm = DataContext as SpecialitesViewModel;
            if (_vm is not null) _vm.ColonnesChangees += Construire;
            Construire();
        };
    }

    private static DataGridTextColumn Texte(string titre, string chemin, double largeur) =>
        new() { Header = titre, Binding = new Binding(chemin) { Mode = BindingMode.OneWay }, Width = largeur };

    /// <summary>Une colonne par épreuve de spécialité, avec le choix parmi les deux spécialités de l'élève.</summary>
    private void Construire()
    {
        Grille.Columns.Clear();
        if (_vm is null) return;
        Grille.Columns.Add(Texte("Élève", nameof(LigneSpecialite.Eleve_), 190));
        Grille.Columns.Add(Texte("Classe", nameof(LigneSpecialite.Classe), 70));
        Grille.Columns.Add(Texte("Salle", nameof(LigneSpecialite.Salle), 70));
        Grille.Columns.Add(Texte("Spécialités", nameof(LigneSpecialite.Specialites), 140));
        for (var i = 0; i < _vm.Epreuves.Count; i++)
        {
            var combo = new FrameworkElementFactory(typeof(ComboBox));
            combo.SetBinding(ItemsControl.ItemsSourceProperty, new Binding($"Choix[{i}].Options"));
            combo.SetBinding(System.Windows.Controls.Primitives.Selector.SelectedItemProperty, new Binding($"Choix[{i}].Valeur") { Mode = BindingMode.TwoWay, UpdateSourceTrigger = UpdateSourceTrigger.PropertyChanged });
            combo.SetBinding(IsEnabledProperty, new Binding("DataContext.Modifiable") { RelativeSource = new RelativeSource(RelativeSourceMode.FindAncestor, typeof(DataGrid), 1) });
            combo.SetValue(System.Windows.Automation.AutomationProperties.NameProperty, _vm.Epreuves[i].Nom);
            Grille.Columns.Add(new DataGridTemplateColumn
            {
                Header = _vm.Epreuves[i].Libelle,
                CellTemplate = new DataTemplate { VisualTree = combo },
                Width = 150,
            });
        }
        Grille.Columns.Add(Texte("Statut", nameof(LigneSpecialite.Statut), 90));
    }
}
