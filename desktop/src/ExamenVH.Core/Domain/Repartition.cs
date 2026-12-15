using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

public enum ModeRepartition { Completer, Reconstruire }

public sealed record OptionsRepartition
{
    public ModeRepartition Mode { get; init; } = ModeRepartition.Reconstruire;
    /// <summary>Jamais deux niveaux dans une même salle au même moment.</summary>
    public bool SeparerNiveaux { get; init; } = true;
    public bool RegrouperParClasse { get; init; } = true;
    /// <summary>Autoriser des candidats sans aménagement dans les salles aménagées.</summary>
    public bool StdDansSallesAmenagees { get; init; }
    /// <summary>Seuil d'élèves à aménagements, par niveau, déclenchant une salle séparée.</summary>
    public int SeuilSalleSeparee { get; init; } = Repartition.SeuilParDefaut;
    /// <summary>Terminale : regrouper les élèves ayant les mêmes spécialités.</summary>
    public bool RegrouperParSpecialite { get; init; } = true;
    /// <summary>Ne jamais mettre deux classes dans une même salle au même moment (hors salle séparée des aménagements).</summary>
    public bool ClassesSeparees { get; init; }
}

/// <summary>Occupation d'une salle : intervalle et niveau des candidats présents.</summary>
public sealed record Occupation(string Date, int Debut, int Fin, string? Niveau, string? Session = null, string? Classe = null);

public sealed record NonPlace(Eleve Eleve, string Raison, List<string> Suggestions);
public sealed record Deplacement(string IdEleve, string? De, string Vers);
public sealed record ResumeNiveau(string? Niveau, int Candidats, int Amenages, bool SalleSeparee, List<string> Salles, int Places);

public sealed class ResultatRepartition
{
    public Dictionary<string, List<Eleve>> Distribution { get; } = [];
    public List<NonPlace> NonPlaces { get; } = [];
    public List<Deplacement> Deplaces { get; } = [];
    public List<string> Avertissements { get; } = [];
    public List<ResumeNiveau> Niveaux { get; } = [];
    public int Places => Distribution.Values.Sum(l => l.Count);

    /// <summary>Texte de confirmation présenté avant d'appliquer (identique au site).</summary>
    public string Resume()
    {
        var l = new List<string>();
        l.AddRange(Niveaux.Select(n => $"{(n.Niveau is null ? "Autres" : Repartition.Libelle(n.Niveau))} : {n.Candidats} candidat(s), {n.Amenages} à aménagements{(n.SalleSeparee ? " (salle séparée)" : "")}."));
        l.Add("");
        l.Add($"{Places} candidat(s) placé(s), {Deplaces.Count} changement(s) de salle.");
        if (NonPlaces.Count > 0)
        {
            l.Add($"\n{NonPlaces.Count} candidat(s) NON placé(s) :");
            l.AddRange(NonPlaces.Take(10).Select(u => $"- {u.Eleve.Nom} {u.Eleve.Prenom} : {u.Raison}"));
            if (NonPlaces.Count > 10) l.Add($"… et {NonPlaces.Count - 10} autre(s).");
            l.Add($"\nSolutions : {string.Join(" / ", NonPlaces.SelectMany(u => u.Suggestions).Distinct())}");
        }
        if (Avertissements.Count > 0) l.Add($"\nÀ vérifier :\n{string.Join("\n", Avertissements.Take(5))}");
        return string.Join("\n", l.Where(x => x is not null)).Trim();
    }
}

/// <summary>Vue d'une autre session (ses candidats occupent des salles au même moment).</summary>
public sealed record VueSession(string Nom, List<Eleve> Eleves, List<Epreuve> Epreuves, Dictionary<string, List<string>> Distribution,
    Dictionary<string, Dictionary<string, List<string>>>? ParEpreuve = null);

