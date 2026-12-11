using System.Windows;
using ExamenVH.App.ViewModels;

namespace ExamenVH.App;

public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        var vm = new MainViewModel();
        DataContext = vm;
        Loaded += async (_, _) => await vm.VerifierMisesAJourAsync();
    }
}
