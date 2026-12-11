using System.Globalization;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;
using MigraDoc.Rendering;
using PdfSharp.Fonts;

namespace ExamenVH.Core.Rapports;

/// <summary>Identité imprimée sur les documents : établissement, session, logo, chef d'établissement, signature.</summary>
public sealed record EntetePdf(string Etablissement, string Session, string Annee, string TypeExamen, bool Publie,
    byte[]? Logo = null, string NomChef = "", string CiviliteChef = "", byte[]? Signature = null);

/// <summary>Section d'un tableau PDF (groupe du site : un titre, des lignes, une nouvelle page).</summary>
public sealed record SectionPdf(string Titre, IReadOnlyList<IReadOnlyList<string>> Lignes);

/// <summary>Polices des PDF : Arial sous Windows ; Liberation, FreeSans ou DejaVu ailleurs (tests et intégration continue).</summary>
internal sealed class Polices : IFontResolver
{
    public const string Famille = "Arial";
    private static readonly object Verrou = new();
    private static bool _installe;

    public static void Installer()
    {
        lock (Verrou)
        {
            if (_installe) return;
            if (GlobalFontSettings.FontResolver is null) GlobalFontSettings.FontResolver = new Polices();
            _installe = true;
        }
    }

    private static readonly string[] Dossiers =
    [
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts"),
        "/usr/share/fonts/truetype/liberation", "/usr/share/fonts/truetype/liberation2", "/usr/share/fonts/truetype/freefont",
        "/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/TTF", "/Library/Fonts", "/System/Library/Fonts/Supplemental",
    ];

    // Par style : normal, gras, italique, gras italique (fichiers candidats, dans l'ordre)
    private static readonly string[][] Candidats =
    [
        ["arial.ttf", "LiberationSans-Regular.ttf", "FreeSans.ttf", "DejaVuSans.ttf", "Arial.ttf"],
        ["arialbd.ttf", "LiberationSans-Bold.ttf", "FreeSansBold.ttf", "DejaVuSans-Bold.ttf", "Arial Bold.ttf"],
        ["ariali.ttf", "LiberationSans-Italic.ttf", "FreeSansOblique.ttf", "DejaVuSans-Oblique.ttf", "Arial Italic.ttf"],
        ["arialbi.ttf", "LiberationSans-BoldItalic.ttf", "FreeSansBoldOblique.ttf", "DejaVuSans-BoldOblique.ttf", "Arial Bold Italic.ttf"],
    ];

    private static string? Trouver(int style)
    {
        foreach (var f in Candidats[style])
            foreach (var d in Dossiers)
            {
                var p = Path.Combine(d, f);
                if (File.Exists(p)) return p;
            }
        return null;
    }

    public FontResolverInfo? ResolveTypeface(string familyName, bool bold, bool italic)
    {
        var style = (bold ? 1 : 0) + (italic ? 2 : 0);
        // Style absent : on retombe sur le gras ou le normal (la simulation d'italique est faite par PDFsharp)
        foreach (var s in new[] { style, style & 1, 0 }.Distinct())
            if (Trouver(s) is not null)
                return new FontResolverInfo($"evh#{s}", bold && (s & 1) == 0, italic && (s & 2) == 0);
        return null;
    }

    public byte[]? GetFont(string faceName)
    {
        var s = int.Parse(faceName.AsSpan(faceName.IndexOf('#') + 1), CultureInfo.InvariantCulture);
        return Trouver(s) is { } p ? File.ReadAllBytes(p) : null;
    }
}

/// <summary>
/// Construction des PDF (jsPDF + autotable sur le site) : en-tête établissement, tableaux à en-tête répété,
/// pied « Généré le … – document de travail / officiel publié » et « Page i / n ».
/// </summary>
public static class Pdf
{
    public static readonly Color Ardoise = new(55, 65, 81), Nuit = new(31, 41, 55), Indigo = new(79, 70, 229), Emeraude = new(5, 150, 105);
    public static readonly Color FondAlterne = new(248, 250, 252), FondGris = new(245, 245, 245), GrisClair = new(240, 240, 240), TexteGris = new(180, 180, 180);
    public static readonly Color FondVert = new(240, 253, 244), FondSurligne = new(229, 231, 235), FondColonne = new(249, 250, 251);

