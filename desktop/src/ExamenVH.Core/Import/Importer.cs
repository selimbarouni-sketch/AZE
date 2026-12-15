using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;

namespace ExamenVH.Core.Import;

public enum TypeImport { Eleves, Enseignants, Stage }

/// <summary>Onglets d'import du site : un par niveau (jamais mélangés), les professeurs, la liste de l'oral de stage.</summary>
public sealed record CibleImport(string Id, string Libelle, string Aide, TypeImport Type, string? Niveau)
{
    public static readonly CibleImport[] Toutes =
    [
        new("3e", "Élèves de 3e", "Nom, Prénom, Né(e) le, Classe, PAP (oui/non). Uniquement des classes de 3e.", TypeImport.Eleves, Niveaux.Troisieme),
        new("1re", "Élèves de Première", "Nom, Prénom, Né(e) le, Classe, PAP (oui/non). Uniquement des classes de Première.", TypeImport.Eleves, Niveaux.Premiere),
        new("Tle", "Élèves de Terminale", "Nom, Prénom, Né(e) le, Classe, PAP (oui/non), Spécialité 1, Spécialité 2. Uniquement des classes de Terminale.", TypeImport.Eleves, Niveaux.Terminale),
        new("autres", "Autres classes (examens blancs)", "Nom, Prénom, Né(e) le, Classe, PAP (oui/non). Classes hors 3e, Première et Terminale (ex. Seconde, 4e) qui passent des examens blancs.", TypeImport.Eleves, null),
        new("enseignants", "Professeurs", "Civilité, Nom, Prénom, Discipline, Indisponibilités de surveillance (« lundi matin ; 19/05/2026 14:00-17:00 »).", TypeImport.Enseignants, null),
        new("stage", "Oral de stage (3e)", "Nom, Prénom, Classe, Intitulé du stage.", TypeImport.Stage, null),
    ];

    public bool AutresClasses => Id == "autres";
    public override string ToString() => Libelle;
}

public sealed record ChampImport(string Champ, string Libelle, string[] Synonymes, bool Obligatoire = false, string? Aide = null, bool TleSeulement = false);

public enum StatutLigne { Nouveau, Identique, MiseAJour, Erreur, Doublon }

public sealed class LigneImport
{
    public int Ligne { get; init; }
    public StatutLigne Statut { get; set; }
    public Dictionary<string, object?> Valeurs { get; init; } = [];
    public string? IdExistant { get; init; }
    public List<string> Changements { get; init; } = [];
    public List<string> Erreurs { get; init; } = [];

    public string Nom => Valeurs.GetValueOrDefault("nom") as string ?? "";
    public string Prenom => Valeurs.GetValueOrDefault("prenom") as string ?? "";
    public string Classe => Valeurs.GetValueOrDefault("classe") as string ?? "";
    public string LibelleStatut => Importer.LibelleStatut(Statut);
    public string Detail => string.Join(" ; ", Erreurs.Count > 0 ? Erreurs : Changements);
}

public sealed class PlanImport
{
    public required TypeImport Type { get; init; }
    public required List<LigneImport> Lignes { get; init; }
    public required List<string> ObligatoiresManquants { get; init; }
    public int Compte(StatutLigne s) => Lignes.Count(l => l.Statut == s);
}

public sealed record ResultatImport(int Ajoutes, int MisAJour, int Ignores);

