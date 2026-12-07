using System.Reflection;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;

namespace PocketLedger.Infrastructure;

/// <summary>
/// Every query is filtered to the current user and every insert is stamped with them, so no
/// controller or service handles UserId itself (§6: "UserId always comes from the token").
/// </summary>
public sealed class PocketLedgerDbContext(DbContextOptions<PocketLedgerDbContext> options, ICurrentUser currentUser)
    : DbContext(options)
{
    /// <summary>Name of the per-user query filter. Other filters (e.g. soft delete) get their own names,
    /// so <c>IgnoreQueryFilters([...])</c> can lift one without ever lifting this one.</summary>
    public const string UserFilter = "User";

    private string UserId => currentUser.UserId;

    public DbSet<UserSettings> UserSettings => Set<UserSettings>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var configure = typeof(PocketLedgerDbContext).GetMethod(nameof(ConfigureEntity), BindingFlags.NonPublic | BindingFlags.Instance)!;
        foreach (var type in model.Model.GetEntityTypes().Where(t => typeof(Entity).IsAssignableFrom(t.ClrType)))
            configure.MakeGenericMethod(type.ClrType).Invoke(this, [model]);

        model.Entity<UserSettings>(e =>
        {
            e.HasIndex(s => s.UserId).IsUnique();
            e.Property(s => s.BaseCurrency).HasColumnType("char(3)");
            e.Property(s => s.WeekStart).HasConversion<byte>();
            e.Property(s => s.Locale).HasMaxLength(10);
        });
    }

    /// <summary>Applied to every <see cref="Entity"/>, so a new table can't be left unfiltered.</summary>
    private void ConfigureEntity<T>(ModelBuilder model) where T : Entity
    {
        var entity = model.Entity<T>();
        entity.Property(e => e.UserId).HasMaxLength(64).IsRequired();
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.HasQueryFilter(UserFilter, e => e.UserId == UserId);
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries<Entity>())
        {
            if (entry.State == EntityState.Added)
            {
                entry.Entity.UserId = UserId;
                entry.Entity.CreatedAtUtc = now;
                entry.Entity.UpdatedAtUtc = now;
            }
            else if (entry.State == EntityState.Modified)
            {
                entry.Property(e => e.UserId).IsModified = false;
                entry.Property(e => e.CreatedAtUtc).IsModified = false;
                entry.Entity.UpdatedAtUtc = now;
            }
        }
        return base.SaveChangesAsync(cancellationToken);
    }
}
