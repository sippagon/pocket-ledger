using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Controllers;

/// <param name="TrashDays">How long Trash keeps a row (the purge above).</param>
public sealed record MeResponse(string ObjectId, string? Name, string? Email, SettingsDto Settings, int TrashDays);

[ApiController]
[Route("api/me")]
public sealed class MeController(UserProvisioning provisioning, TransactionService transactions, RecurringService recurring, ICurrentUser currentUser,
    ILogger<MeController> log) : ControllerBase
{
    /// <summary>The SPA calls this first after sign-in; it also provisions a new user (settings + default categories)
    /// empties Trash of rows older than 30 days, and creates recurring transactions that are due.</summary>
    [HttpGet]
    public async Task<MeResponse> Get(CancellationToken ct)
    {
        var s = await provisioning.EnsureAsync(ct);
        try
        {
            await transactions.PurgeTrashAsync(ct);
            await recurring.GenerateDueAsync(ct);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // Housekeeping never blocks opening the app; it runs again on the next load.
            log.LogError(e, "Trash purge or recurring generation failed for this /me; it is retried on the next load.");
        }
        return new MeResponse(
            currentUser.UserId,
            User.FindFirst("name")?.Value,
            User.FindFirst("preferred_username")?.Value ?? User.FindFirst("email")?.Value,
            SettingsDto.From(s),
            (int)Transaction.TrashRetention.TotalDays);
    }
}
