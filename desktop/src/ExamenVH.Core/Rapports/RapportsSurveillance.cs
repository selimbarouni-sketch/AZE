using System.Globalization;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Import;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;

namespace ExamenVH.Core.Rapports;

/// <summary>Ligne du récapitulatif : heures d'enseignement, cible d'heures en salle, écart à la cible, et remarque
/// (pour un enseignant sans surveillance : la raison).</summary>
public sealed record LigneRecapHeures(RapportEnseignant R, string Discipline, bool Mobilisable, double? HeuresEnseignement, double Cible, double Ecart, string Remarque);

/// <summary>Récapitulatif des heures (moteur de surveillance). L'équilibre porte sur les heures en salle seulement :
/// les volants sont affichés à part et ne comptent ni dans la moyenne, ni dans l'écart-type. Avec l'option « au prorata
/// des heures d'enseignement », la cible de chacun est proportionnelle à ses heures de cours.</summary>
public sealed record RecapHeures(List<LigneRecapHeures> Lignes, double Moyenne, double EcartType, int Mobilisables, bool Prorata, string Periode)
{
    public int MinMinutes => Lignes.Where(l => l.Mobilisable).Select(l => l.R.Minutes).DefaultIfEmpty(0).Min();
    public int MaxMinutes => Lignes.Where(l => l.Mobilisable).Select(l => l.R.Minutes).DefaultIfEmpty(0).Max();
}

/// <summary>
/// Exports des surveillances, repris des écrans du site : Excel (affectations, service, postes vacants), tableau de service,
/// émargement des surveillants, récapitulatif des heures, planning matriciel par épreuve (A4/A3) avec bilan des charges,
/// synthèse horaire, planning vertical par salle, planning global A3 par jour.
/// </summary>
public static class RapportsSurveillance
{
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
    private static readonly CultureInfo FrC = CultureInfo.GetCultureInfo("fr-FR");
    private static int Cmp(string a, string b) => Fr.Compare(a, b, CompareOptions.None);
    private static string H(double m) => Pdf.Heures(m);
    private static string Fm(int m) => Inscriptions.FmtMin(m);
    private static DateTime? Jour(string iso) => DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
    /// <summary>« lundi 14 juin » (toLocaleDateString weekday long, day numeric, month long).</summary>
    public static string DateLongue(string iso, bool annee = false) => Jour(iso) is { } d ? d.ToString(annee ? "dddd d MMMM yyyy" : "dddd d MMMM", FrC) : iso;
    public static string DateCourte(string iso) => Jour(iso) is { } d ? d.ToString("dd/MM/yyyy", FrC) : iso;

    /// <summary>Période des épreuves de la session (« du samedi 12 au mardi 15 décembre 2026 ») : le récapitulatif
    /// se rapporte aux jours d'examen, pas au jour où il est imprimé.</summary>
    public static string Periode(VueSurveillance v)
    {
        var jours = v.Epreuves.Select(e => Jour(e.Date)).OfType<DateTime>().Distinct().Order().ToList();
        if (jours.Count == 0) return "";
        if (jours.Count == 1) return $"Épreuves du {jours[0].ToString("dddd d MMMM yyyy", FrC)}";
        var (a, b) = (jours[0], jours[^1]);
        var debut = a.Year != b.Year ? a.ToString("dddd d MMMM yyyy", FrC) : a.Month != b.Month ? a.ToString("dddd d MMMM", FrC) : a.ToString("dddd d", FrC);
        return $"Épreuves du {debut} au {b.ToString("dddd d MMMM yyyy", FrC)} ({jours.Count} jours)";
    }

