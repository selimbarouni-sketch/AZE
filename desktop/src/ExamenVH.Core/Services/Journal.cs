using System.Globalization;
using System.Text;
using ExamenVH.Core.Data;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

public sealed class Journal(Database database)
{
    /// <summary>Lignes du journal, les plus récentes d'abord, filtrées par texte et par période.</summary>
    public IReadOnlyList<JournalEntry> Search(string? texte = null, DateTime? du = null, DateTime? au = null, int max = 3000)
    {
        using var db = database.CreateContext();
        IQueryable<JournalEntry> q = db.Journal.AsNoTracking();
        if (du is { } d) q = q.Where(j => j.Horodatage >= d.Date);
        if (au is { } a) q = q.Where(j => j.Horodatage < a.Date.AddDays(1));
        if (!string.IsNullOrWhiteSpace(texte))
        {
            var t = texte.Trim();
            q = q.Where(j => EF.Functions.Like(j.Action, $"%{t}%") || EF.Functions.Like(j.Objet, $"%{t}%") || EF.Functions.Like(j.Details, $"%{t}%"));
        }
        return q.OrderByDescending(j => j.Horodatage).ThenByDescending(j => j.Id).Take(max).ToList();
    }

    /// <summary>Ajoute un événement (sauvegarde, restauration, mise à jour…).</summary>
    public void Add(string action, string objet, string details = "")
    {
        using var db = database.CreateContext();
        db.Journal.Add(new JournalEntry { Horodatage = database.Maintenant(), Action = action, Objet = objet, Details = details });
        db.SaveChanges();
    }

    /// <summary>Export CSV (point-virgule, UTF-8 avec BOM : s'ouvre directement dans Excel).</summary>
    public static string ToCsv(IEnumerable<JournalEntry> lignes)
    {
        static string Q(string s) => "\"" + s.Replace("\"", "\"\"") + "\"";
        var sb = new StringBuilder("Date;Heure;Action;Objet;Détails\r\n");
        foreach (var j in lignes)
            sb.Append(j.Horodatage.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)).Append(';')
              .Append(j.Horodatage.ToString("HH:mm:ss", CultureInfo.InvariantCulture)).Append(';')
              .Append(Q(j.Action)).Append(';').Append(Q(j.Objet)).Append(';').Append(Q(j.Details)).Append("\r\n");
        return sb.ToString();
    }
}

/// <summary>Réglages de l'application, stockés dans la base.</summary>
public sealed class Settings(Database database)
{
    public const string JoursConservation = "sauvegardes.joursConservation";
    public const string ProposerCopieUsb = "sauvegardes.proposerCopieUsb";
    public const string AdresseMisesAJour = "misesAJour.adresse";
    public const string DerniereCopieExterne = "sauvegardes.derniereCopieExterne";
    /// <summary>Session active (clé de la session).</summary>
    public const string SessionActive = "session.active";
    /// <summary>Verrous d'édition repris du site (uiState.locked), JSON.</summary>
    public const string Verrous = "verrous";

    public const string AdresseMisesAJourParDefaut = "https://github.com/selimbarouni-sketch/examenvh-releases";

    public string Get(string cle, string defaut = "")
    {
        using var db = database.CreateContext();
        return db.Reglages.AsNoTracking().FirstOrDefault(r => r.Cle == cle)?.Valeur ?? defaut;
    }

    public int GetInt(string cle, int defaut) => int.TryParse(Get(cle), out var v) ? v : defaut;
    public bool GetBool(string cle, bool defaut) => bool.TryParse(Get(cle), out var v) ? v : defaut;

    public void Set(string cle, string valeur)
    {
        using var db = database.CreateContext();
        var r = db.Reglages.FirstOrDefault(x => x.Cle == cle);
        if (r is null) db.Reglages.Add(new Reglage { Cle = cle, Valeur = valeur });
        else r.Valeur = valeur;
        db.SaveChanges();
    }
}
