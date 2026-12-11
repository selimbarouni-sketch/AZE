using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace ExamenVH.Core.Data;

public class ExamenDbContext(DbContextOptions<ExamenDbContext> options) : DbContext(options)
{
    public DbSet<Etablissement> Etablissements => Set<Etablissement>();
    public DbSet<JournalEntry> Journal => Set<JournalEntry>();
    public DbSet<VersionSnapshot> Versions => Set<VersionSnapshot>();
    public DbSet<Reglage> Reglages => Set<Reglage>();

    /// <summary>Appelé après chaque enregistrement qui a modifié des données métier.</summary>
    public Action? ApresModification { get; set; }

    /// <summary>Horloge (remplaçable dans les tests).</summary>
    public Func<DateTime> Maintenant { get; set; } = () => DateTime.Now;

    public static DbContextOptions<ExamenDbContext> OptionsFor(string dbPath) =>
        new DbContextOptionsBuilder<ExamenDbContext>()
            .UseSqlite($"Data Source={dbPath};Pooling=False")
            .Options;

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Etablissement>().Property(e => e.Id).ValueGeneratedNever();
        b.Entity<JournalEntry>().HasIndex(j => j.Horodatage);
        b.Entity<VersionSnapshot>().HasIndex(v => v.CreeLe);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        var metier = Journaliser();
        var n = base.SaveChanges(acceptAllChangesOnSuccess);
        if (metier) ApresModification?.Invoke();
        return n;
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken ct = default)
    {
        var metier = Journaliser();
        var n = await base.SaveChangesAsync(acceptAllChangesOnSuccess, ct);
        if (metier) ApresModification?.Invoke();
        return n;
    }

    /// <summary>Ajoute une ligne de journal pour chaque entité journalisée modifiée.</summary>
    private bool Journaliser()
    {
        ChangeTracker.DetectChanges();
        var now = Maintenant();
        var lignes = new List<JournalEntry>();
        foreach (var e in ChangeTracker.Entries().Where(e => e.Entity is IJournalise))
        {
            var objet = ((IJournalise)e.Entity).LibelleJournal;
            switch (e.State)
            {
                case EntityState.Added:
                    lignes.Add(new() { Horodatage = now, Action = "Création", Objet = objet, Details = Decrire(e, avant: false) });
                    break;
                case EntityState.Deleted:
                    lignes.Add(new() { Horodatage = now, Action = "Suppression", Objet = objet, Details = Decrire(e, avant: true) });
                    break;
                case EntityState.Modified:
                    var d = Differences(e);
                    if (d.Length > 0) lignes.Add(new() { Horodatage = now, Action = "Modification", Objet = objet, Details = d });
                    break;
            }
        }
        Journal.AddRange(lignes);
        return lignes.Count > 0;
    }

    private static string Valeur(object? v) => v switch
    {
        null => "(vide)",
        byte[] bytes => $"image de {Math.Max(1, bytes.Length / 1024)} Ko",
        bool x => x ? "oui" : "non",
        string s when s.Length == 0 => "(vide)",
        _ => v.ToString() ?? "",
    };

    private static string Decrire(EntityEntry e, bool avant) =>
        string.Join(" ; ", e.Properties.Where(p => !p.Metadata.IsPrimaryKey())
            .Select(p => $"{p.Metadata.Name} : {Valeur(avant ? p.OriginalValue : p.CurrentValue)}"));

    private static string Differences(EntityEntry e) =>
        string.Join(" ; ", e.Properties
            .Where(p => p.IsModified && !Egal(p.OriginalValue, p.CurrentValue))
            .Select(p => p.CurrentValue is byte[] || p.OriginalValue is byte[]
                ? $"{p.Metadata.Name} : {(p.CurrentValue is null ? "image retirée" : "image remplacée")}"
                : $"{p.Metadata.Name} : {Valeur(p.OriginalValue)} → {Valeur(p.CurrentValue)}"));

    private static bool Egal(object? a, object? b) =>
        a is byte[] x && b is byte[] y ? x.AsSpan().SequenceEqual(y) : Equals(a, b);
}

/// <summary>Utilisée par « dotnet ef » pour générer les migrations.</summary>
public class DesignTimeFactory : Microsoft.EntityFrameworkCore.Design.IDesignTimeDbContextFactory<ExamenDbContext>
{
    public ExamenDbContext CreateDbContext(string[] args) => new(ExamenDbContext.OptionsFor("design.db"));
}
