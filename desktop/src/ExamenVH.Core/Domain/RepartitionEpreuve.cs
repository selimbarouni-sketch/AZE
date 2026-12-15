using ExamenVH.Core.Data;

namespace ExamenVH.Core.Domain;

/// <summary>Options de la répartition propre à une épreuve.</summary>
public sealed record OptionsEpreuve
{
    /// <summary>Salles utilisées pour cette épreuve, dans l'ordre de remplissage.</summary>
    public IReadOnlyList<string> Salles { get; init; } = [];
    /// <summary>Terminale : chaque salle ne reçoit que des élèves qui passent la même spécialité (option).</summary>
    public bool RegrouperParSpecialite { get; init; }
    /// <summary>Seuil d'élèves à aménagements déclenchant une salle séparée (réglage de l'établissement).</summary>
    public int SeuilSalleSeparee { get; init; } = Repartition.SeuilParDefaut;
    /// <summary>Jamais deux niveaux dans une même salle au même moment.</summary>
    public bool SeparerNiveaux { get; init; } = true;
    /// <summary>Une seule classe par salle (hors salle séparée des aménagements).</summary>
    public bool ClassesSeparees { get; init; }
}

/// <summary>
/// Répartition des candidats d'une seule épreuve (salle différente selon l'épreuve) : par exemple la philosophie en salle
/// polyvalente le jour 1, puis les spécialités en salles 001 et 002. Mêmes règles que la répartition de la session :
/// capacité à chaque instant (y compris avec les autres épreuves et les autres sessions au même moment), jamais deux
/// niveaux dans une salle au même moment, élèves à aménagements regroupés à partir du seuil (salle aménagée en priorité).
/// En option, les élèves de Terminale sont regroupés selon la spécialité qu'ils passent pendant l'épreuve.
/// En option, les classes ne sont pas mélangées (une classe par salle, hors salle séparée des aménagements) ;
/// faute de salles, la salle mélangée est signalée.
/// </summary>
public static class RepartitionEpreuve
{
    /// <summary>Spécialité passée par un élève pendant l'épreuve (choix de l'élève, « Spécialité 1/2 », ou spécialité de l'épreuve).</summary>
    public static string SpecialitePassee(Eleve s, Epreuve e)
    {
        var sp = Disciplines.SpecialiteDe(s, e);
        if (string.IsNullOrWhiteSpace(sp)) sp = e.Specialite;
        return (sp ?? "").Trim().ToUpperInvariant();
    }

    public static bool AvecSpecialites(Epreuve e, IEnumerable<Eleve> candidats) =>
        candidats.Where(s => Niveaux.De(s.Classe) == Niveaux.Terminale).Select(s => SpecialitePassee(s, e)).Where(x => x.Length > 0).Distinct().Count() > 1;

    /// <summary>Candidats de l'épreuve (ceux qui la passent).</summary>
    public static List<Eleve> Candidats(IEnumerable<Eleve> eleves, Epreuve e) => eleves.Where(s => Inscriptions.FenetresCandidat(s, e).Count > 0).ToList();

    /// <summary>Occupation des salles au moment de l'épreuve par les autres épreuves de la session (et les autres sessions).</summary>
    public static Dictionary<string, List<Occupation>> OccupationAutour(VueSession session, Epreuve e, Dictionary<string, List<Occupation>>? externe)
    {
        var autresEpreuves = session.Epreuves.Where(x => !ReferenceEquals(x, e) && (x.Id.Length == 0 || x.Id != e.Id)).ToList();
        var occ = new Dictionary<string, List<Occupation>>();
        foreach (var (k, v) in externe ?? []) { if (!occ.TryGetValue(k, out var l)) occ[k] = l = []; l.AddRange(v); }
        foreach (var (k, v) in Repartition.OccupationSession(session with { Epreuves = autresEpreuves }))
        {
            if (!occ.TryGetValue(k, out var l)) occ[k] = l = [];
            l.AddRange(v);
        }
        return occ;
    }

