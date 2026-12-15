using System.Globalization;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Colonne de la grille d'une épreuve : intervalle entre deux bornes de créneaux (gridCols du site).</summary>
public sealed record Colonne(string Debut, string Fin)
{
    public string Libelle => $"{Debut} → {Fin}";
}

/// <summary>Case d'une salle dans la grille : créneau actif et nombre de colonnes couvertes, ou case vide (« / »).</summary>
public sealed record CaseGrille(Creneau? Creneau, int Etendue, int Colonne);

/// <summary>Tâche d'un enseignant (getTeacherTasks) : surveillance ou accompagnement.</summary>
public sealed record TacheEnseignant(string Date, string Debut, string Fin, string Libelle, string Salle, int DebutMin);

/// <summary>Créneau de la vue matricielle par enseignant (PlanningProfs).</summary>
public sealed record CreneauMatrice(int ExamIdx, TypeCreneau Type, int SlotIdx, string Libelle, string Date, string Debut, string Fin);

/// <summary>
/// Planning de surveillance saisi à la main, salle par salle (PlanningRooms et PlanningProfs du site), repris à l'identique :
/// grilles par épreuve, contrôle des conflits d'une affectation, liste des enseignants proposés, accompagnateurs,
/// enseignants disponibles triés par charge, charges horaires (trois calculs du site, chacun pour son écran).
/// </summary>
public static class GrilleSurveillance
{
    private static readonly CompareInfo Fr = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
    private static int Cmp(string a, string b) => Fr.Compare(a, b, CompareOptions.None);
    private static int Min(string? t) => Inscriptions.Minutes(t);
    private static string Hhmm(int m) => $"{m / 60 % 24:00}:{m % 60:00}";
    private static string Up(string? s) => (s ?? "").ToUpperInvariant();
    private static TypeCreneau Type(string t) => t == "tt" ? TypeCreneau.Tt : TypeCreneau.Std;
    private static string Code(TypeCreneau t) => t == TypeCreneau.Tt ? "tt" : "std";

    /// <summary>Nom affiché et enregistré dans le planning (« NOM Prénom », sans retouche).</summary>
    public static string Nom(Enseignant t) => $"{t.Nom} {t.Prenom}";

    /// <summary>Surveillants par salle : nombre propre à la salle, sinon réglage général.</summary>
    public static int Postes(Salle r, ContexteSurveillance c) => r.NbSurv is > 0 ? r.NbSurv.Value : c.NbSurv ?? 2;
    public static int Volants(ContexteSurveillance c) => c.NbVolants ?? 2;

    /// <summary>Ancienne règle « passe l'épreuve » des écrans de planning (niveau de classe et spécialités 1 et 2).</summary>
    public static bool PasseAncien(Eleve s, Epreuve e)
    {
        var rang = Niveaux.Rang(s.Classe);
        var cat = Up(e.Categorie);
        if (rang == 10 && cat == "DNB") return true;
        if (rang == 20 && cat == "EAF") return true;
        if (rang == 30 && cat == "BAC")
            return string.IsNullOrEmpty(e.Specialite) || s.Specialite1 == e.Specialite || s.Specialite2 == e.Specialite;
        return false;
    }

    /// <summary>Salles de la grille : salles spéciales et salles occupées ; TT et aménagées d'abord, puis ordre alphabétique, spéciales à la fin.</summary>
    /// <summary>Salles occupées pour la session ou pour au moins une épreuve répartie à part (et salles spéciales).</summary>
    public static List<Salle> SallesActives(IEnumerable<Salle> salles, VueSurveillance v)
    {
        var d = v.Distribution.ToDictionary(kv => kv.Key, kv => kv.Value.ToList());
        foreach (var x in v.ParEpreuve.Values)
            foreach (var (k, l) in x) { if (!d.TryGetValue(k, out var t)) d[k] = t = []; t.AddRange(l); }
        return SallesActives(salles, d);
    }

    /// <summary>La salle sert-elle pendant l'épreuve ? Répartition propre à l'épreuve, sinon salle imposée, sinon toutes.</summary>
    public static bool ActivePour(Epreuve e, Salle r, VueSurveillance? v)
    {
        if (v is not null && e.Id.Length > 0 && v.ParEpreuve.TryGetValue(e.Id, out var d)) return d.GetValueOrDefault(r.Nom)?.Count > 0 || r.IsSpecial == true;
        return string.IsNullOrEmpty(e.SalleImposee) || r.Nom == e.SalleImposee;
    }