/// <summary>
/// Import robuste des élèves (un import par niveau), des enseignants et de la liste de l'oral de stage
/// (reprise fidèle de src/domain/imports.ts). Lecture → ligne d'en-tête → correspondance des colonnes
/// → validation → doublons (fichier et base) → aperçu → application. L'application n'efface jamais rien.
/// </summary>
public static partial class Importer
{
    public static readonly Dictionary<TypeImport, ChampImport[]> Champs = new()
    {
        [TypeImport.Eleves] =
        [
            new("nom", "Nom", ["nom", "nom de famille", "nom eleve", "last name", "name"], true),
            new("prenom", "Prénom", ["prenom", "prenom eleve", "first name", "prenoms"], true),
            new("nomComplet", "Nom et prénom (une colonne)", ["eleve", "nom prenom", "nom et prenom", "candidat", "nom complet"], Aide: "Format Pronote « NOM Prénom »"),
            new("dateNaissance", "Né(e) le", ["ne e le", "ne le", "nee le", "date de naissance", "naissance", "date naissance", "ne e"], Aide: "JJ/MM/AAAA"),
            new("classe", "Classe", ["classe", "division", "classe eleve", "groupe classe"], true),
            new("pap", "PAP (oui/non)", ["pap", "pap oui non", "pap pps", "plan d accompagnement personnalise"], Aide: "oui / non"),
            new("specialty1", "Spécialité 1", ["specialite 1", "spe 1", "specialite1", "enseignement de specialite 1", "spe1"], TleSeulement: true),
            new("specialty2", "Spécialité 2", ["specialite 2", "spe 2", "specialite2", "enseignement de specialite 2", "spe2"], TleSeulement: true),
            new("tt", "Tiers-temps (facultatif)", ["tiers temps", "tt", "temps majore", "1 3 temps"]),
            new("ine", "Identifiant INE (facultatif)", ["ine", "identifiant", "numero eleve", "n eleve", "id eleve", "numero national"]),
            new("sexe", "Sexe (facultatif)", ["sexe", "genre"]),
            new("amenagements", "Autres aménagements (facultatif)", ["amenagements", "amenagement", "besoins particuliers"], Aide: "Codes séparés par « ; » (ORDI, AESH…)"),
        ],
        [TypeImport.Enseignants] =
        [
            new("civ", "Civilité", ["civilite", "civ", "titre"]),
            new("nom", "Nom", ["nom", "nom de famille", "last name", "name"], true),
            new("prenom", "Prénom", ["prenom", "first name"]),
            new("nomComplet", "Nom et prénom (une colonne)", ["professeur", "enseignant", "nom prenom", "nom et prenom"]),
            new("matiere", "Discipline", ["discipline", "disciplines", "matiere", "matieres", "subject"], true),
            new("indisponibilites", "Indisponibilités de surveillance", ["indisponibilites de surveillance", "indisponibilites", "indisponibilite", "absences", "indispo"], Aide: "« lundi matin ; mardi 14:00-17:00 ; 18/05/2026 08:00-12:00 »"),
            new("id", "Identifiant (facultatif)", ["identifiant", "id", "matricule"]),
            new("classes", "Classes enseignées (facultatif)", ["classes", "classes enseignees", "groupes"], Aide: "Séparées par « ; »"),
            new("maxSurveillances", "Maximum de surveillances (facultatif)", ["max surveillances", "maximum surveillances", "nb max", "maximum"]),
            new("teachingHours", "Heures d'enseignement / semaine (facultatif)", ["heures d enseignement", "heures enseignement", "heures de cours", "obligation de service"]),
            new("email", "E-mail (facultatif)", ["email", "e mail", "courriel", "mail"]),
        ],
        [TypeImport.Stage] =
        [
            new("nom", "Nom", ["nom", "nom de famille", "nom eleve", "name"], true),
            new("prenom", "Prénom", ["prenom", "prenom eleve", "prenoms"], true),
            new("nomComplet", "Nom et prénom (une colonne)", ["eleve", "nom prenom", "nom et prenom", "candidat"]),
            new("classe", "Classe", ["classe", "division"], true, "classe de 3e (l'oral de stage concerne les 3e)"),
            new("intitule", "Intitulé du stage", ["intitule du stage", "intitule", "stage", "sujet", "theme", "entreprise", "lieu de stage", "structure d accueil"], true),
            new("dateNaissance", "Né(e) le (facultatif)", ["ne e le", "ne le", "nee le", "date de naissance", "naissance"]),
        ],
    };

    public static string LibelleStatut(StatutLigne s) => s switch
    {
        StatutLigne.Nouveau => "Nouveau", StatutLigne.Identique => "Identique", StatutLigne.MiseAJour => "Mise à jour",
        StatutLigne.Erreur => "Erreur", StatutLigne.Doublon => "Doublon", _ => "",
    };