    public static RecapHeures Recap(ContexteSurveillance c, RapportSurveillance r)
    {
        var parNom = c.Enseignants.GroupBy(Surveillance.NomEnseignant).ToDictionary(g => g.Key, g => g.First());
        var mobilisables = r.ParEnseignant.Where(x => parNom.TryGetValue(x.Nom, out var t) && t.ExcluAutoPlanning != true).ToList();
        var total = mobilisables.Sum(x => (double)x.Minutes);
        var moy = mobilisables.Count > 0 ? total / mobilisables.Count : 0;
        var f = Surveillance.Facteurs(c);
        var prorata = f.Moyenne > 0;
        // Cible : part des heures en salle proportionnelle à 1 / facteur (= heures d'enseignement / moyenne)
        var parts = mobilisables.ToDictionary(x => x.Nom, x => 1 / f.De(Surveillance.Norm(x.Nom)));
        var somme = parts.Values.Sum();
        double Cible(RapportEnseignant x) => !prorata ? moy : somme > 0 && parts.TryGetValue(x.Nom, out var p) ? total * p / somme : 0;
        var et = mobilisables.Count > 0 ? Math.Sqrt(mobilisables.Sum(x => Math.Pow(x.Minutes - Cible(x), 2)) / mobilisables.Count) : 0;
        var besoins = Surveillance.Besoins(c);
        var lignes = r.ParEnseignant.Select(x =>
        {
            parNom.TryGetValue(x.Nom, out var t);
            var mob = t is not null && t.ExcluAutoPlanning != true;
            var cible = mob ? Cible(x) : 0;
            var remarque = t is null ? "Absent de la liste des enseignants"
                : !mob ? "Exclu de la planification automatique"
                : x.Nombre == 0 ? Surveillance.MotifSansSurveillance(c, t, besoins) : "";
            return new LigneRecapHeures(x, t?.Matiere ?? "", mob, t is null ? null : Surveillance.HeuresEnseignement(t), cible, mob ? x.Minutes - cible : 0, remarque);
        }).OrderBy(x => x, Comparer<LigneRecapHeures>.Create((a, b) =>
        {
            if (a.Mobilisable != b.Mobilisable) return a.Mobilisable ? -1 : 1;
            var d = b.R.Minutes - a.R.Minutes;
            return d != 0 ? d : Cmp(a.R.Nom, b.R.Nom);
        })).ToList();
        return new RecapHeures(lignes, moy, et, mobilisables.Count, prorata, Periode(c.Session));
    }

    public static string Ecart(double ecart) => $"{(ecart >= 0 ? "+" : "−")}{H(Math.Abs(ecart))}";

    private static string Nb(double h) => h.ToString("0.#", FrC);

    public static void RecapPdf(string chemin, EntetePdf e, ContexteSurveillance c, RapportSurveillance r)
    {
        var rc = Recap(c, r);
        List<string> cols = ["Enseignant", "Discipline", "Surveillances", "Heures en salle"];
        if (rc.Prorata) cols.AddRange(["H. d'enseignement", "Cible"]);
        cols.AddRange([rc.Prorata ? "Écart à la cible" : "Écart à la moyenne", "Volants (hors équilibre)", "Remarque"]);
        var sous = string.Join("\n", new[]
        {
            rc.Periode,
            $"Équilibre sur les heures en salle (volants non comptés){(rc.Prorata ? ", au prorata des heures d'enseignement" : "")} – {rc.Mobilisables} enseignant(s) mobilisable(s)",
            $"Moyenne {H(rc.Moyenne)} – écart-type {(rc.Prorata ? "à la cible " : "")}{H(rc.EcartType)} – min {H(rc.MinMinutes)} / max {H(rc.MaxMinutes)}",
        }.Where(x => x.Length > 0));
        Pdf.TableauSimple(chemin, e, "Récapitulatif des heures de surveillance", cols,
            [new SectionPdf("", rc.Lignes.Select(x =>
            {
                List<string> l = [x.R.Nom, x.Discipline, x.R.Nombre.ToString(CultureInfo.InvariantCulture), H(x.R.Minutes)];
                if (rc.Prorata) l.AddRange([x.HeuresEnseignement is { } h ? $"{Nb(h)} h" : "–", x.Mobilisable ? H(x.Cible) : "–"]);
                l.AddRange([x.Mobilisable ? Ecart(x.Ecart) : "–", x.R.Volants > 0 ? $"{x.R.Volants} ({H(x.R.MinutesVolant)})" : "–", x.Remarque]);
                return (IReadOnlyList<string>)l;
            }).ToList())],
            sousTitre: sous, paysage: true);
    }

