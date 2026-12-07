using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Controllers;

public sealed record SettingsDto(string BaseCurrency, DayOfWeek WeekStart, byte MonthStartDay, Theme Theme, string Locale);

public sealed record MeResponse(string ObjectId, string? Name, string? Email, SettingsDto Settings);

[ApiController]
[Route("api/me")]
public sealed class MeController(UserProvisioning provisioning, ICurrentUser currentUser) : ControllerBase
{
    /// <summary>The SPA calls this first after sign-in; it also provisions a new user (settings + default categories).</summary>
    [HttpGet]
    public async Task<MeResponse> Get(CancellationToken ct)
    {
        var s = await provisioning.EnsureAsync(ct);
        return new MeResponse(
            currentUser.UserId,
            User.FindFirst("name")?.Value,
            User.FindFirst("preferred_username")?.Value ?? User.FindFirst("email")?.Value,
            new SettingsDto(s.BaseCurrency, s.WeekStart, s.MonthStartDay, s.Theme, s.Locale));
    }
}
