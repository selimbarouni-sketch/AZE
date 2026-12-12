using System.Text.Json.Nodes;
using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Dérogation motivée à un contrôle bloquant (session.derogations du site).</summary>
public sealed record Derogation(string CheckId, string Justification, string Par, string Le);

/// <summary>Groupe de contrôles (CheckGroup) : bloquant ou d'avertissement, avec ses problèmes.</summary>
public sealed class GroupeControle
{
    public required string Id { get; init; }
    public required string Libelle { get; init; }
    /// <summary>« bloquant » ou « avertissement ».</summary>
    public required string Gravite { get; init; }
    public List<string> Problemes { get; init; } = [];
    public Derogation? Derogation { get; init; }
    public bool Bloquant => Gravite == Controles.Bloquant;
    public bool Conforme => Problemes.Count == 0;
}

/// <summary>Données de la session active pour les contrôles (PlanningContext et SessionMeta du site).</summary>
public sealed class EntreeControles
{
    public required ContexteSurveillance Contexte { get; init; }
    /// <summary>Libellé de chaque session (clé → libellé), pour nommer les autres sessions.</summary>
    public Dictionary<string, string> Libelles { get; init; } = [];
    public int SeuilPap { get; init; } = Repartition.SeuilParDefaut;
    public int MinSurvParSalle { get; init; } = 2;
    /// <summary>Candidats de l'oral de stage (table StageCandidats).</summary>
    public List<CandidatStage> CandidatsStage { get; init; } = [];
    public List<Derogation> Derogations { get; init; } = [];
    /// <summary>documentsGeneratedAt : type de document → date.</summary>
    public JsonObject? DocumentsGeneres { get; init; }
    /// <summary>generatedFingerprints, s'il existe.</summary>
    public Empreintes? EmpreintesGenerees { get; init; }
}

/// <summary>
/// Contrôles de cohérence et « Contrôle avant publication » (src/domain/checks.ts), repris à l'identique.
/// La publication n'est possible que si chaque groupe bloquant est vide ou a fait l'objet d'une dérogation motivée.
/// </summary>
public static class Controles
{
    public const string Bloquant = "bloquant", Avertissement = "avertissement";

    private static string N(string? s) => Surveillance.Norm(s);
    private static string Hm(int m) => Inscriptions.FmtMin(m);
    private static string NiveauLibelle(string? l) => l is null ? "classe non reconnue" : Niveaux.Libelle(l);
    private static bool Chevauche(string d1, int s1, int e1, string d2, int s2, int e2) => d1 == d2 && Math.Max(s1, s2) < Math.Min(e1, e2);

    private sealed record Plage(string Date, int Debut, int Fin, string Libelle);

