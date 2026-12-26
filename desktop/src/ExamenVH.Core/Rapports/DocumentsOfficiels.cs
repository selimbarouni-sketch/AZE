using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;
using PdfSharp.Drawing;

namespace ExamenVH.Core.Rapports;

/// <summary>Tout ce qu'il faut pour produire les documents d'une session (contextFromDb + config du site).</summary>
public sealed class ContexteDocuments
{
    public required ContexteSurveillance Contexte { get; init; }
    public required Etablissement Etablissement { get; init; }
    public required Session Session { get; init; }
    public required EntetePdf Entete { get; init; }
    /// <summary>Libellés des sessions (clé → libellé), pour nommer les autres sessions.</summary>
    public Dictionary<string, string> Libelles { get; init; } = [];
    public List<StageCandidat> Stage { get; init; } = [];

    public VueSurveillance Vue => Contexte.Session;
    public string LibelleSession => string.IsNullOrEmpty(Session.Libelle) ? Session.Id : Session.Libelle;
    public JsonObject Parametres => DonneesSession.Objet(Etablissement.AutresParametres);
    public string? Parametre(string cle) => Parametres[cle] is JsonValue v ? Surveillance.Txt(v) : null;
    public int? Entier(string cle) => Parametres[cle] is JsonValue v && double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var d) ? (int)d : null;
    public string TitreChef => !string.IsNullOrEmpty(Etablissement.TitreChef) ? Etablissement.TitreChef
        : !string.IsNullOrEmpty(Etablissement.CiviliteChef) ? Etablissement.CiviliteChef : "Le chef d'établissement";
}

/// <summary>Filtre des procès-verbaux (PvFilter).</summary>
public sealed record FiltrePv(string? Epreuve = null, string? Classe = null, string? Date = null);

/// <summary>Filtre des listes d'affichage (DisplayFilter).</summary>
public sealed record FiltreAffichage(string? Date = null, string? Epreuve = null, string? Salle = null);

/// <summary>
/// Documents officiels de l'établissement (src/lib/officialDocs.ts) : convocations des candidats et des surveillants,
/// procès-verbaux de présence, listes d'affichage, convocations de l'oral de stage.
/// Mise en page sobre : en-tête de l'établissement sur chaque page, titres à empattement, filets fins,
/// tableaux paginés à en-tête répété, pied de page avec pagination.
/// </summary>
public static partial class DocumentsOfficiels
{
    public static readonly Color Encre = new(33, 37, 41), Marine = new(28, 52, 84), Gris = new(110, 117, 125), Filet = new(196, 200, 205), Fond = new(245, 246, 248);
    private const double M = 16;
    private static readonly CultureInfo FrC = CultureInfo.GetCultureInfo("fr-FR");
    private static readonly Comparer<string> Fr = Comparer<string>.Create(Convocations.Comparer);

    public const string ConsignesEleves = """
        <ul>
        <li>Attention : Les aménagements accordés pour cet examen ne préjugent pas de la décision finale qui sera rendue par les services du Rectorat pour l'examen officiel.</li>
        <li>Présence obligatoire 15 minutes avant le début des épreuves.</li>
        <li>Pièce d'identité ou carnet de correspondance obligatoire.</li>
        <li>Sacs et téléphones portables éteints à déposer à l'entrée.</li>
        <li>Toute tentative de fraude sera sanctionnée.</li>
        <li>Le silence est exigé dès l'entrée en salle d'examen.</li>
        <li>La calculatrice est autorisée sauf mention contraire sur le sujet.</li>
        <li>Sortie autorisée après 1h d'épreuve et jusqu'à 30 minutes avant la fin de l'examen.</li>
        </ul>
        """;

    public const string ConsignesSurveillants = """
          <p><strong>INSTRUCTIONS GÉNÉRALES POUR LES SURVEILLANTS</strong></p>
          <ul>
            <li>Se présenter au secrétariat <strong>15 minutes avant</strong> le début des épreuves.</li>
            <li>Récupérer la pochette de salle contenant les sujets, les listes d'émargement et les copies.</li>
            <li>Vérifier l'identité des candidats à l'entrée de la salle.</li>
            <li>Faire émarger les candidats et vérifier le nombre de copies à la fin.</li>
          </ul>
          <p><em>Rappel : Le port du téléphone portable est strictement interdit pour les surveillants et les candidats dans les salles d'examen.</em></p>
        """;

    public const string PiedSurveillants = """
          <p>En cas d'empêchement de dernière minute, merci de contacter le secrétariat de direction au 01.02.03.04.05 dans les plus brefs délais.</p>
          <p>Nous vous remercions pour votre collaboration au bon déroulement de ces épreuves.</p>
        """;

    /* ------------------------------------------------------------------ dates et heures */

