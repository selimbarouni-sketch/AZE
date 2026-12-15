using System.Globalization;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Shapes;
using MigraDoc.DocumentObjectModel.Tables;

namespace ExamenVH.Core.Rapports;

/// <summary>Groupe d'élèves des convocations (levelFilter du site).</summary>
public enum GroupeNiveau { Tous, Troisieme, Premiere, Terminale, Autres }

/// <summary>
/// Documents des écrans « Convocations élèves » et « Convocations enseignants » du site (ConvocStudents.tsx,
/// ConvocTeachers.tsx) : PV de salle A3 recto-verso, consignes d'impression, pochettes de salle, pochette
/// d'organisation, convocations des oraux et des jurys de l'ancien module d'oraux.
/// </summary>
public static class DocumentsSalles
{
    private static readonly CultureInfo FrC = CultureInfo.GetCultureInfo("fr-FR");
    private static string T(JsonNode? n) => Surveillance.Txt(n);

    public static bool DansGroupe(Eleve s, GroupeNiveau g)
    {
        var r = Niveaux.Rang(s.Classe);
        return g switch
        {
            GroupeNiveau.Troisieme => r == 10, GroupeNiveau.Premiere => r == 20, GroupeNiveau.Terminale => r == 30,
            GroupeNiveau.Autres => r is not (10 or 20 or 30), _ => true,
        };
    }

    public static readonly Dictionary<GroupeNiveau, string> SuffixesFichier = new()
    {
        [GroupeNiveau.Tous] = "", [GroupeNiveau.Troisieme] = "_3e", [GroupeNiveau.Premiere] = "_1re",
        [GroupeNiveau.Terminale] = "_Terminale", [GroupeNiveau.Autres] = "_autres_classes",
    };

    /// <summary>Élèves retenus pour les convocations (generatePDF du site) : nom et prénom renseignés, groupe choisi.</summary>
    public static List<Eleve> ElevesDuGroupe(IEnumerable<Eleve> eleves, GroupeNiveau g) =>
        eleves.Where(s => !string.IsNullOrEmpty(s.Nom) && !string.IsNullOrEmpty(s.Prenom) && DansGroupe(s, g))
            .OrderBy(s => s.Classe ?? "", Comparer<string>.Create(Convocations.Comparer)).ThenBy(s => s.Nom ?? "", Comparer<string>.Create(Convocations.Comparer)).ToList();

    /// <summary>Mélange déterministe d'une liste selon une graine (shuffleArray du site, arithmétique flottante de JavaScript).</summary>
    public static List<T> Melanger<T>(IReadOnlyList<T> liste, string graine)
    {
        var o = liste.ToList();
        double seed = graine.Sum(c => (double)c);
        double Aleatoire() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
        for (var i = o.Count - 1; i > 0; i--)
        {
            var j = (int)Math.Floor(Aleatoire() * (i + 1));
            (o[i], o[j]) = (o[j], o[i]);
        }
        return o;
    }

    /// <summary>Spécialités des Terminales de l'ancien fichier (TLE_MAPPING du site), conservées à l'identique.</summary>
    public static readonly Dictionary<string, string[]> SpecialitesTerminale = new()
    {
        ["ADAIEL SAFI RAHMAN"] = ["MATHS", "SES"], ["ANANE DALIA"] = ["MATHS", "PC"], ["BACHAR LINA"] = ["MATHS", "HGGSP"],
        ["BANNOUR CHAHD"] = ["MATHS", "PC"], ["BANNOUR FATMA"] = ["MATHS", "PC"], ["BARDI HAMZA"] = ["HGGSP", "SES"],
        ["BEN ACHOUR IMEN"] = ["MATHS", "SES"], ["BEN YAHYA AMNA"] = ["MATHS", "SES"], ["BENZID GHASSEN"] = ["MATHS", "SES"],
        ["BERKAOUI ALA"] = ["MATHS", "SVT"], ["BOUAOUAJA YASSINE"] = ["MATHS", "NSI"], ["EL HADOUCHI HAMZA"] = ["MATHS", "NSI"],
        ["EL KATEB BAYA"] = ["HGGSP", "LLCR"], ["EL YOUNSI YOUSSEF"] = ["MATHS", "NSI"], ["ERRAIS ISLEM"] = ["MATHS", "SES"],
        ["FRANKA AMINE"] = ["MATHS", "SES"], ["GABSI RINED"] = ["MATHS", "SES"], ["JRAD YOUNES"] = ["PC", "NSI"],
        ["LEHNID BARAA"] = ["MATHS", "PC"], ["MAAMAR AMBRE"] = ["MATHS", "SVT"], ["OUELGHABET LIANNE"] = ["HGGSP", "SES"],
        ["RAHMANI ISSRA"] = ["PC", "SVT"], ["ROJBI RAYAN"] = ["MATHS", "NSI"], ["SLAMA HIBA"] = ["HGGSP", "SES"],
        ["TLIBA SARRA"] = ["MATHS", "SVT"], ["TRABELSI MALEK"] = ["PC", "SVT"], ["TRABELSI YASMINE"] = ["PC", "SVT"],
        ["ZARAA MOHAMED YOUSSEF"] = ["MATHS", "SES"], ["ZLITNI AYMEN"] = ["MATHS", "NSI"], ["ZRIDETTE MERYEM"] = ["MATHS", "SES"],
    };

