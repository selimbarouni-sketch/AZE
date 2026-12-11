using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Règles de calcul des horaires de l'ancien module d'oraux (OralRules).</summary>
public sealed record ReglesOral
{
    public string? DebutMidi { get; init; } = "12:00";
    public string? FinMidi { get; init; } = "13:30";
    /// <summary>Pause du jury après N passages consécutifs (0 = jamais).</summary>
    public int PauseTous { get; init; }
    public int DureePause { get; init; } = 10;
    /// <summary>alphabetique, classe ou liste.</summary>
    public string Ordre { get; init; } = "classe";
    /// <summary>parallele ou sequentiel.</summary>
    public string Remplissage { get; init; } = "parallele";
    public bool EviterSonProf { get; init; } = true;
    public bool ConserverPlaces { get; init; }
}

public sealed record EntreeOral(List<Epreuve> Epreuves, List<Enseignant> Enseignants, Dictionary<string, List<Occupe>> Occupations);
public sealed record ResultatOral(List<JuryOral> Juries, int Places, List<(Eleve Eleve, string Motif)> NonPlaces, int CreneauxLibres);
public sealed record ResultatDeplacement(bool Ok, List<JuryOral>? Juries = null, string? Motif = null);

/// <summary>Planification de l'ancien module d'oraux (src/domain/orals.ts), reprise à l'identique.</summary>
public static class OrauxAnciens
{
    private static int M(string? t) => Inscriptions.MinutesSur(t);

    /// <summary>Créneaux de passage d'une journée (generateDaySlots).</summary>
    public static List<CreneauJury> CreneauxJour(ConfigOrale cfg, ReglesOral r, string date)
    {
        var slots = new List<CreneauJury>();
        var passage = Math.Max(1, cfg.DurationPassage);
        var gap = cfg.BreakTime;
        var dayEnd = M(cfg.EndTime);
        int? ls = string.IsNullOrEmpty(r.DebutMidi) ? null : M(r.DebutMidi);
        int? le = string.IsNullOrEmpty(r.FinMidi) ? null : M(r.FinMidi);
        var t = M(cfg.StartTime) + cfg.DurationPrep;
        var consecutive = 0;
        while (t + passage <= dayEnd)
        {
            if (ls is not null && le is not null && le > ls && t < le && t + passage > ls)
            {
                t = le.Value;
                consecutive = 0;
                continue;
            }
            slots.Add(new CreneauJury { Date = date, Start = OrauxExamen.Fmt(t), End = OrauxExamen.Fmt(t + passage) });
            t += passage + gap;
            consecutive++;
            if (r.PauseTous > 0 && consecutive >= r.PauseTous) { t += r.DureePause; consecutive = 0; }
        }
        return slots;
    }

    /// <summary>Candidats concernés par le type d'oral (oralCandidates).</summary>
    public static List<Eleve> Candidats(IEnumerable<Eleve> eleves, ConfigOrale cfg) => eleves.Where(s =>
    {
        var level = Niveaux.Rang(s.Classe);
        return cfg.Type switch { "Français" => level == 20, "DNB" => level == 10, "Grand Oral" => level == 30, _ => true };
    }).ToList();

    /// <summary>Ordre de passage (orderCandidates).</summary>
    public static List<Eleve> Ordonner(IEnumerable<Eleve> eleves, string ordre)
    {
        if (ordre == "liste") return eleves.ToList();
        return eleves.Order(Comparer<Eleve>.Create((a, b) =>
        {
            var c = ordre == "classe" ? OrauxExamen.FrNum(a.Classe, b.Classe) : 0;
            if (c != 0) return c;
            c = OrauxExamen.Fr(a.Nom, b.Nom);
            return c != 0 ? c : OrauxExamen.Fr(a.Prenom, b.Prenom);
        })).ToList();
    }

    /// <summary>Motif empêchant de placer ce candidat sur ce créneau de ce jury (oralSlotConflict), ou null.</summary>
    public static string? Conflit(Eleve s, JuryOral jury, CreneauJury slot, ConfigOrale cfg, EntreeOral input, ReglesOral r)
    {
        int start = M(slot.Start), end = M(slot.End);
        var spanDebut = start - cfg.DurationPrep;
        foreach (var exam in input.Epreuves)
            if (Inscriptions.FenetresCandidat(s, exam).Any(x => x.Date == slot.Date && Math.Max(x.Debut, spanDebut) < Math.Min(x.Fin, end)))
                return $"Épreuve écrite simultanée : {exam.Nom}";
        if (!string.IsNullOrEmpty(jury.Specialty))
        {
            var specs = new[] { s.Specialite1, s.Specialite2, s.Specialite }.Select(x => Surveillance.Norm(x ?? "")).ToList();
            if (!specs.Contains(Surveillance.Norm(jury.Specialty))) return $"Jury réservé à la spécialité {jury.Specialty}";
        }
        foreach (var name in jury.Teachers)
        {
            var t = input.Enseignants.FirstOrDefault(x => Surveillance.Norm($"{x.Nom} {x.Prenom}") == Surveillance.Norm(name));
            if (t is null) continue;
            if (r.EviterSonProf && t.Classes?.Any(c => Surveillance.Norm(c) == Surveillance.Norm(s.Classe)) == true)
                return $"{name} enseigne dans la classe {s.Classe}";
            var a = Surveillance.RegleDisponibilite(t, slot.Date, start, end);
            if (a is not null) return $"{name} : {a}";
            var b = input.Occupations.GetValueOrDefault(Surveillance.Norm(name))?.FirstOrDefault(x => x.Date == slot.Date && Math.Max(x.Debut, start) < Math.Min(x.Fin, end));
            if (b is not null) return $"{name} : déjà occupé ({b.Libelle})";
        }
        return null;
    }

