using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/summary")]
public sealed class SummaryController(SummaryService summary) : ControllerBase
{
    [HttpGet("monthly")]
    public Task<IReadOnlyList<MonthSummary>> Monthly(int year, CancellationToken ct) => summary.MonthlyAsync(year, ct);
}