    /// <summary>Spécialité d'un Terminale pour une épreuve (getResSpec du site).</summary>
    public static string SpecialitePv(Eleve s, Epreuve e, bool exclurePhilo = true)
    {
        if (Niveaux.Rang(s.Classe) != 30) return "";
        var nom = (e.Nom ?? "").ToLowerInvariant();
        if (exclurePhilo && nom.Contains("philo")) return "";
        SpecialitesTerminale.TryGetValue($"{s.Nom.Trim().ToUpperInvariant()} {s.Prenom.Trim().ToUpperInvariant()}", out var m);
        string Def1() => m is not null ? m[0] : !string.IsNullOrEmpty(s.Specialite1) ? s.Specialite1 : !string.IsNullOrEmpty(s.Specialite) ? s.Specialite : "-";
        if (nom.Contains("spécialité 1") || nom.Contains("spé 1")) return Def1();
        if (nom.Contains("spécialité 2") || nom.Contains("spé 2")) return m is not null ? m[1] : !string.IsNullOrEmpty(s.Specialite2) ? s.Specialite2 : "-";
        if (s.ChoixSpecialite is { } chs && chs.TryGetValue(e.Nom ?? "", out var ch) && !string.IsNullOrEmpty(ch)) return ch;
        if (m is not null)
        {
            if (nom.Contains(m[0].ToLowerInvariant())) return m[0];
            if (m.Length > 1 && nom.Contains(m[1].ToLowerInvariant())) return m[1];
        }
        return Def1();
    }

    /* ------------------------------------------------------------------ outils de mise en page */

    internal static TextFrame Cadre(Section s, double x, double y, double w, double h)
    {
        var f = s.AddTextFrame();
        f.RelativeHorizontal = RelativeHorizontal.Page;
        f.RelativeVertical = RelativeVertical.Page;
        f.Left = ShapePosition.Undefined;
        f.Left = Unit.FromMillimeter(x);
        f.Top = Unit.FromMillimeter(y);
        f.Width = Unit.FromMillimeter(w);
        f.Height = Unit.FromMillimeter(h);
        f.WrapFormat.Style = WrapStyle.None;
        return f;
    }

    internal static Paragraph P(TextFrame f, string texte, double taille, bool gras = false, ParagraphAlignment align = ParagraphAlignment.Left, Color? couleur = null, double avant = 0, bool italique = false)
    {
        var p = f.AddParagraph(texte);
        p.Format.Font.Size = taille;
        p.Format.Font.Bold = gras;
        p.Format.Font.Italic = italique;
        p.Format.Alignment = align;
        p.Format.SpaceBefore = Unit.FromMillimeter(avant);
        if (couleur is { } c) p.Format.Font.Color = c;
        return p;
    }

    internal static Section PageVide(Document doc, bool paysage, bool a3)
    {
        var s = Pdf.Section(doc, paysage, a3, 5, 5, 5);
        s.AddParagraph().Format.Font.Size = 1;
        return s;
    }

    internal static void Pointilles(Section s, double x, double h)
    {
        var f = Cadre(s, x, 0, 0.3, h);
        f.LineFormat.Visible = false;
        var p = f.AddParagraph();
        p.Format.Font.Size = 1;
        p.Format.Borders.Left.Style = MigraDoc.DocumentObjectModel.BorderStyle.Dot;
        p.Format.Borders.Left.Color = new Color(220, 220, 220);
        p.Format.Borders.Left.Width = Unit.FromPoint(0.6);
        p.Format.SpaceAfter = Unit.FromMillimeter(h - 1);
    }

    /// <summary>Tableau quadrillé (thème « grid » d'autotable).</summary>
    internal static Table Grille(TextFrame f, IReadOnlyList<string> entetes, IEnumerable<IReadOnlyList<string>> lignes, double?[] largeurs, double largeurTotale,
        double taille, double marge, Color fondEntete, Color texteEntete, double tailleEntete, Action<Table>? style = null)
    {
        var t = f.AddTable();
        t.Borders.Width = Unit.FromPoint(0.3);
        t.Borders.Color = new Color(200, 200, 200);
        t.Format.Font.Size = taille;
        t.TopPadding = t.BottomPadding = Unit.FromMillimeter(marge * 0.7);
        t.LeftPadding = t.RightPadding = Unit.FromMillimeter(Math.Max(0.8, marge));
        var fixes = largeurs.Where(x => x is not null).Sum(x => x!.Value);
        var libres = largeurs.Count(x => x is null);
        foreach (var w in largeurs) t.AddColumn(Unit.FromMillimeter(w ?? Math.Max(8, (largeurTotale - fixes) / Math.Max(1, libres))));
        var h = t.AddRow();
        h.HeadingFormat = true;
        h.Shading.Color = fondEntete;
        h.Format.Font.Bold = true;
        h.Format.Font.Size = tailleEntete;
        h.Format.Font.Color = texteEntete;
        h.Format.Alignment = ParagraphAlignment.Center;
        for (var i = 0; i < entetes.Count; i++) h.Cells[i].AddParagraph(entetes[i]);
        foreach (var l in lignes)
        {
            var r = t.AddRow();
            for (var i = 0; i < entetes.Count && i < l.Count; i++) Pdf.Texte(r.Cells[i], l[i]);
        }
        style?.Invoke(t);
        return t;
    }

    private static readonly string[] ConsSurv =
    [
        "- Se présenter en salle au moins 15 minutes avant le début de l’épreuve.",
        "- Vérifier l’identité de chaque candidat.",
        "- Accompagner les élèves dans le remplissage de la cartouche.",
        "- Faire signer la feuille d’émargement à tous les candidats.",
        "- Déposer la pochette d’examen au secrétariat des examens immédiatement après l’épreuve.",
    ];

