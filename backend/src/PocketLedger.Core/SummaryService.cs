using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

/// <param name="Count">All transactions in the period, transfers included.</param>
public sealed record MonthSummary(int Month, DateOnly From, DateOnly To, decimal Income, decimal Expense, int Count);

public sealed class SummaryService(PocketLedgerDbContext db)
{
    /// <summary>
    /// §9.4 Monthly tab: the year's 12 periods (MonthStartDay rule). One query groups by day; days are then bucketed into
    /// periods in memory, since a period with a custom start day is not a calendar month SQL can group by.
    /// </summary>
    public async Task<IReadOnlyList<MonthSummary>> MonthlyAsync(int year, CancellationToken ct)
    {
        if (year is < 2000 or > 2100) throw RuleException.Invalid("Year must be between 2000 and 2100.");
        var startDay = await db.UserSettings.Select(s => (int?)s.MonthStartDay).SingleOrDefaultAsync(ct) ?? 1;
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
}