    public static string Heures(double min) => $"{(int)Math.Floor(min / 60)}h{((int)Math.Round(min % 60)).ToString("00", CultureInfo.InvariantCulture)}";

    public static Document Nouveau(string titre)
    {
        Polices.Installer();
        var doc = new Document();
        doc.Info.Title = titre;
        doc.Info.Author = "EXAMENVH";
        var st = doc.Styles[StyleNames.Normal]!;
        st.Font.Name = Polices.Famille;
        st.Font.Size = 9;
        return doc;
    }

    public static Section Section(Document doc, bool paysage, bool a3 = false, double hautMm = 28, double basMm = 18, double cotesMm = 14)
    {
        var s = doc.AddSection();
        s.PageSetup = doc.DefaultPageSetup.Clone();
        // Dimensions explicites (la copie du format par défaut garde celles de l'A4 portrait)
        var (w, h) = a3 ? (297.0, 420.0) : (210.0, 297.0);
        s.PageSetup.PageFormat = a3 ? PageFormat.A3 : PageFormat.A4;
        s.PageSetup.Orientation = Orientation.Portrait;
        s.PageSetup.PageWidth = Unit.FromMillimeter(paysage ? h : w);
        s.PageSetup.PageHeight = Unit.FromMillimeter(paysage ? w : h);
        s.PageSetup.TopMargin = Unit.FromMillimeter(hautMm);
        s.PageSetup.BottomMargin = Unit.FromMillimeter(basMm);
        s.PageSetup.LeftMargin = Unit.FromMillimeter(cotesMm);
        s.PageSetup.RightMargin = Unit.FromMillimeter(cotesMm);
        s.PageSetup.HeaderDistance = Unit.FromMillimeter(8);
        s.PageSetup.FooterDistance = Unit.FromMillimeter(6);
        return s;
    }

    /// <summary>Largeur utile de la page de la section.</summary>
    public static Unit Largeur(Section s)
    {
        return s.PageSetup.PageWidth - s.PageSetup.LeftMargin - s.PageSetup.RightMargin;
    }

    public static void Image(Paragraph p, byte[]? octets, double largeurMm, double hauteurMm)
    {
        if (octets is not { Length: > 0 }) return;
        try
        {
            var img = p.AddImage("base64:" + Convert.ToBase64String(octets));
            img.LockAspectRatio = true;
            img.Width = Unit.FromMillimeter(largeurMm);
            if (hauteurMm > 0) img.Height = Unit.FromMillimeter(hauteurMm);
        }
        catch { /* image illisible : le document est produit sans elle */ }
    }

    /// <summary>En-tête du site (pdfTable) : logo, établissement, « session – année » à gauche ; titre et sous-titre à droite.</summary>
    public static void EnTeteStandard(Section s, EntetePdf e, string titre, string? sousTitre)
    {
        var t = s.Headers.Primary.AddTable();
        t.Borders.Visible = false;
        var larg = Largeur(s);
        var logo = e.Logo is { Length: > 0 };
        if (logo) t.AddColumn(Unit.FromMillimeter(44));
        t.AddColumn(Unit.FromMillimeter(80));
        t.AddColumn(larg - Unit.FromMillimeter(80) - (logo ? Unit.FromMillimeter(44) : 0));
        var r = t.AddRow();
        var i = 0;
        if (logo) { Image(r.Cells[i].AddParagraph(), e.Logo, 40, 14); i++; }
        var g = r.Cells[i].AddParagraph();
        g.AddFormattedText(string.IsNullOrEmpty(e.Etablissement) ? "Établissement" : e.Etablissement, new Font { Bold = true, Size = 11 });
        g.AddLineBreak();
        g.AddFormattedText($"{e.Session} – {e.Annee}", new Font { Size = 9 });
        var d = r.Cells[i + 1].AddParagraph();
        d.Format.Alignment = ParagraphAlignment.Right;
        d.AddFormattedText(titre, new Font { Bold = true, Size = 13 });
        if (!string.IsNullOrEmpty(sousTitre)) { d.AddLineBreak(); d.AddFormattedText(sousTitre, new Font { Size = 9 }); }
    }

