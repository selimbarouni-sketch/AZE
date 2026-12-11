using System.Text.Json.Nodes;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Services;
using Xunit;

namespace ExamenVH.Core.Tests;

/// <summary>
/// Comparaison systématique avec le moteur du site : les scénarios de Donnees/repartition-site.json ont été
/// calculés par src/domain/distribution.ts (même fichier de projet en entrée).
/// </summary>
public class PariteRepartitionTests
{
    private static JsonArray Scenarios() =>
        (JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Donnees", "repartition-site.json")))!["scenarios"] as JsonArray)!;

    public static IEnumerable<object[]> Noms() => Scenarios().Select((s, i) => new object[] { i, s!["nom"]!.GetValue<string>() });

    private static (ProjetDonnees P, Session Active) Projet(JsonObject sc)
    {
        var p = WebProject.Import((JsonObject)sc["projet"]!.DeepClone());
        return (p, p.Sessions.First(s => s.Id == p.SessionActive));
    }

    [Theory, MemberData(nameof(Noms))]
    public void Inscriptions_et_horaires_identiques_au_site(int i, string nom)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var (p, act) = Projet(sc);
        var eleves = p.Eleves.Where(e => e.SessionId == act.Id).OrderBy(e => e.Ordre).ToList();
        var epreuves = p.Epreuves.Where(e => e.SessionId == act.Id).OrderBy(e => e.Ordre).ToList();
        var attendu = sc["inscriptions"]!.AsArray().Select(x => x!.GetValue<string>()).ToList();
        var obtenu = eleves.Select(s => string.Join("|", epreuves.Select(e => Inscriptions.Passe(s, e)
            ? string.Join(",", Inscriptions.FenetresCandidat(s, e).Select(w => $"{w.Date} {w.Debut}-{w.Fin}")) : "-"))).ToList();
        Assert.Equal(attendu, obtenu);
        Assert.NotEmpty(nom);
    }

    [Theory, MemberData(nameof(Noms))]
    public void Repartition_identique_au_site(int i, string nom)
    {
        var sc = (JsonObject)Scenarios()[i]!;
        var (p, act) = Projet(sc);
        var autres = p.Sessions.Where(s => s.Id != act.Id).Select(s => new VueSession(s.Libelle,
            p.Eleves.Where(e => e.SessionId == s.Id).OrderBy(e => e.Ordre).ToList(),
            p.Epreuves.Where(e => e.SessionId == s.Id).OrderBy(e => e.Ordre).ToList(),
            DonneesSession.Distribution(s.Donnees))).ToList();
        var ctx = new ContexteRepartition(act,
            p.Eleves.Where(e => e.SessionId == act.Id).OrderBy(e => e.Ordre).ToList(),
            p.Epreuves.Where(e => e.SessionId == act.Id).OrderBy(e => e.Ordre).ToList(),
            p.Salles.OrderBy(s => s.Ordre).ToList(),
            DonneesSession.Distribution(act.Donnees), DonneesSession.VerrousRepartition(act.Donnees),
            DonneesSession.SeuilSalleSeparee(p.Etablissement), 2, autres);
        var mode = sc["mode"]!.GetValue<string>() == "completer" ? ModeRepartition.Completer : ModeRepartition.Reconstruire;
        var r = Repartition.Repartir(ctx.Eleves, ctx.Salles, ctx.Epreuves, ctx.Distribution, ctx.Verrous,
            new OptionsRepartition { Mode = mode, SeuilSalleSeparee = ctx.Seuil }, Repartition.OccupationAutres(autres));

        var att = sc["attendu"]!.AsObject();
        var distAtt = att["distribution"]!.AsObject().ToDictionary(kv => kv.Key, kv => kv.Value!.AsArray().Select(x => x!.GetValue<string>()).ToList());
        Assert.Equal(distAtt.Keys.Order(), r.Distribution.Keys.Order());
        foreach (var (salle, ids) in distAtt) Assert.Equal(ids, r.Distribution[salle].Select(e => e.Id).ToList());
        Assert.Equal(att["nonPlaces"]!.AsArray().Select(x => $"{x!["id"]} : {x["raison"]} → {string.Join(" / ", x["suggestions"]!.AsArray().Select(y => y!.GetValue<string>()))}"),
            r.NonPlaces.Select(u => $"{u.Eleve.Id} : {u.Raison} → {string.Join(" / ", u.Suggestions)}"));
        Assert.Equal(att["avertissements"]!.AsArray().Select(x => x!.GetValue<string>()), r.Avertissements);
        Assert.Equal(att["deplaces"]!.GetValue<int>(), r.Deplaces.Count);
        Assert.Equal(att["niveaux"]!.AsArray().Select(x => $"{x!["niveau"]?.ToString() ?? "null"}:{x["candidats"]}:{x["amenages"]}:{x["salleSeparee"]}:{string.Join(",", x["salles"]!.AsArray().Select(y => y!.GetValue<string>()))}:{x["places"]}"),
            r.Niveaux.Select(x => $"{(x.Niveau is null ? "null" : x.Niveau)}:{x.Candidats}:{x.Amenages}:{x.SalleSeparee.ToString().ToLowerInvariant()}:{string.Join(",", x.Salles)}:{x.Places}"));
        Assert.NotEmpty(nom);
    }
}

