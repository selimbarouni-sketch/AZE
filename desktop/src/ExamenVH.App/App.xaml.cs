using System.Windows;
using System.Windows.Threading;

namespace ExamenVH.App;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        DispatcherUnhandledException += OnError;
        try
        {
            AppServices.Start();
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                "EXAMENVH ne peut pas ouvrir ses données.\n\n" + ex.Message +
                "\n\nVos sauvegardes se trouvent dans C:\\examen\\Sauvegardes.",
                "EXAMENVH", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(1);
            return;
        }
        try
        {
            using var db = AppServices.Database.CreateContext();
            var etab = db.Etablissements.FirstOrDefault();
            Apparence.Appliquer(etab?.Theme, etab?.Accent);
        }
        catch { /* thème par défaut */ }
        var w = new MainWindow();
        MainWindow = w;
        w.Show();
    }

    private void OnError(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        MessageBox.Show("Une erreur est survenue :\n\n" + e.Exception.Message, "EXAMENVH",
            MessageBoxButton.OK, MessageBoxImage.Warning);
        e.Handled = true;
    }

    protected override void OnExit(ExitEventArgs e)
    {
        AppServices.Stop();
        base.OnExit(e);
    }
}