    public static List<Salle> SallesActives(IEnumerable<Salle> salles, IReadOnlyDictionary<string, List<string>> distribution) =>
        salles.Where(r => r.IsSpecial == true || (distribution.TryGetValue(r.Nom, out var l) && l.Count > 0)).ToList()
            .OrderBy(r => r, Comparer<Salle>.Create((a, b) =>
            {
                var sa = a.IsSpecial == true; var sb = b.IsSpecial == true;
                if (sa && !sb) return 1;
                if (!sa && sb) return -1;
                var na = (a.IsTT ? 2 : 0) + (a.IsAmen ? 1 : 0);
                var nb = (b.IsTT ? 2 : 0) + (b.IsAmen ? 1 : 0);
                if (na != nb) return nb - na;
                return Cmp(a.Nom, b.Nom);
            })).ToList();

    /// <summary>Colonnes de la grille d'une épreuve : intervalles entre les bornes des créneaux standard et tiers-temps.</summary>
    public static List<Colonne> Colonnes(Epreuve e)
    {
        var points = new List<string>();
        foreach (var s in Inscriptions.Creneaux(e, TypeCreneau.Std).Concat(Inscriptions.Creneaux(e, TypeCreneau.Tt)))
        {
            if (!points.Contains(s.Start)) points.Add(s.Start);
            if (!points.Contains(s.End)) points.Add(s.End);
        }
        var tri = points.OrderBy(Min).ToList();
        return Enumerable.Range(0, Math.Max(0, tri.Count - 1)).Select(i => new Colonne(tri[i], tri[i + 1])).ToList();
    }

    public static Creneau? Couvrant(IEnumerable<Creneau> creneaux, Colonne col) =>
        creneaux.FirstOrDefault(rs => Min(rs.Start) <= Min(col.Debut) && Min(rs.End) >= Min(col.Fin));

    /// <summary>Cases d'une salle sur la ligne de l'épreuve (fusion des colonnes couvertes par un même créneau).</summary>
    public static List<CaseGrille> Cases(Epreuve e, Salle r, List<Colonne> cols, VueSurveillance? v = null)
    {
        var creneaux = Inscriptions.Creneaux(e, r.IsTT ? TypeCreneau.Tt : TypeCreneau.Std);
        var res = new List<CaseGrille>();
        for (var i = 0; i < cols.Count; i++)
        {
            var actif = Couvrant(creneaux, cols[i]);
            if (!ActivePour(e, r, v)) actif = null;
            if (actif is null) { res.Add(new CaseGrille(null, 1, i)); continue; }
            var span = 1;
            var fin = Min(actif.End);
            for (var k = i + 1; k < cols.Count; k++) { if (fin >= Min(cols[k].Fin)) span++; else break; }
            res.Add(new CaseGrille(actif, span, i));
            i += span - 1;
        }
        return res;
    }

    private static readonly string[] MotsGrandOral = ["MATH", "NSI", "SVT", "PHYSIQUE", "CHIMIE", "HGGSP", "SES", "PHILO", "HLP", "ANGLAIS", "ESPAGNOL", "ARA", "ART"];
    private static readonly (string Id, string[] Mots)[] Matieres =
    [
        ("MATH", ["MATH"]), ("FR", ["FRANÇAIS", "FRANCAIS", "LETTRES"]), ("HG", ["HISTOIRE", "GÉO", "GEO", "EMC"]),
        ("SCI", ["SVT", "PHYSIQUE", "CHIMIE", "SCIENCES"]), ("TECH", ["TECHNO"]), ("ANG", ["ANGLAIS", "ENGLISH"]),
        ("ESP", ["ESPAGNOL", "SPANISH"]), ("ARA", ["ARABE", "ARABIC"]), ("PHILO", ["PHILO"]),
    ];
    private static bool Lettres(string mat) => mat.Contains("FRANÇAIS") || mat.Contains("FRANCAIS") || mat.Contains("LETTRES");

