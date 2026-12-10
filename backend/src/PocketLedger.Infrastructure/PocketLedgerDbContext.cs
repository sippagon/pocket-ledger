using System.Reflection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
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

    /// <summary>Hides soft-deleted (trashed) transactions. Lift with <c>IgnoreQueryFilters([SoftDeleteFilter])</c>.</summary>
    public const string SoftDeleteFilter = "SoftDelete";

    private string UserId => currentUser.UserId;

    public DbSet<UserSettings> UserSettings => Set<UserSettings>();
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Transaction> Transactions => Set<Transaction>();
    public DbSet<ImportBatch> ImportBatches => Set<ImportBatch>();
    public DbSet<ImportPreview> ImportPreviews => Set<ImportPreview>();
    public DbSet<TransactionTemplate> Templates => Set<TransactionTemplate>();
    public DbSet<RecurringRule> RecurringRules => Set<RecurringRule>();
    public DbSet<Budget> Budgets => Set<Budget>();

    /// <summary>Transactions with Trash included (the user filter still applies): for in-use checks and merges.</summary>
    public IQueryable<Transaction> TransactionsIncludingTrash => Transactions.IgnoreQueryFilters([SoftDeleteFilter]);

    /// <summary>Every DateTime column holds UTC: read it back as such, so JSON carries the "Z" and browsers don't take it
    /// for local time.</summary>
    protected override void ConfigureConventions(ModelConfigurationBuilder conventions) =>
        conventions.Properties<DateTime>().HaveConversion<UtcConverter>();

    private sealed class UtcConverter() : ValueConverter<DateTime, DateTime>(v => v, v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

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

        model.Entity<Account>(e =>
        {
            e.Property(a => a.Name).HasMaxLength(100);
            e.Property(a => a.NormalizedName).HasMaxLength(100);
            e.HasIndex(a => new { a.UserId, a.NormalizedName }).IsUnique();
            e.Property(a => a.Currency).HasColumnType("char(3)");
            e.Property(a => a.OpeningBalance).HasPrecision(19, 4);
            e.Property(a => a.CreditLimit).HasPrecision(19, 4);
        });

        model.Entity<Category>(e =>
        {
            e.Property(c => c.Name).HasMaxLength(60);
            e.Property(c => c.NormalizedName).HasMaxLength(60);
            e.HasIndex(c => new { c.UserId, c.Kind, c.NormalizedName }).IsUnique();
            e.Property(c => c.Icon).HasMaxLength(40);
            e.Property(c => c.Color).HasColumnType("char(7)");
            e.Property(c => c.SystemKey).HasMaxLength(30);
        });

        ConfigureImports(model);
        ConfigurePlanning(model);

        model.Entity<Transaction>(e =>
        {
            e.ToTable("Transaction", t =>
            {
                t.HasCheckConstraint("CK_Txn_Amount", "[Amount] > 0");
                t.HasCheckConstraint("CK_Txn_Shape",
                    "([Type] IN (1,2) AND [CategoryId] IS NOT NULL AND [ToAccountId] IS NULL) OR " +
                    "([Type] = 3 AND [CategoryId] IS NULL AND [ToAccountId] IS NOT NULL AND [ToAccountId] <> [AccountId])");
            });
            e.HasQueryFilter(SoftDeleteFilter, t => !t.IsDeleted);
            e.Property(t => t.TxnTime).HasColumnType("time(0)");
            e.Property(t => t.Amount).HasPrecision(19, 4);
            e.Property(t => t.Note).HasMaxLength(200);
            e.Property(t => t.ImportHash).HasColumnType("char(64)");

            // Rows reference master data that is archived, never deleted while in use (§5.3).
            e.HasOne<Account>().WithMany().HasForeignKey(t => t.AccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Account>().WithMany().HasForeignKey(t => t.ToAccountId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Category>().WithMany().HasForeignKey(t => t.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Transaction>().WithMany().HasForeignKey(t => t.LinkedTxnId).OnDelete(DeleteBehavior.Restrict);

            e.HasIndex(t => new { t.UserId, t.TxnDate }, "IX_Txn_User_Date")
                .IsDescending(false, true)
                .IncludeProperties(t => new { t.Type, t.Amount, t.AccountId, t.ToAccountId, t.CategoryId, t.IsDeleted });
            // Only Trash rows: the purge on every /me (TransactionService.PurgeTrashAsync) seeks a handful of rows.
            e.HasIndex(t => new { t.UserId, t.DeletedAtUtc }, "IX_Txn_Trash").HasFilter("[IsDeleted] = 1");
            e.HasIndex(t => new { t.UserId, t.ImportBatchId }, "IX_Txn_ImportBatch").HasFilter("[ImportBatchId] IS NOT NULL");
            e.HasIndex(t => new { t.UserId, t.ImportHash }, "UX_Txn_ImportHash")
                .IsUnique()
                .HasFilter("[ImportHash] IS NOT NULL AND [IsDeleted] = 0");
        });
    }

    private static void ConfigureImports(ModelBuilder model)
    {
        model.Entity<ImportBatch>(e =>
        {
            e.Property(b => b.Source).HasMaxLength(30);
            e.Property(b => b.FileName).HasMaxLength(260);
            e.HasIndex(b => new { b.UserId, b.CreatedAtUtc });
        });
        model.Entity<ImportPreview>(e => e.Property(p => p.FileName).HasMaxLength(260));
    }

    private static void ConfigurePlanning(ModelBuilder model)
    {
        model.Entity<TransactionTemplate>(e =>
        {
            ConfigureDraft(e);
            e.Property(t => t.Name).HasMaxLength(60);
        });
        model.Entity<RecurringRule>(e =>
        {
            ConfigureDraft(e);
            e.Property(r => r.Time).HasColumnType("time(0)");
            e.HasIndex(r => new { r.UserId, r.NextDate });
        });
        model.Entity<Budget>(e =>
        {
            e.Property(b => b.Amount).HasPrecision(19, 4);
            // A budget means nothing without its category; one per category, and one total (null).
            e.HasOne<Category>().WithMany().HasForeignKey(b => b.CategoryId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(b => new { b.UserId, b.CategoryId }).IsUnique().HasFilter(null);
        });
    }

    /// <summary>Templates and rules point at master data like transactions do: it can't be deleted while in use.</summary>
    private static void ConfigureDraft<T>(Microsoft.EntityFrameworkCore.Metadata.Builders.EntityTypeBuilder<T> e) where T : TransactionDraft
    {
        e.Property(d => d.Amount).HasPrecision(19, 4);
        e.Property(d => d.Fee).HasPrecision(19, 4);
        e.Property(d => d.Note).HasMaxLength(200);
        e.HasOne<Account>().WithMany().HasForeignKey(d => d.AccountId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Account>().WithMany().HasForeignKey(d => d.ToAccountId).OnDelete(DeleteBehavior.Restrict);
        e.HasOne<Category>().WithMany().HasForeignKey(d => d.CategoryId).OnDelete(DeleteBehavior.Restrict);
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