    /// <summary>Champs proposés : les spécialités ne concernent que la Terminale.</summary>
    public static ChampImport[] ChampsPour(TypeImport type, string? niveau, bool autresClasses = false) =>
        Champs[type].Where(f => !f.TleSeulement || (!autresClasses && (niveau is null || niveau == Niveaux.Terminale))).ToArray();

    public static ChampImport[] ChampsPour(CibleImport c) => ChampsPour(c.Type, c.Niveau, c.AutresClasses);

    private static double ScoreEntete(string header, string syn)
    {
        var h = Texte.NormalizeHeader(header);
        if (h.Length == 0) return 0;
        if (h == syn) return 3;
        var ht = h.Split(' ');
        var st = syn.Split(' ');
        if (st.All(ht.Contains)) return 2 - (ht.Length - st.Length) * 0.1;
        return 0;
    }

    /// <summary>Correspondance automatique des colonnes (chaque colonne n'est utilisée qu'une fois).</summary>
    public static Dictionary<string, int?> AutoMap(TypeImport type, IReadOnlyList<string> headers, string? niveau = null, bool autresClasses = false)
    {
        var champs = ChampsPour(type, niveau, autresClasses);
        var candidats = new List<(string Champ, int Col, double Score)>();
        foreach (var f in champs)
            for (var col = 0; col < headers.Count; col++)
            {
                var score = Math.Max(0, f.Synonymes.Max(s => ScoreEntete(headers[col] ?? "", s)));
                if (score > 0) candidats.Add((f.Champ, col, score));
            }
        var mapping = champs.ToDictionary(f => f.Champ, _ => (int?)null);
        var used = new HashSet<int>();
        foreach (var c in candidats.OrderByDescending(c => c.Score).ThenBy(c => c.Col))
        {
            if (mapping[c.Champ] is not null || used.Contains(c.Col)) continue;
            mapping[c.Champ] = c.Col;
            used.Add(c.Col);
        }
        if (mapping.GetValueOrDefault("nomComplet") is not null && mapping.GetValueOrDefault("nom") is not null && mapping.GetValueOrDefault("prenom") is not null)
            mapping["nomComplet"] = null;
        return mapping;
    }

    /// <summary>Ligne d'en-tête : la première des 10 premières lignes qui reconnaît le plus de champs.</summary>
    public static int DetecterEntete(TypeImport type, IReadOnlyList<IReadOnlyList<string>> rows, string? niveau = null, bool autresClasses = false)
    {
        int best = 0, bestScore = -1;
        for (var i = 0; i < Math.Min(10, rows.Count); i++)
        {
            var score = AutoMap(type, rows[i], niveau, autresClasses).Values.Count(v => v is not null);
            if (score > bestScore) { best = i; bestScore = score; }
        }
        return best;
    }