    public static ResultatRepartition Repartir(IReadOnlyList<Eleve> eleves, IReadOnlyList<Salle> salles, Epreuve e, OptionsEpreuve opts,
        Dictionary<string, List<Occupation>> occupationAutour, IReadOnlyDictionary<string, string>? avant = null)
    {
        var res = new ResultatRepartition();
        var dist = res.Distribution;
        var parNom = salles.GroupBy(r => r.Nom).ToDictionary(g => g.Key, g => g.First());
        var choisies = opts.Salles.Where(parNom.ContainsKey).Distinct().Select(n => parNom[n]).ToList();
        var occupation = occupationAutour.ToDictionary(kv => kv.Key, kv => kv.Value.ToList());
        var specDans = new Dictionary<string, HashSet<string>>();
        var nature = new Dictionary<string, string>();
        var melangees = new HashSet<string>();
        var candidats = Candidats(eleves, e);
        string? Niv(Eleve s) => Niveaux.De(s.Classe);
        var nbAmen = candidats.Where(Inscriptions.EstAmenage).GroupBy(s => Niv(s) ?? "").ToDictionary(g => g.Key, g => g.Count());
        bool VeutPap(Eleve s) => Inscriptions.EstAmenage(s) && nbAmen.GetValueOrDefault(Niv(s) ?? "") >= opts.SeuilSalleSeparee;
        bool ParSpe(Eleve s) => opts.RegrouperParSpecialite && Niv(s) == Niveaux.Terminale;
        // Élèves à aménagements séparés : regroupés ensemble, quelle que soit leur spécialité
        // Classes séparées : le groupe d'un élève est aussi sa classe
        string Cle(Eleve s) => VeutPap(s) ? "" : (ParSpe(s) ? SpecialitePassee(s, e) : "") + (opts.ClassesSeparees ? "|" + s.Classe : "");
        bool Groupe(Eleve s) => !VeutPap(s) && (ParSpe(s) || opts.ClassesSeparees);

        void Placer(Eleve s, Salle r, string k)
        {
            if (!dist.TryGetValue(r.Nom, out var l)) dist[r.Nom] = l = [];
            l.Add(s);
            if (!occupation.TryGetValue(r.Nom, out var o)) occupation[r.Nom] = o = [];
            o.AddRange(Inscriptions.FenetresCandidat(s, e).Select(w => new Occupation(w.Date, w.Debut, w.Fin, Niv(s))));
            if (!specDans.TryGetValue(r.Nom, out var sp)) specDans[r.Nom] = sp = [];
            sp.Add(Cle(s));
            nature.TryAdd(r.Nom, k);
        }

        var fr = System.Globalization.CultureInfo.GetCultureInfo("fr-FR").CompareInfo;
        // Groupes : élèves à aménagements séparés d'abord (salles aménagées), puis spécialités de la plus nombreuse à la moins nombreuse
        var tailles = candidats.Where(s => !VeutPap(s)).GroupBy(Cle).ToDictionary(g => g.Key, g => g.Count());
        var ordre = candidats.Order(Comparer<Eleve>.Create((a, b) =>
        {
            int c;
            if ((c = VeutPap(b).CompareTo(VeutPap(a))) != 0) return c;
            if ((c = (Niv(a) ?? "~").CompareTo(Niv(b) ?? "~")) != 0) return c;
            if (!VeutPap(a))
            {
                if ((c = tailles.GetValueOrDefault(Cle(b)).CompareTo(tailles.GetValueOrDefault(Cle(a)))) != 0) return c;
                if ((c = string.CompareOrdinal(Cle(a), Cle(b))) != 0) return c;
            }
            if ((c = OrdreNaturel.Instance.Compare(a.Classe, b.Classe)) != 0) return c;
            if ((c = fr.Compare(a.Nom, b.Nom)) != 0) return c;
            return fr.Compare(a.Prenom, b.Prenom);
        })).ToList();

        string? derniereRaison = null;
        Salle? Choisir(Eleve s, string k, bool preferAmen, bool autoriserMelange)
        {
            var fen = Inscriptions.FenetresCandidat(s, e);
            var possibles = choisies.Where(r =>
            {
                if (nature.TryGetValue(r.Nom, out var nk) && nk != k) return false;
                var ec = Tient(r, occupation.GetValueOrDefault(r.Nom) ?? [], fen, Niv(s), opts.SeparerNiveaux);
                if (ec is not null) { derniereRaison = ec; return false; }
                return true;
            }).ToList();
            if (possibles.Count == 0) return null;
            var cle = Cle(s);
            bool Occupee(Salle r) => dist.GetValueOrDefault(r.Nom)?.Count > 0;
            bool MemeGroupe(Salle r) => Occupee(r) && specDans.GetValueOrDefault(r.Nom)?.SetEquals([cle]) == true;
            IEnumerable<Salle> Pref(IEnumerable<Salle> l) => preferAmen ? l.OrderByDescending(Repartition.SalleAmenagee) : l.OrderBy(Repartition.SalleAmenagee);
            // 1. salle déjà ouverte pour le même groupe ; 2. salle vide ; 3. (si permis) salle d'un autre groupe
            return Pref(possibles.Where(MemeGroupe)).FirstOrDefault()
                ?? Pref(possibles.Where(r => !Occupee(r))).FirstOrDefault()
                ?? (autoriserMelange ? Pref(possibles).FirstOrDefault() : null);
        }

        foreach (var s in ordre)
        {
            var pap = VeutPap(s);
            var k = pap ? "pap" : "std";
            var r = Choisir(s, k, pap, !Groupe(s));
            if (r is null && Groupe(s))
            {
                r = Choisir(s, k, false, true);
                if (r is not null) melangees.Add(r.Nom);
            }
            if (r is null && pap)
            {
                r = Choisir(s, "std", false, true);
                if (r is not null) res.Avertissements.Add($"{s.Nom} {s.Prenom} ({s.Classe}) : pas de salle séparée libre pour les aménagements, placé(e) avec les autres candidats.");
            }
            if (r is not null) { Placer(s, r, nature.GetValueOrDefault(r.Nom) ?? k); continue; }
            var raison = choisies.Count == 0 ? "Aucune salle n'est choisie pour cette épreuve."
                : derniereRaison ?? "Capacité insuffisante dans les salles choisies.";
            res.NonPlaces.Add(new NonPlace(s, raison, choisies.Count == 0
                ? ["Cochez les salles de l'épreuve."]
                : ["Ajouter une salle à l'épreuve ou augmenter une capacité.", "Vérifier les autres épreuves au même moment dans ces salles."]));
        }
        foreach (var m in melangees.Order(OrdreNaturel.Instance))
        {
            var l = dist.GetValueOrDefault(m, []).Where(x => !VeutPap(x)).ToList();
            var classes = l.Select(x => x.Classe).Distinct().Order(OrdreNaturel.Instance).ToList();
            if (opts.ClassesSeparees && classes.Count > 1)
                res.Avertissements.Add($"{m} : classes {string.Join(", ", classes)} ensemble (pas assez de salles pour séparer les classes).");
            if (l.Where(ParSpe).Select(x => SpecialitePassee(x, e)).Distinct().Count() > 1)
                res.Avertissements.Add($"{m} : plusieurs spécialités dans la salle (pas assez de salles pour les séparer).");
        }
        foreach (var (salle, l) in dist)
            foreach (var s in l)
            {
                var de = avant?.GetValueOrDefault(s.Id);
                if (de != salle) res.Deplaces.Add(new Deplacement(s.Id, de, salle));
            }
        return res;
    }

    private static string? Tient(Salle salle, List<Occupation> occ, List<Fenetre> ajout, string? niveau, bool separer)
    {
        foreach (var w in ajout)
        {
            var meme = occ.Where(o => o.Date == w.Date && o.Debut < w.Fin && w.Debut < o.Fin).ToList();
            if (separer && meme.FirstOrDefault(o => o.Niveau != niveau) is { } conflit)
                return $"Salle {salle.Nom} occupée par un autre niveau le {w.Date} à {Inscriptions.FmtMin(Math.Max(w.Debut, conflit.Debut))} ({(conflit.Session is not null ? conflit.Session + ", " : "")}{(conflit.Niveau is null ? "autre niveau" : Repartition.Libelle(conflit.Niveau))}).";
            var (pic, a) = Inscriptions.PicOccupation(meme.Select(o => (o.Debut, o.Fin)).Append((w.Debut, w.Fin)));
            if (pic > salle.Capacite) return $"Capacité insuffisante : salles choisies pleines (ex. {salle.Nom} le {w.Date} à {Inscriptions.FmtMin(a)}).";
        }
        return null;
    }
}
