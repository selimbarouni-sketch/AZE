using System.Globalization;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;

namespace ExamenVH.Core.Rapports;

/// <summary>Documents des résultats : relevés de notes, pochettes divisionnelles (ResultsReleves) et fiches de simulation.</summary>
public static class DocumentsResultats
{
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;

    /// <summary>Ordre des relevés : classe puis nom (localeCompare).</summary>
    public static List<Eleve> Ordre(IEnumerable<Eleve> eleves) =>
        eleves.OrderBy(s => s.Classe, Comparer<string>.Create((a, b) => Fr.Compare(a ?? "", b ?? "", CompareOptions.None)))
            .ThenBy(s => s.Nom, Comparer<string>.Create((a, b) => Fr.Compare(a ?? "", b ?? "", CompareOptions.None))).ToList();

    private static void EnTete(Section s, EntetePdf e, string annee, string titre, string sousTitre)
    {
        Pdf.Logo(s, e, 100);
        var p = s.AddParagraph(e.Etablissement);
        p.Format.Alignment = ParagraphAlignment.Center;
        p.Format.Font.Size = 10;
        p = s.AddParagraph($"Année Scolaire {annee}");
        p.Format.Alignment = ParagraphAlignment.Center;
        p.Format.Font.Size = 10;
        p.Format.SpaceAfter = Unit.FromMillimeter(8);
        Pdf.Titre(s, titre, 22);
        Pdf.Titre(s, sousTitre.ToUpperInvariant(), 14, apresMm: 4);
    }

    private static void Identite(Section s, Eleve st)
    {
        var t = s.AddTable();
        t.Shading.Color = new Color(245, 247, 250);
        t.LeftPadding = t.RightPadding = Unit.FromMillimeter(8);
        t.TopPadding = t.BottomPadding = Unit.FromMillimeter(2.5);
        var w = Pdf.Largeur(s);
        t.AddColumn(w * 0.7);
        t.AddColumn(w * 0.3);
        var r = t.AddRow();
        r.Format.Font.Size = 12;
        r.Format.Font.Bold = true;
        r.Cells[0].AddParagraph($"Nom : {st.Nom.ToUpperInvariant()} {st.Prenom}");
        r.Cells[1].AddParagraph($"Sexe : {st.Sexe}");
        r = t.AddRow();
        r.Format.Font.Size = 12;
        r.Format.Font.Bold = true;
        r.Cells[0].AddParagraph($"Classe : {st.Classe}");
        s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(6);
    }

    private static void Signature(Section s, EntetePdf e, string ville)
    {
        var p = s.AddParagraph($"Fait à {(string.IsNullOrEmpty(ville) ? "Djerba" : ville)}, le {DateTime.Now:dd/MM/yyyy}");
        p.Format.Alignment = ParagraphAlignment.Right;
        p.Format.SpaceBefore = Unit.FromMillimeter(16);
        p.Format.Font.Size = 10;
        Pdf.Signature(s, e);
    }

