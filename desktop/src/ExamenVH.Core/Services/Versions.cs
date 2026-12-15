using System.Text.Json;
using ExamenVH.Core.Data;
using Microsoft.EntityFrameworkCore;

namespace ExamenVH.Core.Services;

/// <summary>
/// Contenu d'une version : toutes les données, au format du fichier « Sauvegarder Projet » du site
/// (format 2). Le format 1 (lot 1 : établissement seul) reste relisible.
/// </summary>
public static class DataSnapshot
{
    public static string Capture(ExamenDbContext db)
    {
        string R(string cle) => db.Reglages.AsNoTracking().FirstOrDefault(r => r.Cle == cle)?.Valeur ?? "";
        var verrous = R(Settings.Verrous);
        var p = WebProject.Lire(db, R(Settings.SessionActive), verrous.Length > 0 ? verrous : "{}");
        var o = new System.Text.Json.Nodes.JsonObject { ["format"] = 2, ["projet"] = WebProject.Export(p) };
        return o.ToJsonString();
    }

    /// <summary>Remplace les données actuelles par celles de la version (enregistre).</summary>
    public static void Restore(ExamenDbContext db, string json)
    {
        var node = System.Text.Json.Nodes.JsonNode.Parse(json) as System.Text.Json.Nodes.JsonObject ?? throw new InvalidDataException("Version illisible.");
        if (node["projet"] is System.Text.Json.Nodes.JsonObject projet)
        {
            WebProject.Remplacer(db, WebProject.Import(projet));
            return;
        }
        // Format 1 : établissement seul
        if (node["Etablissement"] is { } e && e.Deserialize<Etablissement>() is { } src)
        {
            src.Id = 1;
            var cur = db.Etablissements.FirstOrDefault();
            if (cur is null) db.Etablissements.Add(src);
            else db.Entry(cur).CurrentValues.SetValues(src);
            db.SaveChanges();
        }
    }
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
            Donnees = DataSnapshot.Capture(db),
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
        var now = database.Maintenant();
        db.Versions.Add(new VersionSnapshot
        {
            CreeLe = now,
            Libelle = $"Avant restauration de « {v.Libelle} »",
            Donnees = DataSnapshot.Capture(db),
        });
        db.SaveChanges();
        DataSnapshot.Restore(db, v.Donnees);
        db.Journal.Add(new JournalEntry { Horodatage = now, Action = "Restauration", Objet = v.Libelle, Details = $"Version du {v.CreeLe:dd/MM/yyyy HH:mm} restaurée" });
        db.SaveChanges();
        db.ApresModification?.Invoke();
    }

    public void Delete(int id)
    {
        using var db = database.CreateContext();
        var v = db.Versions.FirstOrDefault(x => x.Id == id) ?? throw new KeyNotFoundException("Version introuvable.");
        db.Versions.Remove(v);
        db.Journal.Add(new JournalEntry { Horodatage = database.Maintenant(), Action = "Version", Objet = v.Libelle, Details = "Version supprimée" });
        db.SaveChanges();
    }

    /// <summary>
    /// Données d'une session dans une version (ou dans l'état actuel si <paramref name="id"/> est null), au format du site.
    /// Null si la version ne contient pas cette session (ou est au format 1).
    /// </summary>
    public System.Text.Json.Nodes.JsonObject? Session(int? id, string session)
    {
        using var db = database.CreateContext();
        var json = id is { } i ? db.Versions.AsNoTracking().Where(x => x.Id == i).Select(x => x.Donnees).FirstOrDefault() : DataSnapshot.Capture(db);
        if (string.IsNullOrEmpty(json)) return null;
        return (System.Text.Json.Nodes.JsonNode.Parse(json)?["projet"]?["datasets"]?[session] as System.Text.Json.Nodes.JsonObject)?.DeepClone() as System.Text.Json.Nodes.JsonObject;
    }

    /// <summary>Différences lisibles de la session entre deux versions (diffDatasets du site) ; <paramref name="b"/> null = état actuel.</summary>
    public List<Domain.Changement>? Comparer(int a, int? b, string session) =>
        Session(a, session) is { } x && Session(b, session) is { } y ? Domain.DiffVersions.Comparer(x, y) : null;
}
