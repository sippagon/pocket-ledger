using System.ComponentModel.DataAnnotations;
using System.Linq.Expressions;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

// ---- Templates (§3.2): saved transaction shapes that prefill the add panel.

public sealed record TemplateDto(
    Guid Id, string Name, TransactionType Type, decimal Amount, Guid AccountId, Guid? ToAccountId, Guid? CategoryId,
    string? Note, decimal? Fee)
{
    public static readonly Expression<Func<TransactionTemplate, TemplateDto>> Map =
        t => new TemplateDto(t.Id, t.Name, t.Type, t.Amount, t.AccountId, t.ToAccountId, t.CategoryId, t.Note, t.Fee);
}

public sealed record SaveTemplateRequest(
    [Required, MaxLength(60)] string Name,
    TransactionType Type,
    decimal Amount,
    Guid AccountId,
    Guid? ToAccountId = null,
    Guid? CategoryId = null,
    [MaxLength(200)] string? Note = null,
    decimal? Fee = null);

public sealed class TemplateService(PocketLedgerDbContext db, TransactionService transactions, LedgerClock clock)
{
    private static readonly Func<TransactionTemplate, TemplateDto> ToDto = TemplateDto.Map.Compile();

    public async Task<IReadOnlyList<TemplateDto>> ListAsync(CancellationToken ct) =>
        await db.Templates.AsNoTracking().OrderBy(t => t.Name).Select(TemplateDto.Map).ToListAsync(ct);

    public async Task<TemplateDto> CreateAsync(SaveTemplateRequest r, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(r.Name)) throw RuleException.Invalid("Give the template a name.");
        var template = new TransactionTemplate { Name = r.Name.Trim() };
        await transactions.ApplyDraftAsync(template, new SaveTransactionRequest(
            r.Type, clock.Today, default, r.Amount, r.AccountId, r.ToAccountId, r.CategoryId, r.Note, r.Fee), ct);
        db.Templates.Add(template);
        await db.SaveChangesAsync(ct);
        return ToDto(template);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        if (await db.Templates.Where(t => t.Id == id).ExecuteDeleteAsync(ct) == 0) throw RuleException.NotFound("Template");
    }
}

// ---- Recurring transactions (§3.2).

public sealed record RecurringDto(
    Guid Id, TransactionType Type, decimal Amount, Guid AccountId, Guid? ToAccountId, Guid? CategoryId, string? Note,
    decimal? Fee, RepeatFrequency Frequency, int Interval, DateOnly StartDate, TimeOnly Time, DateOnly? EndDate,
    DateOnly? NextDate)
{
    public static readonly Expression<Func<RecurringRule, RecurringDto>> Map =
        r => new RecurringDto(r.Id, r.Type, r.Amount, r.AccountId, r.ToAccountId, r.CategoryId, r.Note, r.Fee,
            r.Frequency, r.Interval, r.StartDate, r.Time, r.EndDate, r.NextDate);
}

public sealed record SaveRecurringRequest(
    TransactionType Type,
    decimal Amount,
    Guid AccountId,
    RepeatFrequency Frequency,
    DateOnly StartDate,
    TimeOnly Time,
    Guid? ToAccountId = null,
    Guid? CategoryId = null,
    [MaxLength(200)] string? Note = null,
    decimal? Fee = null,
    int Interval = 1,
    DateOnly? EndDate = null);

/// <summary>
/// Rules and the transactions they create. Due occurrences (up to today, catching up missed days) are created when
/// the app loads (GET /me) and right after a rule is saved: there are no background jobs. Each occurrence's id comes
/// from the rule and its date, so two requests running at once create it only once (the create is idempotent).
/// </summary>
public sealed class RecurringService(PocketLedgerDbContext db, TransactionService transactions, LedgerClock clock)
{
    /// <summary>Bounds one catch-up (a daily rule started years ago); the rest follows on the next load.</summary>
    private const int MaxPerRun = 100;

    public async Task<IReadOnlyList<RecurringDto>> ListAsync(CancellationToken ct) =>
        await db.RecurringRules.AsNoTracking().OrderBy(r => r.NextDate == null).ThenBy(r => r.NextDate)
            .Select(RecurringDto.Map).ToListAsync(ct);

    public async Task<RecurringDto> CreateAsync(SaveRecurringRequest r, CancellationToken ct)
    {
        var rule = new RecurringRule();
        await ApplyAsync(rule, r, ct);
        db.RecurringRules.Add(rule);
        await db.SaveChangesAsync(ct);
        await GenerateDueAsync(ct);
        return await GetAsync(rule.Id, ct);
    }

    /// <summary>Changes apply from the next occurrence; transactions already created stay as they are.</summary>
    public async Task<RecurringDto> UpdateAsync(Guid id, SaveRecurringRequest r, CancellationToken ct)
    {
        var rule = await db.RecurringRules.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw RuleException.NotFound("Recurring rule");
        await ApplyAsync(rule, r, ct);
        await db.SaveChangesAsync(ct);
        await GenerateDueAsync(ct);
        return await GetAsync(id, ct);
    }