    private static readonly string[] Vrais = ["oui", "o", "x", "1", "true", "vrai", "tt", "yes", "y"];
    public static bool Vrai(object? v) => Vrais.Contains(Texte.NormalizeHeader(v));
    public static List<string> SplitList(string? v) =>
        (v ?? "").Split([';', ',', '\n'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).ToList();

    [GeneratedRegex(@"\s+")] private static partial Regex Espaces();
    [GeneratedRegex("[A-Z]")] private static partial Regex Majuscule();
    [GeneratedRegex("^(f|mme|fille)", RegexOptions.IgnoreCase)] private static partial Regex Feminin();
    [GeneratedRegex("^(f|mme|madame)", RegexOptions.IgnoreCase)] private static partial Regex Madame();

    private static (Dictionary<string, object?> Rec, List<string> Errors) LireLigne(CibleImport cible, IReadOnlyList<string> row, IReadOnlyDictionary<string, int?> mapping, IReadOnlyList<Epreuve>? epreuves)
    {
        var type = cible.Type;
        var niveau = cible.Niveau;
        string? Get(string f) => mapping.TryGetValue(f, out var c) && c is { } col ? (col < row.Count ? row[col] ?? "" : "").Trim() : null;
        var errors = new List<string>();
        var rec = new Dictionary<string, object?>();
        var nomComplet = Get("nomComplet");
        if (!string.IsNullOrEmpty(nomComplet) && string.IsNullOrEmpty(Get("nom")))
        {
            // « DUPONT Marie-Claire » : mots en capitales = nom
            var words = Espaces().Split(nomComplet);
            var upper = words.Where(w => w == w.ToUpperInvariant() && Majuscule().IsMatch(w)).ToList();
            var noms = upper.Count > 0 ? upper : words.Take(1).ToList();
            rec["nom"] = string.Join(' ', noms).ToUpperInvariant();
            rec["prenom"] = string.Join(' ', words.Where(w => !noms.Contains(w)));
        }
        var champs = ChampsPour(cible);
        foreach (var f in champs)
        {
            if (f.Champ == "nomComplet") continue;
            var v = Get(f.Champ);
            if (string.IsNullOrEmpty(v)) continue;
            rec[f.Champ] = v;
        }
        if (rec.GetValueOrDefault("nom") is string nom) rec["nom"] = nom.ToUpperInvariant();

        if (type is TypeImport.Eleves or TypeImport.Stage && rec.GetValueOrDefault("dateNaissance") is string dn)
        {
            var iso = Plages.ParseDateFr(dn);
            if (iso is null) errors.Add($"Date de naissance illisible : « {dn} »");
            else rec["dateNaissance"] = iso;
        }
        if (type == TypeImport.Stage && rec.GetValueOrDefault("classe") is string sc && Niveaux.De(sc) != Niveaux.Troisieme)
            errors.Add($"La classe « {sc} » n'est pas une classe de 3e : l'oral de stage concerne les élèves de 3e");
        if (type == TypeImport.Eleves)
        {
            if (rec.ContainsKey("pap")) rec["pap"] = Vrai(rec["pap"]);
            if (niveau is not null && rec.GetValueOrDefault("classe") is string c && Niveaux.De(c) != niveau)
                errors.Add($"La classe « {c} » n'est pas une classe de {Niveaux.Libelle(niveau)} (import réservé à ce niveau)");
            if (rec.GetValueOrDefault("specialty1") is string s1) rec["specialty1"] = s1.Trim().ToUpperInvariant();
            if (rec.GetValueOrDefault("specialty2") is string s2) rec["specialty2"] = s2.Trim().ToUpperInvariant();
            if (rec.ContainsKey("tt")) rec["tt"] = Vrai(rec["tt"]);
            if (rec.GetValueOrDefault("sexe") is string sx) rec["sexe"] = Feminin().IsMatch(sx) ? "F" : "M";
            if (rec.GetValueOrDefault("amenagements") is string am)
            {
                rec["labels"] = SplitList(am).Select(x => x.ToUpperInvariant()).ToList();
                rec.Remove("amenagements");
            }
        }
        if (type == TypeImport.Enseignants)
        {
            if (rec.GetValueOrDefault("civ") is string civ) rec["civ"] = Madame().IsMatch(civ) ? "Mme" : "M.";
            if (rec.GetValueOrDefault("classes") is string cl) rec["classes"] = SplitList(cl);
            if (rec.GetValueOrDefault("maxSurveillances") is string ms)
            {
                if (!double.TryParse(ms, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) || n % 1 != 0 || n < 0)
                    errors.Add($"Maximum de surveillances invalide : « {ms} »");
                else rec["maxSurveillances"] = (int)n;
            }
            if (rec.GetValueOrDefault("teachingHours") is string th)
            {
                if (!double.TryParse(th.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) || n < 0 || n > 60)
                    errors.Add($"Heures d'enseignement invalides : « {th} »");
                else rec["teachingHours"] = n;
            }
            if (rec.GetValueOrDefault("indisponibilites") is string ind)
            {
                var r = Plages.Parse(ind);
                errors.AddRange(r.Errors);
                rec["unavailabilitySlots"] = r.Slots;
                rec["weeklyUnavailability"] = r.Weekly;
                rec.Remove("indisponibilites");
            }
        }
        foreach (var f in champs.Where(f => f.Obligatoire))
            if (rec.GetValueOrDefault(f.Champ) is null or "") errors.Add($"{f.Libelle} manquant");
        _ = epreuves;
        return (rec, errors);
    }

    /// <summary>Rejet des classes de 3e / 1re / Tle dans l'onglet « Autres classes ».</summary>
    private static void RejeterNiveauxExamen(LigneImport l)
    {
        if (l.Statut == StatutLigne.Erreur) return;
        if (Niveaux.De(l.Classe) is not { } niv) return;
        l.Statut = StatutLigne.Erreur;
        l.Changements.Clear();
        l.Erreurs.Add($"La classe « {l.Classe} » est une classe de {Niveaux.Libelle(niv)} : importez-la dans l'onglet de ce niveau");
    }

    private static string N(object? v) => Texte.NormalizeHeader(v);

    private static string Identite(TypeImport t, string? nom, string? prenom, string? classe) =>
        t == TypeImport.Enseignants ? $"{N(nom)}|{N(prenom)}" : $"{N(nom)}|{N(prenom)}|{N(classe)}";

    /// <summary>Vue commune des enregistrements existants.</summary>
    public sealed record Existant(string Id, string Nom, string Prenom, string Classe, string? Ine, Func<string, object?> Valeur);

    public static Existant VueEleve(Eleve s) => new(s.Id, s.Nom, s.Prenom, s.Classe, s.Ine, k => k switch
    {
        "nom" => s.Nom, "prenom" => s.Prenom, "classe" => s.Classe, "dateNaissance" => s.DateNaissance,
        "pap" => s.Labels?.Contains("PAP") == true, "specialty1" => s.Specialite1, "specialty2" => s.Specialite2,
        "tt" => s.TiersTemps, "ine" => s.Ine, "sexe" => s.Sexe, "labels" => s.Labels, _ => null,
    });

    public static Existant VueEnseignant(Enseignant t) => new(t.Id, t.Nom, t.Prenom, "", null, k => k switch
    {
        "civ" => t.Civ, "nom" => t.Nom, "prenom" => t.Prenom, "matiere" => t.Matiere, "id" => t.Id, "classes" => t.Classes,
        "maxSurveillances" => t.MaxSurveillances, "teachingHours" => t.HeuresEnseignement, "email" => t.Email, "unavailabilitySlots" => t.Indisponibilites,
        "weeklyUnavailability" => t.IndisponibilitesHebdo, _ => null,
    });

    public static Existant VueStage(StageCandidat c) => new(c.Id, c.Nom, c.Prenom, c.Classe, null, k => k switch
    {
        "nom" => c.Nom, "prenom" => c.Prenom, "classe" => c.Classe, "intitule" => c.Intitule, "dateNaissance" => c.DateNaissance, _ => null,
    });

    private static Existant? Trouver(TypeImport t, Dictionary<string, object?> rec, IReadOnlyList<Existant> existants)
    {
        if (t == TypeImport.Eleves && rec.GetValueOrDefault("ine") is string ine)
        {
            var byIne = existants.FirstOrDefault(s => s.Ine == ine || s.Id == ine);
            if (byIne is not null) return byIne;
        }
        if (t == TypeImport.Enseignants && rec.GetValueOrDefault("id") is string id)
        {
            var byId = existants.FirstOrDefault(x => x.Id == id);
            if (byId is not null) return byId;
        }
        var key = Identite(t, rec.GetValueOrDefault("nom") as string, rec.GetValueOrDefault("prenom") as string, rec.GetValueOrDefault("classe") as string);
        var exact = existants.FirstOrDefault(e => Identite(t, e.Nom, e.Prenom, e.Classe) == key);
        if (exact is not null) return exact;
        if (t == TypeImport.Eleves && !rec.ContainsKey("ine"))
        {
            // Changement de classe : même nom et prénom, homonyme unique
            var same = existants.Where(s => N(s.Nom) == N(rec.GetValueOrDefault("nom")) && N(s.Prenom) == N(rec.GetValueOrDefault("prenom"))).ToList();
            if (same.Count == 1) return same[0];
        }
        return null;
    }

    private static readonly string[] Jours = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

    private static string Fmt(object? v) => v switch
    {
        null or "" => "∅",
        bool b => b ? "oui" : "non",
        System.Collections.IEnumerable e and not string => Joindre(e),
        _ => Convert.ToString(v, CultureInfo.InvariantCulture) ?? "",
    };

    private static string Joindre(System.Collections.IEnumerable e)
    {
        var s = string.Join(", ", e.Cast<object?>().Select(x => x switch
        {
            PlageDatee p => $"{p.Date} {p.Start}-{p.End}",
            PlageHebdo h => $"{Jours[Math.Clamp(h.Weekday, 0, 6)]} {h.Start}-{h.End}",
            _ => Convert.ToString(x, CultureInfo.InvariantCulture),
        }));
        return s.Length == 0 ? "∅" : s;
    }

    private static readonly JsonSerializerOptions Opts = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };
    private static string J(object? v) => JsonSerializer.Serialize(v, Opts);