    /// <summary>
    /// Conflit d'une affectation manuelle (getTeacherConflict) : jury d'oral, discipline, dictée du DNB, déjà en surveillance
    /// (toutes sessions), plages de disponibilité, accompagnement d'un élève. null si l'affectation est possible.
    /// </summary>
    public static string? Conflit(ContexteSurveillance c, string? nom, int examIdx, TypeCreneau type, int slotIdx, string cleCourante,
        IReadOnlyDictionary<string, string>? planning = null)
    {
        if (string.IsNullOrEmpty(nom)) return null;
        var exams = c.Session.Epreuves;
        if (examIdx < 0 || examIdx >= exams.Count) return null;
        var exam = exams[examIdx];
        var cur = Inscriptions.Creneaux(exam, type);
        if (slotIdx < 0 || slotIdx >= cur.Count) return null;
        var cDeb = Min(cur[slotIdx].Start);
        var cFin = Min(cur[slotIdx].End);
        var t = c.Enseignants.FirstOrDefault(x => Nom(x) == nom);
        var exName = Up(exam.Nom);
        var mat = Up(t?.Matiere);
        var eafOral = exName.Contains("EAF") && exName.Contains("ORAL");
        var grandOral = exName.Contains("GRAND ORAL");

        if (eafOral && !Lettres(mat)) return "Seuls les professeurs de Français/Lettres peuvent être jurys EAF";
        if (grandOral)
        {
            var mots = MotsGrandOral.Where(exName.Contains).ToList();
            if (mots.Count > 0 && !mots.Any(mat.Contains)) return "Le professeur ne correspond pas aux spécialités du Grand Oral";
        }
        if (t is not null && !eafOral && !grandOral)
        {
            var m = Up(t.Matiere);
            if (Matieres.Any(s => s.Mots.Any(exName.Contains) && s.Mots.Any(m.Contains)))
                return $"CONFLIT DE MATIÈRE : Professeur de {t.Matiere} pour {exam.Nom}";
        }
        var nomMin = (exam.Nom ?? "").ToLowerInvariant();
        var dnbFrancais = (exam.Categorie == "DNB" || (exam.Categorie == "Autre" && (exam.Nom ?? "").Contains("DNB")))
            && (nomMin.Contains("français") || nomMin.Contains("francais"));
        if (dnbFrancais && t is not null && Lettres(Up(t.Matiere))) return "Professeur de Français/Lettres (DNB Français - Dictée)";

        // Une seule surveillance à la fois, toutes sessions confondues
        foreach (var d in c.Toutes)
        {
            var active = ReferenceEquals(d, c.Session);
            var plan = active ? planning ?? d.Planning : (IReadOnlyDictionary<string, string>)d.Planning;
            foreach (var (key, val) in plan)
            {
                if (active && key == cleCourante) continue;
                if (val != nom) continue;
                var p = key.Split('_');
                var oi = CleSurveillance.ParseIntJs(p[0]);
                if (oi == int.MinValue || oi < 0 || oi >= d.Epreuves.Count) continue;
                var other = d.Epreuves[oi];
                if (other.Date != exam.Date) continue;
                if (p.Length < 4) continue;
                var os = Inscriptions.Creneaux(other, Type(p[2]));
                var si = CleSurveillance.ParseIntJs(p[3]);
                if (si == int.MinValue || si < 0 || si >= os.Count) continue;
                var oDeb = Min(os[si].Start); var oFin = Min(os[si].End);
                if (Math.Max(cDeb, oDeb) < Math.Min(cFin, oFin))
                    return $"DÉJÀ EN SURVEILLANCE : {d.Nom} - Salle {p[1]} ({other.Nom})";
            }
        }

        if (t?.PlagesDisponibilite is { Count: > 0 } plages)
        {
            var jour = plages.Where(s => s.Date == exam.Date).ToList();
            if (jour.Count == 0) return "Indisponible ce jour (pas de plage définie)";
            if (!jour.Any(s => cDeb >= Min(s.Start) && cFin <= Min(s.End))) return "Hors plages de disponibilité définies";
        }
        else if (t is not null && !string.IsNullOrEmpty(t.Disponibilite) && t.Disponibilite != "full")
        {
            if (t.Disponibilite == "morning" && cFin > 13 * 60) return "Indisponible l'après-midi";
            if (t.Disponibilite == "afternoon" && cDeb < 13 * 60) return "Indisponible le matin";
        }

        // Accompagnateur (professeur répétiteur) d'un élève qui compose au même moment
        var eleve = c.Session.Eleves.FirstOrDefault(s => Up((s.ProfRepetiteur ?? "").Trim()) == Up(nom));
        if (eleve is not null)
        {
            var conflit = exams.FirstOrDefault(ex => ex.Date == exam.Date && PasseAncien(eleve, ex)
                && Inscriptions.Creneaux(ex, Inscriptions.TypeDe(eleve)).Any(s => Math.Max(cDeb, Min(s.Start)) < Math.Min(cFin, Min(s.End))));
            if (conflit is not null) return $"ACCOMPAGNEMENT : Doit accompagner {Up(eleve.Nom)} pour {conflit.Nom}";
        }
        return null;
    }

