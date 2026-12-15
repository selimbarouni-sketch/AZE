using System.Globalization;
using System.IO;
using System.Windows;
using System.Windows.Data;
using System.Windows.Media.Imaging;

namespace ExamenVH.App;

/// <summary>Affiche une image enregistrée dans la base (logo, signature).</summary>
public sealed class BytesToImageConverter : IValueConverter
{
    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        if (value is not byte[] { Length: > 0 } bytes) return null;
        try
        {
            var img = new BitmapImage();
            using var ms = new MemoryStream(bytes);
            img.BeginInit();
            img.CacheOption = BitmapCacheOption.OnLoad;
            img.StreamSource = ms;
            img.EndInit();
            img.Freeze();
            return img;
        }
        catch { return null; }
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) => throw new NotSupportedException();
}

public sealed class NullToVisibilityConverter : IValueConverter
{
    public bool Inverse { get; set; }
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture)
    {
        var visible = value is not null && !(value is string s && s.Length == 0) && !(value is bool b && !b) && !(value is int n && n == 0);
        if (Inverse) visible = !visible;
        return visible ? Visibility.Visible : Visibility.Collapsed;
    }

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) => throw new NotSupportedException();
}

public static class Format
{
    public static string Taille(long octets) => octets switch
    {
        < 1024 => $"{octets} o",
        < 1024 * 1024 => $"{octets / 1024.0:0.#} Ko",
        _ => $"{octets / (1024.0 * 1024):0.#} Mo",
    };
}

/// <summary>Inverse un booléen (liste modifiable → tableau en lecture seule).</summary>
public sealed class InverseBool : System.Windows.Data.IValueConverter
{
    public static readonly InverseBool Instance = new();
    public object Convert(object value, Type t, object p, System.Globalization.CultureInfo c) => value is not true;
    public object ConvertBack(object value, Type t, object p, System.Globalization.CultureInfo c) => value is not true;
}

/// <summary>« #8e44ad » → pinceau (gris si la couleur est illisible).</summary>
public sealed class CouleurConverter : IValueConverter
{
    public object Convert(object? value, Type t, object? p, CultureInfo c)
    {
        try { return new System.Windows.Media.SolidColorBrush((System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(value as string ?? "#999999")); }
        catch (FormatException) { return System.Windows.Media.Brushes.Gray; }
    }
    public object ConvertBack(object? value, Type t, object? p, CultureInfo c) => throw new NotSupportedException();
}