    private static string LibelleChamp(string k) =>
        Champs.Values.SelectMany(x => x).FirstOrDefault(f => f.Champ == k)?.Libelle
        ?? k switch { "unavailabilitySlots" => "Indisponibilités datées", "weeklyUnavailability" => "Indisponibilités récurrentes", "labels" => "Aménagements", _ => k };

    /// <summary>Lignes de données → plan d'import (statuts, changements, erreurs). Ne modifie rien.</summary>
    public static PlanImport Plan(CibleImport cible, IReadOnlyList<IReadOnlyList<string>> lignes, IReadOnlyDictionary<string, int?> mapping,
        IReadOnlyList<Existant> existants, int premiereLigne = 2, IReadOnlyList<Epreuve>? epreuves = null)
    {
        var type = cible.Type;
        var manquants = ChampsPour(cible)
            .Where(f => f.Obligatoire && mapping.GetValueOrDefault(f.Champ) is null
                && !(f.Champ is "nom" or "prenom" && mapping.GetValueOrDefault("nomComplet") is not null))
            .Select(f => f.Libelle).ToList();
        var vus = new Dictionary<string, int>();
        var res = new List<LigneImport>();
        for (var i = 0; i < lignes.Count; i++)
        {
            var line = premiereLigne + i;
            var (rec, errors) = LireLigne(cible, lignes[i], mapping, epreuves);
            LigneImport l;
            if (errors.Count > 0) l = new() { Ligne = line, Statut = StatutLigne.Erreur, Valeurs = rec, Erreurs = errors };
            else
            {
                var key = type == TypeImport.Eleves && rec.GetValueOrDefault("ine") is string ine ? $"ine:{ine}"
                    : Identite(type, rec.GetValueOrDefault("nom") as string, rec.GetValueOrDefault("prenom") as string, rec.GetValueOrDefault("classe") as string);
                if (vus.TryGetValue(key, out var prev))
                    l = new() { Ligne = line, Statut = StatutLigne.Doublon, Valeurs = rec, Erreurs = [$"Doublon de la ligne {prev}"] };
                else
                {
                    vus[key] = line;
                    var match = Trouver(type, rec, existants);
                    if (match is null) l = new() { Ligne = line, Statut = StatutLigne.Nouveau, Valeurs = rec };
                    else
                    {
                        var changes = rec.Where(kv => kv.Key is not ("ine" or "id"))
                            .Where(kv => J(match.Valeur(kv.Key) ?? (kv.Key == "pap" ? false : null)) != J(kv.Value))
                            .Select(kv => $"{LibelleChamp(kv.Key)} : {Fmt(match.Valeur(kv.Key))} → {Fmt(kv.Value)}").ToList();
                        l = new() { Ligne = line, Statut = changes.Count > 0 ? StatutLigne.MiseAJour : StatutLigne.Identique, Valeurs = rec, IdExistant = match.Id, Changements = changes };
                    }
                }
            }
            if (cible.AutresClasses) RejeterNiveauxExamen(l);
            res.Add(l);
        }
        return new PlanImport { Type = type, Lignes = res, ObligatoiresManquants = manquants };
    }

