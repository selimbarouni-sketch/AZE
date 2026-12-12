using System.Globalization;
using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Shapes;
using MigraDoc.DocumentObjectModel.Tables;
using static ExamenVH.Core.Rapports.DocumentsSalles;

namespace ExamenVH.Core.Rapports;

/// <summary>Filtres de l'écran Secrétariat (classe, matière, salle ; null = toutes).</summary>
public sealed record FiltreSecretariat(string? Classe = null, string? Epreuve = null, string? Salle = null);

/// <summary>Catégorie des étiquettes de session.</summary>
public enum CategorieEtiquettes { DNB, BAC, EAF, ALL }

/// <summary>Documents de l'écran Secrétariat soumis à des vérifications préalables.</summary>
public enum DocSecretariat { EmargementSpecialites, EtiquettesSalles, EtiquettesSession, Synthese, RecapSurveillants, PlansDeSalle, PochettesMatieres, PvA3Couverture, ListesAffichage }

/// <summary>
/// Documents de l'écran « Secrétariat / affichages » du site (SecretariatAffichages.tsx) : émargement par spécialité,
/// étiquettes de table, synthèse des effectifs, récapitulatif journalier des surveillants par salle, pochette
/// d'organisation (indicateurs), plans de salle, pochettes sujets, lots de copies et PV de salle A3 « couverture ».
/// Chaque document renvoie faux s'il n'a rien à imprimer ; <see cref="Prealable"/> donne les messages d'erreur du site.
/// </summary>
public static class DocumentsSecretariat
{
    private static readonly CultureInfo FrC = CultureInfo.GetCultureInfo("fr-FR");
    private static readonly Comparer<string> Fr = Comparer<string>.Create(Convocations.Comparer);
    private static readonly Color Ardoise800 = new(30, 41, 59), Sarcelle = new(13, 148, 136), Sarcelle50 = new(240, 253, 250), Indigo = new(79, 70, 229);

    /// <summary>Vérifications préalables du site (messages d'alerte), null si le document peut être produit.</summary>
    public static string? Prealable(ContexteDocuments d, DocSecretariat doc)
    {
        var v = d.Vue;
        var reparti = v.Distribution.Values.Any(l => l.Count > 0) || v.ParEpreuve.Values.Any(x => x.Values.Any(l => l.Count > 0));
        switch (doc)
        {
            case DocSecretariat.EmargementSpecialites:
                if (v.Epreuves.Count == 0) return "Aucune épreuve configurée.";
                if (!reparti) return "La répartition des élèves par salle n'a pas été effectuée.";
                if (!v.Eleves.Any(s => Niveaux.Rang(s.Classe) == 30)) return "Ce document est spécifique aux Terminales (Spécialités). Aucun élève de Terminale n'est présent.";
                return null;
            case DocSecretariat.PvA3Couverture:
                if (v.Epreuves.Count == 0) return "Aucune épreuve n'est configurée.";
                if (v.Eleves.Count == 0) return "Aucun élève n'est présent dans la session.";
                if (!reparti) return "Aucune répartition d'élèves n'a été trouvée. Veuillez effectuer la répartition des élèves par salle avant de générer les procès-verbaux.";
                return null;
            case DocSecretariat.RecapSurveillants:
                return v.Planning.Count == 0 ? "Le planning de surveillance est vide. Veuillez affecter des professeurs aux épreuves dans l'écran « Planning surveillants »." : null;
            case DocSecretariat.EtiquettesSalles:
            case DocSecretariat.EtiquettesSession:
                return reparti ? null : "Aucune répartition d'élèves trouvée. Veuillez d'abord effectuer la répartition dans l'écran « Répartition ».";
            case DocSecretariat.Synthese:
                return reparti ? null : "Aucune donnée de répartition disponible pour générer la synthèse des effectifs.";
            case DocSecretariat.PlansDeSalle:
                return reparti ? null : "Aucune répartition d'élèves. Impossible de générer les plans de salle.";
            case DocSecretariat.PochettesMatieres:
                return reparti ? null : "Aucune répartition d'élèves. Impossible de générer les pochettes matières.";
            case DocSecretariat.ListesAffichage:
                return reparti ? null : "Aucune répartition d'élèves par salle. Vous devez répartir les élèves avant d'imprimer les listes d'affichage.";
            default: return null;
        }
    }

    /* ------------------------------------------------------------------ outils */

    private static List<string> DatesTriees(VueSurveillance v) => v.Epreuves.Select(e => e.Date).Distinct().Order(StringComparer.Ordinal).ToList();
    private static IEnumerable<string> SallesReparties(VueSurveillance v, Epreuve? e = null) =>
        (e is null ? v.Distribution : v.DistributionPour(e)).Where(kv => kv.Value.Count > 0).Select(kv => kv.Key);
    private static IEnumerable<Salle> SallesOccupees(ContexteDocuments d, Epreuve? e = null)
    {
        var dist = e is null ? d.Vue.Distribution : d.Vue.DistributionPour(e);
        return d.Contexte.Salles.Where(r => dist.GetValueOrDefault(r.Nom)?.Count > 0);
    }
    /// <summary>Salles occupées pour la session ou pour au moins une épreuve répartie à part.</summary>
    private static IEnumerable<Salle> SallesUtilisees(ContexteDocuments d) =>
        d.Contexte.Salles.Where(r => d.Vue.Distribution.GetValueOrDefault(r.Nom)?.Count > 0 || d.Vue.ParEpreuve.Values.Any(x => x.GetValueOrDefault(r.Nom)?.Count > 0));
    private static string DateImpr(Etablissement e) => string.IsNullOrEmpty(e.DateImpression) ? DateTime.Now.ToString("dd/MM/yyyy", FrC) : e.DateImpression;
    private static string Ville(Etablissement e) => string.IsNullOrEmpty(e.Ville) ? "Djerba" : e.Ville;
    private static string Maj(string? s) => (s ?? "").ToUpper(FrC);

    private static string? ChoixPour(Eleve s, Epreuve e) =>
        s.ChoixSpecialite?.GetValueOrDefault(e.Nom) is { Length: > 0 } c ? c
        : s.ChoixSpecialite?.FirstOrDefault(kv => kv.Key.ToLowerInvariant() == e.Nom.ToLowerInvariant()).Value is { Length: > 0 } c2 ? c2 : null;