/// <summary>
/// Moteur de répartition des candidats dans les salles (src/domain/distribution.ts).
/// Règles obligatoires : salles choisies par niveau, jamais deux niveaux dans une salle au même moment
/// (y compris entre sessions simultanées), capacité à chaque instant, salles spéciales exclues,
/// candidats verrouillés conservés. À partir du seuil d'élèves à aménagements dans un niveau,
/// ces élèves composent dans une salle séparée (salle aménagée en priorité).
/// </summary>
public static class Repartition
{
    public const int SeuilParDefaut = 4;
    public const string ZoneTampon = "Zone Tampon";

    public static string Libelle(string niveau) => niveau == Domain.Niveaux.Terminale ? "Terminale" : niveau;
    public static string? NiveauDe(string? classe) => Domain.Niveaux.De(classe);
    public static string CleSpecialites(Eleve s) => $"{(s.Specialite1 ?? "").Trim().ToUpperInvariant()}|{(s.Specialite2 ?? "").Trim().ToUpperInvariant()}";
    public static bool SalleAmenagee(Salle r) => r.IsTT || r.IsAmen;

    /// <summary>Salles choisies pour ce niveau (toutes si aucun choix n'a été fait), hors salles spéciales.</summary>
    public static List<Salle> SallesDuNiveau(IEnumerable<Salle> salles, string? niveau)
    {
        var l = salles.ToList();
        var designe = l.Any(r => (r.Niveaux ?? []).Count > 0);
        return l.Where(r => r.IsSpecial != true && (!designe || niveau is null || (r.Niveaux ?? []).Contains(niveau))).ToList();
    }

    public static List<Salle> Triees(IEnumerable<Salle> salles) => salles.OrderBy(r => r.Nom, OrdreNaturel.Instance).ToList();

    private static void Ajouter(Dictionary<string, List<Occupation>> occ, string salle, IEnumerable<Occupation> o)
    {
        if (!occ.TryGetValue(salle, out var l)) occ[salle] = l = [];
        l.AddRange(o);
    }

    /// <summary>Occupation des salles par une session (pour DNB, bac et EAF en même période).</summary>
    public static Dictionary<string, List<Occupation>> OccupationSession(VueSession v)
    {
        var occ = new Dictionary<string, List<Occupation>>();
        var idx = Inscriptions.IndexSalles(v.Distribution, v.ParEpreuve);
        foreach (var e in v.Epreuves)
            foreach (var s in v.Eleves)
            {
                var salle = Inscriptions.SalleDe(s.Id, e, idx);
                if (salle is null) continue;
                Ajouter(occ, salle, Inscriptions.FenetresCandidat(s, e).Select(w => new Occupation(w.Date, w.Debut, w.Fin, NiveauDe(s.Classe), v.Nom)));
            }
        return occ;
    }

    /// <summary>Occupation par toutes les autres sessions.</summary>
    public static Dictionary<string, List<Occupation>> OccupationAutres(IEnumerable<VueSession> autres)
    {
        var o = new Dictionary<string, List<Occupation>>();
        foreach (var v in autres)
            foreach (var (salle, l) in OccupationSession(v)) Ajouter(o, salle, l);
        return o;
    }

    private static List<Fenetre> FenetresHabituelles(Eleve s, IEnumerable<Epreuve> epreuves, IReadOnlySet<string> propres) =>
        epreuves.Where(e => string.IsNullOrEmpty(e.SalleImposee) && !propres.Contains(e.Id)).SelectMany(e => Inscriptions.FenetresCandidat(s, e)).ToList();

    /// <summary>Répartition à utiliser pour une épreuve : la sienne si elle en a une, sinon celle de la session.</summary>
    public static Dictionary<string, List<string>> Pour(Dictionary<string, List<string>> distribution,
        IReadOnlyDictionary<string, Dictionary<string, List<string>>>? parEpreuve, Epreuve e) =>
        e.Id.Length > 0 && parEpreuve is not null && parEpreuve.TryGetValue(e.Id, out var d) ? d : distribution;

    private sealed record Echec(string Pourquoi, string Date, int A, string? Autre, string Salle);

