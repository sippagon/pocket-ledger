using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

public sealed record ReconcileRequest(decimal Balance);

[ApiController]
[Route("api/accounts")]
public sealed class AccountsController(AccountService accounts, TransactionService transactions) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<AccountDto>> List(bool includeArchived, DateOnly? asOf, CancellationToken ct) =>
        accounts.ListAsync(includeArchived, asOf, ct);

    [HttpPost]
    public async Task<ActionResult<AccountDto>> Create(SaveAccountRequest request, CancellationToken ct)
    {
        var account = await accounts.CreateAsync(request, ct);
        return Created($"/api/accounts/{account.Id}", account);
    }

    [HttpPut("{id:guid}")]
    public Task<AccountDto> Update(Guid id, SaveAccountRequest request, CancellationToken ct) =>
        accounts.UpdateAsync(id, request, ct);

    /// <summary>409 when the balance isn't zero (B9); repeat with force=true after the user confirms.</summary>
    [HttpPost("{id:guid}/archive")]
    public async Task<IActionResult> Archive(Guid id, bool force, CancellationToken ct)
    {
        await accounts.ArchiveAsync(id, force, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/unarchive")]
    public async Task<IActionResult> Unarchive(Guid id, CancellationToken ct)
    {
        await accounts.UnarchiveAsync(id, ct);
        return NoContent();
    }

    /// <summary>Posts a Balance Adjustment so the balance as of today equals <c>balance</c> (§3.2 reconcile).</summary>
    [HttpPost("{id:guid}/reconcile")]
    public Task<SaveTransactionResult> Reconcile(Guid id, ReconcileRequest request, CancellationToken ct) =>
        transactions.ReconcileAsync(id, request.Balance, ct);

    /// <summary>409 when any transaction uses the account (Trash included): archive it instead.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await accounts.DeleteAsync(id, ct);
        return NoContent();
    }
}
