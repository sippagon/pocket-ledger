using System.ComponentModel;
using System.Globalization;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Mcp;

public sealed record McpAccount(string Name, string Type, decimal Balance, decimal? Owed, decimal? AvailableCredit);

public sealed record McpCategory(string Name, string Kind, decimal ThisMonthTotal);

public sealed record McpTransaction(Guid Id, string Type, string Date, string Time, decimal Amount, string Account,
    string? ToAccount, string? Category, string? Note, decimal? Fee);

public sealed record McpCategoryTotal(string Category, decimal Total, decimal? Budget);

public sealed record McpMonthSummary(string From, string To, decimal Income, decimal Expense, decimal? TotalBudget,
    IReadOnlyList<McpCategoryTotal> ExpenseByCategory);

/// <param name="Outcome">Saved, or Duplicate when a matching transaction already exists (nothing saved).</param>
public sealed record McpAddResult(string Outcome, McpTransaction Transaction, IReadOnlyList<string> Warnings);

/// <summary>
/// Spec §6.1. Thin wrappers over the Core services: the rules are the UI's. Services are injected (not shown to
/// Claude); a rule failure becomes a tool error with its message.
/// </summary>
[McpServerToolType]
public sealed class PocketLedgerMcpTools
{
    [McpServerTool(Name = "list_accounts", ReadOnly = true)]
    [Description("Lists active accounts with their balance (as of today, or asOf). Credit cards show owed and available credit. Amounts are in THB.")]
    public static Task<IEnumerable<McpAccount>> ListAccounts(AccountService accounts,
        [Description("yyyy-MM-dd; default today")] string? asOf = null, CancellationToken ct = default) =>
        Run(async () => (await accounts.ListAsync(false, ParseDate(asOf), ct))
            .Select(a => new McpAccount(a.Name, a.Type.ToString(), a.Balance, a.Owed, a.AvailableCredit)));

    [McpServerTool(Name = "list_categories", ReadOnly = true)]
    [Description("Lists active categories with their total in the current month period.")]
    public static Task<IEnumerable<McpCategory>> ListCategories(CategoryService categories,
        [Description("income or expense; default both")] string? kind = null, CancellationToken ct = default) =>
        Run(async () => (await categories.ListAsync(ParseEnum<CategoryKind>(kind), false, ct))
            .Select(c => new McpCategory(c.Name, c.Kind.ToString(), c.PeriodTotal)));

    [McpServerTool(Name = "find_transactions", ReadOnly = true)]
    [Description("Finds transactions, newest first. All filters are optional; text searches the note.")]
    public static Task<IEnumerable<McpTransaction>> FindTransactions(TransactionService transactions, NameLookup names,
        [Description("yyyy-MM-dd")] string? from = null,
        [Description("yyyy-MM-dd")] string? to = null,
        [Description("income, expense or transfer")] string? type = null,
        [Description("Account name; matches either side of a transfer")] string? account = null,
        string? category = null,
        string? text = null,
        [Description("At most 200")] int limit = 50,
        CancellationToken ct = default) =>
        Run(async () =>
        {
            var txnType = ParseEnum<TransactionType>(type);
            var filter = new TransactionFilter(ParseDate(from), ParseDate(to), txnType,
                account is null ? null : await names.AccountIdAsync(account, ct),
                category is null ? null : await names.CategoryIdAsync(category, KindOf(txnType), ct),
                text, 1, Math.Clamp(limit, 1, 200));
            var rows = await transactions.ListAsync(filter, ct);
            var all = await names.AllNamesAsync(ct);
            return rows.Select(t => ToMcp(t, all));
        });

    [McpServerTool(Name = "month_summary", ReadOnly = true)]
    [Description("Income, expense and expense per category for one month period (the user's month start day applies), with budgets where set.")]
    public static Task<McpMonthSummary> MonthSummary(SummaryService summary, BudgetService budgets, NameLookup names,
        [Description("yyyy-MM")] string month, CancellationToken ct = default) =>
        Run(async () =>
        {
            if (!DateOnly.TryParseExact(month + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var first))
                throw RuleException.Invalid($"\"{month}\" is not a month; use yyyy-MM.");
            var totals = (await summary.MonthlyAsync(first.Year, ct))[first.Month - 1];
            var byCategory = (await summary.CategoryTrendAsync(first.Year, first.Month, 1, CategoryKind.Expense, ct))[0].Totals;
            var allBudgets = await budgets.ListAsync(ct);
            var budget = allBudgets.Where(b => b.CategoryId is not null).ToDictionary(b => b.CategoryId!.Value, b => b.Amount);
            var all = await names.AllNamesAsync(ct);
            var rows = byCategory.Keys.Union(budget.Keys)
                .Select(id => new McpCategoryTotal(all[id], byCategory.GetValueOrDefault(id), budget.TryGetValue(id, out var b) ? b : null))
                .OrderByDescending(r => r.Total).ToList();
            return new McpMonthSummary(Format(totals.From), Format(totals.To), totals.Income, totals.Expense,
                allBudgets.SingleOrDefault(b => b.CategoryId is null)?.Amount, rows);
        });