    /// <summary><paramref name="classe"/> renseignée : la salle ne doit contenir aucune autre classe au même moment.</summary>
    private static Echec? Tient(Salle salle, List<Occupation> occ, List<Fenetre> ajout, string? niveau, bool separer, string? classe = null)
    {
        foreach (var w in ajout)
        {
            var meme = occ.Where(o => o.Date == w.Date && o.Debut < w.Fin && w.Debut < o.Fin).ToList();
            if (classe is not null && meme.FirstOrDefault(o => o.Classe is not null && o.Classe != classe) is { } autreClasse)
                return new("classe", w.Date, Math.Max(w.Debut, autreClasse.Debut), autreClasse.Classe, salle.Nom);
            if (separer)
            {
                var conflit = meme.FirstOrDefault(o => o.Niveau != niveau);
                if (conflit is not null)
                {
                    var nv = conflit.Niveau is null ? "autre niveau" : Libelle(conflit.Niveau);
                    return new("niveau", w.Date, Math.Max(w.Debut, conflit.Debut), conflit.Session is not null ? $"{conflit.Session}, {nv}" : nv, salle.Nom);
                }
            }
            var (pic, a) = Inscriptions.PicOccupation(meme.Select(o => (o.Debut, o.Fin)).Append((w.Debut, w.Fin)));
            if (pic > salle.Capacite) return new("capacite", w.Date, a, null, salle.Nom);
        }
        return null;
    }