    /// <summary>Affectations triées (rowsFor) : date, début, salle.</summary>
    public static List<(string Cle, string Nom, Poste W)> Affectations(ContexteSurveillance c, IReadOnlyDictionary<string, string> planning, List<Poste> besoins)
    {
        var parCle = besoins.ToDictionary(n => n.Cle);
        return planning.Where(kv => !string.IsNullOrEmpty(kv.Value))
            .Select(kv => (kv.Key, kv.Value, W: Surveillance.FenetreCle(kv.Key, c.Session, parCle)))
            .Where(x => x.W is not null).Select(x => (x.Key, x.Value, x.W!))
            .OrderBy(x => x, Comparer<(string, string, Poste W)>.Create((a, b) =>
            {
                var d = string.CompareOrdinal(a.W.Date, b.W.Date) == 0 ? 0 : Cmp(a.W.Date, b.W.Date);
                if (d != 0) return d;
                if (a.W.Debut != b.W.Debut) return a.W.Debut - b.W.Debut;
                return Cmp(a.W.Salle ?? "null", b.W.Salle ?? "null");
            })).ToList();
    }

    public static void Excel(string chemin, ContexteSurveillance c, RapportSurveillance courant, List<Poste> besoins)
    {
        var plan = c.Session.Planning;
        var aff = Affectations(c, plan, besoins);
        Tableaux.EcrireExcel(chemin,
            new Tableaux.Feuille("Affectations", new[] { new object?[] { "Date", "Début", "Fin", "Épreuve", "Salle", "Type", "Poste", "Enseignant", "Verrouillé" } }
                .Concat(aff.Select(x => new object?[] { x.W.Date, Fm(x.W.Debut), Fm(x.W.Fin), x.W.Epreuve, x.W.Salle ?? "Volant",
                    x.W.Type == TypeCreneau.Tt ? "Tiers-temps" : "Standard", x.W.Numero + 1, x.Nom, c.Session.Verrous.GetValueOrDefault(x.Cle) ? "oui" : "" }))),
            new Tableaux.Feuille("Service enseignants", new[] { new object?[] { "Enseignant", "Surveillances", "Heures", "Volants", "Heures volant" } }
                .Concat(courant.ParEnseignant.Select(t => new object?[] { t.Nom, t.Nombre, Math.Round(t.Minutes / 6.0, MidpointRounding.AwayFromZero) / 10, t.Volants,
                    Math.Round(t.MinutesVolant / 6.0, MidpointRounding.AwayFromZero) / 10 }))),
            new Tableaux.Feuille("Postes vacants", new[] { new object?[] { "Date", "Début", "Fin", "Épreuve", "Salle", "Poste" } }
                .Concat(besoins.Where(n => string.IsNullOrEmpty(plan.GetValueOrDefault(n.Cle))).Select(n => new object?[] { n.Date, Fm(n.Debut), Fm(n.Fin), n.Epreuve, n.Salle ?? "Volant", n.Numero + 1 }))));
    }

    public static void TableauService(string chemin, EntetePdf e, ContexteSurveillance c)
    {
        var groupes = c.Enseignants.Select(t => (t, d: Surveillance.SurveillancesDe(c, Surveillance.NomEnseignant(t)))).Where(x => x.d.Count > 0)
            .OrderBy(x => Surveillance.NomEnseignant(x.t), Comparer<string>.Create(Cmp))
            .Select(x =>
            {
                var n = Surveillance.NomEnseignant(x.t);
                var salle = x.d.Where(p => !p.Volant).ToList();
                return new SectionPdf($"{x.t.Civ} {n} – {salle.Count} surveillance(s), {H(salle.Sum(p => p.Fin - p.Debut))}",
                    x.d.Select(p => (IReadOnlyList<string>)[n, Texte.FrDate(p.Date), $"{Fm(p.Debut)} – {Fm(p.Fin)}", p.Epreuve, p.Salle ?? "Volant"]).ToList());
            }).ToList();
        Pdf.TableauSimple(chemin, e, "Tableau de service des surveillances", ["Enseignant", "Date", "Horaire", "Épreuve", "Salle"], groupes);
    }