    /// <summary>Filtre « Filtrer les professeurs… » : nom ou prénom contenant le texte.</summary>
    public static List<Enseignant> Filtres(ContexteSurveillance c, string? recherche)
    {
        if (string.IsNullOrEmpty(recherche)) return c.Enseignants;
        var s = recherche.ToLowerInvariant();
        return c.Enseignants.Where(t => (t.Nom ?? "").ToLowerInvariant().Contains(s) || (t.Prenom ?? "").ToLowerInvariant().Contains(s)).ToList();
    }

    /// <summary>Enseignants proposés pour un poste (getFilteredTeachersForChoice) : sans conflit, jurys d'oral compétents.</summary>
    public static List<Enseignant> Choix(ContexteSurveillance c, IEnumerable<Enseignant> filtres, int examIdx, TypeCreneau type, int slotIdx, string cle, string? valeur)
    {
        var exam = c.Session.Epreuves[examIdx];
        var exName = Up(exam.Nom);
        var eaf = exName.Contains("EAF"); var oral = exName.Contains("ORAL");
        var grandOral = exName.Contains("GRAND ORAL");
        return filtres.Where(t =>
        {
            var name = Nom(t);
            if (name == valeur) return true;
            if (Conflit(c, name, examIdx, type, slotIdx, cle) is not null) return false;
            var mat = Up(t.Matiere);
            if (eaf && oral && !Lettres(mat)) return false;
            if (grandOral)
            {
                var mots = MotsGrandOral.Where(exName.Contains).ToList();
                if (mots.Count > 0 && !mots.Any(mat.Contains)) return false;
            }
            return true;
        }).ToList();
    }

    private static bool CouvreColonne(Eleve s, Epreuve e, Colonne col) =>
        PasseAncien(s, e) && Couvrant(Inscriptions.Creneaux(e, Inscriptions.TypeDe(s)), col) is not null;

    /// <summary>Ligne « Accompagnateurs » : professeurs répétiteurs dont l'élève compose dans la colonne.</summary>
    public static List<string> Accompagnateurs(ContexteSurveillance c, int examIdx, Colonne col)
    {
        var exam = c.Session.Epreuves[examIdx];
        return c.Session.Eleves.Where(s => !string.IsNullOrEmpty(s.ProfRepetiteur) && CouvreColonne(s, exam, col))
            .Select(s => $"{Up(s.ProfRepetiteur)} (Pour {Up(s.Nom)})").Distinct().ToList();
    }

    /// <summary>Ligne « Profs disponibles » : enseignants non affectés au créneau (ni accompagnateurs), triés par charge.</summary>
    public static List<(string Nom, int Minutes)>? Disponibles(ContexteSurveillance c, IEnumerable<Enseignant> filtres, int examIdx, Colonne col,
        IReadOnlyDictionary<string, int> charges)
    {
        var exam = c.Session.Epreuves[examIdx];
        var slot = Couvrant(Inscriptions.Creneaux(exam, TypeCreneau.Std), col);
        if (slot is null) return null;
        var sIdx = (slot.OriginalIdx ?? 0).ToString(CultureInfo.InvariantCulture);
        var pris = new HashSet<string>();
        foreach (var (key, name) in c.Session.Planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            var p = key.Split('_');
            if (CleSurveillance.ParseIntJs(p[0]) == examIdx && p.Length >= 2 && p[^2] == sIdx) pris.Add(name);
        }
        foreach (var s in c.Session.Eleves.Where(s => !string.IsNullOrEmpty(s.ProfRepetiteur)))
        {
            if (!CouvreColonne(s, exam, col)) continue;
            var cle = charges.Keys.FirstOrDefault(k => Up(k) == Up(s.ProfRepetiteur));
            if (cle is not null) pris.Add(cle);
        }
        return filtres.Select(Nom).Where(n => !pris.Contains(n))
            .OrderBy(n => n, Comparer<string>.Create((a, b) =>
            {
                var d = charges.GetValueOrDefault(a) - charges.GetValueOrDefault(b);
                return d != 0 ? d : Cmp(a, b);
            }))
            .Select(n => (n, charges.GetValueOrDefault(n))).ToList();
    }