    public static ResultatRepartition Repartir(
        IReadOnlyList<Eleve> eleves, IReadOnlyList<Salle> salles, IReadOnlyList<Epreuve> epreuves,
        IReadOnlyDictionary<string, List<string>> actuelle, IReadOnlyDictionary<string, bool>? verrous = null,
        OptionsRepartition? options = null, Dictionary<string, List<Occupation>>? externe = null,
        IReadOnlyDictionary<string, Dictionary<string, List<string>>>? parEpreuve = null)
    {
        var propres = (parEpreuve?.Keys ?? []).ToHashSet();
        var opts = options ?? new OptionsRepartition();
        verrous ??= new Dictionary<string, bool>();
        var idxActuel = Inscriptions.IndexSalles(actuelle);
        var res = new ResultatRepartition();
        var dist = res.Distribution;
        var occupation = new Dictionary<string, List<Occupation>>();
        foreach (var (k, v) in externe ?? []) Ajouter(occupation, k, v);
        // Salles imposées et épreuves réparties à part : elles occupent leurs salles, pas la salle habituelle
        var idxPropres = Inscriptions.IndexSalles(new Dictionary<string, List<string>>(), parEpreuve);
        foreach (var e in epreuves.Where(e => !string.IsNullOrEmpty(e.SalleImposee) || propres.Contains(e.Id)))
            foreach (var s in eleves)
                if (Inscriptions.SalleDe(s.Id, e, idxPropres) is { } salleE)
                    Ajouter(occupation, salleE, Inscriptions.FenetresCandidat(s, e).Select(w => new Occupation(w.Date, w.Debut, w.Fin, NiveauDe(s.Classe))));

        var classesDans = new Dictionary<string, HashSet<string>>();
        var spe1Dans = new Dictionary<string, Dictionary<string, int>>();
        var paireDans = new Dictionary<string, Dictionary<string, int>>();
        void Incr(Dictionary<string, Dictionary<string, int>> m, string salle, string k)
        {
            if (!m.TryGetValue(salle, out var d)) m[salle] = d = [];
            d[k] = d.GetValueOrDefault(k) + 1;
        }
        var nature = new Dictionary<string, string>(); // "pap" | "std"

        var candidats = eleves.Where(s => FenetresHabituelles(s, epreuves, propres).Count > 0).ToList();
        string? Niv(Eleve s) => NiveauDe(s.Classe);
        var nbAmen = new Dictionary<string, int>();
        string K(string? n) => n ?? "";
        foreach (var s in candidats.Where(Inscriptions.EstAmenage)) nbAmen[K(Niv(s))] = nbAmen.GetValueOrDefault(K(Niv(s))) + 1;
        bool Separe(string? n) => nbAmen.GetValueOrDefault(K(n)) >= opts.SeuilSalleSeparee;
        bool VeutPap(Eleve s) => Inscriptions.EstAmenage(s) && Separe(Niv(s));

        // Élèves de chaque classe restant à placer (pour ouvrir une salle à la taille de la classe)
        var restants = new Dictionary<string, int>();
        void Placer(Eleve s, string salle, string k)
        {
            if (!dist.TryGetValue(salle, out var l)) dist[salle] = l = [];
            l.Add(s);
            if (restants.TryGetValue(s.Classe, out var n)) restants[s.Classe] = n - 1;
            // Les salles séparées des aménagements regroupent plusieurs classes : leur classe n'est pas suivie
            var kk = nature.GetValueOrDefault(salle) ?? k;
            Ajouter(occupation, salle, FenetresHabituelles(s, epreuves, propres).Select(w => new Occupation(w.Date, w.Debut, w.Fin, Niv(s), null, kk == "std" ? s.Classe : null)));
            if (!classesDans.TryGetValue(salle, out var c)) classesDans[salle] = c = [];
            c.Add(s.Classe);
            if (Niv(s) == Domain.Niveaux.Terminale)
            {
                Incr(spe1Dans, salle, (s.Specialite1 ?? "").Trim().ToUpperInvariant());
                Incr(paireDans, salle, CleSpecialites(s));
            }
            nature.TryAdd(salle, k);
        }

        // 1. Candidats conservés : verrouillés, puis (mode compléter) déjà placés
        var gardes = new HashSet<string>();
        foreach (var s in eleves)
        {
            if (!idxActuel.TryGetValue(s.Id, out var r)) continue;
            if (verrous.GetValueOrDefault(s.Id) || opts.Mode == ModeRepartition.Completer)
            {
                Placer(s, r, VeutPap(s) ? "pap" : "std");
                gardes.Add(s.Id);
            }
        }

        // 2. Ordre : élèves sans salle séparée d'abord, puis élèves à aménagements séparés
        int Rang(Eleve s) => Niv(s) switch { "3e" => 1, "1re" => 2, "Tle" => 3, _ => 9 };
        bool ParSpe(Eleve s) => opts.RegrouperParSpecialite && Niv(s) == Domain.Niveaux.Terminale && !VeutPap(s);
        var fr = System.Globalization.CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
        var aPlacer = candidats.Where(s => !gardes.Contains(s.Id)).Order(Comparer<Eleve>.Create((a, b) =>
        {
            int c;
            if ((c = VeutPap(a).CompareTo(VeutPap(b))) != 0) return c;
            if ((c = Rang(a).CompareTo(Rang(b))) != 0) return c;
            if (opts.ClassesSeparees && (c = OrdreNaturel.Instance.Compare(a.Classe, b.Classe)) != 0) return c;
            if (ParSpe(a) && ParSpe(b) && (c = fr.Compare(CleSpecialites(a), CleSpecialites(b))) != 0) return c;
            if ((c = OrdreNaturel.Instance.Compare(a.Classe, b.Classe)) != 0) return c;
            if ((c = fr.Compare(a.Nom, b.Nom)) != 0) return c;
            return fr.Compare(a.Prenom, b.Prenom);
        })).ToList();

        var triees = Triees(salles);
        var bloquees = new Dictionary<string, string>();
        foreach (var s in aPlacer) restants[s.Classe] = restants.GetValueOrDefault(s.Classe) + 1;
        // Salles où des classes ont dû être mélangées faute de place
        var melangees = new HashSet<string>();

        (Salle? Meilleure, Echec? Dernier) Essayer(Eleve s, List<Salle> pool, string k, bool preferAmen, bool classeStricte = false)
        {
            var fen = FenetresHabituelles(s, epreuves, propres);
            Salle? best = null; double bestScore = 0; Echec? dernier = null;
            for (var ordre = 0; ordre < pool.Count; ordre++)
            {
                var room = pool[ordre];
                if (nature.TryGetValue(room.Nom, out var nk) && nk != k) continue;
                var ec = Tient(room, occupation.GetValueOrDefault(room.Nom) ?? [], fen, Niv(s), opts.SeparerNiveaux, classeStricte && k == "std" ? s.Classe : null);
                if (ec is not null)
                {
                    dernier = ec;
                    if (ec.Pourquoi == "niveau") bloquees[room.Nom] = ec.Autre ?? "autre niveau";
                    continue;
                }
                double score = 0;
                var occupee = dist.GetValueOrDefault(room.Nom)?.Count > 0;
                if (ParSpe(s))
                {
                    score += 30 * Math.Min(1, paireDans.GetValueOrDefault(room.Nom)?.GetValueOrDefault(CleSpecialites(s)) ?? 0);
                    score += 15 * Math.Min(1, spe1Dans.GetValueOrDefault(room.Nom)?.GetValueOrDefault((s.Specialite1 ?? "").Trim().ToUpperInvariant()) ?? 0);
                }
                else if (opts.RegrouperParClasse && classesDans.GetValueOrDefault(room.Nom)?.Contains(s.Classe) == true) score += 30;
                if (occupee) score += 5;
                else if (classeStricte && k == "std")
                {
                    // Classes séparées : ouvrir de préférence la salle dont la taille convient au reste de la classe
                    var reste = Math.Max(1, restants.GetValueOrDefault(s.Classe, 1));
                    score += room.Capacite >= reste ? 4 - Math.Min(3, (room.Capacite - reste) * 0.05) : Math.Min(0.9, room.Capacite * 0.01);
                }
                if (k != "pap" && VeutPap(s) && (dist.GetValueOrDefault(room.Nom) ?? []).Any(VeutPap)) score += 40;
                if (k == "pap") score += occupee ? 60 : Math.Min(room.Capacite, 60) * 0.5;
                if (preferAmen && SalleAmenagee(room)) score += 50;
                if (!preferAmen && SalleAmenagee(room)) score -= 50;
                score -= ordre * 0.01;
                if (best is null || score > bestScore) { best = room; bestScore = score; }
            }
            return (best, dernier);
        }

        foreach (var s in aPlacer)
        {
            var l = Niv(s);
            var duNiveau = SallesDuNiveau(triees, l);
            var pap = VeutPap(s);
            var pool = pap ? duNiveau : duNiveau.Where(r => !SalleAmenagee(r) || opts.StdDansSallesAmenagees || (Inscriptions.EstAmenage(s) && !Separe(l))).ToList();
            var (best, dernier) = Essayer(s, pool, pap ? "pap" : "std", pap, opts.ClassesSeparees);
            if (best is null && !pap && opts.ClassesSeparees)
            {
                // Plus de salle libre pour la classe : on la complète avec une autre classe, et on le signale
                (best, dernier) = Essayer(s, pool, "std", false);
                if (best is not null) melangees.Add(best.Nom);
            }
            if (best is null && pap)
            {
                var repli = duNiveau.Where(r => !SalleAmenagee(r) || opts.StdDansSallesAmenagees).ToList();
                (best, dernier) = Essayer(s, repli, "std", false, opts.ClassesSeparees);
                if (best is null && opts.ClassesSeparees)
                {
                    (best, dernier) = Essayer(s, repli, "std", false);
                    if (best is not null) melangees.Add(best.Nom);
                }
                if (best is not null)
                    res.Avertissements.Add($"{s.Nom} {s.Prenom} ({s.Classe}) : pas de salle séparée disponible pour les aménagements du niveau {(l is null ? "" : Libelle(l))}, placé(e) avec sa classe.");
            }
            if (best is not null) { Placer(s, best.Nom, nature.GetValueOrDefault(best.Nom) ?? (pap ? "pap" : "std")); continue; }

            var sugg = new List<string>();
            string raison;
            if (duNiveau.Count == 0)
            {
                raison = $"Aucune salle n'est choisie pour le niveau {(l is null ? "(classe non reconnue)" : Libelle(l))}.";
                sugg.Add("Cochez des salles pour ce niveau dans « Répartition dans les salles > Salles par niveau ».");
            }
            else if (dernier is { Pourquoi: "niveau" })
            {
                raison = $"Salles du niveau déjà occupées par un autre niveau au même moment (ex. {dernier.Salle} le {dernier.Date} à {Inscriptions.FmtMin(dernier.A)} : {dernier.Autre}).";
                sugg.Add("Choisir d'autres salles pour ce niveau, ou décaler une épreuve.");
            }
            else
            {
                raison = dernier is not null
                    ? $"Capacité insuffisante : salles du niveau pleines (ex. {dernier.Salle} le {dernier.Date} à {Inscriptions.FmtMin(dernier.A)})."
                    : "Capacité insuffisante dans les salles du niveau.";
                var bl = duNiveau.Where(r => bloquees.ContainsKey(r.Nom)).ToList();
                if (bl.Count > 0)
                {
                    raison += $" Salle(s) du niveau occupée(s) au même moment par un autre niveau : {string.Join(", ", bl.Select(r => $"{r.Nom} ({bloquees[r.Nom]})"))}.";
                    sugg.Add($"Libérer {string.Join(", ", bl.Select(r => r.Nom))} dans l'autre session, ou choisir une autre salle pour ce niveau.");
                }
                sugg.Add("Ajouter une salle à ce niveau ou augmenter une capacité.");
                if (Inscriptions.EstTT(s) || Inscriptions.EstAmenage(s)) sugg.Add("Choisir une salle aménagée supplémentaire pour ce niveau.");
            }
            res.NonPlaces.Add(new NonPlace(s, raison, sugg));
        }

        foreach (var m in melangees.Order(OrdreNaturel.Instance))
        {
            var cls = dist.GetValueOrDefault(m, []).Select(x => x.Classe).Distinct().Order(OrdreNaturel.Instance);
            res.Avertissements.Add($"Salle {m} : classes {string.Join(", ", cls)} ensemble (pas assez de salles libres pour séparer les classes).");
        }

        foreach (var (salle, l) in dist)
            foreach (var s in l)
            {
                var de = idxActuel.GetValueOrDefault(s.Id);
                if (de != salle) res.Deplaces.Add(new Deplacement(s.Id, de, salle));
            }

        foreach (var n in candidats.Select(Niv).Distinct())
        {
            var ss = SallesDuNiveau(triees, n);
            res.Niveaux.Add(new ResumeNiveau(n, candidats.Count(s => Niv(s) == n), nbAmen.GetValueOrDefault(K(n)), Separe(n), ss.Select(r => r.Nom).ToList(), ss.Sum(r => r.Capacite)));
        }
        return res;
    }