    public static void Emargement(string chemin, EntetePdf e, ContexteSurveillance c, List<Poste> besoins)
    {
        var groupes = Affectations(c, c.Session.Planning, besoins).GroupBy(x => x.W.Date)
            .Select(g => new SectionPdf(Texte.FrDate(g.Key), g.Select(x => (IReadOnlyList<string>)[$"{Fm(x.W.Debut)} – {Fm(x.W.Fin)}", x.W.Epreuve, x.W.Salle ?? "Volant", x.Nom, "", ""]).ToList()))
            .ToList();
        Pdf.TableauSimple(chemin, e, "Émargement des surveillants", ["Horaire", "Épreuve", "Salle", "Surveillant", "Signature arrivée", "Signature départ"], groupes, paysage: true);
    }

    private static int RangCategorie(string? cat)
    {
        var c = (cat ?? "").ToUpperInvariant();
        if (c.Contains("DNB")) return 1;
        if (c.Contains("EAF")) return 2;
        if (c.Contains("BAC")) return 3;
        return 4;
    }

    private static void PiedSimple(Section s, string texte, bool page = false)
    {
        var p = s.Footers.Primary.AddParagraph();
        p.Format.Font.Size = 8;
        p.Format.Font.Color = new Color(150, 150, 150);
        p.AddText(texte);
        if (page) { p.AddText(" - Page "); p.AddPageField(); }
    }

