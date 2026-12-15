using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App.Views;

public partial class EpreuvesView : UserControl
{
    public EpreuvesView()
    {
        InitializeComponent();
        DataContextChanged += (_, e) =>
        {
            if (e.OldValue is INotifyPropertyChanged o) o.PropertyChanged -= Maj;
            if (e.NewValue is INotifyPropertyChanged n) n.PropertyChanged += Maj;
            Maj(null, new PropertyChangedEventArgs(nameof(EpreuvesViewModel.EstBac)));
        };
    }

    /// <summary>La colonne « Spécialité » n'apparaît que dans l'onglet du baccalauréat.</summary>
    private void Maj(object? s, PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(EpreuvesViewModel.EstBac) && DataContext is EpreuvesViewModel vm)
            ColSpecialite.Visibility = vm.EstBac ? Visibility.Visible : Visibility.Collapsed;
    }
}