    /// <summary>Pied du site : « Généré le … – document de travail / officiel publié » et « Page i / n ».</summary>
    public static void PiedStandard(Section s, EntetePdf e, DateTime? quand = null)
    {
        var t = s.Footers.Primary.AddTable();
        t.Borders.Visible = false;
        var larg = Largeur(s);
        t.AddColumn(larg * 0.75);
        t.AddColumn(larg * 0.25);
        var r = t.AddRow();
        r.Format.Font.Size = 8;
        r.Cells[0].AddParagraph($"Généré le {(quand ?? DateTime.Now).ToString("dd/MM/yyyy HH:mm:ss", CultureInfo.GetCultureInfo("fr-FR"))} – document {(e.Publie ? "officiel publié" : "de travail")}");
        var p = r.Cells[1].AddParagraph();
        p.Format.Alignment = ParagraphAlignment.Right;
        p.AddText("Page ");
        p.AddPageField();
        p.AddText(" / ");
        p.AddNumPagesField();
    }

    /// <summary>Tableau à en-tête répété ; <paramref name="largeurs"/> en millimètres (null : partage égal du reste).</summary>
    public static Table Tableau(Section s, IReadOnlyList<string> entetes, IEnumerable<IReadOnlyList<string>> lignes, Color fondEntete,
        double?[]? largeurs = null, double taille = 8.5, double marge = 1.8, Action<Row, int, IReadOnlyList<string>>? styleLigne = null,
        ParagraphAlignment alignement = ParagraphAlignment.Left)
    {
        var t = s.AddTable();
        t.Borders.Width = 0.4;
        t.Borders.Color = new Color(203, 213, 225);
        t.Format.Font.Size = taille;
        t.TopPadding = t.BottomPadding = Unit.FromMillimeter(marge * 0.6);
        t.LeftPadding = t.RightPadding = Unit.FromMillimeter(marge);
        var total = Largeur(s);
        var fixes = largeurs?.Where(x => x is not null).Sum(x => x!.Value) ?? 0;
        var libres = entetes.Count - (largeurs?.Count(x => x is not null) ?? 0);
        var reste = libres > 0 ? (total - Unit.FromMillimeter(fixes)) / libres : Unit.Zero;
        for (var i = 0; i < entetes.Count; i++)
        {
            var w = largeurs is not null && i < largeurs.Length && largeurs[i] is { } mm ? Unit.FromMillimeter(mm) : reste;
            t.AddColumn(w);
        }
        var h = t.AddRow();
        h.HeadingFormat = true;
        h.Shading.Color = fondEntete;
        h.Format.Font.Bold = true;
        h.Format.Font.Color = Colors.White;
        h.VerticalAlignment = VerticalAlignment.Center;
        for (var i = 0; i < entetes.Count; i++) Texte(h.Cells[i], entetes[i]);
        var n = 0;
        foreach (var l in lignes)
        {
            var r = t.AddRow();
            r.VerticalAlignment = VerticalAlignment.Center;
            r.Format.Alignment = alignement;
            for (var i = 0; i < entetes.Count && i < l.Count; i++) Texte(r.Cells[i], l[i]);
            styleLigne?.Invoke(r, n, l);
            n++;
        }
        return t;
    }