    private static readonly string[] ConsCand =
    [
        "1. Observer un silence strict dès l’entrée dans la salle.",
        "2. Utiliser exclusivement les brouillons fournis par l’établissement.",
        "3. Aucun échange de matériel n’est autorisé.",
        "4. Les téléphones doivent être éteints et rangés dans les sacs, déposés au fond de la salle.",
        "5. Aucune sortie anticipée n’est autorisée : les candidats doivent rester en salle, dans le calme, jusqu’à 10 minutes avant la fin de l’épreuve pour les élèves de 3è, et 30 minutes pour les élèves de 1re et de terminale.",
    ];

    internal static readonly Color Bleu = new(41, 128, 185), Orange = new(211, 84, 0), Nuit = new(31, 41, 55), Ardoise = new(51, 65, 85);

    internal static string DateCourte(string iso) =>
        DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dd/MM/yyyy", FrC) : iso;

    internal static Eleve[] ElevesSalle(ContexteDocuments d, string salle, Epreuve? epreuve = null)
    {
        var parId = d.Vue.Eleves.ToDictionary(x => x.Id);
        var dist = epreuve is null ? d.Vue.Distribution : d.Vue.DistributionPour(epreuve);
        return dist.GetValueOrDefault(salle, []).Select(id => parId.GetValueOrDefault(id)).OfType<Eleve>().ToArray();
    }

    /// <summary>L'épreuve a sa propre répartition (salle différente selon l'épreuve).</summary>
    internal static bool RepartieAPart(ContexteDocuments d, Epreuve e) => e.Id.Length > 0 && d.Vue.ParEpreuve.ContainsKey(e.Id);

    internal static string TypeExamen(ContexteDocuments d) => d.Etablissement.TypeEvaluation;
    internal static string Annee(ContexteDocuments d) => string.IsNullOrEmpty(d.Etablissement.AnneeScolaire) ? d.Session.Annee : d.Etablissement.AnneeScolaire;

    /* ------------------------------------------------------------------ PV de salle A3 recto-verso */

