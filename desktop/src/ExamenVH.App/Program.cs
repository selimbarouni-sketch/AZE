using Velopack;

namespace ExamenVH.App;

public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        // Doit s'exécuter en premier : installation, désinstallation et mises à jour (raccourcis Bureau et menu Démarrer).
        VelopackApp.Build().Run();

        var app = new App();
        app.InitializeComponent();
        app.Run();
    }
}