    /// <summary>Statistiques « Salles par niveau » (RoomLevels).</summary>
    public sealed record StatNiveau(string Niveau, int Candidats, int Amenages, bool Separe, int NbSalles, int Places, int PlacesAmenagees)
    {
        public bool Insuffisant => Candidats - (Separe ? Amenages : 0) > Places;
        public bool SansSalleAmenagee => Separe && PlacesAmenagees == 0;
    }

    public static List<StatNiveau> Statistiques(IReadOnlyList<Eleve> eleves, IReadOnlyList<Salle> salles, IReadOnlyList<Epreuve> epreuves, int seuil)
    {
        var candidats = eleves.Where(s => epreuves.Any(e => Inscriptions.FenetresCandidat(s, e).Count > 0)).ToList();
        return Domain.Niveaux.Tous.Select(l =>
        {
            var list = candidats.Where(s => NiveauDe(s.Classe) == l).ToList();
            var ss = SallesDuNiveau(salles, l);
            var amen = list.Count(Inscriptions.EstAmenage);
            return new StatNiveau(l, list.Count, amen, amen >= seuil, ss.Count,
                ss.Where(r => !SalleAmenagee(r)).Sum(r => r.Capacite), ss.Where(SalleAmenagee).Sum(r => r.Capacite));
        }).Where(x => x.Candidats > 0).ToList();
    }
}
