using System.Globalization;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Fenêtre horaire d'une journée (Window du site).</summary>
public sealed record Plage(string Date, int Debut, int Fin);

/// <summary>Contexte des moteurs d'oraux : enseignants, occupations hors de l'oral planifié, épreuves écrites (OralEnv).</summary>
public sealed class EnvOral
{
    public List<Enseignant> Enseignants { get; init; } = [];
    /// <summary>Occupations par nom normalisé (surveillances, autres oraux, autres sessions).</summary>
    public Dictionary<string, List<Occupe>> Occupations { get; init; } = [];
    public List<Epreuve> Epreuves { get; init; } = [];
}

public sealed record NonPlaceOral(string Id, string Motif);
public sealed record ResultatStage(List<PassageStage> Passages, List<NonPlaceOral> NonPlaces, List<string> Incomplets, Dictionary<string, int> Charge);
public sealed record ResultatEaf(List<PassageEaf> Passages, List<NonPlaceOral> NonPlaces, List<string> Alertes);
public sealed record ResultatDnb(List<PassageDnb> Passages, Dictionary<string, List<string>> Juries, List<NonPlaceOral> NonPlaces, List<string> Alertes);
public sealed record CreneauStage(string Start, string End, int Serie);
public sealed record HorairesEaf(string Accueil, string Prep, string Passage, string Fin);

/// <summary>
/// Moteurs des oraux par examen (src/domain/oralsExam.ts et oralDuties.ts), repris à l'identique :
/// oral de stage (2 jurés par série, charge équilibrée), oral de français (un examinateur de français par jury,
/// séries équilibrées), oral du DNB (groupes, 2 jurés dont un professeur de la langue de présentation si besoin).
/// </summary>
public static class OrauxExamen
{
    private static readonly CompareInfo FrCi = CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
    /// <summary>localeCompare(b, 'fr').</summary>
    public static int Fr(string? a, string? b) => FrCi.Compare(a ?? "", b ?? "", CompareOptions.None);
    /// <summary>localeCompare(b, 'fr', { numeric: true }).</summary>
    public static int FrNum(string? a, string? b) => FrCi.Compare(a ?? "", b ?? "", CompareOptions.NumericOrdering);
    public static readonly Comparer<string> ComparerFr = Comparer<string>.Create(Fr);
    public static readonly Comparer<string> ComparerFrNum = Comparer<string>.Create(FrNum);

    public static string Norm(string? s) => Surveillance.Norm(s).Trim();
    public static bool MemeNom(string? a, string? b) => Norm(a) == Norm(b);
    public static string Nom(Enseignant t) => Surveillance.NomEnseignant(t);
    private static int M(string? t) => Inscriptions.MinutesSur(t);

    /// <summary>fmtHHMM du site (y compris pour une valeur négative).</summary>
    public static string Fmt(int m)
    {
        var h = (int)Math.Floor(m / 60.0);
        var mm = m % 60;
        return $"{h.ToString(CultureInfo.InvariantCulture).PadLeft(2, '0')}:{mm.ToString(CultureInfo.InvariantCulture).PadLeft(2, '0')}";
    }

    public static string? Niveau(string? classe) => Niveaux.Rang(classe) switch { 10 => "3e", 20 => "1re", 30 => "Tle", _ => null };

    private static int ParClasseNom(string ca, string na, string pa, string cb, string nb, string pb)
    {
        var c = FrNum(ca, cb);
        if (c != 0) return c;
        c = Fr(na, nb);
        return c != 0 ? c : Fr(pa, pb);
    }
    public static int ParClasseNom(Eleve a, Eleve b) => ParClasseNom(a.Classe, a.Nom, a.Prenom, b.Classe, b.Nom, b.Prenom);
    public static int ParClasseNom(CandidatStage a, CandidatStage b) => ParClasseNom(a.Classe, a.Nom, a.Prenom, b.Classe, b.Nom, b.Prenom);

    private static bool Chevauche(Plage a, string date, int debut, int fin) => a.Date == date && Math.Max(a.Debut, debut) < Math.Min(a.Fin, fin);

    /* ------------------------------------------------------------------ oralDuties.ts */

    private static bool DansPause(int debut, int fin, PauseOral p) => debut < M(p.End) && fin > M(p.Start);