    private static int Fusion(Dictionary<string, List<(int Debut, int Fin)>> parJour)
    {
        var total = 0;
        foreach (var l in parJour.Values)
        {
            if (l.Count == 0) continue;
            var tri = l.OrderBy(x => x.Debut).ToList();
            var (d, f) = tri[0];
            for (var i = 1; i < tri.Count; i++)
            {
                if (tri[i].Debut <= f) f = Math.Max(f, tri[i].Fin);
                else { total += f - d; (d, f) = tri[i]; }
            }
            total += f - d;
        }
        return total;
    }

    /// <summary>
    /// Tâches d'un enseignant et temps total, intervalles d'une même journée fusionnés (getTeacherTasks) :
    /// surveillances en salle (hors volants) et accompagnements. Règle du site conservée : en philosophie au BAC,
    /// seules les surveillances de MM. ADDAD et HAJ YEDDER sont comptées.
    /// </summary>
    public static (List<TacheEnseignant> Taches, int Total) Taches(ContexteSurveillance c, Enseignant t)
    {
        var full = Up(Nom(t));
        var taches = new List<TacheEnseignant>();
        var jours = new Dictionary<string, List<(int, int)>>();
        void Ajouter(string date, int deb, int fin, string lib, string salle)
        {
            if (!jours.TryGetValue(date, out var l)) jours[date] = l = [];
            l.Add((deb, fin));
            taches.Add(new TacheEnseignant(date, Hhmm(deb), Hhmm(fin), lib, salle, deb));
        }
        var exams = c.Session.Epreuves;
        foreach (var (key, name) in c.Session.Planning)
        {
            if (string.IsNullOrEmpty(name) || Up(name) != full) continue;
            if (key.Contains("VOLANT")) continue;
            var p = key.Split('_');
            var ei = CleSurveillance.ParseIntJs(p[0]);
            if (ei == int.MinValue || ei < 0 || ei >= exams.Count || p.Length < 4) continue;
            var exam = exams[ei];
            var si = CleSurveillance.ParseIntJs(p[3]);
            var slot = Inscriptions.Creneaux(exam, Type(p[2])).FirstOrDefault(s => s.OriginalIdx == si);
            if (slot is null) continue;
            if (exam.Categorie == "BAC" && Up(exam.Nom).Contains("PHILOSOPHIE"))
            {
                var tn = Up(t.Nom).Trim();
                if (tn != "ADDAD" && tn != "HAJ YEDDER") continue;
            }
            Ajouter(exam.Date, Min(slot.Start), Min(slot.End), string.IsNullOrEmpty(exam.Categorie) ? exam.Nom : $"[{exam.Categorie}] {exam.Nom}", p[1]);
        }
        foreach (var s in c.Session.Eleves.Where(s => Up((s.ProfRepetiteur ?? "").Trim()) == full))
            foreach (var exam in exams)
            {
                if (!PasseAncien(s, exam)) continue;
                foreach (var slot in Inscriptions.Creneaux(exam, Inscriptions.TypeDe(s)))
                {
                    var existe = taches.Any(x => x.Date == exam.Date && x.Debut == slot.Start && x.Fin == slot.End && x.Salle.Contains(exam.SalleImposee ?? ""));
                    if (!existe) Ajouter(exam.Date, Min(slot.Start), Min(slot.End), $"ACC. {Up(s.Nom)} {s.Prenom}", $"SALLE {(string.IsNullOrEmpty(exam.SalleImposee) ? "À CONF." : exam.SalleImposee)}");
                }
            }
        var total = Fusion(jours.ToDictionary(k => k.Key, k => k.Value.Select(x => (x.Item1, x.Item2)).ToList()));
        var tri = taches.OrderBy(x => x, Comparer<TacheEnseignant>.Create((a, b) =>
        {
            var d = Cmp(a.Date, b.Date);
            return d != 0 ? d : Cmp(a.Debut, b.Debut);
        })).ToList();
        return (tri, total);
    }