    /// <summary>Spécialité d'un Terminale pour une épreuve (getStudentSpec de l'émargement spécialités).</summary>
    public static string SpecialiteEleve(Eleve s, Epreuve e, int jour) =>
        ChoixPour(s, e) ?? (!string.IsNullOrEmpty(e.Specialite) ? e.Specialite
            : jour == 0 && !string.IsNullOrEmpty(s.Specialite1) ? s.Specialite1
            : jour == 1 && !string.IsNullOrEmpty(s.Specialite2) ? s.Specialite2
            : !string.IsNullOrEmpty(s.Specialite) ? s.Specialite : !string.IsNullOrEmpty(s.Mef) ? s.Mef : "-");

    /// <summary>Le niveau de l'élève correspond à la catégorie de l'épreuve (plans et pochettes du site).</summary>
    private static bool CategorieCompatible(Eleve s, Epreuve e)
    {
        var r = Niveaux.Rang(s.Classe);
        return !(r == 10 && e.Categorie != "DNB" || r == 20 && e.Categorie != "EAF" || r == 30 && e.Categorie != "BAC");
    }

    private static void Logo(Section s, Etablissement e, double w, double h)
    {
        if (e.Logo is not { Length: > 0 }) return;
        var p = s.AddParagraph();
        p.Format.Alignment = ParagraphAlignment.Center;
        Pdf.Image(p, e.Logo, w, h);
    }

    /// <summary>Visa du chef d'établissement (libellé, signature, nom), dans un paragraphe.</summary>
    private static void Visa(Paragraph p, Document doc, Etablissement e, string libelle, double tailleLibelle = 10)
    {
        p.AddFormattedText(libelle, new Font { Bold = true, Size = tailleLibelle });
        if (e.Signature is { Length: > 0 }) { p.AddLineBreak(); Pdf.Image(p, e.Signature, 40, 20); Pdf.MarquerSigne(doc); }
        p.AddLineBreak();
        p.AddFormattedText(e.NomChef, new Font { Bold = true, Size = tailleLibelle });
    }

    private static TextFrame Bande(Section s, double x, double y, double w, double h, Color c)
    {
        var f = Cadre(s, x, y, w, h);
        f.FillFormat.Color = c;
        f.LineFormat.Visible = false;
        f.AddParagraph().Format.Font.Size = 1;
        return f;
    }

    /* ------------------------------------------------------------------ émargement par spécialité */