    /// <summary>Heures de passage d'une journée d'EAF (eafPassageTimes).</summary>
    public static List<string> HeuresEaf(OralEaf cfg)
    {
        var o = new List<string>();
        var passage = Math.Max(1, cfg.Passage);
        var pas = Math.Max(passage, cfg.Interval > 0 ? cfg.Interval : passage);
        var fin = M(cfg.EndTime);
        var t = M(cfg.FirstAccueil) + cfg.AccueilBefore + cfg.Prep;
        var garde = 0;
        while (t + passage <= fin && garde++ < 500)
        {
            var avance = cfg.AccueilBefore + cfg.Prep;
            var p = cfg.Pauses.FirstOrDefault(x => DansPause(t, t + passage, x) || (x.Restart && DansPause(t - avance, t, x)));
            if (p is not null) { t = Math.Max(t + 1, M(p.End) + (p.Restart ? avance : 0)); continue; }
            o.Add(Fmt(t));
            t += pas;
        }
        return o;
    }

    /// <summary>Horaires affichés d'un passage d'EAF (eafTimes).</summary>
    public static HorairesEaf HorairesPassageEaf(OralEaf cfg, string passage)
    {
        var p = M(passage);
        var prep = p - cfg.Prep;
        return new HorairesEaf(Fmt(prep - cfg.AccueilBefore), Fmt(prep), Fmt(p), Fmt(p + cfg.Passage));
    }

    public static string CleJuryDnb(string date, int creneau, string salle) => $"{date}|{creneau}|{salle}";

    private static readonly string[] Jours = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
    /// <summary>« Lundi 18-05-2026 » (dnbDayLabel).</summary>
    public static string JourDnb(string iso) =>
        DateTime.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? $"{Jours[(int)d.DayOfWeek]} {iso[8..10]}-{iso[5..7]}-{iso[..4]}" : iso;
    /// <summary>« 08h55 - 09h55 » (creneauLabel).</summary>
    public static string LibelleCreneau(CreneauDnb? c) => c is null ? "" : $"{Remplacer1(c.Start)} - {Remplacer1(c.End)}";
    private static string Remplacer1(string s) { var i = s.IndexOf(':'); return i < 0 ? s : s[..i] + "h" + s[(i + 1)..]; }

    /// <summary>Créneaux d'une journée d'oral de stage, regroupés en séries (stageTimes).</summary>
    public static List<CreneauStage> HeuresStage(OralStage cfg)
    {
        var o = new List<CreneauStage>();
        var d = Math.Max(1, cfg.Duration);
        var fin = M(cfg.EndTime);
        var t = M(cfg.StartTime);
        int serie = 0, garde = 0;
        while (t + d <= fin && garde++ < 500)
        {
            var p = cfg.Pauses.FirstOrDefault(x => DansPause(t, t + d, x));
            if (p is not null) { t = Math.Max(t + 1, M(p.End)); serie++; continue; }
            o.Add(new CreneauStage(Fmt(t), Fmt(t + d), serie));
            t += d + cfg.Gap;
        }
        return o;
    }

    /* ------------------------------------------------------------------ disponibilités */

