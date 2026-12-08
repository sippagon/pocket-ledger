using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Controllers;

public sealed record MeResponse(string ObjectId, string? Name, string? Email, SettingsDto Settings);

[ApiController]
[Route("api/me")]
public sealed class MeController(UserProvisioning provisioning, TransactionService transactions, RecurringService recurring, ICurrentUser currentUser) : ControllerBase
{
    /// <summary>The SPA calls this first after sign-in; it also provisions a new user (settings + default categories)
    /// empties Trash of rows older than 30 days, and creates recurring transactions that are due.</summary>
    [HttpGet]
    public async Task<MeResponse> Get(CancellationToken ct)
    {
        var s = await provisioning.EnsureAsync(ct);
        await transactions.PurgeTrashAsync(ct);
        await recurring.GenerateDueAsync(ct);
        return new MeResponse(
            currentUser.UserId,
            User.FindFirst("name")?.Value,
            User.FindFirst("preferred_username")?.Value ?? User.FindFirst("email")?.Value,
            SettingsDto.From(s));
    }
}