    /// <summary>
    /// Planning matriciel des surveillances (PlanningRooms, « PDF Jour Visible », « Exporter TOUT », « Planning Matriciel A3 ») :
    /// une page par épreuve (salles × colonnes horaires, volants), puis le bilan des charges et disponibilités.
    /// </summary>
    public static bool PlanningMatriciel(string chemin, EntetePdf e, ContexteSurveillance c, IReadOnlyList<int> epreuvesVisibles, bool a3, bool tousLesJours)
    {
        var exams = c.Session.Epreuves;
        var idx = (tousLesJours ? Enumerable.Range(0, exams.Count) : epreuvesVisibles)
            .OrderBy(i => i, Comparer<int>.Create((a, b) =>
            {
                var ea = exams[a]; var eb = exams[b];
                var ra = RangCategorie(ea.Categorie); var rb = RangCategorie(eb.Categorie);
                if (ra != rb) return ra - rb;
                if (ea.Date != eb.Date) return Cmp(ea.Date, eb.Date);
                return Inscriptions.Minutes(ea.Heure) - Inscriptions.Minutes(eb.Heure);
            })).ToList();
        if (idx.Count == 0) return false;
        var premier = GrilleSurveillance.Dates(c).FirstOrDefault() ?? "";
        var doc = Pdf.Nouveau("Planning matriciel des surveillances");
        var salles = GrilleSurveillance.SallesActives(c.Salles, c.Session);
        var nbVol = GrilleSurveillance.Volants(c);
        var plan = c.Session.Planning;
        foreach (var ei in idx)
        {
            var exam = exams[ei];
            var s = Pdf.Section(doc, true, a3, 10, 14, 10);
            PiedSimple(s, "Document généré par EXAMENVH - Planning Matriciel", true);
            Pdf.Logo(s, e, a3 ? 100 : 60, ParagraphAlignment.Left);
            Pdf.Titre(s, "PLANNING MATRICIEL DES SURVEILLANCES", a3 ? 22 : 16);
            Pdf.Titre(s, $"{e.TypeExamen} - {e.Etablissement} - {(tousLesJours ? "Session Complète" : $"Journée du {DateCourte(premier)}")}", a3 ? 14 : 10, false, apresMm: 4);
            var fin = Inscriptions.Minutes(exam.Heure) + (int)exam.DureeStd;
            var bande = s.AddParagraph($"Épreuve: {exam.Nom} | Date: {DateCourte(exam.Date)} | Horaire: {exam.Heure} - {fin / 60 % 24:00}:{fin % 60:00}");
            bande.Format.Shading.Color = new Color(240, 242, 245);
            bande.Format.Font.Bold = true;
            bande.Format.Font.Size = a3 ? 14 : 11;
            bande.Format.Font.Color = new Color(30, 41, 59);
            bande.Format.SpaceAfter = Unit.FromMillimeter(2);
            var cols = GrilleSurveillance.Colonnes(exam);
            var std = Inscriptions.Creneaux(exam, TypeCreneau.Std);
            var tt = Inscriptions.Creneaux(exam, TypeCreneau.Tt);
            var lignes = new List<IReadOnlyList<string>>();
            foreach (var r in salles.Where(r => GrilleSurveillance.ActivePour(exam, r, c.Session)))
            {
                var type = r.IsTT ? TypeCreneau.Tt : TypeCreneau.Std;
                var l = new List<string> { r.Nom + (r.IsTT ? " (TT)" : "") };
                foreach (var col in cols)
                {
                    var actif = GrilleSurveillance.Couvrant(r.IsTT ? tt : std, col);
                    if (actif is null) { l.Add("-"); continue; }
                    var noms = GrilleSurveillance.Affectes(c, r, ei, type, actif.OriginalIdx ?? 0).Select(n => n.ToUpperInvariant()).ToList();
                    l.Add(noms.Count > 0 ? string.Join("\n", noms) : " ");
                }
                lignes.Add(l);
            }
            for (var v = 0; v < nbVol; v++)
            {
                var l = new List<string> { $"VOLANT {v + 1}" };
                foreach (var col in cols)
                {
                    var slot = GrilleSurveillance.Couvrant(std, col);
                    l.Add(slot is null ? "-" : plan.GetValueOrDefault(CleSurveillance.Volant_(ei, slot.OriginalIdx ?? 0, v)) is { Length: > 0 } n ? n.ToUpperInvariant() : " ");
                }
                lignes.Add(l);
            }
            var largeurs = new double?[cols.Count + 1];
            largeurs[0] = a3 ? 45 : 25;
            var t = Pdf.Tableau(s, ["Salle / Poste", .. cols.Select(x => $"{x.Debut}\n{x.Fin}")], lignes, Pdf.Nuit, largeurs, a3 ? 10 : 7, a3 ? 3 : 1.5,
                (row, _, l) =>
                {
                    Pdf.Cellule(row.Cells[0], Pdf.FondColonne, gras: true);
                    row.Cells[0].Format.Alignment = ParagraphAlignment.Left;
                    for (var i = 1; i < l.Count; i++)
                    {
                        var vide = l[i].Trim() is "" or "-";
                        Pdf.Cellule(row.Cells[i], vide ? Pdf.FondGris : Pdf.FondVert, vide ? Pdf.TexteGris : null, vide ? null : true);
                    }
                }, ParagraphAlignment.Center);
            t.Rows[0].Format.Alignment = ParagraphAlignment.Center;
        }
        Bilan(doc, e, c, a3);
        Pdf.Enregistrer(doc, chemin, e);
        return true;
    }

