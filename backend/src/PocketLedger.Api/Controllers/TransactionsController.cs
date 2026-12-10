using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/transactions")]
public sealed class TransactionsController(TransactionService transactions) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<TransactionDto>> List([FromQuery] TransactionFilter filter, CancellationToken ct) =>
        transactions.ListAsync(filter, ct);

    /// <summary>201 when created; 200 with the stored row when the Id already exists (idempotent retry).</summary>
    [HttpPost]
    public async Task<ActionResult<SaveTransactionResult>> Create(SaveTransactionRequest request, CancellationToken ct)
    {
        var (result, created) = await transactions.CreateAsync(request, ct);
        return created ? Created($"/api/transactions/{request.Id}", result) : Ok(result);
    }

    /// <summary>If-Match: the row's Version (base64), required (428). 412 when someone changed it since.</summary>
    [HttpPut("{id:guid}")]
    public Task<SaveTransactionResult> Update(Guid id, SaveTransactionRequest request, CancellationToken ct) =>
        transactions.UpdateAsync(id, request, IfMatch(), ct);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await transactions.DeleteAsync(id, IfMatch(), ct);
        return NoContent();
    }

    [HttpGet("trash")]
    public Task<IReadOnlyList<TransactionDto>> Trash(CancellationToken ct) => transactions.ListTrashAsync(ct);

    [HttpPost("{id:guid}/restore")]
    public async Task<IActionResult> Restore(Guid id, CancellationToken ct)
    {
        await transactions.RestoreAsync(id, ct);
        return NoContent();
    }

    private byte[]? IfMatch()
    {
        var tag = Request.Headers.IfMatch.ToString().Trim('"');
        if (tag.Length == 0) return null;
        try { return Convert.FromBase64String(tag); }
        catch (FormatException) { throw RuleException.Invalid("If-Match must be the transaction's version."); }
    }
}
