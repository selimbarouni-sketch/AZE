using System.Globalization;
using ExamenVH.Core.Data;
using ExamenVH.Core.Services;

namespace ExamenVH.Core.Domain;

/// <summary>Modèles d'épreuves par examen (src/domain/examTemplates.ts), entièrement modifiables ensuite.</summary>
public static class ModelesEpreuves
{
    public static readonly Dictionary<string, string> Libelles = new()
    {
        ["BAC"] = "Terminale – baccalauréat", ["EAF"] = "Première – EAF", ["DNB"] = "3e – DNB",
    };

    public static string AjouterJours(string iso, int n) =>
        DateTime.ParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture).AddDays(n).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>Samedi de la semaine (lundi → dimanche) qui contient la date.</summary>
    public static string SamediDe(string iso)
    {
        var d = DateTime.ParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var dow = (int)d.DayOfWeek;
        return AjouterJours(iso, dow == 0 ? -1 : 6 - dow);
    }

    private static int Tt(int min) => (int)Math.Round(min * 4 / 3.0, MidpointRounding.AwayFromZero);

    private static Epreuve Ex(string cat, string nom, string date, string heure, int dur, Action<Epreuve>? extra = null)
    {
        var e = new Epreuve
        {
            Id = WebProject.NewExamId(), Nom = nom, Date = date, Heure = heure, HeureTT = heure, DureeStd = dur, DureeTT = Tt(dur),
            Creneaux = new CreneauxEpreuve(), Categorie = cat,
        };
        extra?.Invoke(e);
        return e;
    }

    public static List<Epreuve> Modele(string categorie, string premierJour)
    {
        var d2 = AjouterJours(premierJour, 1);
        return categorie switch
        {
            "BAC" =>
            [
                Ex("BAC", "Spécialité 1", premierJour, "08:00", 240, e => e.NumeroSpecialite = 1),
                Ex("BAC", "Spécialité 2", d2, "08:00", 240, e => e.NumeroSpecialite = 2),
                Ex("BAC", "Philosophie", SamediDe(premierJour), "08:00", 240, e => e.Discipline = "Philosophie"),
            ],
            "EAF" =>
            [
                Ex("EAF", "Français", premierJour, "08:00", 240, e => e.Discipline = "Français"),
                Ex("EAF", "Mathématiques", premierJour, "14:00", 120, e => e.Discipline = "Mathématiques"),
            ],
            _ =>
            [
                Ex("DNB", "Français – partie 1 (dont dictée)", premierJour, "08:30", 90, e => { e.Discipline = "Français"; e.DureeTT = 120; }),
                Ex("DNB", "Français – partie 2", premierJour, "10:15", 90, e => { e.Discipline = "Français"; e.DureeTT = 120; e.HeureTT = "10:45"; }),
                Ex("DNB", "Mathématiques", premierJour, "14:00", 120, e => e.Discipline = "Mathématiques"),
                Ex("DNB", "Histoire-géographie-EMC", d2, "08:30", 120, e => e.Discipline = "Histoire-géographie"),
                Ex("DNB", "Sciences", d2, "10:45", 60, e => { e.Discipline = "Sciences"; e.HeureTT = "11:20"; }),
            ],
        };
    }
}
