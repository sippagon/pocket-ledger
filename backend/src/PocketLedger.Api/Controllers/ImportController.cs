using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Core.Import;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/import")]
public sealed class ImportController(ImportService imports) : ControllerBase
{
    private const long MaxUpload = 10 * 1024 * 1024; // §8.6: 10 MB

    /// <summary>Parses a Money Manager .xlsx and stores it for an hour; returns the names to map and the rows it can't import.</summary>
    [HttpPost("money-manager/preview")]
    [RequestSizeLimit(MaxUpload), RequestFormLimits(MultipartBodyLengthLimit = MaxUpload)]
    public async Task<ImportPreviewDto> Preview(IFormFile file, [FromForm] bool appendSubcategory = true, [FromForm] bool appendDescription = false,
        CancellationToken ct = default)
    {
        if (!file.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
            throw RuleException.Invalid("Choose the .xlsx file from Money Manager (More → Backup → Export to Excel).");
        await using var stream = file.OpenReadStream();
        return await imports.PreviewAsync(stream, file.FileName, new ParseOptions(appendSubcategory, appendDescription), ct);
    }

    /// <summary>The review step: what the import would do, writing nothing.</summary>
    [HttpPost("money-manager/plan")]
    public Task<ImportPlanDto> Plan(ImportRequest request, CancellationToken ct) => imports.PlanAsync(request, ct);

    /// <summary>The import: the same plan, saved in one DB transaction.</summary>
    [HttpPost("money-manager/commit")]
    public Task<ImportPlanDto> Commit(ImportRequest request, CancellationToken ct) => imports.CommitAsync(request, ct);

    [HttpGet("batches")]
    public Task<IReadOnlyList<ImportBatchDto>> Batches(CancellationToken ct) => imports.BatchesAsync(ct);

    [HttpPost("batches/{id:guid}/undo")]
    public async Task<IActionResult> Undo(Guid id, CancellationToken ct)
    {
        await imports.UndoAsync(id, ct);
        return NoContent();
    }
}
