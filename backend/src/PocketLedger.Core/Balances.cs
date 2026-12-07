using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

/// <summary>The one implementation of the §5.4 balance formula.</summary>
internal static class Balances
{
    /// <summary>
    /// Per account: Σ income − Σ expense − Σ transfers out + Σ transfers in, over non-deleted transactions dated
    /// on or before <paramref name="asOf"/>. One grouped query; balance = OpeningBalance + effect (0 when absent).
    /// <paramref name="only"/> limits the scan to transactions touching that account.
    /// </summary>
    public static Task<Dictionary<Guid, decimal>> EffectsAsync(this PocketLedgerDbContext db, DateOnly asOf,
        Guid? only = null, CancellationToken ct = default)
    {
        var upTo = db.Transactions.Where(t => t.TxnDate <= asOf);
        if (only is { } id) upTo = upTo.Where(t => t.AccountId == id || t.ToAccountId == id);
        var source = upTo.Select(t => new { AccountId = t.AccountId, Delta = t.Type == TransactionType.Income ? t.Amount : -t.Amount });
        var target = upTo.Where(t => t.Type == TransactionType.Transfer)
            .Select(t => new { AccountId = t.ToAccountId!.Value, Delta = t.Amount });
        return source.Concat(target)
            .GroupBy(x => x.AccountId)
            .Select(g => new { g.Key, Effect = g.Sum(x => x.Delta) })
            .ToDictionaryAsync(x => x.Key, x => x.Effect, ct);
    }

    public static async Task<decimal> BalanceAsync(this PocketLedgerDbContext db, Account account, DateOnly asOf, CancellationToken ct) =>
        account.OpeningBalance + (await db.EffectsAsync(asOf, account.Id, ct)).GetValueOrDefault(account.Id);
}