    /// <summary>Exécute tous les contrôles (runChecks).</summary>
    public static List<GroupeControle> Executer(EntreeControles e)
    {
        var c = e.Contexte;
        var v = c.Session;
        var groups = new List<GroupeControle>();
        void Push(string id, string label, string severity, List<string> issues)
        {
            var d = e.Derogations.FirstOrDefault(x => x.CheckId == id);
            groups.Add(new GroupeControle { Id = id, Libelle = label, Gravite = severity, Problemes = issues, Derogation = d is not null && issues.Count > 0 ? d : null });
        }
        var rooms = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        var roomByName = new Dictionary<string, Salle>();
        foreach (var r in c.Salles) roomByName.TryAdd(r.Nom, r);
        var studentsById = new Dictionary<string, Eleve>();
        foreach (var s in v.Eleves) studentsById.TryAdd(s.Id, s);

        // 1. Horaires des épreuves
        Push("horaires", "Toutes les épreuves ont une date, un horaire et une durée", Bloquant,
            v.Epreuves.Where(x => string.IsNullOrEmpty(x.Date) || string.IsNullOrEmpty(x.Heure) || !(x.DureeStd > 0) || x.DureeTT < x.DureeStd)
                .Select(x => $"{(string.IsNullOrEmpty(x.Nom) ? "(sans nom)" : x.Nom)} : {(string.IsNullOrEmpty(x.Date) ? "date manquante" : string.IsNullOrEmpty(x.Heure) ? "heure manquante" : !(x.DureeStd > 0) ? "durée manquante" : "durée tiers-temps inférieure à la durée standard")}").ToList());

        // 2. Affectation des candidats
        var unassigned = new List<string>();
        foreach (var s in v.Eleves)
            foreach (var exam in v.Epreuves)
            {
                if (Inscriptions.FenetresCandidat(s, exam).Count == 0) continue;
                var seat = Inscriptions.SalleDe(s.Id, exam, rooms);
                if (string.IsNullOrEmpty(seat)) unassigned.Add($"{s.Nom} {s.Prenom} ({s.Classe}) : aucune salle pour {exam.Nom}");
                else if (!roomByName.ContainsKey(seat)) unassigned.Add($"{s.Nom} {s.Prenom} : salle « {seat} » inexistante ({exam.Nom})");
            }
        Push("affectation", "Tous les candidats inscrits sont affectés à une salle", Bloquant, unassigned);

        // 3. Capacité et niveaux des salles, au créneau près, toutes sessions confondues
        var occ = Repartition.OccupationSession(new VueSession(v.Nom, v.Eleves, v.Epreuves, v.Distribution, v.ParEpreuve));
        var others = new Dictionary<string, List<Occupation>>();
        foreach (var o in c.Autres)
        {
            var label = e.Libelles.TryGetValue(o.Nom, out var lb) && !string.IsNullOrEmpty(lb) ? lb : o.Nom;
            foreach (var (room, list) in Repartition.OccupationSession(new VueSession(label, o.Eleves, o.Epreuves, o.Distribution, o.ParEpreuve)))
            {
                if (!others.TryGetValue(room, out var l)) others[room] = l = [];
                l.AddRange(list);
            }
        }
        var capacity = new List<string>();
        var mixing = new List<string>();
        var seenMix = new HashSet<string>();
        foreach (var (room, mine) in occ)
        {
            roomByName.TryGetValue(room, out var r);
            var all = mine.Concat(others.GetValueOrDefault(room) ?? []).ToList();
            foreach (var date in mine.Select(o => o.Date).Distinct())
            {
                var day = all.Where(o => o.Date == date).ToList();
                var (peak, at) = Inscriptions.PicOccupation(day.Select(o => (o.Debut, o.Fin)));
                if (r is not null && peak > r.Capacite)
                {
                    var fromOthers = day.Any(o => o.Session != v.Nom && o.Debut <= at && at < o.Fin);
                    capacity.Add($"{room} le {date} à {Hm(at)} : {peak} candidats pour {r.Capacite} places{(fromOthers ? " (avec une autre session)" : "")}");
                }
                foreach (var o in mine.Where(o => o.Date == date))
                {
                    var clash = day.FirstOrDefault(x => x.Niveau != o.Niveau && x.Debut < o.Fin && o.Debut < x.Fin);
                    var key = $"{room}|{date}|{o.Niveau}|{clash?.Niveau}|{clash?.Session}";
                    if (clash is not null && seenMix.Add(key))
                        mixing.Add($"{room} le {date} à {Hm(Math.Max(o.Debut, clash.Debut))} : {NiveauLibelle(o.Niveau)} et {NiveauLibelle(clash.Niveau)}{(clash.Session != v.Nom ? $" (session {clash.Session})" : "")} en même temps");
                }
            }
        }
        Push("capacite", "Les salles respectent leur capacité (toutes sessions confondues)", Bloquant, capacity);
        Push("niveaux", "Jamais deux niveaux dans une même salle au même moment", Bloquant, mixing);

        // 3 bis. Salles choisies pour chaque niveau
        var wrongRoom = new List<string>();
        foreach (var s in v.Eleves)
        {
            var r = rooms.TryGetValue(s.Id, out var rn) && roomByName.TryGetValue(rn, out var x) ? x : null;
            var l = Niveaux.De(s.Classe);
            if (r is not null && l is not null && !Repartition.SallesDuNiveau(c.Salles, l).Any(y => ReferenceEquals(y, r) || y.Nom == r.Nom))
                wrongRoom.Add($"{s.Nom} {s.Prenom} ({s.Classe}) en salle {r.Nom}, non choisie pour le niveau {Niveaux.Libelle(l)}");
        }
        Push("salles-niveau", "Chaque élève est dans une salle choisie pour son niveau", Bloquant, wrongRoom);

        // 4. Élèves à aménagements : salle séparée à partir du seuil
        var seuil = e.SeuilPap;
        var pap = new List<string>();
        var candidats = v.Eleves.Where(s => v.Epreuves.Any(x => Inscriptions.FenetresCandidat(s, x).Count > 0)).ToList();
        var byLevel = new Dictionary<string, List<Eleve>>();
        foreach (var s in candidats)
        {
            var l = Niveaux.De(s.Classe) ?? "?";
            if (!byLevel.TryGetValue(l, out var list)) byLevel[l] = list = [];
            list.Add(s);
        }
        foreach (var (l, list) in byLevel)
        {
            var amen = list.Where(Inscriptions.EstAmenage).ToList();
            if (amen.Count < seuil) continue;
            foreach (var s in amen)
            {
                if (!rooms.TryGetValue(s.Id, out var room)) continue;
                var mates = (v.Distribution.GetValueOrDefault(room) ?? []).Select(id => studentsById.GetValueOrDefault(id)).Where(x => x is not null && !Inscriptions.EstAmenage(x)).ToList();
                if (mates.Count > 0)
                    pap.Add($"{s.Nom} {s.Prenom} ({s.Classe}) compose en {room} avec {mates.Count} élève(s) sans aménagement alors que le niveau {(l == "?" ? "" : Niveaux.Libelle(l))} compte {amen.Count} élèves à aménagements (seuil {seuil})");
            }
        }
        foreach (var s in v.Eleves)
        {
            var r = rooms.TryGetValue(s.Id, out var rn) && roomByName.TryGetValue(rn, out var x) ? x : null;
            if (r is not null && !Inscriptions.EstAmenage(s) && (r.IsTT || r.IsAmen)) pap.Add($"{s.Nom} {s.Prenom} (sans aménagement) en salle aménagée {r.Nom}");
        }
        Push("amenagements", $"Élèves à aménagements en salle séparée à partir de {seuil} par niveau", Avertissement, pap);

        // 5. Candidats : pas deux épreuves simultanées (écrits et oraux)
        var oralConfig = OrauxJson.Config(v.OralConfig);
        var studentOverlaps = new List<string>();
        var oralSpan = new Dictionary<string, Plage>();
        foreach (var j in oralConfig?.Juries ?? [])
            foreach (var sl in j.Slots)
                if (!string.IsNullOrEmpty(sl.StudentId))
                    oralSpan[sl.StudentId] = new Plage(sl.Date, Inscriptions.MinutesSur(sl.Start) - oralConfig!.DurationPrep, Inscriptions.MinutesSur(sl.End), $"oral ({j.Name})");
        foreach (var s in v.Eleves)
        {
            var ws = v.Epreuves.SelectMany(x => Inscriptions.FenetresCandidat(s, x).Select(w => new Plage(w.Date, w.Debut, w.Fin, x.Nom))).ToList();
            if (oralSpan.TryGetValue(s.Id, out var o)) ws.Add(o);
            for (var i = 0; i < ws.Count; i++)
                for (var k = i + 1; k < ws.Count; k++)
                    if (ws[i].Libelle != ws[k].Libelle && Chevauche(ws[i].Date, ws[i].Debut, ws[i].Fin, ws[k].Date, ws[k].Debut, ws[k].Fin))
                        studentOverlaps.Add($"{s.Nom} {s.Prenom} : {ws[i].Libelle} et {ws[k].Libelle} le {ws[i].Date} se chevauchent");
        }
        Push("candidats-simultanes", "Aucun candidat n'a deux épreuves simultanées", Bloquant, studentOverlaps);

        // 6. Couverture des surveillances
        var needs = Surveillance.Besoins(c);
        var minSurv = e.MinSurvParSalle;
        var fewSurv = new Dictionary<string, int>();
        foreach (var n in needs.Where(n => !n.Volant))
        {
            var k = $"{n.ExamIdx}|{n.Salle}|{(n.Type == TypeCreneau.Tt ? "tt" : "std")}|{n.SlotIdx}";
            fewSurv[k] = fewSurv.GetValueOrDefault(k) + 1;
        }
        var under = new List<string>();
        foreach (var (k, count) in fewSurv)
        {
            if (count >= minSurv) continue;
            var p = k.Split('|');
            var idx = int.Parse(p[0]);
            under.Add($"{(idx >= 0 && idx < v.Epreuves.Count ? v.Epreuves[idx].Nom : "")} – salle {p[1]} : {count} surveillant(s) prévu(s), {minSurv} exigés");
        }
        Push("surveillants-min", $"Au moins {minSurv} surveillants par salle", Bloquant, under.Distinct().ToList());
        var needsByKey = new Dictionary<string, Poste>();
        foreach (var n in needs) needsByKey[n.Cle] = n;
        bool Pourvu(string key) => v.Planning.TryGetValue(key, out var nm) && !string.IsNullOrEmpty(nm);
        Push("couverture", "Toutes les salles ont leurs surveillants", Bloquant,
            needs.Where(n => !n.Volant && !Pourvu(n.Cle)).Select(n => $"{n.Epreuve} – salle {n.Salle}{(n.Type == TypeCreneau.Tt ? " (TT)" : "")} le {n.Date} {Hm(n.Debut)}-{Hm(n.Fin)} : poste {n.Numero + 1} vacant").ToList());
        Push("volants", "Les postes de volants sont pourvus", Avertissement,
            needs.Where(n => n.Volant && !Pourvu(n.Cle)).Select(n => $"{n.Epreuve} le {n.Date} {Hm(n.Debut)} : volant {n.Numero + 1} vacant").ToList());

        // 7. Enseignants : double affectation, disponibilités, règles
        var ext = Surveillance.OccupationsExternes(c);
        var byTeacher = new Dictionary<string, List<(string Key, string Date, int Debut, int Fin, string Libelle, int ExamIdx)>>();
        foreach (var (key, name) in v.Planning)
        {
            if (string.IsNullOrEmpty(name)) continue;
            var w = Surveillance.FenetreCle(key, v, needsByKey);
            if (w is null) continue;
            var k = N(name);
            if (!byTeacher.TryGetValue(k, out var l)) byTeacher[k] = l = [];
            l.Add((key, w.Date, w.Debut, w.Fin, $"{w.Epreuve} ({w.Salle ?? "volant"})", w.ExamIdx));
        }
        var teacherOverlaps = new List<string>();
        var availability = new List<string>();
        var rules = new List<string>();
        var ownDiscipline = new List<string>();
        var teachersByName = new Dictionary<string, Enseignant>();
        foreach (var t in c.Enseignants) teachersByName[N(Surveillance.NomEnseignant(t))] = t;
        var minBreak = c.PauseMin ?? 0;
        foreach (var (k, list) in byTeacher)
        {
            teachersByName.TryGetValue(k, out var t);
            var display = t is not null ? Surveillance.NomEnseignant(t) : k;
            if (t is null) rules.Add($"« {display} » n'existe pas dans la liste des enseignants");
            for (var i = 0; i < list.Count; i++)
            {
                for (var j = i + 1; j < list.Count; j++)
                {
                    if (Chevauche(list[i].Date, list[i].Debut, list[i].Fin, list[j].Date, list[j].Debut, list[j].Fin))
                        teacherOverlaps.Add($"{display} : {list[i].Libelle} et {list[j].Libelle} le {list[i].Date}");
                    else if (minBreak > 0 && list[i].Date == list[j].Date && Math.Max(list[i].Debut - list[j].Fin, list[j].Debut - list[i].Fin) < minBreak)
                        rules.Add($"{display} : pause inférieure à {minBreak} min entre {list[i].Libelle} et {list[j].Libelle}");
                }
                foreach (var b in (ext.GetValueOrDefault(k) ?? []).Where(b => Chevauche(b.Date, b.Debut, b.Fin, list[i].Date, list[i].Debut, list[i].Fin)))
                    teacherOverlaps.Add($"{display} : {list[i].Libelle} pendant {b.Libelle}");
                if (t is not null)
                {
                    var a = Surveillance.RegleDisponibilite(t, list[i].Date, list[i].Debut, list[i].Fin);
                    if (a is not null) availability.Add($"{display} : {list[i].Libelle} le {list[i].Date} – {a}");
                    var sr = needsByKey.TryGetValue(list[i].Key, out var need) ? Surveillance.ConflitDiscipline(t, Surveillance.DisciplinesPoste(v, need, rooms)) : null;
                    if (sr is not null) ownDiscipline.Add($"{display} : {list[i].Libelle} le {list[i].Date} – {sr}");
                }
            }
            if (t?.MaxSurveillances is { } max && list.Count > max) rules.Add($"{display} : {list.Count} surveillances pour un maximum de {max}");
        }
        Push("enseignants-simultanes", "Aucun enseignant n'est affecté à deux endroits en même temps", Bloquant, teacherOverlaps);
        Push("disponibilites", "Les disponibilités des enseignants sont respectées", Bloquant, availability);
        Push("discipline", "Aucun professeur ne surveille une épreuve de sa propre discipline", Bloquant, ownDiscipline);
        Push("regles", "Règles d'établissement (pauses, maximum de surveillances)", Avertissement, rules);

        // 7 bis. Spécialités de Terminale renseignées quand les épreuves « Spécialité 1/2 » existent
        var speSlots = v.Epreuves.Select(x => x.NumeroSpecialite).Where(x => x is 1 or 2).Select(x => x!.Value).Distinct().ToList();
        if (speSlots.Count > 0)
        {
            bool Manque(Eleve s, int n) => string.IsNullOrEmpty(n == 1 ? s.Specialite1 : s.Specialite2);
            Push("specialites", "Chaque élève de Terminale a ses spécialités renseignées", Bloquant,
                v.Eleves.Where(s => Niveaux.De(s.Classe) == Niveaux.Terminale).Where(s => speSlots.Any(n => Manque(s, n)))
                    .Select(s => $"{s.Nom} {s.Prenom} ({s.Classe}) : spécialité {string.Join(" et ", speSlots.Where(n => Manque(s, n)))} manquante").ToList());
        }

        // 8 bis. Oraux par examen
        foreach (var g in ControlesOraux(e, rooms, needs)) Push(g.Id, g.Libelle, g.Gravite, g.Problemes);

        // 8. Oraux (ancien module)
        if (oralConfig is { Juries.Count: > 0 })
        {
            var placed = oralConfig.Juries.SelectMany(j => j.Slots).Select(s => s.StudentId).Where(x => !string.IsNullOrEmpty(x)).ToHashSet();
            Push("oraux", "Tous les candidats à l'oral ont un créneau", Avertissement,
                OrauxAnciens.Candidats(v.Eleves, oralConfig).Where(s => !placed.Contains(s.Id)).Select(s => $"{s.Nom} {s.Prenom} ({s.Classe}) sans créneau d'oral").ToList());
        }

        // 9. Documents
        var docs = new List<string>();
        if (e.DocumentsGeneres?["convocations-eleves"] is null || Surveillance.Txt(e.DocumentsGeneres["convocations-eleves"]).Length == 0) docs.Add("Convocations des candidats non générées");
        if (e.DocumentsGeneres?["convocations-surveillants"] is null || Surveillance.Txt(e.DocumentsGeneres["convocations-surveillants"]).Length == 0) docs.Add("Convocations des surveillants non générées");
        if (e.EmpreintesGenerees is not null)
        {
            var obs = Convocations.Obsoletes(e.EmpreintesGenerees, Convocations.Calculer(c));
            if (obs.Eleves.Count > 0) docs.Add($"{obs.Eleves.Count} convocation(s) candidat à (re)générer : contenu modifié ou jamais généré");
            if (obs.Enseignants.Count > 0) docs.Add($"{obs.Enseignants.Count} convocation(s) surveillant à (re)générer : contenu modifié ou jamais généré");
        }
        Push("documents", "Les documents nécessaires ont été générés et sont à jour", Bloquant, docs);

        return groups;
    }