    /// <summary>Page « Bilan des charges et disponibilités » : personnel mobilisé puis personnel disponible.</summary>
    private static void Bilan(Document doc, EntetePdf e, ContexteSurveillance c, bool a3)
    {
        var s = Pdf.Section(doc, true, a3, 15, 14, 15);
        PiedSimple(s, "Document généré par EXAMENVH - Planning Matriciel - Bilan des charges");
        var charges = GrilleSurveillance.ChargesBilan(c);
        Pdf.Titre(s, "BILAN DES CHARGES ET DISPONIBILITÉS", 22, apresMm: 4);
        Pdf.Titre(s, "Personnel Mobilisé (Surveillances Effectives)", 14, align: ParagraphAlignment.Left);
        var mobilises = charges.Where(x => x.Value > 0).OrderByDescending(x => x.Value)
            .Select(x => (IReadOnlyList<string>)[x.Key.ToUpperInvariant(), Prof2(c, x.Key)?.Matiere ?? "", $"{x.Value / 60}h{x.Value % 60:00}", GrilleSurveillance.Disponibilites(Prof2(c, x.Key))]).ToList();
        Pdf.Tableau(s, ["Nom Prénom", "Discipline", "Charge Planifiée", "Plages de Disp."], mobilises, Pdf.Indigo, [a3 ? 60 : 40, null, null, null], 10, 3,
            (row, _, _) => { row.Cells[0].Format.Font.Bold = true; row.Cells[2].Format.Alignment = ParagraphAlignment.Center; row.Cells[2].Format.Font.Bold = true; row.Cells[3].Format.Font.Size = 9; });
        s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(6);
        Pdf.Titre(s, "Personnel Disponible (Non Mobilisé)", 14, align: ParagraphAlignment.Left);
        var dispo = charges.Where(x => x.Value == 0).OrderBy(x => x.Key, Comparer<string>.Create(Cmp))
            .Select(x => (IReadOnlyList<string>)[x.Key.ToUpperInvariant(), Prof2(c, x.Key)?.Matiere ?? "", GrilleSurveillance.Disponibilites(Prof2(c, x.Key))]).ToList();
        Pdf.Tableau(s, ["Nom Prénom", "Discipline", "Plages de Disponibilité Déclarées"], dispo, Pdf.Emeraude, [a3 ? 60 : 40, null, null], 10, 3,
            (row, _, _) => { row.Cells[0].Format.Font.Bold = true; row.Cells[2].Format.Font.Size = 9; });
    }

    private static Enseignant? Prof2(ContexteSurveillance c, string nom) => c.Enseignants.FirstOrDefault(t => GrilleSurveillance.Nom(t) == nom);

    /// <summary>Synthèse horaire des surveillances (« Récap Heures Profs ») : temps total par enseignant, signature.</summary>
    public static void SyntheseHeures(string chemin, EntetePdf e, ContexteSurveillance c)
    {
        var doc = Pdf.Nouveau("Synthèse horaire des surveillances");
        var s = Pdf.Section(doc, false, false, 10, 30, 14);
        Pdf.Logo(s, e, 100);
        Pdf.Titre(s, "SYNTHÈSE HORAIRE DES SURVEILLANCES", 20);
        Pdf.Titre(s, $"{e.TypeExamen} - Session {e.Annee}", 12, false, apresMm: Periode(c.Session).Length > 0 ? 1 : 6);
        if (Periode(c.Session) is { Length: > 0 } periode) Pdf.Titre(s, periode, 10, false, apresMm: 6);
        var stats = c.Enseignants.Select(t => (Nom: GrilleSurveillance.Nom(t), Total: GrilleSurveillance.Taches(c, t).Total)).OrderByDescending(x => x.Total).ToList();
        Pdf.Tableau(s, ["NOM ET PRÉNOM", "TEMPS TOTAL", "ÉTAT"],
            stats.Select(x => (IReadOnlyList<string>)[x.Nom.ToUpperInvariant(), H(x.Total), x.Total > 0 ? "Assigné" : "Non assigné"]).ToList(), Pdf.Nuit, null, 10, 4,
            (row, _, _) => { row.Cells[1].Format.Alignment = ParagraphAlignment.Center; row.Cells[1].Format.Font.Bold = true; row.Cells[2].Format.Alignment = ParagraphAlignment.Center; });
        Pdf.Signature(s, e);
        Pdf.Enregistrer(doc, chemin, e);
    }

