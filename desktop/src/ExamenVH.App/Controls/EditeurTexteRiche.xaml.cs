using System.Net;
using System.Text;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.Controls;

/// <summary>
/// Éditeur de texte enrichi des consignes (l'éditeur Quill du site) : gras, italique, souligné, couleur,
/// listes à puces. Le texte est lu et enregistré au format HTML du site ; il est enregistré quand l'éditeur perd le focus.
/// </summary>
public partial class EditeurTexteRiche : UserControl
{
    public static readonly DependencyProperty HtmlProperty = DependencyProperty.Register(nameof(Html), typeof(string), typeof(EditeurTexteRiche),
        new FrameworkPropertyMetadata("", FrameworkPropertyMetadataOptions.BindsTwoWayByDefault, (d, e) => ((EditeurTexteRiche)d).Charger((string?)e.NewValue)));

    public static readonly DependencyProperty HtmlParDefautProperty = DependencyProperty.Register(nameof(HtmlParDefaut), typeof(string), typeof(EditeurTexteRiche), new PropertyMetadata(""));

    public static readonly DependencyProperty NomAccessibleProperty = DependencyProperty.Register(nameof(NomAccessible), typeof(string), typeof(EditeurTexteRiche),
        new PropertyMetadata("", (d, e) => AutomationProperties.SetName(((EditeurTexteRiche)d).Zone, (string)e.NewValue)));

    public string Html { get => (string)GetValue(HtmlProperty); set => SetValue(HtmlProperty, value); }
    public string HtmlParDefaut { get => (string)GetValue(HtmlParDefautProperty); set => SetValue(HtmlParDefautProperty, value); }
    public string NomAccessible { get => (string)GetValue(NomAccessibleProperty); set => SetValue(NomAccessibleProperty, value); }

    private bool _ecriture;
    private string _dernier = "";

    public EditeurTexteRiche() => InitializeComponent();

    private void Charger(string? html)
    {
        if (_ecriture || html == _dernier) return;
        _dernier = html ?? "";
        Zone.Document = VersDocument(html);
    }

    private void Zone_LostKeyboardFocus(object sender, System.Windows.Input.KeyboardFocusChangedEventArgs e) => Publier();

    private void Publier()
    {
        var h = VersHtml(Zone.Document);
        if (h == _dernier) return;
        _dernier = h;
        _ecriture = true;
        try { Html = h; } finally { _ecriture = false; }
    }

    private void Couleur(object sender, RoutedEventArgs e)
    {
        var c = (Color)ColorConverter.ConvertFromString((string)((Button)sender).Tag);
        Zone.Selection.ApplyPropertyValue(TextElement.ForegroundProperty, new SolidColorBrush(c));
        Zone.Focus();
    }

    private void Effacer(object sender, RoutedEventArgs e)
    {
        Zone.Selection.ApplyPropertyValue(TextElement.FontWeightProperty, FontWeights.Normal);
        Zone.Selection.ApplyPropertyValue(TextElement.FontStyleProperty, FontStyles.Normal);
        Zone.Selection.ApplyPropertyValue(Inline.TextDecorationsProperty, null);
        Zone.Selection.ApplyPropertyValue(TextElement.ForegroundProperty, Brushes.Black);
        Zone.Focus();
    }

    private void Defaut(object sender, RoutedEventArgs e)
    {
        if (!Dialogues.Confirmer("Remplacer ce texte par le texte par défaut ?")) return;
        Zone.Document = VersDocument(HtmlParDefaut);
        _dernier = HtmlParDefaut;
        _ecriture = true;
        try { Html = HtmlParDefaut; } finally { _ecriture = false; }
    }

    /* ------------------------------------------------------------------ conversions */