    // ------------------------------------------------------------------ application

    private static T? V<T>(Dictionary<string, object?> r, string k) => r.TryGetValue(k, out var v) && v is T t ? t : default;

    /// <summary>Applique le plan aux élèves d'une session. Aucune suppression ; les existants ne changent que si <paramref name="majExistants"/>.</summary>
    public static ResultatImport AppliquerEleves(PlanImport plan, List<Eleve> eleves, string sessionId, bool majExistants)
    {
        int a = 0, u = 0, s = 0;
        var ordre = eleves.Count == 0 ? 0 : eleves.Max(e => e.Ordre) + 1;
        foreach (var r in plan.Lignes)
        {
            var rec = r.Valeurs;
            if (r.Statut == StatutLigne.Nouveau)
            {
                var tt = V<bool>(rec, "tt");
                var labels = (V<List<string>>(rec, "labels") ?? []).Concat(tt ? ["TTEMPS"] : []).Concat(V<bool>(rec, "pap") ? ["PAP"] : []).Distinct().ToList();
                eleves.Add(new Eleve
                {
                    SessionId = sessionId, Ordre = ordre++,
                    Id = V<string>(rec, "ine") ?? Guid.NewGuid().ToString(),
                    Nom = V<string>(rec, "nom") ?? "", Prenom = V<string>(rec, "prenom") ?? "",
                    Classe = V<string>(rec, "classe") is { Length: > 0 } c ? c : "Non classé",
                    Sexe = V<string>(rec, "sexe") ?? "", TiersTemps = tt, Labels = labels, Notes = [],
                    DateNaissance = V<string>(rec, "dateNaissance"), Ine = V<string>(rec, "ine"),
                    Specialite1 = V<string>(rec, "specialty1"), Specialite2 = V<string>(rec, "specialty2"),
                });
                a++;
            }
            else if (r.Statut == StatutLigne.MiseAJour && majExistants && eleves.FirstOrDefault(e => e.Id == r.IdExistant) is { } e)
            {
                foreach (var (k, v) in rec)
                    switch (k)
                    {
                        case "nom": e.Nom = (string)v!; break;
                        case "prenom": e.Prenom = (string)v!; break;
                        case "classe": e.Classe = (string)v!; break;
                        case "dateNaissance": e.DateNaissance = (string?)v; break;
                        case "specialty1": e.Specialite1 = (string?)v; break;
                        case "specialty2": e.Specialite2 = (string?)v; break;
                        case "ine": e.Ine = (string?)v; break;
                        case "sexe": e.Sexe = (string)v!; break;
                        case "tt": e.TiersTemps = (bool)v!; break;
                    }
                var labels = (e.Labels ?? []).Concat(V<List<string>>(rec, "labels") ?? []).Distinct().ToList();
                if (rec.GetValueOrDefault("pap") is bool pap) { if (pap && !labels.Contains("PAP")) labels.Add("PAP"); if (!pap) labels.Remove("PAP"); }
                if (rec.GetValueOrDefault("tt") is bool tt2) { if (tt2 && !labels.Contains("TTEMPS")) labels.Add("TTEMPS"); if (!tt2) labels.Remove("TTEMPS"); }
                e.Labels = labels;
                u++;
            }
            else s++;
        }
        return new(a, u, s);
    }