    private sealed record Brut(string Id, string Libelle, string Gravite, List<string> Problemes);

    /// <summary>Contrôles des oraux de stage, d'EAF et de DNB (oralChecks).</summary>
    private static List<Brut> ControlesOraux(EntreeControles e, Dictionary<string, string> rooms, List<Poste> needs)
    {
        var c = e.Contexte;
        var v = c.Session;
        var output = new List<Brut>();
        var o = v.Oraux;
        if (o is null) return output;
        var byName = new Dictionary<string, Enseignant>();
        foreach (var t in c.Enseignants) byName[N(Surveillance.NomEnseignant(t))] = t;
        string Sname(string id) => v.Eleves.FirstOrDefault(x => x.Id == id) is { } s ? $"{s.Nom} {s.Prenom} ({s.Classe})" : $"élève retiré ({id})";

        // Examinateurs : existence, disponibilité, emploi du temps (stage), double réservation entre oraux
        var duties = Oraux.Missions(o);
        var unknown = new List<string>();
        var avail = new List<string>();
        foreach (var d in duties)
        {
            if (!byName.TryGetValue(N(d.Nom), out var t))
            {
                var m = $"« {d.Nom} » ({Oraux.Libelles[d.Type]}) n'existe pas dans la liste des enseignants";
                if (!unknown.Contains(m)) unknown.Add(m);
                continue;
            }
            var a = Surveillance.RegleDisponibilite(t, d.Date, d.Debut, d.Fin);
            if (a is not null) avail.Add($"{d.Nom} : {Oraux.Libelles[d.Type]} le {d.Date} {Hm(d.Debut)} – {a}");
            if (d.Type == "stage")
            {
                var wd = JourSemaine(d.Date);
                var cr = (t.Edt ?? []).FirstOrDefault(x => x.Weekday == wd && Math.Max(Inscriptions.MinutesSur(x.Start), d.Debut) < Math.Min(Inscriptions.MinutesSur(x.End), d.Fin));
                if (cr is not null) avail.Add($"{d.Nom} : oral de stage le {d.Date} {Hm(d.Debut)} pendant un cours ({cr.Start}-{cr.End}{(string.IsNullOrEmpty(cr.Label) ? "" : $" {cr.Label}")})");
            }
        }
        var dbl = new List<string>();
        var seen = new HashSet<string>();
        var byTeacher = new Dictionary<string, List<MissionOral>>();
        foreach (var d in duties)
        {
            var k = N(d.Nom);
            if (!byTeacher.TryGetValue(k, out var l)) byTeacher[k] = l = [];
            l.Add(d);
        }
        foreach (var list0 in byTeacher.Values)
        {
            var list = list0.OrderBy(x => x.Date, StringComparer.Ordinal).ThenBy(x => x.Debut).ToList();
            for (var i = 0; i < list.Count; i++)
                for (var j = i + 1; j < list.Count && list[j].Date == list[i].Date && list[j].Debut < list[i].Fin; j++)
                {
                    var a = list[i]; var b = list[j];
                    if (a.Type == b.Type && a.Salle == b.Salle && a.Debut == b.Debut) continue; // même jury
                    var key = $"{N(a.Nom)}|{a.Date}|{a.Debut}|{b.Debut}";
                    if (!seen.Add(key)) continue;
                    dbl.Add($"{a.Nom} : {a.Libelle} et {b.Libelle} le {a.Date} à {Hm(Math.Max(a.Debut, b.Debut))}");
                }
        }
        // Surveillances de la session et jurys de l'ancien module pendant un oral
        var sansOraux = new ContexteSurveillance
        {
            Session = new VueSurveillance
            {
                Nom = v.Nom, Eleves = v.Eleves, Epreuves = v.Epreuves, Distribution = v.Distribution, ParEpreuve = v.ParEpreuve, Planning = v.Planning,
                Verrous = v.Verrous, Oraux = null, OralConfig = v.OralConfig,
            },
            Salles = c.Salles, Enseignants = c.Enseignants, NbSurv = c.NbSurv, NbVolants = c.NbVolants, PauseMin = c.PauseMin,
            Autres = c.Autres, RangSession = c.RangSession,
        };
        var ext = Surveillance.OccupationsExternes(sansOraux);
        var needsByKey = new Dictionary<string, Poste>();
        foreach (var n in needs) needsByKey[n.Cle] = n;
        foreach (var (key, name) in v.Planning)
        {
            var w = string.IsNullOrEmpty(name) ? null : Surveillance.FenetreCle(key, v, needsByKey);
            if (w is null) continue;
            var k = N(name);
            if (!ext.TryGetValue(k, out var l)) ext[k] = l = [];
            l.Add(new Occupe(w.Date, w.Debut, w.Fin, $"surveillance {w.Epreuve} ({w.Salle ?? "volant"})"));
        }
        foreach (var d in duties)
            foreach (var b in (ext.GetValueOrDefault(N(d.Nom)) ?? []).Where(b => Chevauche(b.Date, b.Debut, b.Fin, d.Date, d.Debut, d.Fin)))
                dbl.Add($"{d.Nom} : {d.Libelle} le {d.Date} à {Hm(d.Debut)} pendant {b.Libelle}");
        output.Add(new("oraux-examinateurs", "Examinateurs d'oral : connus, disponibles, jamais à deux endroits", Bloquant, [.. unknown, .. avail, .. dbl.Distinct()]));

        // Salles d'oral occupées par un écrit au même moment
        var written = Repartition.OccupationSession(new VueSession(v.Nom, v.Eleves, v.Epreuves, v.Distribution, v.ParEpreuve));
        var roomClash = new List<string>();
        foreach (var d in duties)
            if ((written.GetValueOrDefault(d.Salle) ?? []).Any(w => Chevauche(w.Date, w.Debut, w.Fin, d.Date, d.Debut, d.Fin)))
            {
                var m = $"Salle {d.Salle} : {d.Libelle} le {d.Date} à {Hm(d.Debut)} alors qu'un écrit s'y déroule";
                if (!roomClash.Contains(m)) roomClash.Add(m);
            }
        if (roomClash.Count > 0) output.Add(new("oraux-salles", "Les salles d'oral ne sont pas occupées par un écrit", Bloquant, roomClash));

        // Candidats : oral pendant un écrit
        var clash = new List<string>();
        foreach (var s in v.Eleves)
            foreach (var p in Convocations.PassagesOraux(o, s.Id))
            {
                var from = p.Accueil ?? p.Debut;
                foreach (var ex in v.Epreuves)
                    foreach (var _ in Inscriptions.FenetresCandidat(s, ex).Where(w => Chevauche(w.Date, w.Debut, w.Fin, p.Date, from, p.Fin)))
                        clash.Add($"{Sname(s.Id)} : {Oraux.Libelles[p.Type]} le {p.Date} à {Hm(p.Debut)} pendant l'écrit « {ex.Nom} »");
            }

        // Oral de stage
        if (o["stage"] is JsonObject || e.CandidatsStage.Count > 0)
        {
            var st = OrauxJson.Stage(o["stage"], e.CandidatsStage);
            if (st.Candidates.Count > 0 || st.Passages.Count > 0)
            {
                var placed = st.Passages.Select(p => p.CandidateId).ToHashSet();
                var issues = st.Candidates.Where(x => !placed.Contains(x.Id)).Select(x => $"{x.Nom} {x.Prenom}{(string.IsNullOrEmpty(x.Classe) ? "" : $" ({x.Classe})")} sans passage").ToList();
                foreach (var p in st.Passages)
                {
                    var cd = st.Candidates.FirstOrDefault(x => x.Id == p.CandidateId);
                    var who = cd is not null ? $"{cd.Nom} {cd.Prenom}" : "candidat retiré";
                    var jury = p.Jury.Where(x => !string.IsNullOrEmpty(x)).ToList();
                    if (cd is null) issues.Add($"Passage du {p.Date} à {p.Start} (salle {p.Room}) : candidat retiré de la liste");
                    if (jury.Count < 2) issues.Add($"{who} : {jury.Count} juré(s) sur 2 ({p.Date} {p.Start}, salle {p.Room})");
                    if (jury.Count == 2 && OrauxExamen.MemeNom(jury[0], jury[1])) issues.Add($"{who} : le même enseignant est deux fois juré");
                    if (string.IsNullOrEmpty(p.Room)) issues.Add($"{who} : salle non renseignée");
                    if (Inscriptions.MinutesSur(p.End) <= Inscriptions.MinutesSur(p.Start)) issues.Add($"{who} : horaire incohérent ({p.Start}-{p.End})");
                }
                for (var i = 0; i < st.Passages.Count; i++)
                    for (var j = i + 1; j < st.Passages.Count; j++)
                    {
                        var a = st.Passages[i]; var b = st.Passages[j];
                        if (a.Room == b.Room && Chevauche(a.Date, Inscriptions.MinutesSur(a.Start), Inscriptions.MinutesSur(a.End), b.Date, Inscriptions.MinutesSur(b.Start), Inscriptions.MinutesSur(b.End)))
                            issues.Add($"Salle {a.Room} le {a.Date} : deux passages se chevauchent ({a.Start} et {b.Start})");
                    }
                output.Add(new("oral-stage", "Oral de stage : chaque élève a un passage et un jury de 2 enseignants", Bloquant, issues));
                var warn = st.Candidates.Where(x => !string.IsNullOrEmpty(x.Classe) && Niveaux.De(x.Classe) != Niveaux.Troisieme).Select(x => $"{x.Nom} {x.Prenom} ({x.Classe}) n'est pas en 3e")
                    .Concat(st.Candidates.Where(x => x.Intitule.Trim().Length == 0).Select(x => $"{x.Nom} {x.Prenom} : intitulé du stage manquant")).ToList();
                if (warn.Count > 0) output.Add(new("oral-stage-avert", "Oral de stage : élèves de 3e et intitulés renseignés", Avertissement, warn));
            }
        }

        // Oral de français (EAF)
        if (o["eaf"] is JsonObject)
        {
            var eaf = OrauxJson.Eaf(o["eaf"]);
            if (eaf.Juries.Count > 0 || eaf.Passages.Count > 0)
            {
                var issues = new List<string>();
                var warn = new List<string>();
                var placed = eaf.Passages.Select(p => p.StudentId).ToHashSet();
                foreach (var s in OrauxExamen.CandidatsEaf(v.Eleves).Where(s => !placed.Contains(s.Id))) issues.Add($"{Sname(s.Id)} sans passage");
                var times = OrauxExamen.HeuresEaf(eaf).ToHashSet();
                foreach (var j in eaf.Juries)
                {
                    byName.TryGetValue(N(j.Examiner), out var t);
                    if (string.IsNullOrEmpty(j.Examiner)) issues.Add($"Jury salle {(string.IsNullOrEmpty(j.Room) ? "?" : j.Room)} : examinateur à désigner");
                    else if (t is not null && !Disciplines.EstProfFrancais(t)) issues.Add($"{j.Examiner} ({t.Matiere}) examine l'EAF alors qu'il/elle n'est pas professeur de français");
                    if (string.IsNullOrEmpty(j.Room)) issues.Add($"Jury de {(string.IsNullOrEmpty(j.Examiner) ? "?" : j.Examiner)} : salle non renseignée");
                }
                var used = new HashSet<string>();
                foreach (var p in eaf.Passages)
                {
                    var j = eaf.Juries.FirstOrDefault(x => x.Id == p.JuryId);
                    if (j is null) { issues.Add($"{Sname(p.StudentId)} : jury supprimé"); continue; }
                    var k = $"{p.JuryId}|{p.Date}|{p.Passage}";
                    if (!used.Add(k)) issues.Add($"{j.Examiner} le {p.Date} à {p.Passage} : deux candidats au même horaire");
                    if (!times.Contains(p.Passage)) warn.Add($"{Sname(p.StudentId)} : passage à {p.Passage}, hors de la grille horaire (pause ou horaires modifiés)");
                    var s = v.Eleves.FirstOrDefault(x => x.Id == p.StudentId);
                    byName.TryGetValue(N(j.Examiner), out var t);
                    if (s is not null && (t?.Classes ?? []).Any(cl => N(cl) == N(s.Classe))) warn.Add($"{Sname(s.Id)} est interrogé(e) par son professeur ({j.Examiner})");
                }
                output.Add(new("oral-eaf", "Oral de français : candidats placés, examinateurs de français uniquement, horaires cohérents", Bloquant, issues));
                if (warn.Count > 0) output.Add(new("oral-eaf-avert", "Oral de français : points à vérifier", Avertissement, warn));
            }
        }

        // Oral du DNB
        if (o["dnb"] is JsonObject)
        {
            var dnb = OrauxJson.Dnb(o["dnb"]);
            if (dnb.Passages.Count > 0 || dnb.Dates.Count > 0)
            {
                var issues = new List<string>();
                var warn = new List<string>();
                var placed = dnb.Passages.Select(p => p.StudentId).ToHashSet();
                foreach (var s in OrauxExamen.CandidatsDnb(v.Eleves).Where(s => !placed.Contains(s.Id))) issues.Add($"{Sname(s.Id)} sans passage");
                var groups = new Dictionary<string, List<string>>();
                foreach (var p in dnb.Passages)
                {
                    if (p.Creneau < 0 || p.Creneau >= dnb.Creneaux.Count) { issues.Add($"{Sname(p.StudentId)} : créneau supprimé"); continue; }
                    var k = OrauxExamen.CleJuryDnb(p.Date, p.Creneau, p.Room);
                    if (!groups.TryGetValue(k, out var l)) groups[k] = l = [];
                    l.Add(p.StudentId);
                }
                foreach (var (k, ids) in groups)
                {
                    var parts = k.Split('|');
                    var ci = int.Parse(parts[1]);
                    var where = $"{parts[0]} {OrauxExamen.LibelleCreneau(dnb.Creneaux.ElementAtOrDefault(ci))} salle {parts.ElementAtOrDefault(2)}";
                    var jury = (dnb.Juries.GetValueOrDefault(k) ?? []).Where(x => !string.IsNullOrEmpty(x)).ToList();
                    if (jury.Count < 2) issues.Add($"{where} : {jury.Count} juré(s) sur 2");
                    if (jury.Count == 2 && OrauxExamen.MemeNom(jury[0], jury[1])) issues.Add($"{where} : le même enseignant est deux fois juré");
                    if (ids.Count > Math.Max(dnb.GroupSize > 0 ? dnb.GroupSize : 4, 1) + 1) warn.Add($"{where} : {ids.Count} élèves (groupe prévu : {dnb.GroupSize})");
                    var langs = ids.Select(id => v.Eleves.FirstOrDefault(s => s.Id == id)).Where(s => s is not null).Select(s => OrauxExamen.Langue(s!)).Distinct().Where(l => l != "français");
                    foreach (var l in langs)
                        if (!jury.Any(n => byName.TryGetValue(N(n), out var t) && Disciplines.EnseigneLangue(t, l)))
                            warn.Add($"{where} : présentation en {l} sans professeur d'{l} dans le jury");
                }
                output.Add(new("oral-dnb", "Oral du DNB : élèves placés et jurys complets (2 enseignants)", Bloquant, issues));
                if (warn.Count > 0) output.Add(new("oral-dnb-avert", "Oral du DNB : taille des groupes et langue de présentation", Avertissement, warn));
            }
        }
        if (clash.Count > 0) output.Add(new("oraux-ecrits", "Aucun oral pendant un écrit du candidat", Bloquant, clash));
        return output;
    }