    /// <summary>Charge de chaque enseignant pour la grille des salles (teachersWorkload de PlanningRooms).</summary>
    public static Dictionary<string, int> Charges(ContexteSurveillance c)
    {
        var d = new Dictionary<string, int>();
        foreach (var t in c.Enseignants) d[Nom(t)] = Taches(c, t).Total;
        return d;
    }

    /// <summary>
    /// Charge du « Bilan des charges et disponibilités » (planning matriciel) : surveillances en salle et accompagnements,
    /// intervalles d'une journée fusionnés.
    /// </summary>
    public static Dictionary<string, int> ChargesBilan(ContexteSurveillance c)
    {
        var jours = new Dictionary<string, Dictionary<string, List<(int, int)>>>();
        foreach (var t in c.Enseignants) jours[Nom(t)] = [];
        void Ajouter(string n, string date, int a, int b)
        {
            if (!jours.TryGetValue(n, out var j)) return;
            if (!j.TryGetValue(date, out var l)) j[date] = l = [];
            l.Add((a, b));
        }
        var exams = c.Session.Epreuves;
        foreach (var (key, name) in c.Session.Planning)
        {
            if (string.IsNullOrEmpty(name) || key.Contains("VOLANT")) continue;
            var p = key.Split('_');
            var ei = CleSurveillance.ParseIntJs(p[0]);
            if (ei == int.MinValue || ei < 0 || ei >= exams.Count || p.Length < 4) continue;
            var exam = exams[ei];
            var si = CleSurveillance.ParseIntJs(p[3]);
            var slot = Inscriptions.Creneaux(exam, Type(p[2])).FirstOrDefault(s => s.OriginalIdx == si);
            if (slot is not null && jours.ContainsKey(name)) Ajouter(name, exam.Date, Min(slot.Start), Min(slot.End));
        }
        foreach (var s in c.Session.Eleves.Where(s => !string.IsNullOrEmpty(s.ProfRepetiteur)))
        {
            var full = Up(s.ProfRepetiteur!.Trim());
            if (full.Length == 0) continue;
            var tn = jours.Keys.FirstOrDefault(k => Up(k) == full);
            if (tn is null) continue;
            foreach (var exam in exams.Where(e => PasseAncien(s, e)))
                foreach (var slot in Inscriptions.Creneaux(exam, Inscriptions.TypeDe(s))) Ajouter(tn, exam.Date, Min(slot.Start), Min(slot.End));
        }
        return jours.ToDictionary(k => k.Key, k => Fusion(k.Value.ToDictionary(x => x.Key, x => x.Value.Select(v => (v.Item1, v.Item2)).ToList())));
    }

    /// <summary>
    /// Charge de la « Synthèse » par enseignant (PlanningProfs) : par créneau d'épreuve, la plus longue présence
    /// (surveillance en salle hors volants et épreuves exclues de l'auto-planning, ou accompagnement), additionnée.
    /// </summary>
    public static Dictionary<string, int> ChargesSynthese(ContexteSurveillance c)
    {
        var durees = new Dictionary<string, Dictionary<string, int>>();
        foreach (var t in c.Enseignants) durees[Nom(t)] = [];
        void Max(string n, string k, int d) { var m = durees[n]; m[k] = Math.Max(m.GetValueOrDefault(k), d); }
        var exams = c.Session.Epreuves;
        foreach (var (key, name) in c.Session.Planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            var p = key.Split('_');
            var ei = CleSurveillance.ParseIntJs(p[0]);
            if (ei == int.MinValue || ei < 0 || ei >= exams.Count) continue;
            var exam = exams[ei];
            if (exam.ExcluAutoPlanning == true) continue;
            if (p.Length < 2 || p[1] == "VOLANT" || p.Length < 4) continue;
            var si = CleSurveillance.ParseIntJs(p[3]);
            var slot = Inscriptions.Creneaux(exam, Type(p[2])).FirstOrDefault(s => s.OriginalIdx == si);
            if (slot is not null && durees.ContainsKey(name)) Max(name, $"{ei}_{slot.OriginalIdx ?? 0}", Min(slot.End) - Min(slot.Start));
        }
        foreach (var s in c.Session.Eleves.Where(s => !string.IsNullOrEmpty(s.ProfRepetiteur)))
        {
            var full = Up(s.ProfRepetiteur!.Trim());
            if (full.Length == 0) continue;
            var tk = durees.Keys.FirstOrDefault(k => Up(k) == full);
            if (tk is null) continue;
            for (var ei = 0; ei < exams.Count; ei++)
            {
                if (!PasseAncien(s, exams[ei])) continue;
                foreach (var slot in Inscriptions.Creneaux(exams[ei], Inscriptions.TypeDe(s)))
                    Max(tk, $"{ei}_{slot.OriginalIdx ?? 0}", Min(slot.End) - Min(slot.Start));
            }
        }
        return durees.ToDictionary(k => k.Key, k => k.Value.Values.Sum());
    }

