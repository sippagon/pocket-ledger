using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

public sealed record AccountDto(
    Guid Id,
    string Name,
    AccountType Type,
    string Currency,
    decimal OpeningBalance,
    decimal? CreditLimit,
    bool IncludeInNetWorth,
    bool IsArchived,
    int SortOrder,
    decimal Balance,
    /// <summary>Credit cards: max(0, −balance) (B10).</summary>
    decimal? Owed,
    /// <summary>Credit cards with a limit: limit + balance (B10).</summary>
    decimal? AvailableCredit);

public sealed record SaveAccountRequest(
    [Required, MaxLength(100)] string Name,
    AccountType Type,
    decimal OpeningBalance,
    decimal? CreditLimit = null,
    bool IncludeInNetWorth = true);

public sealed class AccountService(PocketLedgerDbContext db, LedgerClock clock)
{
    /// <summary>Balances as of <paramref name="asOf"/> (default: ledger today).</summary>
    public async Task<IReadOnlyList<AccountDto>> ListAsync(bool includeArchived, DateOnly? asOf, CancellationToken ct)
    {
        var accounts = await db.Accounts.AsNoTracking()
            .Where(a => includeArchived || !a.IsArchived)
            .OrderBy(a => a.SortOrder).ThenBy(a => a.Name)
            .ToListAsync(ct);
        var effects = await db.EffectsAsync(asOf ?? clock.Today, ct: ct);
        return accounts.Select(a => ToDto(a, a.OpeningBalance + effects.GetValueOrDefault(a.Id))).ToList();
    }

    public async Task<AccountDto> CreateAsync(SaveAccountRequest request, CancellationToken ct)
    {
        var account = new Account();
        await ApplyAsync(account, request, ct);
        account.SortOrder = (await db.Accounts.MaxAsync(a => (int?)a.SortOrder, ct) ?? -1) + 1;
        db.Accounts.Add(account);
        await db.SaveChangesAsync(ct);
        return ToDto(account, account.OpeningBalance);
    }

    public async Task<AccountDto> UpdateAsync(Guid id, SaveAccountRequest request, CancellationToken ct)
    {
        var account = await FindAsync(id, ct);
        await ApplyAsync(account, request, ct);
        await db.SaveChangesAsync(ct);
        return ToDto(account, await BalanceAsync(account, ct));
    }

    /// <summary>B9: archiving an account that still holds money needs <paramref name="force"/>.</summary>
    public async Task ArchiveAsync(Guid id, bool force, CancellationToken ct)
    {
        var account = await FindAsync(id, ct);
        var balance = await BalanceAsync(account, ct);
        if (balance != 0 && !force)
            throw RuleException.Conflict(
                $"{account.Name} has a balance of {balance:N2}. Transfer it or post an adjustment first, or archive anyway.");
        account.IsArchived = true;
        await db.SaveChangesAsync(ct);
    }

    public async Task UnarchiveAsync(Guid id, CancellationToken ct)
    {
        var account = await FindAsync(id, ct);
        account.IsArchived = false;
        await db.SaveChangesAsync(ct);
    }

    /// <summary>Only an account no transaction uses (Trash and transfers included); otherwise archive it.</summary>
    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var account = await FindAsync(id, ct);
        var count = await db.TransactionsIncludingTrash.CountAsync(t => t.AccountId == id || t.ToAccountId == id, ct);
        if (count > 0)
            throw RuleException.Conflict($"In use by {count} transaction{(count == 1 ? "" : "s")} (including Trash). Archive it instead.");
        if (await db.Templates.AnyAsync(t => t.AccountId == id || t.ToAccountId == id, ct)
            || await db.RecurringRules.AnyAsync(r => r.AccountId == id || r.ToAccountId == id, ct))
            throw RuleException.Conflict("Used by a template or recurring transaction. Remove those first.");
        db.Accounts.Remove(account);
        await db.SaveChangesAsync(ct);
    }

    private async Task ApplyAsync(Account account, SaveAccountRequest request, CancellationToken ct)
    {
        if (request.CreditLimit is not null && request.Type != AccountType.CreditCard)
            throw RuleException.Invalid("Only credit cards have a credit limit.");
        if (request.CreditLimit <= 0) throw RuleException.Invalid("Credit limit must be greater than zero.");

        var normalized = Names.Normalize(request.Name);
        if (normalized.Length == 0) throw RuleException.Invalid("Name is required.");
        if (await db.Accounts.AnyAsync(a => a.Id != account.Id && a.NormalizedName == normalized, ct))
            throw RuleException.Conflict($"An account named \"{Names.Clean(request.Name)}\" already exists.");

        account.Rename(request.Name);
        account.Type = request.Type;
        account.OpeningBalance = request.OpeningBalance;
        account.CreditLimit = request.CreditLimit;
        account.IncludeInNetWorth = request.IncludeInNetWorth;
    }

    private async Task<Account> FindAsync(Guid id, CancellationToken ct) =>
        await db.Accounts.SingleOrDefaultAsync(a => a.Id == id, ct) ?? throw RuleException.NotFound("Account");

    private Task<decimal> BalanceAsync(Account account, CancellationToken ct) => db.BalanceAsync(account, clock.Today, ct);

    private static AccountDto ToDto(Account a, decimal balance)
    {
        var isCard = a.Type == AccountType.CreditCard;
        return new AccountDto(a.Id, a.Name, a.Type, a.Currency, a.OpeningBalance, a.CreditLimit, a.IncludeInNetWorth,
            a.IsArchived, a.SortOrder, balance,
            Owed: isCard ? Math.Max(0, -balance) : null,
            AvailableCredit: isCard && a.CreditLimit is { } limit ? limit + balance : null);
    }
}