public class EpreuvesTests
{
    private static Eleve E(string classe, Action<Eleve>? f = null) { var e = new Eleve { Id = Guid.NewGuid().ToString(), Nom = "N", Prenom = "P", Classe = classe }; f?.Invoke(e); return e; }
    private static Epreuve X(string cat, Action<Epreuve>? f = null)
    {
        var e = new Epreuve { Id = "x" + Guid.NewGuid().ToString("N")[..6], Nom = "Épreuve", Date = "2027-06-14", Heure = "08:00", HeureTT = "08:00", DureeStd = 120, DureeTT = 160, Categorie = cat };
        f?.Invoke(e); return e;
    }

    [Fact]
    public void Regles_inscription_du_site()
    {
        Assert.True(Inscriptions.Passe(E("3A"), X("DNB")));
        Assert.False(Inscriptions.Passe(E("3A"), X("BAC")));
        Assert.False(Inscriptions.Passe(E("2A"), X("DNB")));
        Assert.False(Inscriptions.Passe(E("2A"), X("BLANC", e => e.Classes = [])));
        Assert.True(Inscriptions.Passe(E("2 a"), X("BLANC", e => e.Classes = ["2A"])));
        Assert.False(Inscriptions.Passe(E("3A"), X("DNB", e => e.Nom = "Dictée")));
        Assert.True(Inscriptions.Passe(E("3A"), X("DNB", e => e.Nom = "Français – partie 1 (dont dictée)")));
        var tle = E("TB", s => { s.Specialite1 = "SVT"; s.Specialite2 = "Maths"; });
        Assert.False(Inscriptions.Passe(tle, X("BAC", e => e.Specialite = "SES")));
        Assert.True(Inscriptions.Passe(tle, X("BAC", e => e.Specialite = "svt")));
        var x = X("DNB");
        Assert.False(Inscriptions.Passe(E("3A", s => s.Dispenses = [x.Id]), x));
        Assert.True(Inscriptions.Passe(E("2A", s => s.Epreuves = [x.Id]), x));
    }

    [Fact]
    public void Horaires_tiers_temps_et_duree_de_specialite()
    {
        var x = X("BAC", e => { e.NumeroSpecialite = 1; e.DureeStd = 240; e.DureeTT = 320; e.HeureTT = "08:00"; });
        var svt = E("TA", s => s.Specialite1 = "SVT");
        Assert.Equal((480, 690), (Inscriptions.FenetresCandidat(svt, x)[0].Debut, Inscriptions.FenetresCandidat(svt, x)[0].Fin));
        svt.TiersTemps = true;
        Assert.Equal(480 + 280, Inscriptions.FenetresCandidat(svt, x)[0].Fin);
        var autre = E("TA", s => { s.Specialite1 = "Arts"; s.TiersTemps = true; });
        Assert.Equal(480 + 320, Inscriptions.FenetresCandidat(autre, x)[0].Fin);
    }

    [Fact]
    public void Modeles_du_site()
    {
        var bac = ModelesEpreuves.Modele("BAC", "2027-06-15"); // mardi
        Assert.Equal(["Spécialité 1", "Spécialité 2", "Philosophie"], bac.Select(e => e.Nom));
        Assert.Equal(["2027-06-15", "2027-06-16", "2027-06-19"], bac.Select(e => e.Date));
        Assert.Equal(320, bac[0].DureeTT);
        Assert.Equal("2027-06-19", ModelesEpreuves.SamediDe("2027-06-20")); // dimanche → samedi précédent
        var dnb = ModelesEpreuves.Modele("DNB", "2027-06-21");
        Assert.Equal(5, dnb.Count);
        Assert.Equal(("10:45", 120.0), (dnb[1].HeureTT, dnb[1].DureeTT));
        Assert.Equal(("11:20", 80.0), (dnb[4].HeureTT, dnb[4].DureeTT));
        Assert.All(dnb, e => Assert.StartsWith("ex_", e.Id));
        Assert.Equal(dnb.Count, dnb.Select(e => e.Id).Distinct().Count());
    }