    [McpServerTool(Name = "add_transaction")]
    [Description("Saves a transaction. Use names from list_accounts and list_categories. If a transaction with the same date, type, amount, accounts, category and note exists, nothing is saved and the outcome is Duplicate; set allowDuplicate only after the user confirms it is a second, separate transaction. Show the user any warnings.")]
    public static Task<McpAddResult> AddTransaction(TransactionService transactions, NameLookup names, LedgerClock clock,
        [Description("income, expense or transfer")] string type,
        [Description("Positive, at most 2 decimals, THB")] decimal amount,
        [Description("Account name: where income lands, where an expense or transfer is paid from")] string account,
        [Description("Income and expense only")] string? category = null,
        [Description("Transfers only: the receiving account")] string? toAccount = null,
        [Description("yyyy-MM-dd; default today")] string? date = null,
        [Description("HH:mm; default now")] string? time = null,
        string? note = null,
        [Description("Transfers only: a fee paid from the source account")] decimal? fee = null,
        bool allowDuplicate = false,
        CancellationToken ct = default) =>
        Run(async () =>
        {
            var txnType = ParseEnum<TransactionType>(type) ?? throw RuleException.Invalid("Type is required: income, expense or transfer.");
            var now = clock.Now;
            var request = new SaveTransactionRequest(txnType,
                ParseDate(date) ?? DateOnly.FromDateTime(now),
                ParseTime(time) ?? new TimeOnly(now.Hour, now.Minute),
                amount,
                await names.AccountIdAsync(account, ct),
                toAccount is null ? null : await names.AccountIdAsync(toAccount, ct),
                category is null ? null : await names.CategoryIdAsync(category, KindOf(txnType), ct),
                note, fee, Guid.NewGuid());
            var (result, duplicate) = await transactions.CreateUnlessDuplicateAsync(request, allowDuplicate, ct);
            return new McpAddResult(duplicate ? "Duplicate" : "Saved", ToMcp(result.Transaction, await names.AllNamesAsync(ct)), result.Warnings);
        });

    [McpServerTool(Name = "delete_transaction", Destructive = true)]
    [Description("Moves a transaction (and a transfer's fee) to Trash; the user can restore it in the app for 30 days. Confirm with the user first.")]
    public static Task<McpTransaction> DeleteTransaction(TransactionService transactions, NameLookup names,
        [Description("The id from find_transactions or add_transaction")] Guid id, CancellationToken ct = default) =>
        Run(async () =>
        {
            var txn = await transactions.FindAsync(id, ct);
            await transactions.DeleteAsync(id, txn.Version, ct);
            return ToMcp(txn, await names.AllNamesAsync(ct));
        });

    private static McpTransaction ToMcp(TransactionDto t, IReadOnlyDictionary<Guid, string> names) => new(
        t.Id, t.Type.ToString(), Format(t.Date), t.Time.ToString("HH:mm", CultureInfo.InvariantCulture), t.Amount,
        names[t.AccountId], t.ToAccountId is { } to ? names[to] : null, t.CategoryId is { } c ? names[c] : null, t.Note, t.Fee);

    private static CategoryKind? KindOf(TransactionType? type) => type switch
    {
        TransactionType.Income => CategoryKind.Income,
        TransactionType.Expense => CategoryKind.Expense,
        _ => null,
    };

    private static string Format(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static DateOnly? ParseDate(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null
        : DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date
        : throw RuleException.Invalid($"\"{value}\" is not a date; use yyyy-MM-dd.");

    private static TimeOnly? ParseTime(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null
        : TimeOnly.TryParseExact(value.Trim(), "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var time) ? time
        : throw RuleException.Invalid($"\"{value}\" is not a time; use HH:mm.");

    private static T? ParseEnum<T>(string? value) where T : struct, Enum =>
        string.IsNullOrWhiteSpace(value) ? null
        : Enum.TryParse<T>(value.Trim(), ignoreCase: true, out var parsed) && Enum.IsDefined(parsed) ? parsed
        : throw RuleException.Invalid($"\"{value}\" must be one of: {string.Join(", ", Enum.GetNames<T>().Select(n => n.ToLowerInvariant()))}.");

    /// <summary>Rule failures (and a stale version) reach Claude as tool errors with the real message.</summary>
    private static async Task<T> Run<T>(Func<Task<T>> action)
    {
        try { return await action(); }
        catch (RuleException ex) { throw new McpException(ex.Message); }
        catch (Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException) { throw new McpException("It changed at the same time. Look it up again and retry."); }
    }
}