    /// <summary>
    /// Liste d'émargement par spécialité (Terminales) : une page par épreuve et par salle, élèves dans un ordre mélangé
    /// propre à l'épreuve et à la salle, spécialités fusionnées sur les lignes consécutives, bloc des professeurs et visa.
    /// </summary>
    public static bool EmargementSpecialites(ContexteDocuments d, FiltreSecretariat f, string chemin)
    {
        var v = d.Vue;
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Émargement par spécialité");
        var dates = DatesTriees(v);
        var n = 0;
        foreach (var exam in v.Epreuves)
        {
            if (f.Epreuve is not null && exam.Nom != f.Epreuve) continue;
            var jour = dates.IndexOf(exam.Date);
            foreach (var nomSalle in SallesReparties(v, exam))
            {
                var room = d.Contexte.Salles.FirstOrDefault(r => r.Nom == nomSalle) ?? new Salle { Nom = nomSalle };
                var eleves = ElevesSalle(d, nomSalle, exam).Where(s => Niveaux.Rang(s.Classe) == 30);
                if (f.Classe is not null) eleves = eleves.Where(s => s.Classe == f.Classe);
                var retenus = eleves.Where(s =>
                {
                    if (f.Epreuve is null) return true;
                    var spec = SpecialiteEleve(s, exam, jour);
                    return string.IsNullOrEmpty(exam.Specialite) || Maj(spec) == Maj(exam.Specialite);
                }).ToList();
                var melange = Melanger(retenus, $"{exam.Date}_{exam.Nom}_{nomSalle}");
                if (melange.Count == 0) continue;
                n++;

                var s = Pdf.Section(doc, false, false, 10, 15, 15);
                Logo(s, e0, 100, 15);
                var t = s.AddTable();
                t.Borders.Width = Unit.FromPoint(1.4);
                t.Borders.Color = Colors.Black;
                t.Format.Font.Bold = true;
                foreach (var w in new[] { 40.0, 60, 80 }) t.AddColumn(Unit.FromMillimeter(w));
                var r0 = t.AddRow(); r0.Cells[0].MergeRight = 2; r0.Shading.Color = new Color(245, 245, 245);
                r0.Height = Unit.FromMillimeter(12); r0.VerticalAlignment = VerticalAlignment.Center;
                var p0 = r0.Cells[0].AddParagraph("LISTE D'ÉMARGEMENT PAR SPÉCIALITÉ"); p0.Format.Font.Size = 16; p0.Format.Alignment = ParagraphAlignment.Center;
                var r1 = t.AddRow(); r1.Cells[0].MergeRight = 2; r1.Height = Unit.FromMillimeter(10); r1.VerticalAlignment = VerticalAlignment.Center;
                var p1 = r1.Cells[0].AddParagraph($"{TypeExamen(d)} {Annee(d)} - {exam.Nom}"); p1.Format.Font.Size = 12; p1.Format.Alignment = ParagraphAlignment.Center;
                var r2 = t.AddRow(); r2.Height = Unit.FromMillimeter(12); r2.VerticalAlignment = VerticalAlignment.Center;
                r2.Cells[0].Shading.Color = new Color(255, 230, 150);
                var ps = r2.Cells[0].AddParagraph("SALLE"); ps.Format.Font.Size = 14; ps.Format.Alignment = ParagraphAlignment.Center;
                var pn = r2.Cells[1].AddParagraph(room.Nom); pn.Format.Font.Size = 18; pn.Format.Alignment = ParagraphAlignment.Center;
                var pd = r2.Cells[2].AddParagraph($"Date : {DateCourte(exam.Date)}"); pd.Format.Font.Size = 10;
                r2.Cells[2].AddParagraph($"Horaire : {exam.Heure} (Std) / {exam.HeureTT} (TT)").Format.Font.Size = 10;
                s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(4);

                var corps = melange.Select(x => (IReadOnlyList<string>)[$"{Maj(x.Nom)} {x.Prenom}", x.EstTT ? "OUI" : "NON", "", Maj(SpecialiteEleve(x, exam, jour))]).ToList();
                var tl = Pdf.Tableau(s, ["NOM ET PRÉNOM DU CANDIDAT", "AMÉN.", "SIGNATURE", "AFFECTATION DES SPÉCIALITÉS"], corps, new Color(40, 40, 40),
                    [75, 15, 55, 35], 10, 3.5);
                tl.Borders.Color = Colors.Black;
                tl.Rows[0].Format.Font.Size = 9;
                tl.Rows[0].Format.Font.Color = Colors.White;
                tl.Rows[0].Format.Alignment = ParagraphAlignment.Center;
                tl.Rows.VerticalAlignment = VerticalAlignment.Center;
                // Spécialités regroupées : fusion des lignes consécutives de même spécialité
                for (var i = 0; i < corps.Count;)
                {
                    var j = i;
                    while (j + 1 < corps.Count && corps[j + 1][3] == corps[i][3]) j++;
                    var c = tl.Rows[i + 1].Cells[3];
                    c.MergeDown = j - i;
                    for (var k = i; k <= j; k++)
                    {
                        var ck = tl.Rows[k + 1].Cells[3];
                        ck.Shading.Color = new Color(240, 255, 240);
                        ck.Format.Font.Bold = true;
                        ck.Format.Alignment = ParagraphAlignment.Center;
                        if (k > i) ck.Elements.Clear();
                    }
                    i = j + 1;
                }
                for (var i = 1; i < tl.Rows.Count; i++) { tl.Rows[i].Cells[1].Format.Font.Size = 8; tl.Rows[i].Cells[1].Format.Alignment = ParagraphAlignment.Center; }

                // Professeurs surveillants et visa
                var pied = s.AddTable();
                pied.Format.Font.Size = 10;
                pied.AddColumn(Unit.FromMillimeter(45)); pied.AddColumn(Unit.FromMillimeter(45)); pied.AddColumn(Unit.FromMillimeter(30)); pied.AddColumn(Unit.FromMillimeter(60));
                pied.Rows.LeftIndent = 0;
                var h = pied.AddRow();
                h.TopPadding = Unit.FromMillimeter(10);
                var rows = new[] { h, pied.AddRow(), pied.AddRow() };
                foreach (var (r, i) in rows.Select((r, i) => (r, i)))
                    for (var c = 0; c < 2; c++)
                    {
                        r.Cells[c].Borders.Width = Unit.FromPoint(1.4);
                        r.Cells[c].Borders.Color = Colors.Black;
                        if (i == 0) { r.Cells[c].Shading.Color = new Color(230, 230, 230); r.Cells[c].AddParagraph(c == 0 ? "Professeurs surveillants" : "Émargement").Format.Alignment = ParagraphAlignment.Center; }
                        else r.Height = Unit.FromMillimeter(14);
                    }
                h.KeepWith = 2;
                if (!e0.VisaMasque)
                {
                    var cv = h.Cells[3];
                    cv.MergeDown = 2;
                    var p = cv.AddParagraph();
                    p.Format.Alignment = ParagraphAlignment.Center;
                    p.AddFormattedText($"Fait à {Ville(e0)}, le {DateImpr(e0)}", new Font { Size = 8 });
                    p.AddLineBreak();
                    Visa(p, doc, e0, !string.IsNullOrEmpty(e0.VisaLibelle) ? e0.VisaLibelle : $"{Maj(e0.CiviliteChef)} :");
                }
            }
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ étiquettes */

    private const double LargEtiq = 105, HautEtiq = 297.0 / 4;

    private static (Section s, double x, double y) Emplacement(Document doc, ref Section? page, int rang)
    {
        if (rang % 8 == 0 || page is null) page = PageVide(doc, false, false);
        return (page, rang % 2 * LargEtiq, rang / 2 % 4 * HautEtiq);
    }

    /// <summary>Étiquettes de table par épreuve et par salle (8 par page A4), filtres classe, matière et salle.</summary>
    public static bool EtiquettesSalles(ContexteDocuments d, FiltreSecretariat f, string chemin)
    {
        var v = d.Vue;
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Étiquettes de table");
        var dates = DatesTriees(v);
        var n = 0;
        foreach (var exam in v.Epreuves)
        {
            if (f.Epreuve is not null && exam.Nom != f.Epreuve) continue;
            var jour = dates.IndexOf(exam.Date);
            foreach (var nomSalle in SallesReparties(v, exam))
            {
                if (f.Salle is not null && nomSalle != f.Salle) continue;
                IEnumerable<Eleve> eleves = ElevesSalle(d, nomSalle, exam).OrderBy(s => s.Nom, Fr);
                if (f.Classe is not null) eleves = eleves.Where(s => s.Classe == f.Classe);
                if (f.Epreuve is not null)
                    eleves = eleves.Where(s =>
                    {
                        if (Niveaux.Rang(s.Classe) != 30) return true;
                        if (ChoixPour(s, exam) is not null) return true;
                        if (string.IsNullOrEmpty(exam.Specialite)) return true;
                        var sp = jour == 0 ? s.Specialite1 : jour == 1 ? s.Specialite2 : s.Specialite;
                        return Maj(sp) == Maj(exam.Specialite) && sp is not null;
                    });
                var liste = eleves.ToList();
                if (liste.Count == 0) continue;
                Section? page = null;
                for (var i = 0; i < liste.Count; i++)
                {
                    var st = liste[i];
                    var (s, x, y) = Emplacement(doc, ref page, i);
                    n++;
                    var bord = Cadre(s, x, y, LargEtiq, HautEtiq);
                    bord.LineFormat.Color = new Color(220, 220, 220);
                    bord.LineFormat.Width = Unit.FromPoint(0.3);
                    var haut = Cadre(s, x + 5, y + 5, LargEtiq - 10, 8);
                    var ph = haut.AddParagraph();
                    ph.Format.Font.Size = 8;
                    ph.Format.TabStops.AddTabStop(Unit.FromMillimeter(LargEtiq - 10), TabAlignment.Right);
                    if (e0.Logo is { Length: > 0 }) Pdf.Image(ph, e0.Logo, 40, 6);
                    ph.AddTab();
                    ph.AddText(e0.Nom);
                    var c = Cadre(s, x, y + HautEtiq / 2 - 14, LargEtiq, 34);
                    P(c, Maj(st.Nom), 14, true, ParagraphAlignment.Center);
                    P(c, st.Prenom, 14, true, ParagraphAlignment.Center, avant: 1);
                    P(c, Niveaux.Rang(st.Classe) == 30 ? $"Terminale ({st.Classe})" : $"Classe : {st.Classe}", 10, false, ParagraphAlignment.Center, avant: 3);
                    var spec = st.Specialite ?? "";
                    if (Niveaux.Rang(st.Classe) == 30)
                        spec = ChoixPour(st, exam) ?? (!string.IsNullOrEmpty(exam.Specialite) ? exam.Specialite
                            : jour == 0 ? st.Specialite1 ?? "" : jour == 1 ? st.Specialite2 ?? "" : st.Specialite ?? "");
                    if (spec.Length > 0) P(c, spec, 11, true, ParagraphAlignment.Center, avant: 2);
                    var bas = Cadre(s, x, y + HautEtiq - 11, LargEtiq, 6);
                    P(bas, $"Salle : {nomSalle} - {exam.Nom}", 8, false, ParagraphAlignment.Center);
                }
            }
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Étiquettes de session (une par élève, toutes épreuves) pour DNB, BAC, EAF ou tous les niveaux.</summary>
    public static bool EtiquettesSession(ContexteDocuments d, CategorieEtiquettes cat, FiltreSecretariat f, string chemin)
    {
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Étiquettes de session");
        Section? page = null;
        var n = 0;
        foreach (var room in SallesOccupees(d))
        {
            if (f.Salle is not null && room.Nom != f.Salle) continue;
            IEnumerable<Eleve> eleves = ElevesSalle(d, room.Nom).OrderBy(s => s.Nom, Fr);
            if (cat != CategorieEtiquettes.ALL)
                eleves = eleves.Where(s => Niveaux.Rang(s.Classe) == cat switch { CategorieEtiquettes.DNB => 10, CategorieEtiquettes.EAF => 20, _ => 30 });
            if (f.Classe is not null) eleves = eleves.Where(s => s.Classe == f.Classe);
            foreach (var st in eleves)
            {
                var (s, x, y) = Emplacement(doc, ref page, n);
                n++;
                var bord = Cadre(s, x + 5, y + 5, LargEtiq - 10, HautEtiq - 10);
                bord.LineFormat.Color = new Color(200, 200, 200);
                bord.LineFormat.Width = Unit.FromPoint(0.3);
                var haut = Cadre(s, x + 10, y + 10, LargEtiq - 20, 8);
                var ph = haut.AddParagraph();
                ph.Format.Font.Size = 8;
                ph.Format.TabStops.AddTabStop(Unit.FromMillimeter(LargEtiq - 20), TabAlignment.Right);
                if (e0.Logo is { Length: > 0 }) Pdf.Image(ph, e0.Logo, 35, 6);
                ph.AddTab();
                ph.AddText(e0.Nom);
                var c = Cadre(s, x, y + HautEtiq / 2 - 11, LargEtiq, 34);
                P(c, Maj(st.Nom), 14, true, ParagraphAlignment.Center);
                P(c, st.Prenom, 14, true, ParagraphAlignment.Center, avant: 1);
                P(c, $"Classe : {st.Classe}", 10, false, ParagraphAlignment.Center, avant: 3);
                var specs = string.Join(" / ", new[] { st.Specialite1, st.Specialite2 }.Where(x2 => !string.IsNullOrEmpty(x2)));
                P(c, specs.Length > 0 ? specs : !string.IsNullOrEmpty(st.Specialite) ? st.Specialite : "-", 9, true, ParagraphAlignment.Center, Indigo, 2);
                var bas = Cadre(s, x, y + HautEtiq - 18, LargEtiq, 6);
                P(bas, $"SALLE : {room.Nom}", 10, false, ParagraphAlignment.Center);
            }
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ synthèse des effectifs */

    /// <summary>Récapitulatif des effectifs par salle (standards, tiers-temps, total) avec total général et visa.</summary>
    public static bool SyntheseSalles(ContexteDocuments d, string chemin)
    {
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Récapitulatif des effectifs");
        var s = Pdf.Section(doc, false, false, 10, 15, 14);
        Logo(s, e0, 100, 15);
        Pdf.Titre(s, "Récapitulatif des Effectifs par Salle", 22, apresMm: 18);
        s.LastParagraph!.Format.SpaceBefore = Unit.FromMillimeter(e0.Logo is { Length: > 0 } ? 10 : 25);
        var p = s.AddParagraph($"Établissement : {e0.Nom}"); p.Format.Font.Size = 12; p.Format.LeftIndent = Unit.FromMillimeter(6);
        p = s.AddParagraph($"Examen : {TypeExamen(d)}   Session : {Annee(d)}"); p.Format.Font.Size = 12; p.Format.LeftIndent = Unit.FromMillimeter(6);
        p.Format.SpaceBefore = Unit.FromMillimeter(2); p.Format.SpaceAfter = Unit.FromMillimeter(6);
        var lignes = SallesOccupees(d).Select(r =>
        {
            var el = ElevesSalle(d, r.Nom);
            var tt = el.Count(x => x.EstTT);
            return (IReadOnlyList<string>)[r.Nom, (el.Length - tt).ToString(CultureInfo.InvariantCulture), tt.ToString(CultureInfo.InvariantCulture), el.Length.ToString(CultureInfo.InvariantCulture)];
        }).ToList();
        var total = d.Vue.Distribution.Values.Sum(l => l.Count);
        var t = Pdf.Tableau(s, ["Nom de la Salle", "Élèves Standards", "Tiers-Temps", "Total Salle"], lignes, Pdf.Nuit, [null, null, null, null], 10, 2);
        t.Format.Alignment = ParagraphAlignment.Center;
        var pr = t.AddRow();
        pr.Shading.Color = new Color(239, 68, 68);
        pr.Format.Font.Color = Colors.White;
        pr.Format.Font.Bold = true;
        pr.Cells[0].AddParagraph("TOTAL GÉNÉRAL");
        pr.Cells[3].AddParagraph(total.ToString(CultureInfo.InvariantCulture));
        var b = s.AddTable();
        b.AddColumn(Unit.FromMillimeter(110)); b.AddColumn(Unit.FromMillimeter(72));
        b.Format.Font.Size = 10;
        var r0 = b.AddRow();
        r0.TopPadding = Unit.FromMillimeter(14);
        r0.Cells[0].AddParagraph($"Fait à {Ville(e0)}, le {DateImpr(e0)}");
        if (!e0.VisaMasque)
        {
            var pv = r0.Cells[1].AddParagraph();
            pv.Format.Alignment = ParagraphAlignment.Center;
            Visa(pv, doc, e0, !string.IsNullOrEmpty(e0.VisaLibelle) ? e0.VisaLibelle : e0.CiviliteChef);
        }
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ récapitulatif journalier des surveillants */

    /// <summary>Personnels d'une salle pour un créneau : surveillants (tous les postes) puis professeurs répétiteurs.</summary>
    public static List<string> PersonnelsCreneau(ContexteDocuments d, int eIdx, Salle room, TypeCreneau type, int slot)
    {
        var v = d.Vue;
        var exam = v.Epreuves[eIdx];
        var res = new List<string>();
        // Tous les postes du créneau (le site lisait une clé sans numéro de poste et ne trouvait jamais personne)
        foreach (var (cle, nom) in v.Planning.OrderBy(kv => CleSurveillance.Lire(kv.Key)?.Poste ?? 0))
        {
            var k = CleSurveillance.Lire(cle);
            if (k is null || k.Volant || k.ExamIdx != eIdx || k.Salle != room.Nom || k.Type != type || k.SlotIdx != slot || string.IsNullOrEmpty(nom)) continue;
            res.Add($"[SURV] {Maj(nom)}");
        }
        var cat = Maj(exam.Categorie);
        foreach (var st in ElevesSalle(d, room.Nom, exam))
        {
            if (string.IsNullOrEmpty(st.ProfRepetiteur)) continue;
            var rang = Niveaux.Rang(st.Classe);
            var passe = rang == 10 && cat == "DNB" || rang == 20 && cat == "EAF"
                || rang == 30 && cat == "BAC" && (string.IsNullOrEmpty(exam.Specialite) || st.Specialite1 == exam.Specialite || st.Specialite2 == exam.Specialite);
            if (passe) res.Add($"[ASSISTANT] {Maj(st.ProfRepetiteur)} (pour {st.Nom})");
        }
        return res;
    }

    /// <summary>Récapitulatif journalier des surveillants par salle (A4 paysage, une page par jour).</summary>
    public static bool RecapSurveillantsParSalle(ContexteDocuments d, string chemin)
    {
        var v = d.Vue;
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Récapitulatif journalier des surveillants par salle");
        foreach (var date in DatesTriees(v))
        {
            var s = Pdf.Section(doc, true, false, 10, 18, 14);
            var pied = s.Footers.Primary.AddParagraph();
            pied.Format.Font.Size = 8;
            pied.Format.Font.Color = new Color(150, 150, 150);
            pied.AddText($"Généré le {DateTime.Now.ToString("dd/MM/yyyy", FrC)} - Page ");
            pied.AddPageField();
            Logo(s, e0, 100, 15);
            Pdf.Titre(s, "RÉCAPITULATIF JOURNALIER DES SURVEILLANTS PAR SALLE", 22, apresMm: 10);
            s.LastParagraph!.Format.SpaceBefore = Unit.FromMillimeter(e0.Logo is { Length: > 0 } ? 10 : 25);
            Pdf.Titre(s, Maj(DocumentsOfficiels.DateLongue(date)), 14, apresMm: 6);
            var lignes = new List<IReadOnlyList<string>>();
            foreach (var room in SallesUtilisees(d))
            {
                var type = room.IsTT ? TypeCreneau.Tt : TypeCreneau.Std;
                var premiere = true;
                for (var eIdx = 0; eIdx < v.Epreuves.Count; eIdx++)
                {
                    var exam = v.Epreuves[eIdx];
                    if (exam.Date != date) continue;
                    foreach (var sl in Inscriptions.Creneaux(exam, type))
                    {
                        var pers = PersonnelsCreneau(d, eIdx, room, type, sl.OriginalIdx ?? 0);
                        if (pers.Count == 0) continue;
                        lignes.Add([premiere ? room.Nom : "", exam.Nom, $"{sl.Start} - {sl.End}", string.Join("\n", pers)]);
                        premiere = false;
                    }
                }
            }
            var t = Pdf.Tableau(s, ["Salle", "Épreuve", "Créneau", "Personnels (Surveillants & Assistants)"], lignes, Pdf.Nuit, [35, 50, 35, 120], 8, 2.5);
            t.Rows.VerticalAlignment = VerticalAlignment.Center;
            for (var i = 1; i < t.Rows.Count; i++)
            {
                t.Rows[i].Cells[0].Format.Font.Bold = true;
                t.Rows[i].Cells[0].Format.Alignment = ParagraphAlignment.Center;
                t.Rows[i].Cells[2].Format.Alignment = ParagraphAlignment.Center;
            }
        }
        if (doc.Sections.Count == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ pochette d'organisation (indicateurs) */

    /// <summary>Pochette d'organisation : page de garde encadrée et indicateurs de pilotage.</summary>
    public static bool PochettePilotage(ContexteDocuments d, string chemin)
    {
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("Pochette d'organisation");
        var s = PageVide(doc, false, false);
        var cadre = Cadre(s, 10, 10, 190, 277);
        cadre.LineFormat.Color = new Color(51, 65, 85);
        cadre.LineFormat.Width = Unit.FromMillimeter(1.5);
        cadre.AddParagraph().Format.Font.Size = 1;
        var c = Cadre(s, 15, 15, 180, 260);
        if (e0.Logo is { Length: > 0 }) { var pl = c.AddParagraph(); pl.Format.Alignment = ParagraphAlignment.Center; Pdf.Image(pl, e0.Logo, 80, 12); }
        P(c, "POCHETTE D'ORGANISATION", 28, true, ParagraphAlignment.Center, avant: e0.Logo is { Length: > 0 } ? 8 : 22);
        P(c, e0.Nom, 18, true, ParagraphAlignment.Center, avant: 22);
        P(c, $"{TypeExamen(d)} - Session {Annee(d)}", 18, true, ParagraphAlignment.Center, avant: 2);
        P(c, "", 4, avant: 6);
        IReadOnlyList<string>[] corps =
        [
            ["Effectif Total Élèves", d.Vue.Eleves.Count.ToString(CultureInfo.InvariantCulture)],
            ["Nombre de Salles", d.Contexte.Salles.Count.ToString(CultureInfo.InvariantCulture)],
            ["Ratio Surveillants / Salle", (d.Contexte.NbSurv ?? 0).ToString(CultureInfo.InvariantCulture)],
            ["Date de génération", DateTime.Now.ToString("dd/MM/yyyy", FrC)],
        ];
        var t = Grille(c, ["Indicateur de pilotage", "Valeur"], corps, [null, null], 180, 10, 4, Pdf.Nuit, Colors.White, 11);
        t.Borders.Visible = false;
        t.Rows[0].Format.Alignment = ParagraphAlignment.Left;
        for (var i = 2; i < t.Rows.Count; i += 2) t.Rows[i].Shading.Color = new Color(245, 245, 245);
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ plans de salle */

    /// <summary>Plans de salle (3 colonnes, ordre mélangé par épreuve et salle), élèves de la catégorie de l'épreuve.</summary>
    public static bool PlansDeSalle(ContexteDocuments d, string chemin)
    {
        var v = d.Vue;
        var doc = Pdf.Nouveau("Plans de salle");
        var n = 0;
        const double Cw = (210 - 40) / 3.0, Ch = 25;
        foreach (var exam in v.Epreuves)
            foreach (var nomSalle in v.DistributionPour(exam).Keys)
            {
                var bruts = ElevesSalle(d, nomSalle, exam).Where(s => CategorieCompatible(s, exam)).ToList();
                if (bruts.Count == 0) continue;
                n++;
                var eleves = Melanger(bruts, $"{exam.Date}_{exam.Nom}_{nomSalle}");
                Section? s = null;
                var y0 = 60.0;
                var lignesParPage = (int)((297 - 10 - 60) / Ch);
                for (var i = 0; i < eleves.Count; i++)
                {
                    var rangLigne = i / 3 % lignesParPage;
                    if (i % (3 * lignesParPage) == 0)
                    {
                        // La page déborde : la suite du plan continue sur une nouvelle page (le site la coupait)
                        s = PageVide(doc, false, false);
                        var tf = Cadre(s, 0, 32, 210, 20);
                        P(tf, "PLAN DE SALLE", 22, true, ParagraphAlignment.Center);
                        P(tf, $"{Maj(nomSalle)} - {exam.Nom}", 14, true, ParagraphAlignment.Center, avant: 1);
                    }
                    var st = eleves[i];
                    var x = 20 + i % 3 * Cw;
                    var y = y0 + rangLigne * Ch;
                    var c = Cadre(s!, x + 2, y + 2, Cw - 4, Ch - 4);
                    c.LineFormat.Color = Colors.Black;
                    c.LineFormat.Width = Unit.FromPoint(0.6);
                    P(c, Maj(st.Nom), 9, false, ParagraphAlignment.Center, avant: 5.5);
                    var spec = Niveaux.Rang(st.Classe) == 30 ? $" ({SpecialitePlan(st, exam)})" : "";
                    P(c, $"{st.Prenom} ({st.Classe}){spec}", 7, false, ParagraphAlignment.Center, avant: 1.5);
                }
            }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /// <summary>Spécialité affichée sur le plan de salle (getResSpecLocal du site).</summary>
    public static string SpecialitePlan(Eleve s, Epreuve e)
    {
        if (Niveaux.Rang(s.Classe) != 30) return "";
        var nom = e.Nom.ToLowerInvariant();
        if (s.ChoixSpecialite?.GetValueOrDefault(e.Nom) is { Length: > 0 } c) return c;
        if (s.ChoixSpecialite?.FirstOrDefault(kv => kv.Key.ToLowerInvariant().Contains(nom)).Value is { Length: > 0 } l) return l;
        if (nom.Contains("spécialité 1") || nom.Contains("spé 1")) return !string.IsNullOrEmpty(s.Specialite1) ? s.Specialite1 : !string.IsNullOrEmpty(s.Specialite) ? s.Specialite : "-";
        if (nom.Contains("spécialité 2") || nom.Contains("spé 2")) return !string.IsNullOrEmpty(s.Specialite2) ? s.Specialite2 : "-";
        return !string.IsNullOrEmpty(e.Specialite) ? e.Specialite : !string.IsNullOrEmpty(s.Specialite) ? s.Specialite : "-";
    }

    /* ------------------------------------------------------------------ pochettes sujets / copies */

    /// <summary>Pochettes sujets / copies (A3 paysage, couverture sur la moitié droite, pli central).</summary>
    public static bool PochettesMatieres(ContexteDocuments d, string chemin)
    {
        var v = d.Vue;
        var doc = Pdf.Nouveau("Pochettes sujets / copies");
        const double W = 420, H = 297;
        var n = 0;
        foreach (var exam in v.Epreuves)
            foreach (var room in SallesOccupees(d, exam))
            {
                var eleves = ElevesSalle(d, room.Nom, exam).Where(s => CategorieCompatible(s, exam)).ToList();
                if (eleves.Count == 0) continue;
                n++;
                var s = PageVide(doc, true, true);
                var pli = Cadre(s, W / 2, 0, 0.3, H);
                pli.LineFormat.Color = Colors.Black;
                pli.LineFormat.Width = Unit.FromPoint(0.6);
                pli.AddParagraph().Format.Font.Size = 1;
                var c = Cadre(s, W / 2, 30, W / 2, 130);
                P(c, "POCHETTE SUJETS / COPIES", 24, true, ParagraphAlignment.Center);
                P(c, d.Etablissement.Nom, 14, true, ParagraphAlignment.Center, avant: 12);
                P(c, $"SALLE {room.Nom}", 40, true, ParagraphAlignment.Center, avant: 18);
                P(c, exam.Nom, 26, true, ParagraphAlignment.Center, avant: 4);
                P(c, $"Effectif attendu : {eleves.Count}", 12, true, ParagraphAlignment.Center, avant: 8);
            }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ lots de copies */

    /// <summary>Lots de copies par matière (corrections.lots de la session) : nombre de copies et statut.</summary>
    public static List<(string Matiere, int Copies)> LotsCopies(Session session)
    {
        var lots = DonneesSession.Sous(session.Donnees, "corrections")?["lots"] as JsonObject;
        if (lots is null) return [];
        return lots.Select(kv => (kv.Key, kv.Value is JsonArray a ? a.Sum(l => (l as JsonObject)?["copies"] is JsonArray c ? c.Count : 0) : 0)).ToList();
    }

    /// <summary>Bordereau des lots de copies (tableau Lot / Copies / Statut).</summary>
    public static bool BordereauLots(ContexteDocuments d, string chemin)
    {
        var doc = Pdf.Nouveau("Lots de copies");
        var s = Pdf.Section(doc, false, false, 50, 15, 14);
        Pdf.Tableau(s, ["Lot ID", "Copies", "Statut"], LotsCopies(d.Session).Select(l => (IReadOnlyList<string>)[l.Matiere, l.Copies.ToString(CultureInfo.InvariantCulture), "Prêt"]),
            new Color(41, 128, 186), [null, null, null], 10, 2);
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }

    /* ------------------------------------------------------------------ PV de salle A3 « couverture » */

    private static string Fin(string debut, double duree)
    {
        var p = (debut ?? "").Split(':');
        var m = (int.TryParse(p[0], out var h) ? h : 0) * 60 + (p.Length > 1 && int.TryParse(p[1], out var mm) ? mm : 0) + (int)duree;
        m = ((m % 1440) + 1440) % 1440;
        return $"{m / 60:00}:{m % 60:00}";
    }

    private static readonly string[] ConsignesSurv =
    [
        "• Vérifier l'identité des candidats (pièce d'identité ou carnet).",
        "• Faire émarger les candidats avant le début de l'épreuve.",
        "• Aucun candidat ne doit sortir avant la fin de la première heure.",
        "• Ramasser les copies et les compter devant les candidats avant leur sortie.",
        "• Signaler tout incident au secrétariat immédiatement.",
    ];

    private static readonly string[] ConsignesCand =
    [
        "• Éteindre les téléphones et les ranger dans les sacs au fond de la salle.",
        "• Ne garder sur la table que le matériel autorisé.",
        "• Ne pas communiquer avec les autres candidats.",
        "• Utiliser uniquement les feuilles de brouillon fournies.",
        "• Remplir soigneusement l'en-tête de la copie.",
    ];

    /// <summary>
    /// PV de salle A3 recto-verso « couverture » (generatePVSallesA3 du site) : au recto, consignes et observations
    /// à gauche, couverture à droite ; au verso, plan de salle à gauche, liste d'émargement et visa à droite.
    /// Les dictées sont exclues ; filtres matière, salle et classe.
    /// </summary>
    public static bool PvSallesA3Couverture(ContexteDocuments d, FiltreSecretariat f, string chemin)
    {
        var v = d.Vue;
        var e0 = d.Etablissement;
        var doc = Pdf.Nouveau("PV de salle A3");
        const double W = 420, H = 297, Hw = W / 2;
        var n = 0;
        foreach (var exam in v.Epreuves)
        {
            if (f.Epreuve is not null && exam.Nom != f.Epreuve) continue;
            if (exam.Nom.ToLowerInvariant().Contains("dictée")) continue;
            foreach (var room in SallesOccupees(d, exam))
            {
                if (f.Salle is not null && room.Nom != f.Salle) continue;
                var eleves = ElevesSalle(d, room.Nom, exam).Where(s =>
                {
                    var r = Niveaux.Rang(s.Classe);
                    if (exam.Categorie == "BAC" && r != 30 || exam.Categorie == "EAF" && r != 20 || exam.Categorie == "DNB" && r != 10) return false;
                    if (r == 30 && !string.IsNullOrEmpty(exam.Specialite))
                    {
                        var sp = SpecialitePv(s, exam, false);
                        if (sp.Length > 0 && Maj(sp) != Maj(exam.Specialite)) return false;
                    }
                    return true;
                });
                if (f.Classe is not null) eleves = eleves.Where(s => s.Classe == f.Classe);
                var liste = eleves.ToList();
                if (liste.Count == 0) continue;
                n++;
                var tri = Melanger(liste, $"{exam.Date}_{exam.Nom}_{room.Nom}");

                // ---- RECTO
                var s = PageVide(doc, true, true);
                Bande(s, Hw, 0, Hw, 15, Ardoise800);
                Bande(s, W - 60, 0, 60, 15, Sarcelle);
                Bande(s, 0, 0, Hw, 15, Ardoise800);
                Bande(s, 0, 0, 40, 15, Sarcelle);
                var pli = Bande(s, Hw, 0, 0.2, H, new Color(200, 200, 200));
                pli.Width = Unit.FromMillimeter(0.2);

                var cv = Cadre(s, Hw, 25, Hw, 80);
                if (e0.Logo is { Length: > 0 }) { var pl = cv.AddParagraph(); pl.Format.Alignment = ParagraphAlignment.Center; Pdf.Image(pl, e0.Logo, 80, 12); }
                var tp = P(cv, "PROCÈS-VERBAL DE SALLE", 28, true, ParagraphAlignment.Center, Ardoise800, e0.Logo is { Length: > 0 } ? 14 : 28);
                tp.Format.Borders.Bottom.Color = Sarcelle;
                tp.Format.Borders.Bottom.Width = Unit.FromMillimeter(1.5);
                tp.Format.LeftIndent = tp.Format.RightIndent = Unit.FromMillimeter(8);
                P(cv, e0.Nom, 16, true, ParagraphAlignment.Center, Ardoise800, 6);
                P(cv, $"{TypeExamen(d)} - SESSION {Annee(d)}", 16, false, ParagraphAlignment.Center, Ardoise800, 2);
                var salle = Cadre(s, Hw + 40, 115, Hw - 80, 45);
                salle.FillFormat.Color = Sarcelle50;
                salle.LineFormat.Color = Ardoise800;
                salle.LineFormat.Width = Unit.FromMillimeter(0.5);
                var libSalle = System.Text.RegularExpressions.Regex.Replace(room.Nom, "SALLE", "", System.Text.RegularExpressions.RegexOptions.IgnoreCase).Trim().ToUpper(FrC);
                P(salle, $"SALLE {libSalle}", 42, true, ParagraphAlignment.Center, Sarcelle, 12);

                var det = Cadre(s, Hw + 25, 170, Hw - 50, 60);
                var ph = P(det, "DÉTAILS DE L'ÉPREUVE", 14, true, couleur: Ardoise800);
                ph.Format.Borders.Bottom.Color = Sarcelle;
                ph.Format.Borders.Bottom.Width = Unit.FromMillimeter(1);
                ph.Format.SpaceAfter = Unit.FromMillimeter(3);
                foreach (var (l, val) in new[]
                {
                    ("ÉPREUVE :", Maj(exam.Nom)),
                    ("DATE :", Maj(DocumentsOfficiels.DateLongue(exam.Date))),
                    ("HORAIRE :", $"{exam.Heure} - {Fin(exam.Heure, exam.DureeStd)} / {exam.HeureTT} - {Fin(exam.HeureTT, exam.DureeTT)} (TT)"),
                    ("EFFECTIF :", $"{tri.Count} élèves"),
                })
                {
                    var p = det.AddParagraph();
                    p.Format.Font.Size = 12;
                    p.Format.Font.Color = Ardoise800;
                    p.Format.SpaceBefore = Unit.FromMillimeter(4);
                    p.Format.TabStops.AddTabStop(Unit.FromMillimeter(35));
                    p.AddText(l);
                    p.AddTab();
                    p.AddFormattedText(val, TextFormat.Bold);
                }

                var gc = Cadre(s, 25, 22, Hw - 50, H - 30);
                P(gc, "CONSIGNES DE SURVEILLANCE", 18, true, ParagraphAlignment.Center, Sarcelle);
                foreach (var l in ConsignesSurv) P(gc, l, 10, couleur: Ardoise800, avant: 3);
                P(gc, "CONSIGNES CANDIDATS", 18, true, ParagraphAlignment.Center, Sarcelle, 12);
                foreach (var l in ConsignesCand) P(gc, l, 10, couleur: Ardoise800, avant: 3);
                P(gc, "NOTES / INCIDENTS / OBSERVATIONS", 18, true, ParagraphAlignment.Center, Sarcelle, 12);
                P(gc, "", 4, avant: 2);
                for (var i = 0; i < 10; i++)
                {
                    var lp = gc.AddParagraph();
                    lp.Format.Font.Size = 1;
                    lp.Format.SpaceBefore = Unit.FromMillimeter(9.6);
                    lp.Format.Borders.Bottom.Color = Sarcelle;
                    lp.Format.Borders.Bottom.Width = Unit.FromMillimeter(0.3);
                }

                // ---- VERSO
                var sv = PageVide(doc, true, true);
                Bande(sv, 0, 0, W, 15, Ardoise800);
                Bande(sv, Hw - 20, 0, 40, 15, Sarcelle);
                Bande(sv, Hw, 15, 0.2, H - 15, new Color(200, 200, 200)).Width = Unit.FromMillimeter(0.2);
                var tg = Cadre(sv, 0, 27, Hw, 12);
                P(tg, "PLAN DE SALLE", 20, true, ParagraphAlignment.Center, Sarcelle);
                const int Cols = 3;
                var cw = (Hw - 40) / Cols;
                const double Y0 = 45;
                var dispo = H - Y0 - 15;
                var rangs = (int)Math.Ceiling(tri.Count / (double)Cols);
                var ch = rangs > 0 ? Math.Min(26, dispo / rangs) : 26;
                for (var i = 0; i < tri.Count; i++)
                {
                    var st = tri[i];
                    var c = Cadre(sv, 20 + i % Cols * cw + 2, Y0 + i / Cols * ch + 2, cw - 4, ch - 4);
                    c.LineFormat.Color = Sarcelle;
                    c.LineFormat.Width = Unit.FromMillimeter(0.5);
                    c.FillFormat.Color = Colors.White;
                    var tn = ch < 15 ? 7 : ch < 20 ? 8 : 10;
                    var haut = Math.Max(0.3, ch * 0.45 - 2 - tn * 0.3528);
                    P(c, Maj(st.Nom), tn, true, ParagraphAlignment.Center, Ardoise800, haut);
                    if (ch > 10) P(c, st.Prenom, tn - 1, false, ParagraphAlignment.Center, Ardoise800, 0.5);
                    var sp = SpecialitePv(st, exam, false);
                    if (sp.Length > 0 && sp != "-" && ch > 15) P(c, Maj(sp), 7, false, ParagraphAlignment.Center, Sarcelle, 0.5, true);
                }

                var td = Cadre(sv, Hw + 10, 27, Hw - 20, H - 27 - 5);
                P(td, "LISTE D'ÉMARGEMENT", 20, true, ParagraphAlignment.Center, Sarcelle);
                P(td, "", 2, avant: 2);
                var corps = tri.Select((x, i) =>
                {
                    var sp = SpecialitePv(x, exam, false);
                    var cl = x.Classe.Replace("Terminale", "Term").Replace("1ere", "1ère").Replace("2nde", "2nd");
                    var lib = Niveaux.Rang(x.Classe) == 30 ? (sp.Length > 0 && sp != "-" ? $"{cl} ({sp})" : cl) : x.Classe;
                    return (IReadOnlyList<string>)[(i + 1).ToString(CultureInfo.InvariantCulture), $"{Maj(x.Nom)} {x.Prenom}", lib, x.EstTT ? "OUI" : "NON", ""];
                }).ToList();
                var taille = tri.Count > 55 ? 5 : tri.Count > 40 ? 6.5 : 8.5;
                var marge = tri.Count > 55 ? 0.8 : 1.8;
                // Hauteur de ligne du site, réduite si besoin pour que la liste tienne sur la feuille (le site débordait sur une page de plus)
                var hl = Math.Max(4, Math.Min(tri.Count > 55 ? 5 : tri.Count > 45 ? 7 : 10, (H - 27 - 70) / Math.Max(1, tri.Count)));
                var tl = Grille(td, ["#", "NOM ET PRÉNOM", "SPÉ / CLASSE", "TT", "SIGNATURE"], corps, [8, 50, 35, 10, null], Hw - 20, taille, Math.Min(marge, hl / 3),
                    Sarcelle, Colors.White, 8);
                tl.Format.Font.Color = Ardoise800;
                tl.Rows[0].Format.Font.Color = Colors.White;
                tl.Borders.Width = Unit.FromPoint(0.3);
                for (var i = 1; i < tl.Rows.Count; i++)
                {
                    tl.Rows[i].Height = Unit.FromMillimeter(hl);
                    tl.Rows[i].VerticalAlignment = VerticalAlignment.Center;
                    tl.Rows[i].Cells[0].Format.Alignment = tl.Rows[i].Cells[2].Format.Alignment = tl.Rows[i].Cells[3].Format.Alignment = ParagraphAlignment.Center;
                }

                var bas = Cadre(sv, Hw + 15, H - 52, Hw - 25, 45);
                var bt = bas.AddTable();
                bt.AddColumn(Unit.FromMillimeter(Hw - 25 - 75)); bt.AddColumn(Unit.FromMillimeter(75));
                var br = bt.AddRow();
                var pf = br.Cells[0].AddParagraph($"Fait à {Ville(e0)}, le {DateImpr(e0)}");
                pf.Format.Font.Size = 11; pf.Format.Font.Color = Ardoise800;
                var pvs = br.Cells[0].AddParagraph();
                pvs.Format.SpaceBefore = Unit.FromMillimeter(6);
                pvs.Format.Font.Size = 11; pvs.Format.Font.Color = Ardoise800;
                pvs.AddFormattedText("VISA SURVEILLANTS :", TextFormat.Bold);
                pvs.AddText("  ");
                pvs.AddFormattedText(new string('_', 34), new Font { Color = Sarcelle });
                if (!e0.VisaMasque)
                {
                    var pc = br.Cells[1].AddParagraph();
                    pc.Format.Alignment = ParagraphAlignment.Center;
                    pc.Format.Font.Size = 12;
                    pc.AddFormattedText(e0.CiviliteChef, new Font { Bold = true, Color = Sarcelle });
                    if (e0.Signature is { Length: > 0 }) { pc.AddLineBreak(); Pdf.Image(pc, e0.Signature, 50, 20); Pdf.MarquerSigne(doc); }
                    pc.AddLineBreak();
                    pc.AddFormattedText(e0.NomChef, new Font { Bold = true, Color = Ardoise800 });
                }
            }
        }
        if (n == 0) return false;
        Pdf.Enregistrer(doc, chemin, d.Entete);
        return true;
    }
}