    /// <summary>« Lundi 15 juin 2026 » (longDate).</summary>
    public static string DateLongue(string? iso)
    {
        if (!DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return iso ?? "";
        var s = d.ToString("dddd d MMMM yyyy", FrC);
        return char.ToUpper(s[0], FrC) + s[1..];
    }

    private static string Minuscule(string s) => s.Length > 0 ? char.ToLower(s[0], FrC) + s[1..] : s;
    public static string Aujourdhui() => DateTime.Now.ToString("d MMMM yyyy", FrC);
    public static string Hhmm(int m) => Inscriptions.FmtMin(m).Replace("h", " h ");
    public static string Plage(int a, int b) => $"{Hhmm(a)} – {Hhmm(b)}";
    private static string H(string hhmm) => hhmm.Replace(":", " h ");
    private static int Min(string t) { var p = t.Split(':'); return (int.TryParse(p[0], out var h) ? h : 0) * 60 + (p.Length > 1 && int.TryParse(p[1], out var m) ? m : 0); }

    /// <summary>Date de signature : la date d'impression réglée (ISO ou texte libre), sinon aujourd'hui.</summary>
    public static string DateSignature(Etablissement e)
    {
        if (string.IsNullOrWhiteSpace(e.DateImpression)) return Aujourdhui();
        if (DateTime.TryParseExact(e.DateImpression, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return d.ToString("d MMMM yyyy", FrC);
        return e.DateImpression;
    }

    /// <summary>Nom de fichier sans accents ni espaces (accepté partout).</summary>
    public static string NomFichier(string nom) => Souligne().Replace(NonSur().Replace(Texte.SansAccents(nom), "_"), "_");

    /* ------------------------------------------------------------------ mise en page */

    private static double Mesurer(string texte, string famille, double taille, bool gras)
    {
        Polices.Installer();
        using var g = XGraphics.CreateMeasureContext(new XSize(2000, 2000), XGraphicsUnit.Point, XPageDirection.Downwards);
        var f = new XFont(famille, taille, gras ? XFontStyleEx.Bold : XFontStyleEx.Regular);
        return g.MeasureString(texte, f).Width * 25.4 / 72;
    }

    private static Section Page(Document doc, ContexteDocuments d, string titre, string? sousTitre, bool paysage = false, bool afficherChefEntete = true)
    {
        var s = Pdf.Section(doc, paysage, false, 53, 20, M);
        s.PageSetup.HeaderDistance = Unit.FromMillimeter(10);
        s.PageSetup.FooterDistance = Unit.FromMillimeter(7);
        EnTete(s, d, titre, sousTitre, afficherChefEntete);
        Pied(s, d);
        return s;
    }

    /// <summary>En-tête de l'établissement, identique sur toutes les pages (header).</summary>
    private static void EnTete(Section s, ContexteDocuments d, string titre, string? sousTitre, bool afficherChef = true)
    {
        var e = d.Etablissement;
        var larg = Pdf.Largeur(s).Millimeter;
        var t = s.Headers.Primary.AddTable();
        t.Borders.Visible = false;
        t.LeftPadding = t.RightPadding = 0;
        var logo = e.Logo is { Length: > 0 };
        if (logo) t.AddColumn(Unit.FromMillimeter(53));
        var reste = larg - (logo ? 53 : 0);
        t.AddColumn(Unit.FromMillimeter(reste - 70));
        t.AddColumn(Unit.FromMillimeter(70));
        var r = t.AddRow();
        r.Height = Unit.FromMillimeter(16);
        r.VerticalAlignment = VerticalAlignment.Center;
        var i = 0;
        if (logo) { Pdf.Image(r.Cells[0].AddParagraph(), e.Logo, 48, 16); i = 1; }
        var nom = string.IsNullOrEmpty(e.Nom) ? "Établissement" : e.Nom;
        var taille = 12.5;
        while (taille > 8 && Mesurer(nom, Polices.Serif, taille, true) > reste - 72) taille -= 0.5;
        var g = r.Cells[i].AddParagraph();
        g.AddFormattedText(nom, new Font { Name = Polices.Serif, Bold = true, Size = taille, Color = Marine });
        g.AddLineBreak();
        g.AddFormattedText(string.Join(" · ", new[] { e.Ville, $"Année scolaire {(string.IsNullOrEmpty(d.Session.Annee) ? e.AnneeScolaire : d.Session.Annee)}" }.Where(x => !string.IsNullOrEmpty(x))),
            new Font { Size = 8.5, Color = Gris });
        var dr = r.Cells[i + 1].AddParagraph();
        dr.Format.Alignment = ParagraphAlignment.Right;
        dr.Format.Font.Size = 8.5;
        dr.Format.Font.Color = Gris;
        dr.AddText(d.LibelleSession);
        dr.AddLineBreak();
        if (afficherChef && !string.IsNullOrEmpty(e.NomChef))
            dr.AddText($"{(string.IsNullOrEmpty(e.TitreChef) ? e.CiviliteChef : e.TitreChef)} : {e.NomChef}".Trim());
        // Double filet
        var f1 = s.Headers.Primary.AddParagraph();
        f1.Format.SpaceBefore = Unit.FromMillimeter(1.5);
        f1.Format.Font.Size = 1;
        f1.Format.Borders.Bottom.Width = Unit.FromMillimeter(0.5);
        f1.Format.Borders.Bottom.Color = Marine;
        var f2 = s.Headers.Primary.AddParagraph();
        f2.Format.Font.Size = 1;
        f2.Format.SpaceBefore = Unit.FromMillimeter(0.6);
        f2.Format.Borders.Bottom.Width = Unit.FromMillimeter(0.15);
        f2.Format.Borders.Bottom.Color = Marine;
        var ti = s.Headers.Primary.AddParagraph();
        ti.Format.Alignment = ParagraphAlignment.Center;
        ti.Format.SpaceBefore = Unit.FromMillimeter(6);
        ti.AddFormattedText(string.Join(" ", titre.ToUpper(FrC).ToCharArray()) is var _ ? titre.ToUpper(FrC) : "", new Font { Name = Polices.Serif, Bold = true, Size = 17, Color = Encre });
        if (!string.IsNullOrEmpty(sousTitre))
        {
            var st = s.Headers.Primary.AddParagraph();
            st.Format.Alignment = ParagraphAlignment.Center;
            st.Format.SpaceBefore = Unit.FromMillimeter(1);
            st.AddFormattedText(sousTitre, new Font { Name = Polices.Serif, Italic = true, Size = 11, Color = Gris });
        }
    }

    /// <summary>Pied de page et pagination (finish).</summary>
    private static void Pied(Section s, ContexteDocuments d)
    {
        var t = s.Footers.Primary.AddTable();
        t.Borders.Visible = false;
        t.LeftPadding = t.RightPadding = 0;
        var larg = Pdf.Largeur(s);
        t.AddColumn(larg * 0.7);
        t.AddColumn(larg * 0.3);
        var r = t.AddRow();
        r.Borders.Top.Width = Unit.FromMillimeter(0.2);
        r.Borders.Top.Color = Filet;
        r.TopPadding = Unit.FromMillimeter(1.5);
        r.Format.Font.Size = 7.5;
        r.Format.Font.Color = Gris;
        r.Cells[0].AddParagraph($"{d.Etablissement.Nom} · édité le {Aujourdhui()}");
        var p = r.Cells[1].AddParagraph();
        p.Format.Alignment = ParagraphAlignment.Right;
        p.AddText("Page ");
        p.AddPageField();
        p.AddText(" / ");
        p.AddNumPagesField();
    }

    /// <summary>Petite étiquette en capitales grises (label).</summary>
    private static void Etiquette(Paragraph p, string texte)
    {
        p.AddFormattedText(texte.ToUpper(FrC), new Font { Bold = true, Size = 7, Color = Gris });
    }

    /// <summary>Encadré gris à colonnes : (étiquette, valeur, police de la valeur).</summary>
    private static Table Encadre(Section s, IReadOnlyList<(string Etiquette, string Valeur, Font Police, double? Largeur)> cols, string? note = null)
    {
        var t = s.AddTable();
        t.Borders.Width = Unit.FromMillimeter(0.2);
        t.Borders.Color = Filet;
        t.Borders.Left.Visible = t.Borders.Right.Visible = true;
        t.Shading.Color = Fond;
        t.LeftPadding = Unit.FromMillimeter(4);
        t.TopPadding = Unit.FromMillimeter(2.5);
        t.BottomPadding = Unit.FromMillimeter(2.5);
        var larg = Pdf.Largeur(s).Millimeter;
        var fixes = cols.Where(c => c.Largeur is not null).Sum(c => c.Largeur!.Value);
        var libres = cols.Count(c => c.Largeur is null);
        foreach (var c in cols) t.AddColumn(Unit.FromMillimeter(c.Largeur ?? (larg - fixes) / Math.Max(1, libres)));
        var r = t.AddRow();
        for (var i = 0; i < cols.Count; i++)
        {
            r.Cells[i].Borders.Left.Visible = i == 0;
            r.Cells[i].Borders.Right.Visible = i == cols.Count - 1;
            Etiquette(r.Cells[i].AddParagraph(), cols[i].Etiquette);
            var v = r.Cells[i].AddParagraph();
            v.Format.SpaceBefore = Unit.FromMillimeter(1.2);
            v.AddFormattedText(cols[i].Valeur, cols[i].Police.Clone());
        }
        if (note is not null)
        {
            var n = r.Cells[0].AddParagraph();
            n.Format.SpaceBefore = Unit.FromMillimeter(1);
            n.AddFormattedText(note, new Font { Size = 8.5, Color = Gris });
        }
        return t;
    }

    private static Font Police(double taille, bool gras = false, bool serif = false, Color? couleur = null) =>
        new() { Size = taille, Bold = gras, Name = serif ? Polices.Serif : Polices.Famille, Color = couleur ?? Encre };

    private static void Espace(Section s, double mm)
    {
        var p = s.AddParagraph();
        p.Format.Font.Size = 1;
        p.Format.SpaceAfter = Unit.FromMillimeter(mm);
    }

    private static Paragraph Phrase(Section s, string texte, double taille = 10, double avant = 0)
    {
        var p = s.AddParagraph();
        p.Format.Font.Size = taille;
        p.Format.Font.Color = Encre;
        p.Format.SpaceBefore = Unit.FromMillimeter(avant);
        p.AddText(texte);
        return p;
    }

    /// <summary>Colonne d'un tableau sobre : largeur (mm, null = reste), gras, taille, couleur, alignement.</summary>
    private sealed record Col(string Titre, double? Largeur = null, bool Gras = false, double? Taille = null, Color? Couleur = null, ParagraphAlignment Align = ParagraphAlignment.Left);

    /// <summary>Tableau « plain » du site : filet fin sous chaque ligne, en-tête marine souligné, répété sur chaque page.</summary>
    private static Table Sobre(Section s, IReadOnlyList<Col> cols, IEnumerable<IReadOnlyList<string>> lignes, double taille = 9.5, double hauteurMin = 0, double? largeurTotale = null)
    {
        var t = s.AddTable();
        t.Borders.Visible = false;
        t.Format.Font.Size = taille;
        t.Format.Font.Color = Encre;
        t.TopPadding = t.BottomPadding = Unit.FromMillimeter(2.2);
        t.LeftPadding = t.RightPadding = Unit.FromMillimeter(2);
        var larg = largeurTotale ?? Pdf.Largeur(s).Millimeter;
        var fixes = cols.Where(c => c.Largeur is not null).Sum(c => c.Largeur!.Value);
        var libres = cols.Count(c => c.Largeur is null);
        foreach (var c in cols) t.AddColumn(Unit.FromMillimeter(c.Largeur ?? Math.Max(10, (larg - fixes) / Math.Max(1, libres))));
        var h = t.AddRow();
        h.HeadingFormat = true;
        h.Format.Font.Bold = true;
        h.Format.Font.Size = 8;
        h.Format.Font.Color = Marine;
        h.Borders.Bottom.Width = Unit.FromMillimeter(0.5);
        h.Borders.Bottom.Color = Marine;
        for (var i = 0; i < cols.Count; i++) { var p = h.Cells[i].AddParagraph(cols[i].Titre); p.Format.Alignment = cols[i].Align; }
        foreach (var l in lignes)
        {
            var r = t.AddRow();
            r.VerticalAlignment = VerticalAlignment.Center;
            if (hauteurMin > 0) { r.Height = Unit.FromMillimeter(hauteurMin); r.HeightRule = RowHeightRule.AtLeast; }
            r.Borders.Bottom.Width = Unit.FromMillimeter(0.15);
            r.Borders.Bottom.Color = Filet;
            for (var i = 0; i < cols.Count && i < l.Count; i++)
            {
                var p = Pdf.Texte(r.Cells[i], l[i]);
                p.Format.Alignment = cols[i].Align;
                if (cols[i].Gras) p.Format.Font.Bold = true;
                if (cols[i].Taille is { } tt) p.Format.Font.Size = tt;
                if (cols[i].Couleur is { } cc) p.Format.Font.Color = cc;
            }
        }
        return t;
    }

    /// <summary>Bloc signature de la direction (directorSignature).</summary>
    private static void SignatureDirection(Section s, ContexteDocuments d, double avant = 10)
    {
        var e = d.Etablissement;
        var p = s.AddParagraph();
        p.Format.LeftIndent = Pdf.Largeur(s) - Unit.FromMillimeter(70);
        p.Format.SpaceBefore = Unit.FromMillimeter(avant);
        p.Format.KeepTogether = true;
        p.Format.Font.Size = 9.5;
        p.Format.Font.Color = Encre;
        p.AddText($"Fait à {(string.IsNullOrEmpty(e.Ville) ? "…" : e.Ville)}, le {DateSignature(e)}");
        p.AddLineBreak();
        p.AddFormattedText(d.TitreChef, TextFormat.Bold);
        if (!string.IsNullOrEmpty(e.NomChef)) { p.AddLineBreak(); p.AddText(e.NomChef); }
        if (e.Signature is { Length: > 0 })
        {
            p.AddLineBreak();
            Pdf.Image(p, e.Signature, 34, 17);
            Pdf.MarquerSigne(s.Document!);
        }
    }

    private static void Enregistrer(Document doc, ContexteDocuments d, string chemin) => Pdf.Enregistrer(doc, chemin, d.Entete);

    /// <summary>Le moteur de texte enrichi du site ne gère pas les balises de liste englobantes (cleanHtml).</summary>
    public static string Nettoyer(string h) => BlancsDoubles().Replace(Listes().Replace(h, ""), "\n");

    private static void Consignes(Section s, string html, double taille, string couleur, double avant)
    {
        var first = true;
        TexteRiche.Rendre(() =>
        {
            var p = s.AddParagraph();
            if (first) { p.Format.SpaceBefore = Unit.FromMillimeter(avant); first = false; }
            return p;
        }, html, new FormatTexte("helvetica", taille, couleur));
    }

    private static int Cmp(Eleve a, Eleve b) => Fr.Compare(a.Nom, b.Nom) is var c && c != 0 ? c : Fr.Compare(a.Prenom, b.Prenom);

    /* ------------------------------------------------------------------ convocations élèves */

    /// <summary>Convocations des candidats : une page par candidat convoqué (convocationsEleves). Faux si aucun.</summary>
    public static bool ConvocationsEleves(ContexteDocuments d, IEnumerable<Eleve> eleves, string chemin)
    {
        var doc = Pdf.Nouveau("Convocations des candidats");
        var info = Nettoyer(d.Parametre("txtConvocInfo") is { Length: > 0 } x ? x : ConsignesEleves);
        var n = 0;
        var tries = eleves.OrderBy(s => s.Classe, Comparer<string>.Create((a, b) => OrdreNaturel.Instance.Compare(a, b)))
            .ThenBy(s => s.Nom, Fr).ThenBy(s => s.Prenom, Fr);
        foreach (var el in tries)
        {
            var lignes = Convocations.Eleve(d.Vue, el);
            if (lignes.Count == 0) continue;
            n++;
            var s = Page(doc, d, "Convocation", d.LibelleSession, afficherChefEntete: false);
            string? note = Inscriptions.EstTT(el) ? "Temps majoré d'un tiers : les horaires ci-dessous en tiennent compte."
                : Inscriptions.EstAmenage(el) ? "Aménagements accordés : la salle et les conditions en tiennent compte." : null;
            Encadre(s, [
                ("Candidat(e)", $"{el.Nom.ToUpper(FrC)} {el.Prenom}", Police(15, true, true), null),
                ("Classe", el.Classe, Police(11), 30),
                ("N° candidat", !string.IsNullOrEmpty(el.Ine) ? el.Ine : !string.IsNullOrEmpty(el.Anonymat) ? el.Anonymat : "—", Police(11), 30),
            ], note);
            Phrase(s, "Vous êtes convoqué(e) aux épreuves suivantes. Présentez-vous 15 minutes avant le début de chaque épreuve.", 10, 8);
            Espace(s, 2);
            Sobre(s, [new("Date", 52), new("Épreuve"), new("Horaire", 34), new("Salle", 28, true)],
                lignes.Select(l => (IReadOnlyList<string>)[DateLongue(l.Date), l.Epreuve, $"{H(l.Debut)} – {H(l.Fin)}", l.Salle]));
            var lab = s.AddParagraph();
            lab.Format.SpaceBefore = Unit.FromMillimeter(10);
            Etiquette(lab, "Consignes");
            Consignes(s, info, 9, "#212529", 3);
            SignatureDirection(s, d, 8);
        }
        if (n == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    /* ------------------------------------------------------------- convocations surveillants */

    /// <summary>Convocations des surveillants : une page par enseignant ayant une mission (convocationsSurveillants).</summary>
    public static bool ConvocationsSurveillants(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Convocations des surveillants");
        var info = Nettoyer(d.Parametre("txtConvocProfsInfo") is { Length: > 0 } x ? x : ConsignesSurveillants);
        var pied = Nettoyer(d.Parametre("txtConvocProfsFooter") is { Length: > 0 } y ? y : PiedSurveillants);
        const string titre = "Convocation – service d'examen";
        var n = 0;
        foreach (var t in d.Contexte.Enseignants.OrderBy(Surveillance.NomEnseignant, Fr))
        {
            var lignes = Convocations.Enseignant(d.Contexte, Surveillance.NomEnseignant(t));
            if (lignes.Count == 0) continue;
            n++;
            var s = Page(doc, d, titre, d.LibelleSession, afficherChefEntete: false);
            Encadre(s, [
                ("Destinataire", $"{t.Civ} {t.Nom.ToUpper(FrC)} {t.Prenom}", Police(14, true, true), null),
                ("Discipline", string.IsNullOrEmpty(t.Matiere) ? "—" : t.Matiere, Police(10.5), 55),
            ]);
            var minutes = lignes.Sum(l => Min(l.Fin) - Min(l.Debut));
            Phrase(s, $"Vous êtes convoqué(e) pour {lignes.Count} mission(s), soit {minutes / 60} h {minutes % 60:00} au total.", 10, 8);
            Espace(s, 2);
            Sobre(s, [new("Date", 50), new("Horaire", 32), new("Mission", 50, true), new("Épreuve")],
                lignes.Select(l => (IReadOnlyList<string>)[DateLongue(l.Date), $"{H(l.Debut)} – {H(l.Fin)}",
                    l.Salle == "Volant" ? "Surveillant volant (couloirs)"
                    : l.Epreuve.StartsWith("Jury", StringComparison.Ordinal) ? $"Examinateur – {l.Epreuve}, salle {l.Salle}"
                    : $"Surveillance – {(SalleDebut().IsMatch(l.Salle) ? l.Salle : $"salle {l.Salle}")}",
                    l.Epreuve.StartsWith("Jury", StringComparison.Ordinal) ? "Oral" : l.Epreuve]));
            var lab = s.AddParagraph();
            lab.Format.SpaceBefore = Unit.FromMillimeter(10);
            Etiquette(lab, "Consignes de surveillance");
            Consignes(s, info, 9, "#212529", 3);
            Consignes(s, pied, 8.5, "#6e757d", 2);
            SignatureDirection(s, d, 6);
        }
        if (n == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    /* -------------------------------------------------- procès-verbaux de présence et d'émargement */

    /// <summary>Surveillants affectés à une salle pendant une épreuve (roomSupervisors).</summary>
    public static List<string> SurveillantsSalle(ContexteSurveillance c, Epreuve e, string salle)
    {
        var ws = Inscriptions.FenetresEpreuve(e, TypeCreneau.Std).Concat(Inscriptions.FenetresEpreuve(e, TypeCreneau.Tt)).ToList();
        return Surveillance.Besoins(c).Where(n => n.Salle == salle && ws.Any(w => Inscriptions.Chevauche(w, n.Fenetre)))
            .Select(n => c.Session.Planning.GetValueOrDefault(n.Cle)).Where(x => !string.IsNullOrEmpty(x)).Select(x => x!).Distinct().ToList();
    }

    /// <summary>Candidats d'une épreuve par salle (seatFor), salles en ordre naturel.</summary>
    public static List<(string Salle, List<Eleve> Eleves)> ParSalle(VueSurveillance v, Epreuve e, Func<Eleve, bool>? garder = null, string? seuleSalle = null)
    {
        var idx = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var o = new List<(string, List<Eleve>)>();
        foreach (var s in v.Eleves)
        {
            if (garder is not null && !garder(s)) continue;
            if (Inscriptions.FenetresCandidat(s, e).Count == 0) continue;
            var salle = Inscriptions.SalleDe(s.Id, e, idx);
            if (string.IsNullOrEmpty(salle) || (seuleSalle is not null && salle != seuleSalle)) continue;
            var i = o.FindIndex(x => x.Item1 == salle);
            if (i < 0) o.Add((salle, [s])); else o[i].Item2.Add(s);
        }
        return o.OrderBy(x => x.Item1, Comparer<string>.Create((a, b) => OrdreNaturel.Instance.Compare(a, b))).ToList();
    }

    /// <summary>Procès-verbaux de présence : une page par épreuve et par salle (proceVerbaux).</summary>
    public static bool ProcesVerbaux(ContexteDocuments d, FiltrePv f, string chemin)
    {
        var c = d.Contexte;
        var doc = Pdf.Nouveau("Procès-verbaux de présence");
        var autres = Repartition.OccupationAutres(c.Autres.Select(v => new VueSession(d.Libelles.GetValueOrDefault(v.Nom, v.Nom), v.Eleves, v.Epreuves, v.Distribution, v.ParEpreuve)));
        var n = 0;
        const string titre = "Procès-verbal de présence";
        foreach (var e in c.Session.Epreuves)
        {
            if (f.Epreuve is not null && e.Nom != f.Epreuve) continue;
            if (f.Date is not null && e.Date != f.Date) continue;
            foreach (var (salle, liste) in ParSalle(c.Session, e, s => f.Classe is null || s.Classe == f.Classe))
            {
                n++;
                var sous = $"{e.Nom} — {DateLongue(e.Date)}";
                var s = Page(doc, d, titre, sous);
                var ws = liste.SelectMany(x => Inscriptions.FenetresCandidat(x, e)).ToList();
                int debut = ws.Min(w => w.Debut), fin = ws.Max(w => w.Fin);
                var finStd = liste.Where(x => !Inscriptions.EstTT(x)).SelectMany(x => Inscriptions.FenetresCandidat(x, e)).Select(w => w.Fin).DefaultIfEmpty(0).Max();
                var r = c.Salles.FirstOrDefault(x => x.Nom == salle);
                Encadre(s, [
                    ("Salle", salle, Police(10.5, true), null),
                    ("Horaire", finStd != 0 && finStd != fin ? $"{Plage(debut, finStd)} (tiers-temps : {Hhmm(fin)})" : Plage(debut, fin), Police(8.8), null),
                    ("Capacité", r is not null ? $"{r.Capacite} places" : "—", Police(10.5), null),
                    ("Inscrits", liste.Count.ToString(CultureInfo.InvariantCulture), Police(10.5), null),
                ]);
                var partage = autres.GetValueOrDefault(salle, []).Where(o => o.Date == e.Date && o.Debut < fin && debut < o.Fin).ToList();
                if (partage.Count > 0)
                {
                    var parSession = new List<(string, int)>();
                    foreach (var o in partage)
                    {
                        var k = o.Session ?? "?";
                        var i = parSession.FindIndex(x => x.Item1 == k);
                        if (i < 0) parSession.Add((k, 1)); else parSession[i] = (k, parSession[i].Item2 + 1);
                    }
                    var p = Phrase(s, $"Salle partagée au même moment avec : {string.Join(" ; ", parSession.Select(x => $"{x.Item1} ({x.Item2} candidat(s), liste séparée)"))}.", 8.5, 3);
                    p.Format.Font.Italic = true;
                    p.Format.Font.Color = Gris;
                }
                Espace(s, 3);
                var lignes = liste.OrderBy(x => x, Comparer<Eleve>.Create(Cmp)).Select((x, i) => (IReadOnlyList<string>)[(i + 1).ToString(CultureInfo.InvariantCulture), x.Nom.ToUpper(FrC), x.Prenom, x.Classe,
                    Inscriptions.EstTT(x) ? "Tiers-temps" : Inscriptions.EstAmenage(x) ? "Aménagé" : "", "□", ""]);
                Sobre(s, [new("N°", 9, Couleur: Gris, Align: ParagraphAlignment.Right), new("Nom", 38, true), new("Prénom", 30), new("Classe", 17),
                    new("Aménag.", 21, Taille: 8), new("Absent", 14, Taille: 12, Couleur: Gris, Align: ParagraphAlignment.Center), new("Signature du candidat")], lignes, hauteurMin: 7.6);

                // Bilan
                var b = s.AddTable();
                b.Borders.Visible = false;
                b.TopPadding = Unit.FromMillimeter(8);
                var colW = Pdf.Largeur(s) / 4;
                for (var i = 0; i < 4; i++) b.AddColumn(colW);
                var rb = b.AddRow();
                string[] bilan = ["Inscrits", "Présents", "Absents", "Copies remises"];
                for (var i = 0; i < 4; i++)
                {
                    Etiquette(rb.Cells[i].AddParagraph(), bilan[i]);
                    var v = rb.Cells[i].AddParagraph(i == 0 ? liste.Count.ToString(CultureInfo.InvariantCulture) : " ");
                    v.Format.Font.Bold = true;
                    v.Format.Font.Size = 11;
                    v.Format.RightIndent = Unit.FromMillimeter(8);
                    v.Format.Borders.Bottom.Width = Unit.FromMillimeter(0.2);
                    v.Format.Borders.Bottom.Color = Filet;
                }
                Espace(s, 6);
                var surv = SurveillantsSalle(c, e, salle);
                var nbMin = Math.Max(d.Entier("minSurvParSalle") ?? 2, Math.Max(r?.NbSurv is > 0 ? r.NbSurv.Value : d.Contexte.NbSurv is > 0 ? d.Contexte.NbSurv.Value : 2, surv.Count));
                Sobre(s, [new("Surveillant(e)", 62, true), new("Heure d'arrivée", 30), new("Heure de départ", 30), new("Signature")],
                    Enumerable.Range(0, nbMin).Select(i => (IReadOnlyList<string>)[i < surv.Count ? surv[i] : "", "", "", ""]), hauteurMin: 10);

                // Observations et visa de la direction côte à côte
                Espace(s, 7);
                var o2 = s.AddTable();
                o2.Borders.Visible = false;
                var boxW = (Pdf.Largeur(s) - Unit.FromMillimeter(6)) / 2;
                o2.AddColumn(boxW); o2.AddColumn(Unit.FromMillimeter(6)); o2.AddColumn(boxW);
                o2.TopPadding = Unit.FromMillimeter(2);
                o2.LeftPadding = Unit.FromMillimeter(3);
                var ro = o2.AddRow();
                ro.Height = Unit.FromMillimeter(40);
                ro.HeightRule = RowHeightRule.Exactly;
                foreach (var i in new[] { 0, 2 })
                {
                    ro.Cells[i].Borders.Width = Unit.FromMillimeter(0.2);
                    ro.Cells[i].Borders.Color = Filet;
                }
                Etiquette(ro.Cells[0].AddParagraph(), "Observations, incidents, départs anticipés");
                Etiquette(ro.Cells[2].AddParagraph(), "Visa de la direction");
                var vi = ro.Cells[2].AddParagraph($"{d.TitreChef}{(string.IsNullOrEmpty(d.Etablissement.NomChef) ? "" : $" – {d.Etablissement.NomChef}")}");
                vi.Format.Font.Size = 9;
                vi.Format.SpaceBefore = Unit.FromMillimeter(1.5);
                if (d.Etablissement.Signature is { Length: > 0 })
                {
                    Pdf.Image(ro.Cells[2].AddParagraph(), d.Etablissement.Signature, 30, 15);
                    Pdf.MarquerSigne(doc);
                }
                var ds = ro.Cells[2].AddParagraph("Date et signature");
                ds.Format.Font.Size = 8;
                ds.Format.Font.Color = Gris;
            }
        }
        if (n == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    /* ------------------------------------------------------------------ listes d'affichage */

    /// <summary>
    /// Listes d'affichage des portes : une page par jour, par épreuve et par salle, avec les candidats qui composent
    /// dans cette salle pour cette épreuve (horaire, spécialité, tiers-temps) (listesAffichage).
    /// </summary>
    public static bool ListesAffichage(ContexteDocuments d, FiltreAffichage f, string chemin)
    {
        var c = d.Contexte;
        var doc = Pdf.Nouveau("Listes d'affichage");
        var n = 0;
        const string titre = "Liste d'affichage";
        var epreuves = c.Session.Epreuves.Where(e => !string.IsNullOrEmpty(e.Date) && (f.Date is null || e.Date == f.Date) && (f.Epreuve is null || e.Nom == f.Epreuve))
            .OrderBy(e => e.Date, Fr).ThenBy(e => e.Heure ?? "", Fr).ThenBy(e => e.Nom, Fr).ToList();
        foreach (var e in epreuves)
            foreach (var (salle, liste) in ParSalle(c.Session, e, null, f.Salle))
            {
                n++;
                var sous = $"{DateLongue(e.Date)} — {e.Nom}";
                var s = Page(doc, d, titre, sous);
                var ws = liste.SelectMany(x => Inscriptions.FenetresCandidat(x, e)).ToList();
                int debut = ws.Min(w => w.Debut), fin = ws.Max(w => w.Fin);
                var avecSpe = liste.Any(x => !string.IsNullOrEmpty(Disciplines.SpecialiteDe(x, e)));

                // Bandeau : salle en grand, épreuve, jour, horaire, effectif
                var t = s.AddTable();
                t.Borders.Width = Unit.FromMillimeter(0.2);
                t.Borders.Color = Filet;
                t.Shading.Color = Fond;
                t.LeftPadding = Unit.FromMillimeter(5);
                t.TopPadding = t.BottomPadding = Unit.FromMillimeter(2.5);
                var larg = Pdf.Largeur(s).Millimeter;
                t.AddColumn(Unit.FromMillimeter(57)); t.AddColumn(Unit.FromMillimeter(larg - 57 - 34)); t.AddColumn(Unit.FromMillimeter(34));
                var r = t.AddRow();
                r.Borders.Visible = false;
                r.Cells[0].Borders.Left.Visible = true;
                r.Cells[2].Borders.Right.Visible = true;
                foreach (Cell? ce in r.Cells) { if (ce is null) continue; ce.Borders.Top.Visible = true; ce.Borders.Bottom.Visible = true; }
                Etiquette(r.Cells[0].AddParagraph(), "Salle");
                r.Cells[0].AddParagraph().AddFormattedText(salle, new Font { Name = Polices.Serif, Bold = true, Size = 26, Color = Marine });
                Etiquette(r.Cells[1].AddParagraph(), "Épreuve");
                r.Cells[1].AddParagraph().AddFormattedText(e.Nom, Police(12, true));
                var ho = r.Cells[1].AddParagraph($"{DateLongue(e.Date)} · {Plage(debut, fin)}");
                ho.Format.Font.Size = 10;
                ho.Format.SpaceBefore = Unit.FromMillimeter(1.5);
                Etiquette(r.Cells[2].AddParagraph(), "Candidats");
                r.Cells[2].AddParagraph().AddFormattedText(liste.Count.ToString(CultureInfo.InvariantCulture), Police(18, true));
                Espace(s, 5);

                var lignes = liste.OrderBy(x => x, Comparer<Eleve>.Create(Cmp)).Select((x, i) =>
                {
                    var w = Inscriptions.FenetresCandidat(x, e);
                    var h = w.Count > 0 ? Plage(w.Min(y => y.Debut), w.Max(y => y.Fin)) : "";
                    var l = new List<string> { (i + 1).ToString(CultureInfo.InvariantCulture), x.Nom.ToUpper(FrC), x.Prenom, x.Classe };
                    if (avecSpe) l.Add((Disciplines.SpecialiteDe(x, e) ?? "").ToUpper(FrC));
                    l.Add(h);
                    l.Add(Inscriptions.EstTT(x) ? "Tiers-temps" : Inscriptions.EstAmenage(x) ? "Aménagé" : "");
                    return (IReadOnlyList<string>)l;
                });
                List<Col> cols = avecSpe
                    ? [new("N°", 9, Couleur: Gris, Align: ParagraphAlignment.Right), new("Nom", 36, true), new("Prénom", 28), new("Classe", 20), new("Spécialité", 26), new("Horaire", 34), new("Aménag.", Taille: 8)]
                    : [new("N°", 9, Couleur: Gris, Align: ParagraphAlignment.Right), new("Nom", 44, true), new("Prénom", 34), new("Classe", 24), new("Horaire", 36), new("Aménag.", Taille: 8)];
                Sobre(s, cols, lignes, hauteurMin: 7);
                SignatureDirection(s, d, 12);
            }
        if (n == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    /* ------------------------------------------------------------- oral de stage (3e) */

    private static IEnumerable<JsonObject> Passages(ContexteDocuments d) =>
        (d.Vue.Oraux?["stage"]?["passages"] as JsonArray ?? []).OfType<JsonObject>();

    private static string T(JsonNode? n) => Surveillance.Txt(n);

    /// <summary>Convocations individuelles des élèves à l'oral de stage, une page par élève (convocationsOralStageEleves).</summary>
    public static bool ConvocationsOralStageEleves(ContexteDocuments d, string chemin, IReadOnlyCollection<string>? ids = null)
    {
        var doc = Pdf.Nouveau("Convocations à l'oral de stage");
        var cands = d.Stage.ToDictionary(x => x.Id);
        const string titre = "Convocation – oral de stage";
        var liste = Passages(d).Where(p => ids is null || ids.Contains(T(p["candidateId"])))
            .Select(p => (p, s: cands.GetValueOrDefault(T(p["candidateId"])))).Where(x => x.s is not null)
            .OrderBy(x => x.s!.Classe, Comparer<string>.Create((a, b) => OrdreNaturel.Instance.Compare(a, b)))
            .ThenBy(x => x.s!.Nom, Fr).ThenBy(x => x.s!.Prenom, Fr).ToList();
        foreach (var (p, el) in liste)
        {
            var s = Page(doc, d, titre, d.LibelleSession);
            Encadre(s, [
                ("Élève", $"{el!.Nom.ToUpper(FrC)} {el.Prenom}", Police(15, true, true), null),
                ("Classe", string.IsNullOrEmpty(el.Classe) ? "—" : el.Classe, Police(11), 40),
            ]);
            Phrase(s, "Vous êtes convoqué(e) à l'oral de présentation de votre stage d'observation.", 10, 8);
            Phrase(s, "Présentez-vous devant la salle 10 minutes avant l'heure de passage, muni(e) de votre rapport de stage.", 10, 1.5);
            Espace(s, 3);
            Sobre(s, [new("Date", 50), new("Heure de passage", 36), new("Salle", 20, true), new("Stage")],
                [[DateLongue(T(p["date"])), $"{H(T(p["start"]))} – {H(T(p["end"]))}", T(p["room"]), string.IsNullOrEmpty(el.Intitule) ? "—" : el.Intitule]]);
            SignatureDirection(s, d, 20);
        }
        if (liste.Count == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    /// <summary>Convocations individuelles des professeurs jurés de l'oral de stage, une page par juré (convocationsOralStageJures).</summary>
    public static bool ConvocationsOralStageJures(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Convocations des jurés de l'oral de stage");
        var cands = d.Stage.ToDictionary(x => x.Id);
        const string titre = "Convocation – jury de l'oral de stage";
        static bool Meme(string a, string b) => a.Trim().ToUpperInvariant() == b.Trim().ToUpperInvariant();
        var n = 0;
        foreach (var t in d.Contexte.Enseignants.OrderBy(Surveillance.NomEnseignant, Fr))
        {
            var nom = Surveillance.NomEnseignant(t);
            var miens = Passages(d).Where(p => (p["jury"] as JsonArray ?? []).Any(j => T(j).Length > 0 && Meme(T(j), nom)))
                .OrderBy(p => T(p["date"]), Fr).ThenBy(p => T(p["start"]), Fr).ToList();
            if (miens.Count == 0) continue;
            n++;
            var s = Page(doc, d, titre, d.LibelleSession);
            Encadre(s, [
                ("Destinataire", $"{t.Civ} {t.Nom.ToUpper(FrC)} {t.Prenom}", Police(14, true, true), null),
                ("Discipline", string.IsNullOrEmpty(t.Matiere) ? "—" : t.Matiere, Police(10.5), 55),
            ]);
            var minutes = miens.Sum(p => Min(T(p["end"])) - Min(T(p["start"])));
            var jours = miens.Select(p => T(p["date"])).Distinct().ToList();
            Phrase(s, $"Vous êtes convoqué(e) comme juré(e) de l'oral de stage des élèves de 3e : {miens.Count} passage(s), {minutes / 60} h {minutes % 60:00}.", 10, 8);
            Phrase(s, $"Présence {(jours.Count > 1 ? "les" : "le")} {string.Join(", ", jours.Select(x => Minuscule(DateLongue(x))))}, 10 minutes avant le premier passage.", 10, 1.5);
            Espace(s, 3);
            Sobre(s, [new("Date", 32), new("Horaire", 22), new("Salle", 14, true), new("Élève"), new("Classe", 16), new("Stage"), new("Autre juré")],
                miens.Select(p =>
                {
                    var el = cands.GetValueOrDefault(T(p["candidateId"]));
                    var autres = (p["jury"] as JsonArray ?? []).Select(T).Where(j => j.Length > 0 && !Meme(j, nom)).ToList();
                    return (IReadOnlyList<string>)[DateLongue(T(p["date"])), $"{T(p["start"])} – {T(p["end"])}", T(p["room"]), el is not null ? $"{el.Nom} {el.Prenom}" : "—",
                        el?.Classe ?? "", el?.Intitule ?? "", autres.Count > 0 ? string.Join(", ", autres) : "—"];
                }), taille: 8.5);
            SignatureDirection(s, d, 14);
        }
        if (n == 0) return false;
        Enregistrer(doc, d, chemin);
        return true;
    }

    [GeneratedRegex("[^A-Za-z0-9._-]+")] private static partial Regex NonSur();
    [GeneratedRegex("_+")] private static partial Regex Souligne();
    [GeneratedRegex("</?(ul|ol)[^>]*>", RegexOptions.IgnoreCase)] private static partial Regex Listes();
    [GeneratedRegex("\n\\s*\n")] private static partial Regex BlancsDoubles();
    [GeneratedRegex("^salle", RegexOptions.IgnoreCase)] private static partial Regex SalleDebut();
}
