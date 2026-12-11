using System.Text.Json;
using ExamenVH.Core.Data;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>
/// Contenu d'une version : toutes les données métier. Chaque lot ajoute ici ses tables
/// (élèves, salles, épreuves…), ce qui les rend automatiquement versionnées et restaurables.
/// </summary>
public sealed class DataSnapshot
{
    public int Format { get; set; } = 1;
    public Etablissement? Etablissement { get; set; }

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = false };
    public string ToJson() => JsonSerializer.Serialize(this, Json);
    public static DataSnapshot FromJson(string json) =>
        JsonSerializer.Deserialize<DataSnapshot>(json, Json) ?? throw new InvalidDataException("Version illisible.");

    public static DataSnapshot Capture(ExamenDbContext db) => new()
    {
        Etablissement = db.Etablissements.AsNoTracking().FirstOrDefault(),
    };

    /// <summary>Remplace les données actuelles par celles de l'instantané (dans le contexte, sans enregistrer).</summary>
    public void ApplyTo(ExamenDbContext db)
    {
        if (Etablissement is { } src)
        {
            var cur = db.Etablissements.FirstOrDefault();
            if (cur is null) db.Etablissements.Add(Copy(src));
            else db.Entry(cur).CurrentValues.SetValues(src);
        }
    }

    private static Etablissement Copy(Etablissement e) => FromJson(new DataSnapshot { Etablissement = e }.ToJson()).Etablissement!;
}

/// <summary>Versions nommées des données, comparables à l'écran « Versions et journal » de l'application web.</summary>
public sealed class Versions(Database database)
{
    public IReadOnlyList<VersionSnapshot> List()
    {
        using var db = database.CreateContext();
        return db.Versions.AsNoTracking().OrderByDescending(v => v.CreeLe).ThenByDescending(v => v.Id)
            .Select(v => new VersionSnapshot { Id = v.Id, CreeLe = v.CreeLe, Libelle = v.Libelle, Donnees = "" })
            .ToList();
    }

    public VersionSnapshot Create(string libelle)
    {
        using var db = database.CreateContext();
        var v = new VersionSnapshot
        {
            CreeLe = database.Maintenant(),
            Libelle = string.IsNullOrWhiteSpace(libelle) ? "Version sans nom" : libelle.Trim(),
            Donnees = DataSnapshot.Capture(db).ToJson(),
        };
        db.Versions.Add(v);
        db.Journal.Add(new JournalEntry { Horodatage = v.CreeLe, Action = "Version", Objet = v.Libelle, Details = "Version créée" });
        db.SaveChanges();
        return v;
    }

    /// <summary>Restaure une version. Une version « Avant restauration » est créée d'abord.</summary>
    public void Restore(int id)
    {
        using var db = database.CreateContext();
        var v = db.Versions.AsNoTracking().FirstOrDefault(x => x.Id == id) ?? throw new KeyNotFoundException("Version introuvable.");
        var snap = DataSnapshot.FromJson(v.Donnees);
        var now = database.Maintenant();
        db.Versions.Add(new VersionSnapshot
        {
            CreeLe = now,
            Libelle = $"Avant restauration de « {v.Libelle} »",
            Donnees = DataSnapshot.Capture(db).ToJson(),
        });
        snap.ApplyTo(db);
        db.Journal.Add(new JournalEntry { Horodatage = now, Action = "Restauration", Objet = v.Libelle, Details = $"Version du {v.CreeLe:dd/MM/yyyy HH:mm} restaurée" });
        db.SaveChanges();
    }

    public void Delete(int id)
    {
        using var db = database.CreateContext();
        var v = db.Versions.FirstOrDefault(x => x.Id == id) ?? throw new KeyNotFoundException("Version introuvable.");
        db.Versions.Remove(v);
        db.Journal.Add(new JournalEntry { Horodatage = database.Maintenant(), Action = "Version", Objet = v.Libelle, Details = "Version supprimée" });
        db.SaveChanges();
    }
}