    public static ResultatImport AppliquerEnseignants(PlanImport plan, List<Enseignant> profs, bool majExistants)
    {
        int a = 0, u = 0, s = 0;
        var ordre = profs.Count == 0 ? 0 : profs.Max(e => e.Ordre) + 1;
        foreach (var r in plan.Lignes)
        {
            var rec = r.Valeurs;
            Enseignant? t = null;
            if (r.Statut == StatutLigne.Nouveau)
            {
                t = new Enseignant
                {
                    Id = V<string>(rec, "id") ?? Guid.NewGuid().ToString(), Ordre = ordre++, Civ = "M.", Matiere = "Divers",
                    NoHSE = false, Disponibilite = "full", PlagesDisponibilite = [],
                };
                profs.Add(t);
                a++;
            }
            else if (r.Statut == StatutLigne.MiseAJour && majExistants) { t = profs.FirstOrDefault(e => e.Id == r.IdExistant); if (t is not null) u++; }
            else { s++; continue; }
            if (t is null) continue;
            foreach (var (k, v) in rec)
                switch (k)
                {
                    case "civ": t.Civ = (string)v!; break;
                    case "nom": t.Nom = (string)v!; break;
                    case "prenom": t.Prenom = (string)v!; break;
                    case "matiere": t.Matiere = (string)v!; break;
                    case "classes": t.Classes = (List<string>?)v; break;
                    case "maxSurveillances": t.MaxSurveillances = (int?)v; break;
                    case "teachingHours": t.HeuresEnseignement = (double?)v; break;
                    case "email": t.Email = (string?)v; break;
                    case "unavailabilitySlots": t.Indisponibilites = (List<PlageDatee>?)v; break;
                    case "weeklyUnavailability": t.IndisponibilitesHebdo = (List<PlageHebdo>?)v; break;
                }
        }
        return new(a, u, s);
    }