    /// <summary>Dates des épreuves, triées.</summary>
    public static List<string> Dates(ContexteSurveillance c) =>
        c.Session.Epreuves.Select(e => e.Date).Distinct().Order(StringComparer.Ordinal).ToList();

    /// <summary>Créneaux de la vue matricielle par enseignant : premier jour, ou toute la session.</summary>
    public static List<CreneauMatrice> CreneauxMatrice(ContexteSurveillance c, bool tousLesJours)
    {
        var premier = Dates(c).FirstOrDefault();
        var l = new List<CreneauMatrice>();
        var exams = c.Session.Epreuves;
        for (var ei = 0; ei < exams.Count; ei++)
        {
            var e = exams[ei];
            if (!tousLesJours && e.Date != premier) continue;
            foreach (var type in new[] { TypeCreneau.Std, TypeCreneau.Tt })
            {
                var sl = Inscriptions.Creneaux(e, type);
                for (var i = 0; i < sl.Count; i++)
                    l.Add(new CreneauMatrice(ei, type, sl[i].OriginalIdx ?? i, $"{e.Nom} ({Code(type).ToUpperInvariant()})", e.Date, sl[i].Start, sl[i].End));
            }
        }
        return l.OrderBy(x => x, Comparer<CreneauMatrice>.Create((a, b) =>
        {
            var d = Cmp(a.Date, b.Date);
            return d != 0 ? d : Cmp(a.Debut, b.Debut);
        })).ToList();
    }

    /// <summary>Surveillants d'une salle sur un créneau de la matrice (postes de la salle).</summary>
    public static List<string> Affectes(ContexteSurveillance c, Salle r, int examIdx, TypeCreneau type, int slotIdx)
    {
        var l = new List<string>();
        for (var i = 0; i < Postes(r, c); i++)
            if (c.Session.Planning.GetValueOrDefault(CleSurveillance.Salle_(examIdx, r.Nom, type, slotIdx, i)) is { Length: > 0 } n) l.Add(n);
        return l;
    }

    /// <summary>Volants d'un créneau (clés « examIdx_VOLANT_type_créneau_n », n &lt; max).</summary>
    public static List<string> VolantsDe(ContexteSurveillance c, int examIdx, TypeCreneau type, int slotIdx, int max)
    {
        var l = new List<string>();
        for (var i = 0; i < max; i++)
            if (c.Session.Planning.GetValueOrDefault($"{examIdx}_VOLANT_{Code(type)}_{slotIdx}_{i}") is { Length: > 0 } n) l.Add(n);
        return l;
    }

    /// <summary>« NOM P. » (affichage compact de la matrice).</summary>
    public static string Court(string nom)
    {
        var p = nom.Split(' ');
        return $"{p[0]} {(p.Length > 1 && p[1].Length > 0 ? p[1][..1] : "")}.";
    }

    /// <summary>Plages de disponibilité déclarées (« jj/mm: hh:mm-hh:mm | … »), ou « Sans contrainte ».</summary>
    public static string Disponibilites(Enseignant? t) =>
        t?.PlagesDisponibilite is { Count: > 0 } l
            ? string.Join(" | ", l.Select(s => $"{(DateTime.TryParseExact(s.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dd/MM", CultureInfo.InvariantCulture) : s.Date)}: {s.Start}-{s.End}"))
            : "Sans contrainte";
}
