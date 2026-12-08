using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

/// <param name="Count">All transactions in the period, transfers included.</param>
public sealed record MonthSummary(int Month, DateOnly From, DateOnly To, decimal Income, decimal Expense, int Count);

/// <summary>One period of a category trend: each category's total (categories with none are left out).</summary>
public sealed record TrendPeriod(int Year, int Month, IReadOnlyDictionary<Guid, decimal> Totals);

public sealed class SummaryService(PocketLedgerDbContext db)
{
    /// <summary>
    /// §3.2 trends: per-category totals of one kind for <paramref name="months"/> periods ending with year/month (oldest
    /// first). Like <see cref="MonthlyAsync"/>, one query groups by day and category; periods are bucketed in memory.
    /// </summary>
    public async Task<IReadOnlyList<TrendPeriod>> CategoryTrendAsync(int year, int month, int months, CategoryKind kind, CancellationToken ct)
    {
        if (year is < 2000 or > 2100 || month is < 1 or > 12) throw RuleException.Invalid("Choose a month between 2000 and 2100.");
        if (months is < 1 or > 24) throw RuleException.Invalid("Trends cover 1 to 24 months.");
        var startDay = await StartDayAsync(ct);
        var last = year * 12 + month - 1;
        var periods = Enumerable.Range(last - months + 1, months).Select(i => Period.Of(i / 12, i % 12 + 1, startDay)).ToList();
        var (from, to) = (periods[0].From, periods[^1].To);
        var type = kind == CategoryKind.Income ? TransactionType.Income : TransactionType.Expense;

        var days = await db.Transactions.Where(t => t.Type == type && t.TxnDate >= from && t.TxnDate <= to && t.CategoryId != null)
            .GroupBy(t => new { t.TxnDate, CategoryId = t.CategoryId!.Value })
            .Select(g => new { g.Key.TxnDate, g.Key.CategoryId, Total = g.Sum(t => t.Amount) })
            .ToListAsync(ct);

        return periods.Select(p => new TrendPeriod(p.Year, p.Month, days
            .Where(d => d.TxnDate >= p.From && d.TxnDate <= p.To)
            .GroupBy(d => d.CategoryId)
            .ToDictionary(g => g.Key, g => g.Sum(d => d.Total)))).ToList();
    }

    /// <summary>
    /// §9.4 Monthly tab: the year's 12 periods (MonthStartDay rule). One query groups by day; days are then bucketed into
    /// periods in memory, since a period with a custom start day is not a calendar month SQL can group by.
    /// </summary>
    public async Task<IReadOnlyList<MonthSummary>> MonthlyAsync(int year, CancellationToken ct)
    {
        if (year is < 2000 or > 2100) throw RuleException.Invalid("Year must be between 2000 and 2100.");
        var startDay = await StartDayAsync(ct);
        var periods = Enumerable.Range(1, 12).Select(m => Period.Of(year, m, startDay)).ToList();
        var (from, to) = (periods[0].From, periods[^1].To);

        var days = await db.Transactions.Where(t => t.TxnDate >= from && t.TxnDate <= to)
            .GroupBy(t => t.TxnDate)
            .Select(g => new
            {
                Date = g.Key,
                Income = g.Where(t => t.Type == TransactionType.Income).Sum(t => (decimal?)t.Amount) ?? 0,
                Expense = g.Where(t => t.Type == TransactionType.Expense).Sum(t => (decimal?)t.Amount) ?? 0,
                Count = g.Count(),
            })
            .ToListAsync(ct);

        return periods.Select(p =>
        {
            var inPeriod = days.Where(d => d.Date >= p.From && d.Date <= p.To).ToList();
            return new MonthSummary(p.Month, p.From, p.To, inPeriod.Sum(d => d.Income), inPeriod.Sum(d => d.Expense), inPeriod.Sum(d => d.Count));
        }).ToList();
    }

    private async Task<int> StartDayAsync(CancellationToken ct) =>
        await db.UserSettings.Select(s => (int?)s.MonthStartDay).SingleOrDefaultAsync(ct) ?? 1;
}
