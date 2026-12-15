using ExamenVH.Core.Domain;
using UglyToad.PdfPig;
using UglyToad.PdfPig.Content;

namespace ExamenVH.Core.Services;

/// <summary>
/// Extraction du contenu d'un PDF (src/lib/pdfText.ts) : textes positionnés et rectangles remplis de chaque page,
/// en coordonnées depuis le haut. Les mots d'une même ligne séparés par une simple espace sont regroupés, comme les
/// chaînes de texte que restitue pdf.js. L'analyse (emplois du temps Pronote) est faite par <see cref="Pronote"/>.
/// </summary>
public static class LecturePdf
{
    public static List<PagePdf> Pages(string chemin) => Pages(File.ReadAllBytes(chemin));

    public static List<PagePdf> Pages(byte[] octets)
    {
        var pages = new List<PagePdf>();
        using var doc = PdfDocument.Open(octets);
        foreach (var page in doc.GetPages())
        {
            var hauteur = page.Height;
            pages.Add(new PagePdf(page.Number, page.Width, hauteur, Textes(page, hauteur), Rectangles(page, hauteur)));
        }
        return pages;
    }

    private static List<TextePdf> Textes(Page page, double hauteur)
    {
        var mots = page.GetWords()
            .Where(w => !string.IsNullOrWhiteSpace(w.Text) && w.Letters.Count > 0)
            .Select(w =>
            {
                var l0 = w.Letters[0];
                var taille = w.Letters.Max(l => l.PointSize);
                var fin = w.Letters[^1].EndBaseLine.X;
                return (Texte: w.Text, X: l0.StartBaseLine.X, Fin: Math.Max(fin, w.BoundingBox.Right), Base: l0.StartBaseLine.Y, Taille: taille > 0 ? taille : w.BoundingBox.Height);
            })
            .ToList();
        // Regroupement en chaînes : même ligne de base, écart de l'ordre d'une espace
        var sortie = new List<TextePdf>();
        foreach (var ligne in mots.GroupBy(m => Math.Round(m.Base * 2) / 2).OrderByDescending(g => g.Key))
        {
            (string Texte, double X, double Fin, double Base, double Taille)? cur = null;
            foreach (var m in ligne.OrderBy(m => m.X))
            {
                if (cur is { } c && m.X - c.Fin <= Math.Max(c.Taille, m.Taille) * 0.45 && Math.Abs(m.Taille - c.Taille) < 0.5)
                    cur = (c.Texte + " " + m.Texte, c.X, m.Fin, c.Base, c.Taille);
                else
                {
                    if (cur is { } p) sortie.Add(Item(p, hauteur));
                    cur = m;
                }
            }
            if (cur is { } d) sortie.Add(Item(d, hauteur));
        }
        return sortie;
    }

    private static TextePdf Item((string Texte, double X, double Fin, double Base, double Taille) m, double hauteur) =>
        new(m.Texte, m.X, hauteur - m.Base, Math.Max(0, m.Fin - m.X), m.Taille > 0 ? m.Taille : 8);

    private static List<RectPdf> Rectangles(Page page, double hauteur)
    {
        var rects = new List<RectPdf>();
        try
        {
            foreach (var path in page.Paths)
            {
                if (!path.IsFilled) continue;
                var blanc = false;
                if (path.FillColor is { } couleur)
                {
                    var (r, g, b) = couleur.ToRGBValues();
                    blanc = r * 255 > 245 && g * 255 > 245 && b * 255 > 245;
                }
                foreach (var sp in path)
                {
                    if (sp.GetBoundingRectangle() is not { } bb) continue;
                    rects.Add(new RectPdf(bb.Left, hauteur - bb.Top, bb.Width, bb.Height, blanc));
                }
            }
        }
        catch (Exception)
        {
            // Rectangles indisponibles : lecture par les textes
        }
        return rects;
    }
}