    /// <summary>Motif d'indisponibilité d'un enseignant pour une fenêtre (jurorConflict), ou null.</summary>
    public static string? ConflitJure(Enseignant t, Plage w, EnvOral env, bool edt = false)
    {
        if (t.ExcluAutoPlanning == true) return "Exclu de la planification automatique";
        var a = Surveillance.RegleDisponibilite(t, w.Date, w.Debut, w.Fin);
        if (a is not null) return a;
        var b = env.Occupations.GetValueOrDefault(Norm(Nom(t)))?.FirstOrDefault(x => x.Date == w.Date && Math.Max(x.Debut, w.Debut) < Math.Min(x.Fin, w.Fin));
        if (b is not null) return $"Déjà occupé : {b.Libelle}";
        if (edt && (t.Edt ?? []).Count > 0 && DateTime.TryParseExact(w.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
        {
            var wd = Surveillance.JourSemaine(w.Date);
            var c = t.Edt!.FirstOrDefault(e => e.Weekday == wd && Math.Max(M(e.Start), w.Debut) < Math.Min(M(e.End), w.Fin));
            if (c is not null) return $"En cours (emploi du temps : {c.Start}-{c.End}{(string.IsNullOrEmpty(c.Label) ? "" : $" {c.Label}")})";
        }
        return null;
    }

    private static void Occuper(Dictionary<string, List<Plage>> m, string nom, Plage w)
    {
        var k = Norm(nom);
        if (!m.TryGetValue(k, out var l)) m[k] = l = [];
        l.Add(w);
    }
    private static bool Pris(Dictionary<string, List<Plage>> m, string nom, Plage w) => m.GetValueOrDefault(Norm(nom))?.Any(x => Chevauche(x, w.Date, w.Debut, w.Fin)) == true;

    private static Epreuve? ConflitEcrit(Eleve s, Plage w, List<Epreuve> epreuves) =>
        epreuves.FirstOrDefault(e => Inscriptions.FenetresCandidat(s, e).Any(x => x.Date == w.Date && Math.Max(x.Debut, w.Debut) < Math.Min(x.Fin, w.Fin)));

    private static List<Enseignant> Vivier(EnvOral env, List<string>? jures) =>
        env.Enseignants.Where(t => t.ExcluAutoPlanning != true && ((jures ?? []).Count == 0 || jures!.Any(n => MemeNom(n, Nom(t))))).ToList();

    private static int Get(Dictionary<string, int> m, string k) => m.GetValueOrDefault(k);

    /* ------------------------------------------------------------------ oral de stage */

    /// <summary>Planifie l'oral de stage (scheduleStage).</summary>
    public static ResultatStage PlanifierStage(OralStage cfg, EnvOral env, bool conserver = false)
    {
        var times = HeuresStage(cfg);
        var rooms = cfg.Rooms.Where(r => !string.IsNullOrEmpty(r)).ToList();
        var passages = new List<PassageStage>();
        var unplaced = new List<NonPlaceOral>();
        var incomplete = new List<string>();
        var ids = cfg.Candidates.Select(c => c.Id).ToHashSet();
        var kept = conserver ? cfg.Passages.Where(p => ids.Contains(p.CandidateId)).ToList() : [];
        static string Cell(string date, string start, string room) => $"{date}|{start}|{room}";
        var used = kept.Select(p => Cell(p.Date, p.Start, p.Room)).ToHashSet();
        var placed = kept.Select(p => p.CandidateId).ToHashSet();
        passages.AddRange(kept.Select(p => p.Copie()));

        if (rooms.Count == 0 || cfg.Dates.Count == 0 || times.Count == 0)
        {
            foreach (var c in cfg.Candidates.Where(c => !placed.Contains(c.Id))) unplaced.Add(new NonPlaceOral(c.Id, "Aucune date, salle ou créneau défini."));
            return new ResultatStage(passages, unplaced, incomplete, []);
        }
        // 1. Candidats : créneaux chronologiques, salles en parallèle
        var cells = new List<(string Date, string Start, string End, int Serie, string Room)>();
        foreach (var date in cfg.Dates.Order(StringComparer.Ordinal))
            foreach (var t in times)
                foreach (var room in rooms) cells.Add((date, t.Start, t.End, t.Serie, room));
        var free = new Queue<(string Date, string Start, string End, int Serie, string Room)>(cells.Where(c => !used.Contains(Cell(c.Date, c.Start, c.Room))));
        foreach (var c in cfg.Candidates.Order(Comparer<CandidatStage>.Create(ParClasseNom)))
        {
            if (placed.Contains(c.Id)) continue;
            if (free.Count == 0) { unplaced.Add(new NonPlaceOral(c.Id, "Plus aucun créneau libre : ajoutez une date, une salle ou élargissez les horaires.")); continue; }
            var cell = free.Dequeue();
            passages.Add(new PassageStage { CandidateId = c.Id, Date = cell.Date, Start = cell.Start, End = cell.End, Room = cell.Room, Jury = [] });
        }

        // 2. Jurys par série
        var pool = Vivier(env, cfg.Jurors);
        var load = new Dictionary<string, int>();
        var taken = new Dictionary<string, List<Plage>>();
        static int Min(PassageStage p) => M(p.End) - M(p.Start);
        static Plage W(PassageStage p) => new(p.Date, M(p.Start), M(p.End));
        foreach (var p in passages.Where(p => p.Jury.Count > 0))
            foreach (var n in p.Jury) { Occuper(taken, n, W(p)); load[Norm(n)] = Get(load, Norm(n)) + Min(p); }
        var serieOf = new Dictionary<string, int>();
        foreach (var t in times) serieOf[t.Start] = t.Serie;
        var series = new Dictionary<string, List<PassageStage>>();
        foreach (var p in passages.Where(p => p.Jury.Count == 0))
        {
            var k = $"{p.Date}|{p.Room}|{(serieOf.TryGetValue(p.Start, out var s) ? s.ToString(CultureInfo.InvariantCulture) : p.Start)}";
            if (!series.TryGetValue(k, out var l)) series[k] = l = [];
            l.Add(p);
        }
        var ordered = series.Values.Select(l => l.OrderBy(p => p.Start, ComparerFr).ToList())
            .OrderBy(l => l[0].Date, ComparerFr).ThenBy(l => l[0].Start, ComparerFr).ThenBy(l => l[0].Room, ComparerFr).ToList();

        bool Libre(Enseignant t, List<PassageStage> list) => list.All(p => ConflitJure(t, W(p), env, true) is null && !Pris(taken, Nom(t), W(p)));
        List<Enseignant> Deux(List<PassageStage> list) => pool.Where(t => Libre(t, list))
            .OrderBy(t => Get(load, Norm(Nom(t)))).ThenBy(t => Nom(t), ComparerFr).Take(2).ToList();
        void Affecter(List<PassageStage> list, List<Enseignant> jury)
        {
            foreach (var p in list)
            {
                p.Jury = jury.Select(Nom).ToList();
                foreach (var n in p.Jury) { Occuper(taken, n, W(p)); load[Norm(n)] = Get(load, Norm(n)) + Min(p); }
            }
        }
        foreach (var list in ordered)
        {
            var jury = Deux(list);
            if (jury.Count == 2) { Affecter(list, jury); continue; }
            foreach (var p in list)
            {
                var j = Deux([p]);
                Affecter([p], j);
                if (j.Count < 2) incomplete.Add($"{p.Date} {p.Start} salle {p.Room} : {j.Count} juré(s) disponible(s) sur 2");
            }
        }

        // 3. Équilibrage
        double Moyenne() { var v = pool.Select(t => Get(load, Norm(Nom(t)))).ToList(); return v.Sum() / (double)Math.Max(1, v.Count); }
        for (var pass = 0; pass < 10; pass++)
        {
            var improved = false;
            var m = Moyenne();
            foreach (var list in ordered)
            {
                var dur = list.Sum(Min);
                for (var i = 0; i < list[0].Jury.Count; i++)
                {
                    var from = list[0].Jury[i];
                    if (!list.All(p => p.Jury.Count > i && p.Jury[i] == from)) continue;
                    var lf = Get(load, Norm(from));
                    if (lf <= m) continue;
                    foreach (var p in list)
                    {
                        var k = Norm(from);
                        taken[k] = (taken.GetValueOrDefault(k) ?? []).Where(w => !(w.Date == p.Date && w.Debut == M(p.Start))).ToList();
                    }
                    var other = list[0].Jury.Where((_, j) => j != i).ToList();
                    var cand = pool
                        .Where(t => !other.Any(o => MemeNom(o, Nom(t))) && !MemeNom(Nom(t), from) && Libre(t, list))
                        .Select(t => (T: t, L: Get(load, Norm(Nom(t)))))
                        .Where(x => x.L + dur < lf)
                        .OrderBy(x => x.L).Cast<(Enseignant T, int L)?>().FirstOrDefault();
                    var to = cand is { } c ? Nom(c.T) : from;
                    foreach (var p in list) { p.Jury[i] = to; Occuper(taken, to, W(p)); }
                    if (cand is not null)
                    {
                        load[Norm(from)] = lf - dur;
                        load[Norm(to)] = Get(load, Norm(to)) + dur;
                        improved = true;
                    }
                }
            }
            if (!improved) break;
        }
        passages = passages.OrderBy(p => p.Date, ComparerFr).ThenBy(p => p.Start, ComparerFr).ThenBy(p => p.Room, ComparerFrNum).ToList();
        return new ResultatStage(passages, unplaced, incomplete, load);
    }

    /* ------------------------------------------------------------------ oral de français */

    public static List<Eleve> CandidatsEaf(IEnumerable<Eleve> eleves) => eleves.Where(s => Niveau(s.Classe) == "1re").ToList();

    private static int Seq;

    /// <summary>Propose des examinateurs de français disponibles (suggestEafJuries).</summary>
    public static (List<JuryEaf> Juries, List<string> Alertes) ProposerJurysEaf(OralEaf cfg, EnvOral env, int nombre, List<string> salles)
    {
        var warnings = new List<string>();
        var french = env.Enseignants.Where(t => Disciplines.EstProfFrancais(t) && t.ExcluAutoPlanning != true).ToList();
        Plage Jour(string date) => new(date, M(cfg.FirstAccueil), M(cfg.EndTime));
        var scored = french.Select(t => (T: t,
                Conflits: cfg.Dates.Count(d => ConflitJure(t, Jour(d), env) is not null),
                Occupe: (env.Occupations.GetValueOrDefault(Norm(Nom(t))) ?? []).Sum(b => b.Fin - b.Debut)))
            .OrderBy(x => x.Conflits).ThenBy(x => x.Occupe).ThenBy(x => Nom(x.T), ComparerFr).ToList();
        if (french.Count == 0) warnings.Add("Aucun professeur de français (discipline « Lettres » ou « Français ») dans la liste des enseignants.");
        else if (french.Count < nombre) warnings.Add($"Seulement {french.Count} professeur(s) de français pour {nombre} jury(s) demandé(s).");
        var stamp = DateTime.UtcNow.Ticks.ToString("x", CultureInfo.InvariantCulture) + (Seq++).ToString(CultureInfo.InvariantCulture);
        var juries = Enumerable.Range(0, Math.Min(nombre, Math.Max(french.Count, 0))).Select(i =>
        {
            var s = scored[i];
            if (s.Conflits > 0) warnings.Add($"{Nom(s.T)} n'est pas disponible sur toute la plage horaire de {s.Conflits} date(s) : vérifiez.");
            return new JuryEaf { Id = $"eaf-{stamp}-{i}", Room = i < salles.Count ? salles[i] : "", Examiner = Nom(s.T), Dates = [.. cfg.Dates] };
        }).ToList();
        return (juries, warnings);
    }

    /// <summary>Répartit les candidats de Première entre les jurys (scheduleEaf).</summary>
    public static ResultatEaf PlanifierEaf(OralEaf cfg, IEnumerable<Eleve> eleves, EnvOral env, bool conserver = false)
    {
        var warnings = new List<string>();
        var times = HeuresEaf(cfg);
        var juries = cfg.Juries.Where(j => !string.IsNullOrEmpty(j.Examiner) && j.Dates.Count > 0).ToList();
        var parNom = new Dictionary<string, Enseignant>();
        foreach (var t in env.Enseignants) parNom[Norm(Nom(t))] = t;
        foreach (var j in cfg.Juries)
        {
            var t = parNom.GetValueOrDefault(Norm(j.Examiner));
            if (!string.IsNullOrEmpty(j.Examiner) && t is not null && !Disciplines.EstProfFrancais(t))
                warnings.Add($"{j.Examiner} ({t.Matiere}) n'est pas professeur de français : seul un professeur de français peut examiner l'EAF.");
            if (string.IsNullOrEmpty(j.Examiner)) warnings.Add($"Jury de la salle {(string.IsNullOrEmpty(j.Room) ? "?" : j.Room)} sans examinateur.");
        }
        var candidates = CandidatsEaf(eleves).Order(Comparer<Eleve>.Create(ParClasseNom)).ToList();
        var ids = candidates.Select(s => s.Id).ToHashSet();
        var passages = conserver ? cfg.Passages.Where(p => ids.Contains(p.StudentId) && juries.Any(j => j.Id == p.JuryId))
            .Select(p => new PassageEaf { StudentId = p.StudentId, JuryId = p.JuryId, Date = p.Date, Passage = p.Passage }).ToList() : [];
        var done = passages.Select(p => p.StudentId).ToHashSet();
        var taken = passages.Select(p => $"{p.JuryId}|{p.Date}|{p.Passage}").ToHashSet();
        var slotsOf = new Dictionary<string, List<(string Date, string Passage)>>();
        foreach (var j in juries)
            slotsOf[j.Id] = j.Dates.Order(StringComparer.Ordinal).SelectMany(date => times.Select(passage => (date, passage)))
                .Where(s => !taken.Contains($"{j.Id}|{s.date}|{s.passage}")).ToList();
        Enseignant? Examinateur(JuryEaf j) => parNom.GetValueOrDefault(Norm(j.Examiner));
        bool SonProf(JuryEaf j, Eleve s) => Examinateur(j)?.Classes?.Any(c => Norm(c) == Norm(s.Classe)) == true;
        Plage Span(string date, string passage) { var p = M(passage); return new Plage(date, p - cfg.Prep - cfg.AccueilBefore, p + cfg.Passage); }
        bool ExamLibre(JuryEaf j, string date, string passage)
        {
            var t = Examinateur(j);
            var p = M(passage);
            return t is null || ConflitJure(t, new Plage(date, p, p + cfg.Passage), env) is null;
        }
        var todo = candidates.Where(s => !done.Contains(s.Id)).ToList();
        var totalFree = juries.Sum(j => slotsOf.GetValueOrDefault(j.Id)?.Count ?? 0);
        var quota = juries.Count > 0 ? (int)Math.Ceiling(todo.Count / (double)juries.Count) : 0;
        var count = juries.ToDictionary(j => j.Id, _ => 0);
        var unplaced = new List<NonPlaceOral>();
        bool Essayer(Eleve s, JuryEaf j, bool strict)
        {
            if (strict && count.GetValueOrDefault(j.Id) >= quota) return false;
            if (SonProf(j, s)) return false;
            var list = slotsOf.GetValueOrDefault(j.Id) ?? [];
            var i = list.FindIndex(sl => ConflitEcrit(s, Span(sl.Date, sl.Passage), env.Epreuves) is null && ExamLibre(j, sl.Date, sl.Passage));
            if (i < 0) return false;
            var sl = list[i];
            list.RemoveAt(i);
            passages.Add(new PassageEaf { StudentId = s.Id, JuryId = j.Id, Date = sl.Date, Passage = sl.Passage });
            count[j.Id] = count.GetValueOrDefault(j.Id) + 1;
            return true;
        }
        var ji = 0;
        var pending = new List<Eleve>();
        foreach (var s in todo)
        {
            while (ji < juries.Count && count.GetValueOrDefault(juries[ji].Id) >= quota) ji++;
            if (ji < juries.Count && Essayer(s, juries[ji], true)) continue;
            pending.Add(s);
        }
        foreach (var s in pending)
        {
            var ok = juries.Any(j => Essayer(s, j, false));
            if (ok) continue;
            var own = juries.Count > 0 && juries.All(j => SonProf(j, s));
            unplaced.Add(new NonPlaceOral(s.Id, juries.Count == 0 ? "Aucun jury complet (salle, examinateur de français, dates)."
                : own ? "Tous les examinateurs enseignent dans sa classe."
                : totalFree < todo.Count ? "Plus aucun créneau libre : ajoutez un jury ou une date."
                : "Conflit avec un écrit ou indisponibilité de l'examinateur sur les créneaux restants."));
        }
        passages = passages.OrderBy(p => p.JuryId, ComparerFr).ThenBy(p => p.Date, ComparerFr).ThenBy(p => p.Passage, ComparerFr).ToList();
        return new ResultatEaf(passages, unplaced, warnings);
    }

    /* ------------------------------------------------------------------ oral du DNB */

    public static List<Eleve> CandidatsDnb(IEnumerable<Eleve> eleves) => eleves.Where(s => Niveau(s.Classe) == "3e").ToList();
    public static string Langue(Eleve s) => string.IsNullOrEmpty(s.OralLangue) ? "français" : s.OralLangue;

    /// <summary>Groupes et jurys de l'oral du DNB (scheduleDnb).</summary>
    public static ResultatDnb PlanifierDnb(OralDnb cfg, IReadOnlyList<Eleve> eleves, EnvOral env, bool conserverPassages = false, bool conserverJurys = false)
    {
        var warnings = new List<string>();
        var unplaced = new List<NonPlaceOral>();
        var candidates = CandidatsDnb(eleves);
        var ids = candidates.Select(s => s.Id).ToHashSet();
        var parId = new Dictionary<string, Eleve>();
        foreach (var s in eleves) parId.TryAdd(s.Id, s);
        var passages = conserverPassages ? cfg.Passages.Where(p => ids.Contains(p.StudentId)).Select(p => new PassageDnb { StudentId = p.StudentId, Date = p.Date, Creneau = p.Creneau, Room = p.Room }).ToList() : [];
        var done = passages.Select(p => p.StudentId).ToHashSet();
        var size = Math.Max(1, cfg.GroupSize > 0 ? cfg.GroupSize : 4);
        var rooms = cfg.Rooms.Where(r => !string.IsNullOrEmpty(r)).ToList();
        var cells = new List<(string Date, int Creneau, string Room)>();
        foreach (var date in cfg.Dates.Order(StringComparer.Ordinal))
            for (var ci = 0; ci < cfg.Creneaux.Count; ci++)
                foreach (var room in rooms) cells.Add((date, ci, room));
        var fill = new Dictionary<string, int>();
        foreach (var p in passages) { var k = CleJuryDnb(p.Date, p.Creneau, p.Room); fill[k] = fill.GetValueOrDefault(k) + 1; }
        Plage Fen(string date, int ci) => new(date, ci >= 0 && ci < cfg.Creneaux.Count ? M(cfg.Creneaux[ci].Start) : 0, ci >= 0 && ci < cfg.Creneaux.Count ? M(cfg.Creneaux[ci].End) : 0);

        var todo = candidates.Where(s => !done.Contains(s.Id)).Order(Comparer<Eleve>.Create((a, b) =>
        {
            string la = Langue(a), lb = Langue(b);
            var c = (la == "français" ? 1 : 0) - (lb == "français" ? 1 : 0);
            if (c != 0) return c;
            c = Fr(la, lb);
            return c != 0 ? c : ParClasseNom(a, b);
        })).ToList();
        var groupsNeeded = (int)Math.Ceiling(todo.Count / (double)size);
        var target = groupsNeeded > 0 ? (int)Math.Ceiling(todo.Count / (double)groupsNeeded) : size;
        var cursor = 0;
        foreach (var s in todo)
        {
            var placed = false;
            for (var i = cursor; i < cells.Count; i++)
            {
                var c = cells[i];
                var k = CleJuryDnb(c.Date, c.Creneau, c.Room);
                var n = fill.GetValueOrDefault(k);
                if (n >= Math.Min(size, target)) { if (i == cursor) cursor++; continue; }
                if (ConflitEcrit(s, Fen(c.Date, c.Creneau), env.Epreuves) is not null) continue;
                var mates = passages.Where(p => CleJuryDnb(p.Date, p.Creneau, p.Room) == k).Select(p => parId.GetValueOrDefault(p.StudentId)).OfType<Eleve>().ToList();
                var l = Langue(s);
                if (mates.Count > 0 && mates.Any(m => Langue(m) != l && Langue(m) != "français") && l != "français") continue;
                if (mates.Count > 0 && l != "français" && mates.All(m => Langue(m) == "français")) continue;
                passages.Add(new PassageDnb { StudentId = s.Id, Date = c.Date, Creneau = c.Creneau, Room = c.Room });
                fill[k] = n + 1;
                placed = true;
                break;
            }
            if (!placed) unplaced.Add(new NonPlaceOral(s.Id, cells.Count > 0 ? "Plus de place dans les créneaux (ajoutez une date, une salle ou un créneau) ou conflit avec un écrit." : "Aucune date, salle ou créneau défini."));
        }

        // Jurys
        var juries = new Dictionary<string, List<string>>();
        static (string D, int C, string R) Parts(string k) { var p = k.Split('|'); return (p[0], int.TryParse(p.ElementAtOrDefault(1), out var c) ? c : 0, p.ElementAtOrDefault(2) ?? ""); }
        var usedKeys = passages.Select(p => CleJuryDnb(p.Date, p.Creneau, p.Room)).Distinct()
            .Order(Comparer<string>.Create((a, b) =>
            {
                var (da, ca, ra) = Parts(a);
                var (db, cb, rb) = Parts(b);
                var c = Fr(da, db);
                if (c != 0) return c;
                c = ca - cb;
                return c != 0 ? c : FrNum(ra, rb);
            })).ToList();
        var pool = Vivier(env, cfg.Jurors);
        var load = new Dictionary<string, int>();
        var taken = new Dictionary<string, List<Plage>>();
        bool Garder(string k) => conserverJurys && (cfg.Juries.GetValueOrDefault(k) ?? []).Any(x => !string.IsNullOrEmpty(x));
        foreach (var k in usedKeys.Where(Garder))
        {
            var (date, ci, _) = Parts(k);
            juries[k] = [.. cfg.Juries[k]];
            foreach (var n in juries[k]) { Occuper(taken, n, Fen(date, ci)); load[Norm(n)] = Get(load, Norm(n)) + 60; }
        }
        List<string> LanguesDe(string k) => passages.Where(p => CleJuryDnb(p.Date, p.Creneau, p.Room) == k)
            .Select(p => parId.TryGetValue(p.StudentId, out var e) ? Langue(e) : "français").Distinct().Where(l => l != "français").ToList();
        var todoKeys = usedKeys.Where(k => !Garder(k)).Order(Comparer<string>.Create((a, b) =>
        {
            var (da, ca, _) = Parts(a);
            var (db, cb, _) = Parts(b);
            var c = Fr(da, db);
            if (c != 0) return c;
            c = ca - cb;
            return c != 0 ? c : LanguesDe(b).Count - LanguesDe(a).Count;
        })).ToList();
        var juried = new HashSet<string>();
        foreach (var k in todoKeys)
        {
            var (date, ci, room) = Parts(k);
            var cis = k.Split('|')[1];
            var w = Fen(date, ci);
            var dur = w.Fin - w.Debut;
            var langs = LanguesDe(k);
            var reserved = todoKeys.Where(x => x != k && !juried.Contains(x) && x.StartsWith($"{date}|{cis}|", StringComparison.Ordinal)).SelectMany(LanguesDe).ToHashSet();
            var free = pool.Where(t => ConflitJure(t, w, env) is null && !Pris(taken, Nom(t), w)).ToList();
            var prev = juries.GetValueOrDefault(CleJuryDnb(date, ci - 1, room)) ?? [];
            int L(Enseignant t) => Get(load, Norm(Nom(t)));
            int Score(Enseignant t) => L(t) - (prev.Any(n => MemeNom(n, Nom(t))) ? 90 : 0) + (reserved.Any(lang => Disciplines.EnseigneLangue(t, lang)) ? 100000 : 0);
            var chosen = new List<Enseignant>();
            foreach (var lang in langs)
            {
                if (chosen.Count >= 2 || chosen.Any(t => Disciplines.EnseigneLangue(t, lang))) continue;
                var best = free.Where(t => !chosen.Contains(t) && Disciplines.EnseigneLangue(t, lang)).OrderBy(Score).FirstOrDefault();
                if (best is not null) chosen.Add(best);
                else warnings.Add($"{LibelleCreneau(ci < cfg.Creneaux.Count ? cfg.Creneaux[ci] : null)} le {date}, salle {room} : aucun professeur d'{lang} disponible pour le jury.");
            }
            foreach (var t in free.Where(t => !chosen.Contains(t)).OrderBy(Score).ThenBy(t => Nom(t), ComparerFr).Take(2 - chosen.Count).ToList()) chosen.Add(t);
            juries[k] = chosen.Select(Nom).ToList();
            foreach (var t in chosen) { Occuper(taken, Nom(t), w); load[Norm(Nom(t))] = L(t) + dur; }
            if (chosen.Count < 2) warnings.Add($"{LibelleCreneau(ci < cfg.Creneaux.Count ? cfg.Creneaux[ci] : null)} le {date}, salle {room} : {chosen.Count} juré(s) disponible(s) sur 2.");
            juried.Add(k);
        }
        passages = passages.OrderBy(p => p.Date, ComparerFr).ThenBy(p => p.Creneau).ThenBy(p => p.Room, ComparerFrNum).ToList();
        return new ResultatDnb(passages, juries, unplaced, warnings);
    }
}