    public static ResultatImport AppliquerStage(PlanImport plan, List<StageCandidat> cands, string sessionId, bool majExistants)
    {
        int a = 0, u = 0, s = 0;
        var ordre = cands.Count == 0 ? 0 : cands.Max(e => e.Ordre) + 1;
        foreach (var r in plan.Lignes)
        {
            var rec = r.Valeurs;
            StageCandidat? c = null;
            if (r.Statut == StatutLigne.Nouveau)
            {
                c = new StageCandidat { SessionId = sessionId, Id = Guid.NewGuid().ToString(), Ordre = ordre++ };
                cands.Add(c);
                a++;
            }
            else if (r.Statut == StatutLigne.MiseAJour && majExistants) { c = cands.FirstOrDefault(e => e.Id == r.IdExistant); if (c is not null) u++; }
            else { s++; continue; }
            if (c is null) continue;
            foreach (var (k, v) in rec)
                switch (k)
                {
                    case "nom": c.Nom = (string)v!; break;
                    case "prenom": c.Prenom = (string)v!; break;
                    case "classe": c.Classe = (string)v!; break;
                    case "intitule": c.Intitule = (string)v!; break;
                    case "dateNaissance": c.DateNaissance = (string?)v; break;
                }
        }
        return new(a, u, s);
    }

    /// <summary>Modèles téléchargeables : en-têtes et une ligne d'exemple.</summary>
    public static string[][] Modele(CibleImport cible)
    {
        if (cible.Type == TypeImport.Eleves)
        {
            var tle = cible.Niveau == Niveaux.Terminale;
            string[] head = ["Nom", "Prénom", "Né(e) le", "Classe", "PAP", .. tle ? new[] { "Spécialité 1", "Spécialité 2" } : []];
            var classe = cible.Niveau switch { Niveaux.Troisieme => "3A", Niveaux.Premiere => "1G1", Niveaux.Terminale => "TG1", _ => "2A" };
            string[] ex = ["DUPONT", "Marie", "14/05/2009", classe, "non", .. tle ? new[] { "MATHS", "PC" } : []];
            return [head, ex];
        }
        if (cible.Type == TypeImport.Enseignants)
            return [["Civilité", "Nom", "Prénom", "Discipline", "Indisponibilités de surveillance"], ["Mme", "MARTIN", "Claire", "Lettres modernes", "lundi matin ; 19/05/2026 14:00-17:00"]];
        return [["Nom", "Prénom", "Classe", "Intitulé du stage"], ["DUPONT", "Marie", "3A", "Cabinet d'architecte – découverte du métier"]];
    }
}
