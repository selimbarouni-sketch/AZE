using System.Diagnostics;
using System.IO;
using ExamenVH.Core;

namespace ExamenVH.App;

/// <summary>Enregistrement des documents produits (PDF, Excel) : choix du fichier dans le dossier d'examen, puis ouverture.</summary>
public static class Documents
{
    public const string FiltrePdf = "Document PDF (*.pdf)|*.pdf";
    public const string FiltreExcel = "Classeur Excel (*.xlsx)|*.xlsx";

    /// <summary>Demande le fichier, produit le document ; renvoie le chemin, ou null si annulé.</summary>
    public static string? Enregistrer(string titre, string nom, string filtre, Action<string> produire)
    {
        var sur = ExamFolders.SafeName(nom);
        var f = Dialogues.Enregistrer(titre, filtre, sur, AppServices.Folders.Sub(ExamFolders.FolderFor(sur)));
        if (f is null) return null;
        produire(f);
        return f;
    }

    /// <summary>Ouvre un document avec l'application associée de Windows.</summary>
    public static void Ouvrir(string? chemin)
    {
        if (string.IsNullOrEmpty(chemin) || !File.Exists(chemin)) return;
        Process.Start(new ProcessStartInfo(chemin) { UseShellExecute = true });
    }
}
