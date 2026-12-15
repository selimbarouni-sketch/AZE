using System.Windows;
using System.Windows.Media;
using ExamenVH.Core.Domain;

namespace ExamenVH.App;

/// <summary>
/// Application du thème de l'interface (themeStyle du site) : couleurs de l'application et mode clair ou sombre.
/// Les documents imprimés ne sont pas concernés.
/// </summary>
public static class Apparence
{
    private static SolidColorBrush B(string c)
    {
        var b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(c.StartsWith('#') ? c : "#" + c));
        b.Freeze();
        return b;
    }

    public static void Appliquer(string? themeId, string? accent)
    {
        var t = Themes.De(themeId);
        var a = Themes.CouleurValide(accent) ? accent!.Trim() : t.Accent;
        if (!a.StartsWith('#')) a = "#" + a;
        var r = Application.Current.Resources;
        r["Marine"] = B(a);
        r["SurAccent"] = B(Themes.SurAccent(a));
        r["Bandeau"] = B(t.Id.Length == 0 ? a : t.SideDark ? t.Side : a);
        r["FondCarte"] = B(t.Surface2);
        r["Acier"] = B(t.Border);
        r["TexteDiscret"] = B(t.Muted);
        r["FondFenetre"] = B(t.Bg);
        r["FondMenu"] = B(t.Id.Length == 0 ? t.Surface2 : t.Surface);
        // Sur fond sombre, l'accent sert aussi au texte : il est éclairci comme sur le site
        if (t.Dark) r["Marine"] = B(Themes.Melange(a, "#ffffff", 0.3));
#pragma warning disable WPF0001
        Application.Current.ThemeMode = t.Dark ? ThemeMode.Dark : ThemeMode.Light;
#pragma warning restore WPF0001
    }
}