    /// <summary>HTML du site → document modifiable.</summary>
    public static FlowDocument VersDocument(string? html)
    {
        var doc = new FlowDocument { FontFamily = new FontFamily("Segoe UI"), FontSize = 13, PagePadding = new Thickness(2) };
        List? liste = null;
        foreach (var l in TexteRiche.Analyser(html))
        {
            if (l.Vide) { liste = null; doc.Blocks.Add(new Paragraph { Margin = new Thickness(0) }); continue; }
            var p = new Paragraph { Margin = new Thickness(0, 0, 0, 4) };
            foreach (var s in l.Segments)
            {
                var r = new Run(s.Texte);
                if (s.Gras) r.FontWeight = FontWeights.Bold;
                if (s.Italique) r.FontStyle = FontStyles.Italic;
                if (s.Souligne) r.TextDecorations = TextDecorations.Underline;
                if (s.Couleur is not null)
                {
                    var c = TexteRiche.CouleurDe(s.Couleur);
                    r.Foreground = new SolidColorBrush(Color.FromRgb((byte)c.R, (byte)c.G, (byte)c.B));
                }
                p.Inlines.Add(r);
            }
            if (l.Puce)
            {
                if (liste is null) { liste = new List { MarkerStyle = TextMarkerStyle.Disc, Margin = new Thickness(0, 0, 0, 4) }; doc.Blocks.Add(liste); }
                liste.ListItems.Add(new ListItem(p));
            }
            else { liste = null; doc.Blocks.Add(p); }
        }
        return doc;
    }

    /// <summary>Document → HTML au format de l'éditeur du site.</summary>
    public static string VersHtml(FlowDocument doc)
    {
        var b = new StringBuilder();
        foreach (var bl in doc.Blocks) Bloc(b, bl);
        var h = b.ToString();
        return h is "<p><br></p>" ? "" : h;
    }

    private static void Bloc(StringBuilder b, Block bl)
    {
        switch (bl)
        {
            case Paragraph p:
                b.Append("<p>");
                var avant = b.Length;
                foreach (var i in p.Inlines) Inline_(b, i);
                if (b.Length == avant) b.Append("<br>");
                b.Append("</p>");
                break;
            case List l:
                b.Append("<ul>");
                foreach (var li in l.ListItems)
                {
                    b.Append("<li>");
                    var first = true;
                    foreach (var x in li.Blocks)
                    {
                        if (!first) b.Append("<br>");
                        first = false;
                        if (x is Paragraph pp) foreach (var i in pp.Inlines) Inline_(b, i);
                        else if (x is List) { var sb = new StringBuilder(); Bloc(sb, x); b.Append(sb.Replace("<ul>", "").Replace("</ul>", "").Replace("<li>", "").Replace("</li>", "<br>")); }
                    }
                    b.Append("</li>");
                }
                b.Append("</ul>");
                break;
            case Section s:
                foreach (var x in s.Blocks) Bloc(b, x);
                break;
        }
    }

    private static void Inline_(StringBuilder b, Inline i)
    {
        switch (i)
        {
            case Run r when r.Text.Length > 0:
                var t = WebUtility.HtmlEncode(r.Text).Replace("&#39;", "'").Replace("&quot;", "\"");
                var gras = r.FontWeight >= FontWeights.SemiBold;
                var ital = r.FontStyle == FontStyles.Italic;
                var soul = r.TextDecorations is { Count: > 0 };
                string? coul = null;
                if (r.Foreground is SolidColorBrush br && !(br.Color.R == 0 && br.Color.G == 0 && br.Color.B == 0))
                    coul = $"#{br.Color.R:x2}{br.Color.G:x2}{br.Color.B:x2}";
                if (coul is not null) b.Append($"<span style=\"color: {coul};\">");
                if (gras) b.Append("<strong>");
                if (ital) b.Append("<em>");
                if (soul) b.Append("<u>");
                b.Append(t);
                if (soul) b.Append("</u>");
                if (ital) b.Append("</em>");
                if (gras) b.Append("</strong>");
                if (coul is not null) b.Append("</span>");
                break;
            case LineBreak:
                b.Append("<br>");
                break;
            case Span s:
                foreach (var x in s.Inlines) Inline_(b, x);
                break;
        }
    }
}
