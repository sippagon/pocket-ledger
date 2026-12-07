using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

/// <summary>Creates a user's settings and default categories on first sign-in (§3.1, §5.3).</summary>
public sealed class UserProvisioning(PocketLedgerDbContext db)
{
    public async Task<UserSettings> EnsureAsync(CancellationToken ct)
    {
        var settings = await db.UserSettings.AsNoTracking().SingleOrDefaultAsync(ct);
        if (settings is not null) return settings;

        // Settings and categories go in one SaveChanges, i.e. one DB transaction: all or nothing.
        settings = new UserSettings();
        db.UserSettings.Add(settings);
        db.Categories.AddRange(CategoryCatalog.CreateDefaults());
        try
        {
            await db.SaveChangesAsync(ct);
            return settings;
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        {
            // A concurrent first request provisioned the user first.
            db.ChangeTracker.Clear();
            return await db.UserSettings.AsNoTracking().SingleAsync(ct);
        }
    }
}