    /// <summary>Planning de surveillance par salle, une page par salle occupée (« Planning / Salle (Vertical) »).</summary>
    public static void PlanningVertical(string chemin, EntetePdf e, ContexteSurveillance c)
    {
        var doc = Pdf.Nouveau("Planning de surveillance par salle");
        var exams = c.Session.Epreuves;
        var salles = GrilleSurveillance.SallesActives(c.Salles, c.Session).OrderBy(r => c.Salles.IndexOf(r)).ToList();
        if (salles.Count == 0) Pdf.Section(doc, false).AddParagraph("Aucune salle occupée.");
        foreach (var r in salles)
        {
            var s = Pdf.Section(doc, false, false, 10, 30, 14);
            PiedSimple(s, $"{e.TypeExamen} {e.Annee} - Planning Salle", true);
            Pdf.Logo(s, e, 100);
            s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(4);
            Pdf.Titre(s, "Planning de Surveillance", 22);
            Pdf.Titre(s, $"Salle : {r.Nom}", 18);
            Pdf.Titre(s, r.IsTT ? "TEMPS MAJORÉ (TIERS-TEMPS)" : "DUREE STANDARD", 12, apresMm: 8);
            var type = r.IsTT ? TypeCreneau.Tt : TypeCreneau.Std;
            var lignes = new List<IReadOnlyList<string>>();
            for (var ei = 0; ei < exams.Count; ei++)
            {
                var exam = exams[ei];
                if (!GrilleSurveillance.ActivePour(exam, r, c.Session)) continue;
                foreach (var slot in Inscriptions.Creneaux(exam, type))
                {
                    var noms = GrilleSurveillance.Affectes(c, r, ei, type, slot.OriginalIdx ?? 0).Select(n => n.ToUpperInvariant()).ToList();
                    if (noms.Count > 0) lignes.Add([DateLongue(exam.Date), $"{slot.Start} - {slot.End}", exam.Nom, string.Join("\n", noms)]);
                }
            }
            Pdf.Tableau(s, ["Date", "Horaire", "Épreuve", "Surveillant(s)"], lignes, Pdf.Nuit, [40, 30, null, null], 10, 5,
                (row, _, _) => { row.Cells[1].Format.Alignment = ParagraphAlignment.Center; row.Cells[1].Format.Font.Bold = true; row.Cells[3].Format.Font.Bold = true; });
            Pdf.Signature(s, e);
        }
        Pdf.Enregistrer(doc, chemin, e);
    }