    /// <summary>The transactions it created stay.</summary>
    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        if (await db.RecurringRules.Where(x => x.Id == id).ExecuteDeleteAsync(ct) == 0) throw RuleException.NotFound("Recurring rule");
    }

    /// <summary>
    /// Creates every occurrence due up to today. A rule whose account or category was archived since (B4) stops there
    /// and resumes once it is unarchived or the rule is edited.
    /// </summary>
    public async Task GenerateDueAsync(CancellationToken ct)
    {
        var today = clock.Today;
        var due = await db.RecurringRules.Where(r => r.NextDate != null && r.NextDate <= today).ToListAsync(ct);
        var created = 0;
        foreach (var rule in due)
        {
            while (rule.NextDate is { } date && date <= today && created < MaxPerRun)
            {
                // The rule's progress is saved with the transaction (one SaveChanges inside the create).
                rule.LastDate = date;
                rule.Schedule();
                try
                {
                    await transactions.InsertAsync(new SaveTransactionRequest(rule.Type, date, rule.Time, rule.Amount, rule.AccountId,
                        rule.ToAccountId, rule.CategoryId, rule.Note, rule.Fee, OccurrenceId(rule.Id, date)), ct);
                }
                catch (RuleException)
                {
                    await db.Entry(rule).ReloadAsync(ct);
                    break;
                }
                catch (DbUpdateException)
                {
                    db.ChangeTracker.Clear(); // another request created these at the same moment
                    return;
                }
                created++;
            }
        }
        await db.SaveChangesAsync(ct); // progress past occurrences that already existed
    }

    private async Task ApplyAsync(RecurringRule rule, SaveRecurringRequest r, CancellationToken ct)
    {
        if (!Enum.IsDefined(r.Frequency)) throw RuleException.Invalid("Choose how often it repeats.");
        if (r.Interval is < 1 or > 365) throw RuleException.Invalid("Repeat every 1 to 365 periods.");
        if (r.EndDate < r.StartDate) throw RuleException.Invalid("The end date is before the start date.");
        // Catching up is for missed days, not years: a mistyped year would quietly create thousands of rows.
        if (r.StartDate < clock.Today.AddYears(-1) && r.StartDate != rule.StartDate)
            throw RuleException.Invalid("Start within the last year; add older history as ordinary transactions or by import.");
        await transactions.ApplyDraftAsync(rule, new SaveTransactionRequest(
            r.Type, r.StartDate, r.Time, r.Amount, r.AccountId, r.ToAccountId, r.CategoryId, r.Note, r.Fee), ct);
        rule.Frequency = r.Frequency;
        rule.Interval = r.Interval;
        rule.StartDate = r.StartDate;
        rule.EndDate = r.EndDate;
        rule.Time = new TimeOnly(r.Time.Hour, r.Time.Minute);
        // Moving the start earlier never re-creates dates already done.
        if (rule.LastDate < rule.StartDate) rule.LastDate = null;
        rule.Schedule();
    }

    private Task<RecurringDto> GetAsync(Guid id, CancellationToken ct) =>
        db.RecurringRules.AsNoTracking().Where(r => r.Id == id).Select(RecurringDto.Map).SingleAsync(ct);

    /// <summary>The same rule and date always give the same transaction id.</summary>
    internal static Guid OccurrenceId(Guid ruleId, DateOnly date)
    {
        Span<byte> input = stackalloc byte[20];
        ruleId.TryWriteBytes(input);
        BitConverter.TryWriteBytes(input[16..], date.DayNumber);
        return new Guid(MD5.HashData(input));
    }
}

// ---- Budgets (§3.2): one monthly amount per expense category, plus a total (CategoryId null).

public sealed record BudgetDto(Guid? CategoryId, decimal Amount);

public sealed class BudgetService(PocketLedgerDbContext db)
{
    public async Task<IReadOnlyList<BudgetDto>> ListAsync(CancellationToken ct) =>
        await db.Budgets.AsNoTracking().Select(b => new BudgetDto(b.CategoryId, b.Amount)).ToListAsync(ct);

    /// <summary>Replaces the whole set: the page saves all budgets at once.</summary>
    public async Task<IReadOnlyList<BudgetDto>> ReplaceAsync(IReadOnlyList<BudgetDto> budgets, CancellationToken ct)
    {
        if (budgets.Any(b => b.Amount <= 0 || decimal.Round(b.Amount, 2) != b.Amount))
            throw RuleException.Invalid("Budgets are positive amounts with at most 2 decimal places.");
        if (budgets.GroupBy(b => b.CategoryId).Any(g => g.Count() > 1)) throw RuleException.Invalid("One budget per category.");
        var ids = budgets.Where(b => b.CategoryId != null).Select(b => b.CategoryId!.Value).ToList();
        var expense = await db.Categories.CountAsync(c => ids.Contains(c.Id) && c.Kind == CategoryKind.Expense, ct);
        if (expense != ids.Count) throw RuleException.Invalid("Budgets are for expense categories.");

        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.Budgets.ExecuteDeleteAsync(ct);
            db.Budgets.AddRange(budgets.Select(b => new Budget { CategoryId = b.CategoryId, Amount = b.Amount }));
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        });
        return await ListAsync(ct);
    }
}
