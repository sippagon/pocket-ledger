using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/summary")]
public sealed class SummaryController(SummaryService summary) : ControllerBase
{
    [HttpGet("monthly")]
    public Task<IReadOnlyList<MonthSummary>> Monthly(int year, CancellationToken ct) => summary.MonthlyAsync(year, ct);

    /// <summary>Per-category totals for <c>months</c> periods ending with year/month, oldest first.</summary>
    [HttpGet("categories")]
    public Task<IReadOnlyList<TrendPeriod>> Categories(int year, int month, int months, CategoryKind kind, CancellationToken ct) =>
        summary.CategoryTrendAsync(year, month, months, kind, ct);
}