    /// <summary>Planning global des surveillances, A3 paysage, une page par jour (« IMPRIMER MATRICIEL A3 » de la vue par enseignant).</summary>
    public static bool MatriceA3(string chemin, EntetePdf e, ContexteSurveillance c, bool tousLesJours)
    {
        var creneaux = GrilleSurveillance.CreneauxMatrice(c, tousLesJours);
        if (creneaux.Count == 0) return false;
        var charges = GrilleSurveillance.ChargesSynthese(c);
        var plan = c.Session.Planning;
        var exams = c.Session.Epreuves;
        var doc = Pdf.Nouveau("Planning global des surveillances");
        var salles = c.Salles.Where(r => r.IsSpecial != true).OrderBy(r => r.Nom, Comparer<string>.Create(Cmp)).ToList();
        var page = 0;
        foreach (var date in creneaux.Select(x => x.Date).Distinct().Order(StringComparer.Ordinal))
        {
            page++;
            var jour = creneaux.Where(x => x.Date == date).OrderBy(x => Inscriptions.Minutes(x.Debut)).ToList();
            var s = Pdf.Section(doc, true, true, 8, 45, 20);
            var pied = s.Footers.Primary;
            var sig = pied.AddParagraph();
            sig.Format.Alignment = ParagraphAlignment.Right;
            Pdf.Image(sig, e.Signature, 50, 20);
            if (e.Signature is { Length: > 0 }) Pdf.MarquerSigne(doc);
            if (e.Signature is { Length: > 0 }) sig.AddLineBreak();
            sig.AddFormattedText(e.NomChef, new Font { Bold = true, Size = 11 });
            var pp = pied.AddParagraph($"Document généré par EXAMENVH - Imprimé le {DateTime.Now.ToString("dd/MM/yyyy", FrC)} - Page {page}");
            pp.Format.Font.Size = 7;
            pp.Format.Font.Color = new Color(150, 150, 150);
            Pdf.Logo(s, e, 100);
            Pdf.Titre(s, "PLANNING GLOBAL DES SURVEILLANCES", 24);
            Pdf.Titre(s, DateLongue(date, true).ToUpperInvariant(), 16);
            Pdf.Titre(s, $"{e.TypeExamen} - Session {e.Annee}", 12, apresMm: 5);
            var lignes = new List<IReadOnlyList<string>>();
            foreach (var r in salles)
            {
                var l = new List<string> { r.Nom };
                foreach (var sl in jour)
                {
                    var tt = sl.Type == TypeCreneau.Tt;
                    var convient = tt ? (r.IsTT || r.IsAmen) : (!r.IsTT && !r.IsAmen);
                    if (!convient) { l.Add("-"); continue; }
                    var ex = exams[sl.ExamIdx];
                    var lib = ex.Nom.Contains("DNB") ? "3ème" : ex.Nom.Contains("BAC") ? "Term" : ex.Nom.Contains("EAF") ? "1ère" : ex.Nom;
                    var noms = GrilleSurveillance.Affectes(c, r, sl.ExamIdx, sl.Type, sl.SlotIdx).Select(n => n.ToUpperInvariant()).ToList();
                    l.Add(noms.Count > 0 ? $"{lib}\n---\n{string.Join("\n", noms)}" : $"{lib}\n---\n ");
                }
                lignes.Add(l);
            }
            lignes.Add(["VOLANTS (COULOIRS)", .. jour.Select(sl => GrilleSurveillance.VolantsDe(c, sl.ExamIdx, sl.Type, sl.SlotIdx, 4).Select(n => n.ToUpperInvariant()) is var v && v.Any() ? string.Join("\n", v) : " ")]);
            var larg = new double?[jour.Count + 1];
            larg[0] = 45;
            var t = Pdf.Tableau(s, ["Salles / Examens", .. jour.Select(sl => $"{sl.Libelle.Split('(')[0].Trim()}{(sl.Type == TypeCreneau.Tt ? " (Tiers Temps)" : "")}\n{sl.Debut} - {sl.Fin}")],
                lignes, Pdf.Nuit, larg, 8, 2, (row, _, l) =>
                {
                    Pdf.Cellule(row.Cells[0], Pdf.GrisClair, gras: true);
                    row.Cells[0].Format.Alignment = ParagraphAlignment.Left;
                    for (var i = 1; i < l.Count; i++)
                    {
                        var x = l[i].Trim();
                        if (x is "" or "-" || x.EndsWith("---", StringComparison.Ordinal)) Pdf.Cellule(row.Cells[i], Pdf.GrisClair, Pdf.TexteGris);
                    }
                }, ParagraphAlignment.Center);
            // Enseignants disponibles par créneau, par ordre de charge totale (25 au plus par créneau)
            s.AddParagraph().Format.SpaceAfter = Unit.FromMillimeter(4);
            Pdf.Titre(s, "PROFS DISPONIBLES (PAR ORDRE DE CHARGE TOTALE)", 12, align: ParagraphAlignment.Left);
            var td = s.AddTable();
            td.Borders.Visible = false;
            td.Format.Font.Size = 8;
            foreach (var _ in jour) td.AddColumn(Pdf.Largeur(s) / jour.Count);
            var rd = td.AddRow();
            for (var i = 0; i < jour.Count; i++)
            {
                var sl = jour[i];
                var pris = new HashSet<string>();
                var si = sl.SlotIdx.ToString(CultureInfo.InvariantCulture);
                foreach (var (k, n) in plan)
                {
                    if (string.IsNullOrEmpty(n)) continue;
                    var p = k.Split('_');
                    if (CleSurveillance.ParseIntJs(p[0]) == sl.ExamIdx && p.Length >= 2 && p[^2] == si) pris.Add(n);
                }
                var dispo = c.Enseignants.Select(GrilleSurveillance.Nom).Where(n => !pris.Contains(n)).OrderBy(n => charges.GetValueOrDefault(n)).Take(25);
                var p0 = rd.Cells[i].AddParagraph();
                p0.AddFormattedText(sl.Libelle.Split('(')[0].Trim(), TextFormat.Bold);
                foreach (var n in dispo) { p0.AddLineBreak(); p0.AddText($"- {n} ({charges.GetValueOrDefault(n)}m)"); }
            }
        }
        Pdf.Enregistrer(doc, chemin, e);
        return true;
    }
}
