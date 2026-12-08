using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/export")]
public sealed class ExportController(ExportService export) : ControllerBase
{
    /// <summary>§8.6: a file download (Content-Disposition carries the filename).</summary>
    [HttpGet]
    public async Task<IActionResult> Get(DateOnly from, DateOnly to, ExportFormat format, CancellationToken ct)
    {
        var file = await export.ExportAsync(from, to, format, ct);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