    /// <summary>Relevés de notes, un par élève (Releves_Notes_{type}.pdf du site).</summary>
    public static bool Releves(string chemin, EntetePdf e, IEnumerable<Eleve> eleves, bool separees, string typeExamen, string annee, string ville)
    {
        var liste = Ordre(eleves);
        if (liste.Count == 0) return false;
        var doc = Pdf.Nouveau("Relevés de notes");
        foreach (var st in liste)
        {
            var s = Pdf.Section(doc, false, hautMm: 12);
            EnTete(s, e, annee, "RELEVÉ DE NOTES", typeExamen);
            Identite(s, st);
            double? N(string k) => st.Notes is not null && st.Notes.TryGetValue(k, out var v) ? v : null;
            static string F(double? v) => Resultats.Fixe(v ?? 0, 2);
            var lignes = new List<IReadOnlyList<string>>
            {
                new[] { "Français", "20", "1", F(N("fr")) },
                new[] { "Mathématiques", "20", "1", F(N("math")) },
                new[] { "Hist.-Géo. / EMC", "20", "1", F(Resultats.NoteHgEmc(st, separees) ?? 0) },
                new[] { "Sciences (SVT/PC/T)", "20", "1", F(Resultats.SciencesReleve(st)) },
                new[] { "Épreuve Orale", "20", "1", F(N("oral")) },
                new[] { "Moyenne Annuelle", "20", "1", F(N("genAvg")) },
            };
            Pdf.Tableau(s, ["Discipline", "Barème", "Coeff.", "Note / 20"], lignes, Pdf.Nuit, [70, null, null, null], taille: 10, alignement: ParagraphAlignment.Center);
            var finale = Resultats.FinaleReleve(st, separees);
            var cadre = s.AddTable();
            cadre.Borders.Width = 1;
            cadre.Borders.Color = Pdf.Nuit;
            cadre.TopPadding = cadre.BottomPadding = Unit.FromMillimeter(4);
            cadre.LeftPadding = cadre.RightPadding = Unit.FromMillimeter(6);
            var w = Pdf.Largeur(s);
            cadre.AddColumn(w * 0.6);
            cadre.AddColumn(w * 0.4);
            s.Elements.InsertObject(s.Elements.Count - 1, new Paragraph { Format = { SpaceBefore = Unit.FromMillimeter(10) } });
            var r = cadre.AddRow();
            r.VerticalAlignment = VerticalAlignment.Center;
            r.Cells[0].Borders.Right.Visible = false;
            r.Cells[1].Borders.Left.Visible = false;
            var p = r.Cells[0].AddParagraph($"MOYENNE GÉNÉRALE : {Resultats.Fixe(finale, 2)} / 20");
            p.Format.Font.Size = 16; p.Format.Font.Bold = true;
            p = r.Cells[1].AddParagraph($"RÉSULTAT : {(finale >= 10 ? "ADMIS" : "REFUSÉ")}");
            p.Format.Alignment = ParagraphAlignment.Right; p.Format.Font.Size = 14; p.Format.Font.Bold = true;
            p.Format.Font.Color = finale >= 10 ? new Color(22, 163, 74) : new Color(220, 38, 38);
            p = r.Cells[1].AddParagraph($"Mention : {Resultats.MentionReleve(finale)}");
            p.Format.Alignment = ParagraphAlignment.Right; p.Format.Font.Size = 10; p.Format.Font.Color = new Color(100, 100, 100);
            Signature(s, e, ville);
        }
        Pdf.MarquerSigne(doc);
        Pdf.Enregistrer(doc, chemin);
        return true;
    }

    /// <summary>Pochettes divisionnelles : une page par classe (Pochettes_Divisionnelles_{type}.pdf du site).</summary>
    public static bool Pochettes(string chemin, EntetePdf e, IEnumerable<Eleve> eleves, string typeExamen, string annee)
    {
        var l = eleves.ToList();
        var classes = l.Select(s => s.Classe).Distinct().Order(StringComparer.Ordinal).ToList();
        if (classes.Count == 0) return false;
        var doc = Pdf.Nouveau("Pochettes divisionnelles");
        foreach (var c in classes)
        {
            var s = Pdf.Section(doc, false, hautMm: 20, basMm: 14, cotesMm: 14);
            var t = s.AddTable();
            t.Borders.Width = 2;
            t.Borders.Color = new Color(51, 65, 85);
            t.AddColumn(Pdf.Largeur(s));
            var r = t.AddRow();
            r.Height = Unit.FromMillimeter(255);
            r.HeightRule = RowHeightRule.Exactly;
            var cell = r.Cells[0];
            cell.Format.Alignment = ParagraphAlignment.Center;
            var p = cell.AddParagraph();
            p.Format.SpaceBefore = Unit.FromMillimeter(12);
            p.Format.Alignment = ParagraphAlignment.Center;
            Pdf.Image(p, e.Logo, 100, 0);
            void Ligne(string texte, double taille, bool gras, double avant, bool italique = false)
            {
                var q = cell.AddParagraph(texte);
                q.Format.Font.Size = taille; q.Format.Font.Bold = gras; q.Format.Font.Italic = italique;
                q.Format.SpaceBefore = Unit.FromMillimeter(avant);
                q.Format.Alignment = ParagraphAlignment.Center;
            }
            Ligne(e.Etablissement, 16, true, 14);
            Ligne(c, 60, true, 24);
            Ligne("POCHETTE DIVISIONNELLE", 30, true, 8);
            Ligne($"{typeExamen} - Session {annee}", 18, false, 4);
            Ligne($"EFFECTIF : {l.Count(s2 => s2.Classe == c)} ÉLÈVES", 22, true, 18);
            Ligne("À l'attention du Professeur Principal", 12, false, 18, true);
            var sig = cell.AddParagraph();
            sig.Format.SpaceBefore = Unit.FromMillimeter(20);
            sig.Format.Alignment = ParagraphAlignment.Center;
            Pdf.Image(sig, e.Signature, 40, 20);
            Ligne(e.NomChef, 11, true, 2);
            Ligne(e.CiviliteChef, 11, false, 1);
        }
        Pdf.MarquerSigne(doc);
        Pdf.Enregistrer(doc, chemin);
        return true;
    }