    /// <summary>Texte d'une cellule, retours à la ligne compris.</summary>
    public static Paragraph Texte(Cell c, string texte)
    {
        var p = c.AddParagraph();
        var lignes = (texte ?? "").Split('\n');
        for (var i = 0; i < lignes.Length; i++)
        {
            if (i > 0) p.AddLineBreak();
            p.AddText(lignes[i]);
        }
        return p;
    }

    /// <summary>Tableau simple du site (pdfTable) : une section par groupe, en-tête et pied standard.</summary>
    public static void TableauSimple(string chemin, EntetePdf e, string titre, IReadOnlyList<string> entetes, IReadOnlyList<SectionPdf> sections,
        bool paysage = false, string? sousTitre = null, Func<IReadOnlyList<string>, bool>? surligner = null, double?[]? largeurs = null)
    {
        var doc = Nouveau(titre);
        var liste = sections.Count > 0 ? sections : [new SectionPdf("", [])];
        foreach (var sec in liste)
        {
            var s = Section(doc, paysage);
            EnTeteStandard(s, e, titre, sousTitre);
            PiedStandard(s, e);
            if (!string.IsNullOrEmpty(sec.Titre))
            {
                var p = s.AddParagraph(sec.Titre);
                p.Format.Font.Bold = true;
                p.Format.Font.Size = 11;
                p.Format.SpaceAfter = Unit.FromMillimeter(2);
            }
            Tableau(s, entetes, sec.Lignes, Ardoise, largeurs, styleLigne: (r, i, l) =>
            {
                if (surligner is not null && surligner(l)) { r.Shading.Color = FondSurligne; r.Format.Font.Italic = true; }
                else if (i % 2 == 1) r.Shading.Color = FondAlterne;
            });
        }
        Enregistrer(doc, chemin);
    }

    /// <summary>Bloc de signature (image et nom du chef d'établissement), aligné à droite.</summary>
    public static void Signature(Section s, EntetePdf e, bool avecCivilite = true)
    {
        var p = s.AddParagraph();
        p.Format.Alignment = ParagraphAlignment.Right;
        p.Format.SpaceBefore = Unit.FromMillimeter(8);
        p.Format.KeepTogether = true;
        Image(p, e.Signature, 45, 20);
        if (e.Signature is { Length: > 0 }) p.AddLineBreak();
        p.AddFormattedText(e.NomChef, new Font { Bold = true, Size = 10 });
        if (avecCivilite && !string.IsNullOrEmpty(e.CiviliteChef)) { p.AddLineBreak(); p.AddFormattedText(e.CiviliteChef, new Font { Size = 10 }); }
    }

    public static void Enregistrer(Document doc, string chemin)
    {
        var r = new PdfDocumentRenderer { Document = doc };
        r.RenderDocument();
        var dir = Path.GetDirectoryName(Path.GetFullPath(chemin));
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        r.PdfDocument.Save(chemin);
    }

    public static void Titre(Section s, string texte, double taille, bool gras = true, ParagraphAlignment align = ParagraphAlignment.Center, double apresMm = 1.5)
    {
        var p = s.AddParagraph(texte);
        p.Format.Font.Size = taille;
        p.Format.Font.Bold = gras;
        p.Format.Alignment = align;
        p.Format.SpaceAfter = Unit.FromMillimeter(apresMm);
    }

    public static void Logo(Section s, EntetePdf e, double largeurMm, ParagraphAlignment align = ParagraphAlignment.Center)
    {
        if (e.Logo is not { Length: > 0 }) return;
        var p = s.AddParagraph();
        p.Format.Alignment = align;
        p.Format.SpaceAfter = Unit.FromMillimeter(3);
        Image(p, e.Logo, largeurMm, 0);
    }

    public static void Cellule(Cell c, Color? fond = null, Color? texte = null, bool? gras = null)
    {
        if (fond is { } f) c.Shading.Color = f;
        if (texte is { } t) c.Format.Font.Color = t;
        if (gras is { } g) c.Format.Font.Bold = g;
    }
}