    /// <summary>
    /// PV de salle A3 paysage recto-verso (generatePVs du site) : au recto, procès-verbal (élèves dans un ordre
    /// mélangé propre à chaque épreuve et salle) et feuille de route (horaires, surveillants, actions, visa) ;
    /// au verso, consignes des surveillants et des candidats. Faux si aucune salle n'a de candidat.
    /// </summary>
    public static bool PvSallesA3(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("PV de salle A3");
        const double W = 420, H = 297;
        var e0 = d.Etablissement;
        var n = 0;
        var v = d.Vue;
        var dates = v.Epreuves.Select(x => x.Date).Distinct().Order(StringComparer.Ordinal).ToList();
        for (var eIdx = 0; eIdx < v.Epreuves.Count; eIdx++)
        {
            var exam = v.Epreuves[eIdx];
            var aPart = RepartieAPart(d, exam);
            var salles = aPart ? v.DistributionPour(exam).Keys.ToList() : !string.IsNullOrEmpty(exam.SalleImposee) ? [exam.SalleImposee] : v.Distribution.Keys.ToList();
            foreach (var nomSalle in salles)
            {
                var room = d.Contexte.Salles.FirstOrDefault(r => r.Nom == nomSalle) ?? new Salle { Nom = nomSalle, NbSurv = d.Contexte.NbSurv };
                var eleves = (!aPart && !string.IsNullOrEmpty(exam.SalleImposee) ? v.Eleves.ToArray() : ElevesSalle(d, nomSalle, exam)).Where(s => Inscriptions.Passe(s, exam)).ToList();
                if (eleves.Count == 0) continue;
                n++;
                var melange = Melanger(eleves, $"{exam.Date}_{exam.Nom}_{nomSalle}");

                // ---- RECTO
                var s = PageVide(doc, true, true);
                Pointilles(s, W / 2, H);
                var g = Cadre(s, 15, 10, W / 2 - 30, H - 20);
                if (e0.Logo is { Length: > 0 }) Pdf.Image(g.AddParagraph(), e0.Logo, 50, 8);
                P(g, "PROCÈS-VERBAL DE SALLE", 14, true, ParagraphAlignment.Center, avant: e0.Logo is { Length: > 0 } ? 3 : 13);
                P(g, $"{TypeExamen(d)} {Annee(d)}", 10, true, ParagraphAlignment.Center, avant: 1);
                P(g, $"Salle : {room.Nom} | Épreuve : {exam.Nom}", 10, true, ParagraphAlignment.Center, avant: 1);
                P(g, $"Effectif : {melange.Count}", 10, true, ParagraphAlignment.Center, avant: 1);

                var choix = eleves.Select(x => x.ChoixSpecialite?.GetValueOrDefault(exam.Nom) is { Length: > 0 } c ? c
                    : x.ChoixSpecialite?.FirstOrDefault(kv => kv.Key.ToLowerInvariant().Contains(exam.Nom.ToLowerInvariant())).Value).Where(x => !string.IsNullOrEmpty(x)).Distinct().ToList();
                var affiche = exam.Nom;
                var nl = exam.Nom.ToLowerInvariant();
                if (choix.Count == 1 && (nl.Contains("spécialité") || nl.Contains("épreuve"))) affiche = $"{exam.Nom} - {choix[0]}";
                else if (!string.IsNullOrEmpty(exam.Specialite) && !exam.Nom.Contains(exam.Specialite)) affiche = $"{exam.Nom} ({exam.Specialite})";

                var bx = g.AddTable();
                bx.Borders.Width = Unit.FromMillimeter(0.5);
                bx.Borders.Color = Colors.Black;
                bx.AddColumn(Unit.FromMillimeter((W / 2 - 30) / 2)); bx.AddColumn(Unit.FromMillimeter((W / 2 - 30) / 2));
                var r1 = bx.AddRow();
                r1.Format.Font.Size = 10; r1.Format.Font.Bold = true;
                r1.TopPadding = Unit.FromMillimeter(2); r1.BottomPadding = Unit.FromMillimeter(2);
                r1.Cells[0].Borders.Right.Visible = false; r1.Cells[1].Borders.Left.Visible = false;
                r1.Cells[0].AddParagraph($"ÉPREUVE : {affiche.ToUpper(FrC)}");
                r1.Cells[0].AddParagraph($"DATE : {DateCourte(exam.Date)}").Format.SpaceBefore = Unit.FromMillimeter(4);
                r1.Cells[1].AddParagraph($"SALLE : {room.Nom}");
                var st = P(g, $"INSCRITS : {eleves.Count}        PRÉSENTS : .......        ABSENTS : .......        RETARDS : .......", 8, true, avant: 3);

                var corps = melange.Select(x =>
                {
                    var spec = SpecialitePv(x, exam);
                    var rang = Niveaux.Rang(x.Classe);
                    if (rang == 20) spec = "EAF"; else if (rang == 10) spec = "DNB";
                    return (IReadOnlyList<string>)[$"{x.Nom.ToUpper(FrC)} {x.Prenom}", (string.IsNullOrEmpty(spec) ? "-" : spec).ToUpper(FrC), string.IsNullOrEmpty(x.Classe) ? "-" : x.Classe, ""];
                }).ToList();
                while (corps.Count < 12) corps.Add(["", "", "", ""]);
                var taille = melange.Count > 35 ? 4.5 : melange.Count > 25 ? 5.5 : 7;
                var marge = melange.Count > 35 ? 0.6 : melange.Count > 25 ? 1.2 : 2;
                var tl = Grille(g, ["Nom / Prénom du candidat", "Spécialité", "Classe", "Obs."], corps, [null, 25, 15, 20], W / 2 - 30, taille, marge,
                    new Color(45, 212, 191), Colors.Black, melange.Count > 25 ? 6 : 7);
                foreach (Row? r in tl.Rows) if (r is not null && !r.HeadingFormat) r.Cells[1].Format.Font.Bold = true;
                tl.Rows[0].Cells[0].Format.Alignment = ParagraphAlignment.Center;
                P(g, "Noms et Signatures des Examinateurs / Surveillants :", 9, true, avant: 6);
                var sig = g.AddTable();
                sig.Borders.Width = Unit.FromPoint(0.6);
                sig.AddColumn(Unit.FromMillimeter(W / 2 - 30));
                var rs = sig.AddRow(); rs.Height = Unit.FromMillimeter(20); rs.HeightRule = RowHeightRule.Exactly;

                // Feuille de route
                var dr = Cadre(s, W / 2 + 15, 10, W / 2 - 30, H - 20);
                if (e0.Logo is { Length: > 0 }) Pdf.Image(dr.AddParagraph(), e0.Logo, 50, 8);
                var tt = P(dr, $"{TypeExamen(d)} {Annee(d)}", 18, true, couleur: Nuit, avant: 3);
                tt.Format.LeftIndent = Unit.FromMillimeter(20);
                foreach (var (k, val) in new[] { ("ÉPREUVE : ", affiche.ToUpper(FrC)), ("DATE : ", DateCourte(exam.Date)), ("SALLE : ", room.Nom) })
                {
                    var p = dr.AddParagraph();
                    p.Format.Font.Size = 11;
                    p.Format.SpaceBefore = Unit.FromMillimeter(4);
                    p.Format.TabStops.AddTabStop(Unit.FromMillimeter(25));
                    p.AddFormattedText(k, TextFormat.Bold);
                    p.AddTab();
                    p.AddText(val);
                }
                if (room.IsTT || room.IsAmen)
                {
                    // Pastille violette « TIERS-TEMPS » à droite de la salle
                    var past = Cadre(s, W - 60, 10 + 40 + 14 - 2, 45, 8);
                    past.FillFormat.Color = new Color(147, 51, 234);
                    past.LineFormat.Visible = false;
                    P(past, "TIERS-TEMPS", 11, true, ParagraphAlignment.Center, Colors.White, 1.3);
                }
                var type = room.IsTT ? TypeCreneau.Tt : TypeCreneau.Std;
                var limite = room.NbSurv is > 0 ? room.NbSurv.Value : d.Contexte.NbSurv ?? 0;
                var horaires = Inscriptions.Creneaux(exam, type).Select(sl =>
                {
                    var noms = new List<string>();
                    for (var i = 0; i < limite; i++)
                        if (v.Planning.GetValueOrDefault(CleSurveillance.Salle_(eIdx, room.Nom, type, sl.OriginalIdx ?? 0, i)) is { Length: > 0 } nm) noms.Add(nm);
                    return (IReadOnlyList<string>)[$"{sl.Start} - {sl.End}", noms.Count > 0 ? string.Join(" / ", noms) : "..."];
                }).ToList();
                P(dr, "", 4, avant: 6);
                Grille(dr, [$"Horaires ({(type == TypeCreneau.Tt ? "TT" : "STD")})", "Surveillants"], horaires, [null, null], W / 2 - 30, 9, 1.5, Nuit, Colors.White, 9);
                P(dr, "ACTIONS À RÉALISER :", 11, true, couleur: new Color(13, 148, 136), avant: 8);
                P(dr, "", 4, avant: 1);
                string[] actions = ["Installation des élèves", "PV de séance", "Vérification du nombre de sujets", "Lecture des consignes à l'attention des candidats",
                    "Sacs et téléphones déposés", "Récupération des copies et émargement", "Tri des copies (ordre alphabétique)", "Dépôt au secrétariat"];
                var ta = Grille(dr, ["Fait", "Description de l'action"], actions.Select(a => (IReadOnlyList<string>)["", a]), [10, null], W / 2 - 30, 8, 2, new Color(240, 253, 250), Colors.Black, 8);
                ta.Rows[0].Format.Alignment = ParagraphAlignment.Left;
                if (!e0.VisaMasque)
                {
                    var vis = dr.AddParagraph();
                    vis.Format.LeftIndent = Unit.FromMillimeter(W / 2 - 30 - 60);
                    vis.Format.Alignment = ParagraphAlignment.Center;
                    vis.Format.SpaceBefore = Unit.FromMillimeter(8);
                    vis.Format.Font.Size = 9;
                    vis.AddText($"Fait le {(string.IsNullOrEmpty(e0.DateImpression) ? DateTime.Now.ToString("dd/MM/yyyy", FrC) : e0.DateImpression)}");
                    vis.AddLineBreak();
                    vis.AddFormattedText(!string.IsNullOrEmpty(e0.VisaLibelle) ? e0.VisaLibelle : $"VISA DE/DU {e0.CiviliteChef.ToUpper(FrC)} :", TextFormat.Bold);
                    if (e0.Signature is { Length: > 0 }) { vis.AddLineBreak(); Pdf.Image(vis, e0.Signature, 40, 20); Pdf.MarquerSigne(doc); }
                    vis.AddLineBreak();
                    vis.AddFormattedText(e0.NomChef, TextFormat.Bold);
                }

                // ---- VERSO : consignes
                var sv = PageVide(doc, true, true);
                Pointilles(sv, W / 2, H);
                var cg = Cadre(sv, 15, 22, W / 2 - 30, H - 40);
                P(cg, "CONSIGNES SURVEILLANTS", 18, true, ParagraphAlignment.Center, Bleu);
                foreach (var l in ConsSurv) P(cg, l, 11, avant: 2).Format.LeftIndent = Unit.FromMillimeter(10);
                var cd = Cadre(sv, W / 2 + 15, 22, W / 2 - 30, H - 40);
                P(cd, "CONSIGNES AUX CANDIDATS", 18, true, ParagraphAlignment.Center, Orange);
                P(cd, "(À lire à haute voix avant le début de l'épreuve)", 10, false, ParagraphAlignment.Center, italique: true, avant: 2);
                foreach (var l in ConsCand) { var p = P(cd, l, 11, avant: 4); p.Format.LeftIndent = Unit.FromMillimeter(5); p.Format.RightIndent = Unit.FromMillimeter(10); }
            }
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ consignes d'impression */

    /// <summary>Consignes à imprimer, A4 paysage en deux volets : surveillants et candidats (generateInstructions).</summary>
    public static void ConsignesImpression(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Consignes d'impression");
        const double W = 297, H = 210;
        var s = PageVide(doc, true, false);
        Pointilles(s, W / 2, H);
        var g = Cadre(s, 15, 9, W / 2 - 30, H - 20);
        P(g, "CONSIGNES SURVEILLANTS", 14, true, ParagraphAlignment.Center, Bleu);
        foreach (var l in ConsSurv) P(g, l, 8, avant: 1.5);
        var dr = Cadre(s, W / 2 + 15, 9, W / 2 - 30, H - 20);
        P(dr, "CONSIGNES AUX CANDIDATS", 14, true, ParagraphAlignment.Center, Orange);
        P(dr, "(À lire à haute voix)", 8, false, ParagraphAlignment.Center, italique: true, avant: 1.5);
        foreach (var l in ConsCand) P(dr, l, 8, avant: 2);
        Pdf.Enregistrer(doc, chemin, d.Entete);
    }

    /* ------------------------------------------------------------------ pochettes */

    private static TextFrame Bordure(Section s, double w, double h, double epaisseurMm, Color c)
    {
        var f = Cadre(s, 10, 10, w - 20, h - 20);
        f.LineFormat.Width = Unit.FromMillimeter(epaisseurMm);
        f.LineFormat.Color = c;
        f.MarginLeft = f.MarginRight = Unit.FromMillimeter(5);
        return f;
    }

    /// <summary>Pochettes de salle : couverture (salle en grand, effectif) puis liste d'émargement (generatePochettes).</summary>
    public static bool PochettesSalles(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Pochettes de salle");
        const double W = 210, H = 297;
        var e0 = d.Etablissement;
        var n = 0;
        foreach (var room in d.Contexte.Salles.Where(r => d.Vue.Distribution.GetValueOrDefault(r.Nom)?.Count > 0))
        {
            n++;
            var nb = d.Vue.Distribution[room.Nom].Count;
            var s = PageVide(doc, false, false);
            var f = Bordure(s, W, H, 1.5, Ardoise);
            if (e0.Logo is { Length: > 0 }) { var lp = f.AddParagraph(); lp.Format.Alignment = ParagraphAlignment.Center; lp.Format.SpaceBefore = Unit.FromMillimeter(10); Pdf.Image(lp, e0.Logo, 80, 12); }
            P(f, e0.Nom, 12, false, ParagraphAlignment.Center, avant: e0.Logo is { Length: > 0 } ? 22 : 45);
            P(f, room.Nom, 80, true, ParagraphAlignment.Center, avant: 14);
            P(f, TypeExamen(d), 28, true, ParagraphAlignment.Center, avant: 4);
            P(f, $"SESSION {Annee(d)}", 20, true, ParagraphAlignment.Center, avant: 1);
            P(f, $"EFFECTIF : {nb} ÉLÈVES", 24, true, ParagraphAlignment.Center, avant: 20);
            if (room.IsTT || room.IsAmen)
            {
                var b = P(f, "SALLE AMÉNAGÉE / T.T", 20, true, ParagraphAlignment.Center, avant: 18);
                b.Format.Shading.Color = new Color(243, 244, 246);
                b.Format.LeftIndent = Unit.FromMillimeter(25); b.Format.RightIndent = Unit.FromMillimeter(25);
            }

            var s2 = Pdf.Section(doc, false, false, 18, 15, 15);
            Bordure(s2, W, H, 1, new Color(200, 200, 200)).AddParagraph().Format.Font.Size = 1;
            var ti = s2.AddParagraph($"LISTE D'ÉMARGEMENT - SALLE {room.Nom}");
            ti.Format.Font.Size = 18; ti.Format.Font.Bold = true; ti.Format.Alignment = ParagraphAlignment.Center; ti.Format.SpaceAfter = Unit.FromMillimeter(5);
            var eleves = ElevesSalle(d, room.Nom).OrderBy(x => x.Nom, Comparer<string>.Create(Convocations.Comparer)).ToList();
            var lignes = eleves.Select((x, i) => (IReadOnlyList<string>)[(i + 1).ToString(CultureInfo.InvariantCulture), x.Nom.ToUpper(FrC), x.Prenom,
                Niveaux.Rang(x.Classe) == 30 ? (!string.IsNullOrEmpty(x.Specialite) ? x.Specialite : x.Classe) : x.Classe, ""]);
            var t = Pdf.Tableau(s2, ["N°", "NOM", "PRÉNOM", "SPÉCIALITÉ / CLASSE", "ÉMARGEMENT"], lignes, Nuit, [10, null, null, 35, 50], 9, 3,
                (r, _, _) => { r.Format.Font.Bold = true; r.Height = Unit.FromMillimeter(12); r.HeightRule = RowHeightRule.AtLeast; r.Cells[0].Format.Alignment = ParagraphAlignment.Center; r.Cells[3].Format.Alignment = ParagraphAlignment.Center; });
            t.Rows[0].Format.Font.Size = 11;
            t.Rows[0].Format.Alignment = ParagraphAlignment.Center;
            var v = s2.AddParagraph();
            v.Format.LeftIndent = Pdf.Largeur(s2) - Unit.FromMillimeter(75);
            v.Format.Alignment = ParagraphAlignment.Center;
            v.Format.SpaceBefore = Unit.FromMillimeter(12);
            v.Format.KeepTogether = true;
            v.Format.Font.Size = 10; v.Format.Font.Bold = true;
            v.AddText(e0.CiviliteChef);
            if (e0.Signature is { Length: > 0 }) { v.AddLineBreak(); Pdf.Image(v, e0.Signature, 35, 18); Pdf.MarquerSigne(doc); }
            v.AddLineBreak();
            v.AddText(e0.NomChef);
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Pochette d'organisation globale (generateGlobalOrgaPochette) : couverture, chiffres, consignes générales.</summary>
    public static void PochetteOrganisation(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Pochette d'organisation");
        const double W = 210, H = 297;
        var e0 = d.Etablissement;
        var s = PageVide(doc, false, false);
        var f = Bordure(s, W, H, 1.5, Ardoise);
        if (e0.Logo is { Length: > 0 }) { var lp = f.AddParagraph(); lp.Format.Alignment = ParagraphAlignment.Center; lp.Format.SpaceBefore = Unit.FromMillimeter(15); Pdf.Image(lp, e0.Logo, 80, 12); }
        P(f, e0.Nom, 14, true, ParagraphAlignment.Center, avant: e0.Logo is { Length: > 0 } ? 24 : 50);
        P(f, "POCHETTE D'ORGANISATION", 28, true, ParagraphAlignment.Center, avant: 18);
        P(f, TypeExamen(d), 22, true, ParagraphAlignment.Center, avant: 4);
        P(f, $"SESSION {Annee(d)}", 18, true, ParagraphAlignment.Center, avant: 2);
        var salles = d.Contexte.Salles.Count(r => d.Vue.Distribution.GetValueOrDefault(r.Nom)?.Count > 0);
        foreach (var (l, i) in new[] { $"Nombre de candidats : {d.Vue.Eleves.Count}", $"Nombre de salles : {salles}", $"Date : {DateTime.Now.ToString("dd/MM/yyyy", FrC)}" }.Select((x, i) => (x, i)))
            P(f, l, 12, avant: i == 0 ? 18 : 4.5).Format.LeftIndent = Unit.FromMillimeter(15);
        P(f, "CONSIGNES GÉNÉRALES :", 14, true, avant: 14).Format.LeftIndent = Unit.FromMillimeter(15);
        var txt = d.Parametre("txtPochetteOrga") is { Length: > 0 } x ? x : "Aucune consigne spécifique.";
        foreach (var l in txt.Split('\n'))
        {
            var p = P(f, l, 10, avant: 1);
            p.Format.LeftIndent = Unit.FromMillimeter(15); p.Format.RightIndent = Unit.FromMillimeter(15);
        }
        var sig = Cadre(s, W - 100, H - 52, 70, 40);
        P(sig, $"Fait à {(string.IsNullOrEmpty(e0.Ville) ? "Djerba" : e0.Ville)}", 11, false, ParagraphAlignment.Right);
        if (e0.Signature is { Length: > 0 }) { var ps = sig.AddParagraph(); ps.Format.Alignment = ParagraphAlignment.Right; Pdf.Image(ps, e0.Signature, 35, 18); Pdf.MarquerSigne(doc); }
        P(sig, e0.NomChef, 11, true, ParagraphAlignment.Right, avant: 1);
        P(sig, e0.CiviliteChef, 11, false, ParagraphAlignment.Right);
        Pdf.Enregistrer(doc, chemin, d.Entete);
    }

    /* ------------------------------------------------------------------ ancien module d'oraux */

    internal static void EnTeteOral(ContexteDocuments d, TextFrame f, Section s, double W)
    {
        if (d.Etablissement.Logo is { Length: > 0 }) { var lp = f.AddParagraph(); lp.Format.Alignment = ParagraphAlignment.Center; Pdf.Image(lp, d.Etablissement.Logo, 100, 15); }
    }

    private static void SignatureOral(ContexteDocuments d, Section s, Document doc, double W, double H)
    {
        var e0 = d.Etablissement;
        var sig = Cadre(s, W - 15 - 80, H - 45 - 4, 80, 40);
        P(sig, $"Fait à {(string.IsNullOrEmpty(e0.Ville) ? "Djerba" : e0.Ville)}, le {DateTime.Now.ToString("dd/MM/yyyy", FrC)}", 10, false, ParagraphAlignment.Right);
        if (e0.Signature is { Length: > 0 }) { var ps = sig.AddParagraph(); ps.Format.Alignment = ParagraphAlignment.Right; Pdf.Image(ps, e0.Signature, 35, 18); Pdf.MarquerSigne(doc); }
        P(sig, e0.NomChef, 10, true, ParagraphAlignment.Right, avant: 1);
    }

    /// <summary>Convocations aux oraux de l'ancien module (generateOralConvocations) : une page par passage du planning oral.</summary>
    public static bool ConvocationsOrales(ContexteDocuments d, GroupeNiveau g, string chemin)
    {
        var plans = (DonneesSession.Objet(d.Session.Donnees)["oralPlanning"] as JsonObject ?? []).Select(kv => kv.Value).OfType<JsonObject>().ToList();
        var doc = Pdf.Nouveau("Convocations orales");
        const double W = 210, H = 297;
        var e0 = d.Etablissement;
        var fmt = d.Parametres["convocInfoFormat"] as JsonObject;
        var n = 0;
        foreach (var plan in plans)
        {
            var el = d.Vue.Eleves.FirstOrDefault(x => x.Id == T(plan["studentId"]));
            if (el is null || !DansGroupe(el, g)) continue;
            n++;
            var s = PageVide(doc, false, false);
            var f = Cadre(s, 15, 10, W - 30, H - 60);
            EnTeteOral(d, f, s, W);
            var ent = Cadre(s, W - 15 - 90, 10, 90, 8);
            P(ent, $"{(T(plan["type"]) is { Length: > 0 } ty ? ty : "ORAL")} - Session {Annee(d)}", 10, false, ParagraphAlignment.Right);
            P(f, e0.Nom, 10, false, ParagraphAlignment.Center, avant: e0.Logo is { Length: > 0 } ? 6 : 22);
            P(f, "CONVOCATION ORAL", 22, true, ParagraphAlignment.Center, avant: 3);
            var bx = f.AddTable();
            bx.Borders.Width = Unit.FromPoint(0.6);
            bx.AddColumn(Unit.FromMillimeter(W - 30));
            bx.TopPadding = Unit.FromMillimeter(3); bx.BottomPadding = Unit.FromMillimeter(3); bx.LeftPadding = Unit.FromMillimeter(5);
            var r = bx.AddRow();
            r.Format.Font.Size = 14; r.Format.Font.Bold = true;
            r.Cells[0].AddParagraph($"CANDIDAT(E) : {el.Nom.ToUpper(FrC)} {el.Prenom}");
            r.Cells[0].AddParagraph($"Classe : {el.Classe}").Format.SpaceBefore = Unit.FromMillimeter(3);
            var dt = P(f, "DÉTAIL DU PASSAGE", 12, true, avant: 12);
            dt.Format.Borders.Bottom.Width = Unit.FromPoint(0.6);
            dt.Format.RightIndent = Unit.FromMillimeter(W - 30 - 85);
            var date = T(plan["date"]);
            P(f, $"Date : {(date.Length > 0 && DateTime.TryParse(date, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dd) ? dd.ToString("dddd d MMMM yyyy", FrC) : "???")}", 12, avant: 8).Format.LeftIndent = Unit.FromMillimeter(5);
            P(f, $"Lieu : {e0.Nom}", 12, avant: 4).Format.LeftIndent = Unit.FromMillimeter(5);
            var enc = f.AddTable();
            enc.Borders.Width = Unit.FromPoint(0.6);
            enc.Shading.Color = new Color(245, 247, 250);
            enc.AddColumn(Unit.FromMillimeter(W - 30));
            enc.LeftPadding = Unit.FromMillimeter(10); enc.TopPadding = Unit.FromMillimeter(8); enc.BottomPadding = Unit.FromMillimeter(8);
            var re = enc.AddRow();
            re.Format.Font.Bold = true; re.Format.Font.Size = 12;
            re.Cells[0].AddParagraph($"Heure de passage : {T(plan["time"])}");
            re.Cells[0].AddParagraph($"Salle de passage : {T(plan["room"])}").Format.SpaceBefore = Unit.FromMillimeter(8);
            P(f, "", 2, avant: 4);
            P(f, "Membres du Jury :", 12, true, avant: 8);
            foreach (var j in (plan["jury"] as JsonArray ?? []).Select(T)) P(f, $"• {j}", 12, avant: 2).Format.LeftIndent = Unit.FromMillimeter(5);
            P(f, "INFORMATIONS & CONSIGNES :", 11, true, avant: 8);
            var first = true;
            TexteRiche.Rendre(() =>
            {
                var p = f.AddParagraph();
                p.Format.LeftIndent = Unit.FromMillimeter(5);
                if (first) { p.Format.SpaceBefore = Unit.FromMillimeter(3); first = false; }
                return p;
            }, d.Parametre("txtConvocInfo") ?? "", Format(fmt, "#000000", 10));
            SignatureOral(d, s, doc, W, H);
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Mise en forme réglée pour un texte (convocInfoFormat, convocProfsInfoFormat…).</summary>
    public static FormatTexte Format(JsonObject? f, string couleur, double taille) => new(
        T(f?["fontName"]) is { Length: > 0 } fn ? fn : "helvetica",
        f?["fontSize"] is JsonValue v && double.TryParse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var t) && t > 0 ? t : taille,
        T(f?["fontColor"]) is { Length: > 0 } fc ? fc : couleur,
        T(f?["align"]) is { Length: > 0 } al ? al : "left");

    /// <summary>Convocations des jurys de l'ancien module d'oraux (generateOralPDF) : une page par membre de jury.</summary>
    public static bool ConvocationsJurysOraux(ContexteDocuments d, string chemin)
    {
        var oc = d.Vue.OralConfig;
        var juries = (oc?["juries"] as JsonArray ?? []).OfType<JsonObject>().ToList();
        if (juries.Count == 0) return false;
        var doc = Pdf.Nouveau("Convocations des jurys");
        const double W = 210, H = 297;
        var profs = juries.SelectMany(j => (j["teachers"] as JsonArray ?? []).Select(T)).Distinct().ToList();
        foreach (var prof in profs)
        {
            var s = PageVide(doc, false, false);
            var f = Cadre(s, 15, 10, W - 30, H - 60);
            EnTeteOral(d, f, s, W);
            P(f, "CONVOCATION JURY ORAL", 20, true, ParagraphAlignment.Center, avant: d.Etablissement.Logo is { Length: > 0 } ? 15 : 30);
            var bx = f.AddTable();
            bx.Borders.Width = Unit.FromPoint(0.6);
            bx.AddColumn(Unit.FromMillimeter(W - 30));
            var r = bx.AddRow();
            r.Height = Unit.FromMillimeter(20); r.HeightRule = RowHeightRule.Exactly; r.VerticalAlignment = VerticalAlignment.Center;
            var pn = r.Cells[0].AddParagraph($"M / Mme {prof.ToUpper(FrC)}");
            pn.Format.Alignment = ParagraphAlignment.Center; pn.Format.Font.Size = 14; pn.Format.Font.Bold = true;
            P(f, "Vous êtes convoqué(e) au titre de membre du jury pour l'épreuve :", 12, true, avant: 8);
            P(f, T(oc!["type"]).ToUpper(FrC), 12, true, avant: 2);
            var dt = P(f, "DÉTAIL DE VOTRE MISSION :", 12, false, avant: 8);
            dt.Format.Borders.Bottom.Width = Unit.FromPoint(0.6);
            dt.Format.RightIndent = Unit.FromMillimeter(W - 30 - 60);
            foreach (var j in juries.Where(j => (j["teachers"] as JsonArray ?? []).Select(T).Contains(prof)))
            {
                P(f, $"Commission : {T(j["name"])} (Salle {T(j["room"])})", 12, true, avant: 6).Format.LeftIndent = Unit.FromMillimeter(5);
                P(f, $"Membres du jury : {string.Join(" / ", (j["teachers"] as JsonArray ?? []).Select(T))}", 10, false, italique: true, avant: 2).Format.LeftIndent = Unit.FromMillimeter(5);
                var slots = (j["slots"] as JsonArray ?? []).OfType<JsonObject>().ToList();
                foreach (var date in slots.Select(x => T(x["date"])).Distinct().Order(StringComparer.Ordinal))
                {
                    var jour = slots.Where(x => T(x["date"]) == date).ToList();
                    if (jour.Count == 0) continue;
                    P(f, $"• {DateCourte(date)} : {T(jour[0]["start"])} à {T(jour[^1]["end"])}", 12, avant: 2).Format.LeftIndent = Unit.FromMillimeter(10);
                }
            }
            P(f, "Merci de vous présenter 15 minutes avant le début des épreuves.", 10, avant: 10);
            SignatureOral(d, s, doc, W, H);
        }
        if (profs.Count == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }
}
