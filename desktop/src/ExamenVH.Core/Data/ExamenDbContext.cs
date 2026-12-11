using System.Text.Json;
using ExamenVH.Core.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ExamenVH.Core.Data;

public class ExamenDbContext(DbContextOptions<ExamenDbContext> options) : DbContext(options)
{
    public DbSet<Etablissement> Etablissements => Set<Etablissement>();
    public DbSet<JournalEntry> Journal => Set<JournalEntry>();
    public DbSet<VersionSnapshot> Versions => Set<VersionSnapshot>();
    public DbSet<Reglage> Reglages => Set<Reglage>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<Eleve> Eleves => Set<Eleve>();
    public DbSet<Enseignant> Enseignants => Set<Enseignant>();
    public DbSet<Salle> Salles => Set<Salle>();
    public DbSet<Amenagement> Amenagements => Set<Amenagement>();
    public DbSet<Epreuve> Epreuves => Set<Epreuve>();
    public DbSet<StageCandidat> StageCandidats => Set<StageCandidat>();

    /// <summary>
    /// Opérations de masse (import, reprise, remise à zéro) : une seule ligne de résumé au journal
    /// au lieu d'une ligne par élève. Les sauvegardes automatiques restent déclenchées.
    /// </summary>
    public bool JournalDetaille { get; set; } = true;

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

        b.Entity<Eleve>(e =>
        {
            e.HasKey(x => new { x.SessionId, x.Id });
            e.HasIndex(x => new { x.SessionId, x.Ordre });
            Json(e.Property(x => x.Notes));
            Json(e.Property(x => x.NotesAnnuelles));
            Json(e.Property(x => x.ChoixSpecialite));
        });
        b.Entity<Epreuve>(e =>
        {
            e.HasKey(x => new { x.SessionId, x.Id });
            Json(e.Property(x => x.Creneaux));
        });
        b.Entity<StageCandidat>().HasKey(x => new { x.SessionId, x.Id });
        b.Entity<Enseignant>(e =>
        {
            Json(e.Property(x => x.PlagesDisponibilite));
            Json(e.Property(x => x.Indisponibilites));
            Json(e.Property(x => x.IndisponibilitesHebdo));
            Json(e.Property(x => x.Edt));
        });
    }

    private static readonly JsonSerializerOptions JsonOpts = new();

    /// <summary>Stocke une valeur structurée en JSON dans une colonne texte.</summary>
    private static void Json<T>(PropertyBuilder<T> p) =>
        p.HasConversion(
            v => v == null ? null : JsonSerializer.Serialize(v, JsonOpts),
            v => v == null ? default! : JsonSerializer.Deserialize<T>(v, JsonOpts)!,
            new ValueComparer<T>(
                (a, c) => JsonSerializer.Serialize(a, JsonOpts) == JsonSerializer.Serialize(c, JsonOpts),
                v => v == null ? 0 : JsonSerializer.Serialize(v, JsonOpts).GetHashCode(),
                v => v == null ? default! : JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(v, JsonOpts), JsonOpts)!));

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
        var metierSansJournal = false;
        foreach (var e in ChangeTracker.Entries().Where(e => e.Entity is IJournalise))
        {
            if (!JournalDetaille)
            {
                if (e.State is EntityState.Added or EntityState.Deleted or EntityState.Modified) metierSansJournal = true;
                continue;
            }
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
        return lignes.Count > 0 || metierSansJournal;
    }

    private static string Valeur(object? v) => v switch
    {
        null => "(vide)",
        System.Collections.IEnumerable list and not string and not byte[] => Liste(list),
        byte[] bytes => $"image de {Math.Max(1, bytes.Length / 1024)} Ko",
        bool x => x ? "oui" : "non",
        string s when s.Length == 0 => "(vide)",
        _ => v.ToString() ?? "",
    };

    private static string Liste(System.Collections.IEnumerable list)
    {
        var items = list.Cast<object?>().Select(x => x switch
        {
            PlageDatee p => $"{p.Date} {p.Start}-{p.End}",
            PlageHebdo h => $"{h.Weekday} {h.Start}-{h.End}",
            System.Collections.DictionaryEntry de => $"{de.Key}={de.Value}",
            _ => Convert.ToString(x, System.Globalization.CultureInfo.InvariantCulture) ?? "",
        }).ToList();
        return items.Count == 0 ? "(vide)" : string.Join(", ", items);
    }

    private static string Decrire(EntityEntry e, bool avant) =>
        string.Join(" ; ", e.Properties.Where(p => !p.Metadata.IsPrimaryKey() && p.Metadata.Name is not ("Ordre" or "Extra" or "Donnees" or "IdNumerique"))
            .Select(p => $"{p.Metadata.Name} : {Valeur(avant ? p.OriginalValue : p.CurrentValue)}"));

    private static string Differences(EntityEntry e) =>
        string.Join(" ; ", e.Properties
            .Where(p => p.IsModified && p.Metadata.Name is not ("Ordre" or "Extra") && !Egal(p.OriginalValue, p.CurrentValue))
            .Select(p => p.Metadata.Name is "Donnees" or "AutresParametres" ? $"{p.Metadata.Name} : modifiées"
                : p.CurrentValue is byte[] || p.OriginalValue is byte[]
                ? $"{p.Metadata.Name} : {(p.CurrentValue is null ? "image retirée" : "image remplacée")}"
                : $"{p.Metadata.Name} : {Valeur(p.OriginalValue)} → {Valeur(p.CurrentValue)}"));

    private static bool Egal(object? a, object? b) =>
        a is byte[] x && b is byte[] y ? x.AsSpan().SequenceEqual(y)
        : a is System.Collections.IEnumerable && a is not string || b is System.Collections.IEnumerable && b is not string
            ? JsonSerializer.Serialize(a, JsonOpts) == JsonSerializer.Serialize(b, JsonOpts)
            : Equals(a, b);
}

/// <summary>Utilisée par « dotnet ef » pour générer les migrations.</summary>
public class DesignTimeFactory : Microsoft.EntityFrameworkCore.Design.IDesignTimeDbContextFactory<ExamenDbContext>
{
    public ExamenDbContext CreateDbContext(string[] args) => new(ExamenDbContext.OptionsFor("design.db"));
}
