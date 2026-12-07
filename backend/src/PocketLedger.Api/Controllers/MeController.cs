using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Api.Controllers;

public sealed record SettingsDto(string BaseCurrency, DayOfWeek WeekStart, byte MonthStartDay, Theme Theme, string Locale);

public sealed record MeResponse(string ObjectId, string? Name, string? Email, SettingsDto Settings);

[ApiController]
[Route("api/me")]
public sealed class MeController(PocketLedgerDbContext db, ICurrentUser currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<MeResponse> Get(CancellationToken ct)
    {
        var settings = await GetOrCreateSettings(ct);
        return new MeResponse(
            currentUser.UserId,
            User.FindFirst("name")?.Value,
            User.FindFirst("preferred_username")?.Value ?? User.FindFirst("email")?.Value,
            new SettingsDto(settings.BaseCurrency, settings.WeekStart, settings.MonthStartDay, settings.Theme, settings.Locale));
    }

    /// <summary>First sign-in creates the user's settings. A concurrent first call loses on the unique index and re-reads.</summary>
    private async Task<UserSettings> GetOrCreateSettings(CancellationToken ct)
    {
        var settings = await db.UserSettings.AsNoTracking().SingleOrDefaultAsync(ct);
        if (settings is not null) return settings;

        settings = new UserSettings();
        db.UserSettings.Add(settings);
        try
        {
            await db.SaveChangesAsync(ct);
            return settings;
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        {
            db.ChangeTracker.Clear();
            return await db.UserSettings.AsNoTracking().SingleAsync(ct);
        }
    }
}