    /// <summary>Lignes du tableau de simulation (export Excel et fiches) : candidat, division, épreuves, moyenne générale, finale, mention.</summary>
    public static List<IReadOnlyList<string>> LignesSimulation(IEnumerable<Eleve> eleves, bool separees, string typeExamen) =>
        eleves.Select(s =>
        {
            var f = Resultats.FinaleSimul(s, separees, typeExamen);
            var g = s.Notes is not null && s.Notes.TryGetValue("genAvg", out var v) ? v ?? 0 : 0;
            return (IReadOnlyList<string>)[$"{s.Nom} {s.Prenom}", s.Classe, Resultats.Fixe(Resultats.MoyenneEpreuves(s, separees), 2), Resultats.Fixe(g, 2), Resultats.Fixe(f, 2), Resultats.Mention(f).Texte];
        }).ToList();

    public static readonly string[] EntetesSimulation = ["Candidat", "Division", "Moy. Épreuves (60%)", "Moy. Générale (40%)", "Moy. Finale / 20", "Résultat / Mention"];

    /// <summary>Fiches de simulation, une par élève (bouton « Fiches PDF » du portail de simulation).</summary>
    public static bool FichesSimulation(string chemin, EntetePdf e, IEnumerable<Eleve> eleves, bool separees, string typeExamen, string annee)
    {
        var liste = eleves.ToList();
        if (liste.Count == 0) return false;
        var doc = Pdf.Nouveau("Fiches de simulation");
        foreach (var st in liste)
        {
            var s = Pdf.Section(doc, false, hautMm: 12);
            EnTete(s, e, annee, "SIMULATION DU RÉSULTAT", typeExamen);
            Identite(s, st);
            var l = LignesSimulation([st], separees, typeExamen)[0];
            Pdf.Tableau(s, ["Indicateur", "Valeur"], [
                new[] { "Moyenne des épreuves (60 %)", l[2] }, new[] { "Moyenne générale (40 %)", l[3] },
                new[] { "Moyenne finale / 20", l[4] }, new[] { "Résultat / mention", l[5] },
            ], Pdf.Nuit, [90, null], taille: 11);
            var p = s.AddParagraph("Simulation indicative, calculée à partir des notes saisies ; elle ne vaut pas résultat officiel.");
            p.Format.SpaceBefore = Unit.FromMillimeter(6);
            p.Format.Font.Italic = true;
            p.Format.Font.Size = 9;
        }
        Pdf.Enregistrer(doc, chemin);
        return true;
    }
    /// <summary>Rapport d'analyse statistique (bouton « Exporter rapport » du site) : indicateurs par discipline, moyennes par classe et répartition.</summary>
    public static bool RapportStatistiques(string chemin, EntetePdf e, IEnumerable<Eleve> eleves, bool separees)
    {
        var l = eleves.ToList();
        if (l.Count == 0) return false;
        var stats = Resultats.Statistiques(l, separees).Select(m => (IReadOnlyList<string>)[m.Libelle, Resultats.Fixe(m.Moyenne, 2),
            Resultats.Fixe(m.Min, 1), Resultats.Fixe(m.Max, 1), Resultats.Fixe(m.Mediane, 2), m.Nombre.ToString(CultureInfo.InvariantCulture)]).ToList();
        var classes = Resultats.MoyennesParClasse(l, separees).Select(c => (IReadOnlyList<string>)[$"Classe {c.Classe}", Resultats.Fixe(c.Moyenne, 2), "", "", "",
            l.Count(s => s.Classe == c.Classe).ToString(CultureInfo.InvariantCulture)]).ToList();
        var (f, g) = Resultats.Sexes(l);
        var rep = new List<IReadOnlyList<string>> { new[] { "Filles", "", "", "", "", f.ToString(CultureInfo.InvariantCulture) }, new[] { "Garçons", "", "", "", "", g.ToString(CultureInfo.InvariantCulture) } };
        Pdf.TableauSimple(chemin, e, "Analyse statistique des résultats", ["Indicateur", "Moyenne", "Minimum", "Maximum", "Médiane", "Effectif"],
            [new SectionPdf("Disciplines", stats), new SectionPdf("Moyenne générale par classe", classes), new SectionPdf("Répartition par sexe", rep)],
            sousTitre: $"{l.Count} élève(s)", largeurs: [60, null, null, null, null, null]);
        return true;
    }
}