    /// <summary>Construit les créneaux puis attribue les candidats (scheduleOrals). Ne modifie pas la configuration reçue.</summary>
    public static ResultatOral Planifier(IEnumerable<Eleve> eleves, ConfigOrale cfg, EntreeOral input, ReglesOral r, bool regenerer = true)
    {
        var juries = cfg.Juries.Select(j =>
        {
            var c = j.Copie();
            c.Slots = regenerer && !r.ConserverPlaces
                ? cfg.Dates.SelectMany(d => CreneauxJour(cfg, r, d)).ToList()
                : j.Slots.Select(s => new CreneauJury { Date = s.Date, Start = s.Start, End = s.End, StudentId = r.ConserverPlaces ? s.StudentId : null }).ToList();
            return c;
        }).ToList();
        var placed = new HashSet<string>();
        foreach (var j in juries) foreach (var s in j.Slots) if (!string.IsNullOrEmpty(s.StudentId)) placed.Add(s.StudentId);
        var free = new List<(int J, int S)>();
        for (var j = 0; j < juries.Count; j++)
            for (var s = 0; s < juries[j].Slots.Count; s++)
                if (string.IsNullOrEmpty(juries[j].Slots[s].StudentId)) free.Add((j, s));
        if (r.Remplissage == "parallele")
            free = free.Order(Comparer<(int J, int S)>.Create((a, b) =>
            {
                CreneauJury A = juries[a.J].Slots[a.S], B = juries[b.J].Slots[b.S];
                var c = OrauxExamen.Fr(A.Date, B.Date);
                if (c != 0) return c;
                c = M(A.Start) - M(B.Start);
                return c != 0 ? c : a.J - b.J;
            })).ToList();
        var unplaced = new List<(Eleve, string)>();
        foreach (var st in Ordonner(eleves, r.Ordre))
        {
            if (placed.Contains(st.Id)) continue;
            var last = "Plus aucun créneau libre : ajouter un jury, une date ou élargir les horaires.";
            var idx = free.FindIndex(x =>
            {
                var reason = Conflit(st, juries[x.J], juries[x.J].Slots[x.S], cfg, input, r);
                if (reason is not null) last = reason;
                return reason is null;
            });
            if (idx == -1) { unplaced.Add((st, last)); continue; }
            var (jj, ss) = free[idx];
            free.RemoveAt(idx);
            juries[jj].Slots[ss].StudentId = st.Id;
            placed.Add(st.Id);
        }
        return new ResultatOral(juries, placed.Count, unplaced, free.Count);
    }

    /// <summary>Déplace (ou échange) un candidat vers un créneau (moveOralCandidate).</summary>
    public static ResultatDeplacement Deplacer(List<JuryOral> juries, string studentId, string versJury, int versCreneau,
        IReadOnlyList<Eleve> eleves, ConfigOrale cfg, EntreeOral input, ReglesOral r)
    {
        var next = juries.Select(j => j.Copie()).ToList();
        var target = next.FirstOrDefault(j => j.Id == versJury);
        if (target is null || versCreneau < 0 || versCreneau >= target.Slots.Count) return new(false, Motif: "Créneau introuvable.");
        var student = eleves.FirstOrDefault(s => s.Id == studentId);
        if (student is null) return new(false, Motif: "Candidat introuvable.");
        (JuryOral Jury, int Idx)? origin = null;
        foreach (var j in next) for (var i = 0; i < j.Slots.Count; i++) if (j.Slots[i].StudentId == studentId) origin = (j, i);
        var displaced = target.Slots[versCreneau].StudentId;
        var c1 = Conflit(student, target, target.Slots[versCreneau], cfg, input, r);
        if (c1 is not null) return new(false, Motif: $"{student.Nom} {student.Prenom} : {c1}");
        if (!string.IsNullOrEmpty(displaced) && displaced != studentId)
        {
            var other = eleves.FirstOrDefault(s => s.Id == displaced);
            if (origin is null) return new(false, Motif: "Créneau occupé : choisir un créneau libre ou un candidat déjà planifié pour un échange.");
            var o = origin.Value;
            if (other is not null)
            {
                var c2 = Conflit(other, o.Jury, o.Jury.Slots[o.Idx], cfg, input, r);
                if (c2 is not null) return new(false, Motif: $"Échange impossible – {other.Nom} {other.Prenom} : {c2}");
            }
            o.Jury.Slots[o.Idx].StudentId = displaced;
        }
        else if (origin is { } o2) o2.Jury.Slots[o2.Idx].StudentId = null;
        target.Slots[versCreneau].StudentId = studentId;
        return new(true, next);
    }
}
