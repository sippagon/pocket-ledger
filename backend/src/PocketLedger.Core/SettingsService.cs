using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

public sealed record SettingsDto(string BaseCurrency, DayOfWeek WeekStart, byte MonthStartDay, Theme Theme, string Locale)
{
    public static SettingsDto From(UserSettings s) => new(s.BaseCurrency, s.WeekStart, s.MonthStartDay, s.Theme, s.Locale);
}

/// <summary>S8. Base currency stays THB in the MVP; theme is kept per browser by the SPA.</summary>
public sealed record UpdateSettingsRequest(DayOfWeek WeekStart, byte MonthStartDay);

public sealed class SettingsService(PocketLedgerDbContext db, UserProvisioning provisioning)
{
    public async Task<SettingsDto> UpdateAsync(UpdateSettingsRequest request, CancellationToken ct)
    {
        if (request.WeekStart is not (DayOfWeek.Monday or DayOfWeek.Sunday))
            throw RuleException.Invalid("The week starts on Monday or Sunday.");
        if (request.MonthStartDay is < 1 or > 28) throw RuleException.Invalid("Month start day must be 1–28.");

        await provisioning.EnsureAsync(ct);
        var settings = await db.UserSettings.SingleAsync(ct);
        settings.WeekStart = request.WeekStart;
        settings.MonthStartDay = request.MonthStartDay;
        await db.SaveChangesAsync(ct);
        return SettingsDto.From(settings);
    }
}