    /// <summary>Jour de la semaine d'une date ISO (weekdayOf : midi, 0 = dimanche) ; -1 si la date est invalide.</summary>
    private static int JourSemaine(string iso) =>
        DateTime.TryParseExact(iso, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var d) ? (int)d.DayOfWeek : -1;

    public static bool PeutPublier(IEnumerable<GroupeControle> groups) => groups.All(g => !g.Bloquant || g.Problemes.Count == 0 || g.Derogation is not null);

    public static (int Bloquants, int Avertissements) Compter(IEnumerable<GroupeControle> groups)
    {
        var l = groups.ToList();
        return (l.Where(g => g.Bloquant && g.Derogation is null).Sum(g => g.Problemes.Count), l.Where(g => !g.Bloquant).Sum(g => g.Problemes.Count));
    }

    /// <summary>Bandeau « Contrôle avant impression » (PreflightBanner) : problèmes bloquants hors génération des documents.</summary>
    public static (bool Bloque, string Texte) AvantImpression(IEnumerable<GroupeControle> groups)
    {
        var l = groups.ToList();
        var bl = l.Where(g => g.Id != "documents" && g.Bloquant && g.Problemes.Count > 0 && g.Derogation is null).ToList();
        var warnings = l.Where(g => !g.Bloquant && g.Problemes.Count > 0).Sum(g => g.Problemes.Count);
        var n = bl.Sum(g => g.Problemes.Count);
        var texte = "Contrôle avant impression : " + (n > 0
            ? $"{n} problème(s) bloquant(s) – {string.Join(" ; ", bl.Select(g => g.Libelle).Take(3))}{(bl.Count > 3 ? "…" : "")}. Corrigez-les avant d'imprimer les convocations."
            : $"aucun problème bloquant{(warnings > 0 ? $" ({warnings} avertissement(s) à vérifier)" : "")}.");
        return (n > 0, texte);
    }

    /// <summary>Lignes du rapport de contrôle (exportReport) : contrôle, gravité, statut, détail.</summary>
    public static List<IReadOnlyList<string>> LignesRapport(IEnumerable<GroupeControle> groups) =>
        groups.SelectMany(g => g.Problemes.Count > 0
            ? g.Problemes.Select((i, k) => (IReadOnlyList<string>)[k == 0 ? g.Libelle : "", k == 0 ? g.Gravite : "", g.Derogation is not null ? $"Dérogation : {g.Derogation.Justification}" : "À corriger", i])
            : [(IReadOnlyList<string>)[g.Libelle, g.Gravite, "Conforme", ""]]).ToList();
}