    [Fact]
    public void Renumerotation_du_planning_comme_replaceExams()
    {
        var d = """{"planning":{"0_101_08:00_std_0":"t1","1_102_08:00_std_0":"t2","2_103_x":"t3","volant":"t9"},"planningLocks":{"1_102_08:00_std_0":true},"autre":1}""";
        var r = DonneesSession.Objet(DonneesSession.RenumeroterPlanning(d, ["a", "b", "c"], ["c", "b"]));
        var p = r["planning"]!.AsObject();
        Assert.Equal(["1_102_08:00_std_0", "0_103_x", "volant"], p.Select(kv => kv.Key).Order(StringComparer.Ordinal).Reverse().OrderBy(k => k == "volant").ThenBy(k => k == "0_103_x").Select(k => k));
        Assert.Equal("t2", p["1_102_08:00_std_0"]!.GetValue<string>());
        Assert.Equal("t3", p["0_103_x"]!.GetValue<string>());
        Assert.False(p.ContainsKey("0_101_08:00_std_0"));
        Assert.True(r["planningLocks"]!["1_102_08:00_std_0"]!.GetValue<bool>());
        Assert.Equal(1, r["autre"]!.GetValue<int>());
        Assert.Equal(1, DonneesSession.Surveillances(d, [1]));
    }

    [Fact]
    public void Repartition_enregistree_au_format_du_site()
    {
        var a = E("3A", s => s.Id = "a"); var b = E("3B", s => s.Id = "b");
        var d0 = """{"distribution":{"101":[{"id":"z","nom":"ANCIEN"}],"Zone Tampon":[{"id":"b"}]},"planning":{}}""";
        Assert.Equal(["101"], DonneesSession.Distribution(d0).Keys);
        var dist = Organisation.Deplacer(DonneesSession.Distribution(d0), "a", "101");
        dist = Organisation.Deplacer(dist, "b", "102");
        var d1 = DonneesSession.AvecDistribution(d0, dist, [a, b]);
        var o = DonneesSession.Objet(d1)["distribution"]!.AsObject();
        Assert.Equal(["z", "a"], o["101"]!.AsArray().Select(x => x!["id"]!.GetValue<string>()));
        Assert.Equal("ANCIEN", o["101"]![0]!["nom"]!.GetValue<string>());
        Assert.Equal("3B", o["102"]![0]!["classe"]!.GetValue<string>());
        Assert.False(o.ContainsKey("Zone Tampon"));
        var d2 = Organisation.Deplacer(DonneesSession.Distribution(d1), "a", Repartition.ZoneTampon);
        Assert.Equal(["z"], d2["101"]);
    }

    [Fact]
    public void Seuil_de_salle_separee_dans_les_parametres()
    {
        var e = new Etablissement();
        Assert.Equal(4, DonneesSession.SeuilSalleSeparee(e));
        DonneesSession.FixerSeuilSalleSeparee(e, 0);
        Assert.Equal(1, DonneesSession.SeuilSalleSeparee(e));
        DonneesSession.FixerSeuilSalleSeparee(e, 6);
        Assert.Equal(6, DonneesSession.SeuilSalleSeparee(e));
    }

    [Fact]
    public void Disciplines_normalisees()
    {
        Assert.Equal(["FRANCAIS", "PHILO"], Disciplines.Cles("HLP").Order());
        Assert.Equal(["PC", "SVT", "TECHNO"], Disciplines.Cles("Sciences").Order());
        Assert.Equal(["HG"], Disciplines.Cles("Histoire-géographie-EMC"));
        var x = new Epreuve { Nom = "Spécialité 1", NumeroSpecialite = 1 };
        Assert.Equal(["MATHS", "SVT"], Disciplines.DeEpreuve(x, [new Eleve { Specialite1 = "SVT" }, new Eleve { Specialite1 = "Maths" }]).Order());
    }
}
