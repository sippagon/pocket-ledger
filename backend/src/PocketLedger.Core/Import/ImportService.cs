using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core.Import;

public enum MappingAction { Existing = 1, Create = 2, Exclude = 3 }

/// <summary>A name in the file and what it matched, for the mapping step (§8.3).</summary>
public sealed record NameMatch(string Name, CategoryKind? Kind, int Rows, Guid? MatchId, bool MatchArchived);

public sealed record ImportPreviewDto(
    Guid PreviewId, string FileName, int RowCount, DateOnly? From, DateOnly? To,
    IReadOnlyList<NameMatch> Accounts, IReadOnlyList<NameMatch> Categories, IReadOnlyList<ImportFlag> Flagged);

public sealed record AccountDecision(string Name, MappingAction Action, Guid? AccountId = null, AccountType? Type = null);

public sealed record CategoryDecision(string Name, CategoryKind Kind, MappingAction Action, Guid? CategoryId = null);

/// <param name="Decisions">Row key → "Import" for a possible duplicate (default Skip); "Replace" or "Both" for a
/// "Changed?" row (default Keep).</param>
public sealed record ImportRequest(
    Guid PreviewId, ImportMode Mode, IReadOnlyList<AccountDecision> Accounts, IReadOnlyList<CategoryDecision> Categories,
    IReadOnlyDictionary<string, string>? Decisions = null);

public sealed record DuplicateRow(string Key, DateOnly Date, TransactionType Type, decimal Amount, string Account, string? Category, string? Note, bool Import);

public sealed record ChangedRow(string Key, DateOnly Date, TransactionType Type, string Account, decimal NewAmount, decimal ExistingAmount, string Decision);

public sealed record ImportPlanDto(
    int New, int AlreadyImported, int Excluded, int Flagged, int ToReplace, DateOnly? From, DateOnly? To,
    int CreatedAccounts, int CreatedCategories, IReadOnlyList<DuplicateRow> PossibleDuplicates, IReadOnlyList<ChangedRow> Changed,
    Guid? BatchId = null);

public sealed record ImportBatchDto(
    Guid Id, string FileName, ImportMode Mode, DateTime CreatedAtUtc, int CreatedCount, int ReplacedCount, DateTime? UndoneAtUtc,
    bool CanUndo, int EditedCount);

/// <summary>
/// §8 Money Manager import: upload → preview (stored) → mapping → review (the plan) → commit (the same plan, saved in
/// one DB transaction) → undo within 30 days. Existing rows are never edited in place: an import only adds rows and,
/// in the replace modes, moves rows to Trash.
/// </summary>
public sealed class ImportService(PocketLedgerDbContext db, TimeProvider time)
{
    private static readonly TimeSpan PreviewLifetime = TimeSpan.FromHours(1);
    private static readonly TimeSpan UndoWindow = Transaction.TrashRetention; // replaced rows must still be in Trash
    private const string NewCategoryIcon = "circle-ellipsis";

    private DateTime Now => time.GetUtcNow().UtcDateTime;

    public async Task<ImportPreviewDto> PreviewAsync(Stream file, string fileName, ParseOptions options, CancellationToken ct)
    {
        var baseCurrency = await db.UserSettings.Select(s => s.BaseCurrency).SingleOrDefaultAsync(ct) ?? "THB";
        var parsed = MoneyManagerParser.Parse(file, baseCurrency, options);
        if (parsed.Rows.Count == 0 && parsed.Flags.Count == 0) throw RuleException.Invalid("The file has no transactions.");

        await db.ImportPreviews.Where(p => p.ExpiresAtUtc < Now).ExecuteDeleteAsync(ct);
        var preview = new ImportPreview
        {
            FileName = Path.GetFileName(fileName) is { Length: > 0 and <= 260 } name ? name : "money-manager.xlsx",
            PayloadJson = JsonSerializer.Serialize(parsed),
            ExpiresAtUtc = Now + PreviewLifetime,
        };
        db.ImportPreviews.Add(preview);
        await db.SaveChangesAsync(ct);

        var accounts = await db.Accounts.AsNoTracking().ToDictionaryAsync(a => a.NormalizedName, ct);
        var categories = await db.Categories.AsNoTracking().ToDictionaryAsync(c => (c.Kind, c.NormalizedName), ct);
        var (from, to) = Range(parsed);
        return new ImportPreviewDto(preview.Id, preview.FileName, parsed.Rows.Count, from, to,
            AccountNames(parsed).Select(a =>
            {
                var match = accounts.GetValueOrDefault(a.Key);
                return new NameMatch(a.Name, null, a.Rows, match?.Id, match?.IsArchived ?? false);
            }).ToList(),
            CategoryNames(parsed).Select(c =>
            {
                var match = categories.GetValueOrDefault((c.Kind, Names.Normalize(c.Name)));
                return new NameMatch(c.Name, c.Kind, c.Rows, match?.Id, match?.IsArchived ?? false);
            }).ToList(),
            parsed.Flags);
    }

    /// <summary>The review step: what the import would do, writing nothing.</summary>
    public async Task<ImportPlanDto> PlanAsync(ImportRequest request, CancellationToken ct) => (await BuildAsync(request, ct)).Dto;

    /// <summary>Saves exactly the plan the review showed, in one DB transaction (§8.2: all or nothing).</summary>
    public async Task<ImportPlanDto> CommitAsync(ImportRequest request, CancellationToken ct)
    {
        var plan = await BuildAsync(request, ct);
        var batch = new ImportBatch
        {
            FileName = plan.Preview.FileName, Mode = request.Mode, RangeFrom = plan.Dto.From, RangeTo = plan.Dto.To,
            TotalRows = plan.FileRows, CreatedCount = plan.Add.Count, SkippedCount = plan.FileRows - plan.Add.Count,
            ReplacedCount = plan.Dto.ToReplace, CreatedAccounts = plan.NewAccounts.Count, CreatedCategories = plan.NewCategories.Count,
        };

        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            if (plan.Dto.ToReplace > 0)
            {
                // Trash first (one statement), so re-imported rows don't collide with their old copies on the import key.
                var at = Now;
                batch.ReplacedAtUtc = at;
                await plan.Replaced.ExecuteUpdateAsync(s => s
                    .SetProperty(t => t.IsDeleted, true).SetProperty(t => t.DeletedAtUtc, at).SetProperty(t => t.UpdatedAtUtc, at), ct);
            }

            db.ImportBatches.Add(batch);
            foreach (var a in plan.NewAccounts) a.ImportBatchId = batch.Id;
            foreach (var c in plan.NewCategories) c.ImportBatchId = batch.Id;
            db.Accounts.AddRange(plan.NewAccounts);
            db.Categories.AddRange(plan.NewCategories);
            db.Transactions.AddRange(plan.Add.Select(a => new Transaction
            {
                Type = a.Row.Type, TxnDate = a.Row.Date, TxnTime = a.Row.Time, Amount = a.Row.Amount, AccountId = a.Account,
                ToAccountId = a.To, CategoryId = a.Category, Note = a.Row.Note, ImportBatchId = batch.Id, ImportHash = a.Row.Key,
            }));
            db.ImportPreviews.Remove(plan.Preview);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        });
        return plan.Dto with { BatchId = batch.Id };
    }

    public async Task<IReadOnlyList<ImportBatchDto>> BatchesAsync(CancellationToken ct)
    {
        var batches = await db.ImportBatches.AsNoTracking().OrderByDescending(b => b.CreatedAtUtc).ToListAsync(ct);
        // Edited since the import: the row changed after it was inserted (undo warns before removing those).
        var edited = await db.Transactions.Where(t => t.ImportBatchId != null && t.UpdatedAtUtc > t.CreatedAtUtc)
            .GroupBy(t => t.ImportBatchId!.Value).Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return batches.Select(b => new ImportBatchDto(b.Id, b.FileName, b.Mode, b.CreatedAtUtc, b.CreatedCount, b.ReplacedCount,
            b.UndoneAtUtc, b.UndoneAtUtc is null && Now - b.CreatedAtUtc < UndoWindow, edited.GetValueOrDefault(b.Id))).ToList();
    }

    /// <summary>
    /// §8.2 undo: removes the rows the import added (and fees later linked to them), restores the rows it moved to
    /// Trash, and deletes accounts/categories it created that nothing else uses. The added rows are deleted rather
    /// than trashed, so the created accounts and categories can go too; the file can always be imported again.
    /// </summary>
    public async Task UndoAsync(Guid id, CancellationToken ct)
    {
        var batch = await db.ImportBatches.SingleOrDefaultAsync(b => b.Id == id, ct) ?? throw RuleException.NotFound("Import");
        if (batch.UndoneAtUtc is not null) throw RuleException.Conflict("This import was already undone.");
        if (Now - batch.CreatedAtUtc >= UndoWindow) throw RuleException.Conflict("Imports can be undone for 30 days.");

        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var imported = db.TransactionsIncludingTrash.Where(t => t.ImportBatchId == id);
            await db.TransactionsIncludingTrash.Where(t => imported.Select(i => (Guid?)i.Id).Contains(t.LinkedTxnId)).ExecuteDeleteAsync(ct);
            await imported.ExecuteDeleteAsync(ct);
            if (batch.ReplacedAtUtc is { } at)
            {
                var now = Now;
                await db.TransactionsIncludingTrash.Where(t => t.IsDeleted && t.DeletedAtUtc == at).ExecuteUpdateAsync(s => s
                    .SetProperty(t => t.IsDeleted, false).SetProperty(t => t.DeletedAtUtc, (DateTime?)null).SetProperty(t => t.UpdatedAtUtc, now), ct);
            }

            // Created master data goes only while nothing uses it: transactions, templates or recurring rules.
            var used = db.TransactionsIncludingTrash;
            var drafts = db.Templates.Select(d => new { d.AccountId, d.ToAccountId, d.CategoryId })
                .Concat(db.RecurringRules.Select(d => new { d.AccountId, d.ToAccountId, d.CategoryId }));
            await db.Accounts.Where(a => a.ImportBatchId == id
                    && !used.Any(t => t.AccountId == a.Id || t.ToAccountId == a.Id)
                    && !drafts.Any(d => d.AccountId == a.Id || d.ToAccountId == a.Id))
                .ExecuteDeleteAsync(ct);
            await db.Categories.Where(c => c.ImportBatchId == id && !used.Any(t => t.CategoryId == c.Id) && !drafts.Any(d => d.CategoryId == c.Id))
                .ExecuteDeleteAsync(ct);
            batch.UndoneAtUtc = Now;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        });
    }

    private sealed record Existing(Guid Id, DateOnly TxnDate, TransactionType Type, decimal Amount, Guid AccountId, string? ImportHash);

    private sealed record Plan(
        ImportPlanDto Dto, ImportPreview Preview, int FileRows, List<(ImportRow Row, Guid Account, Guid? To, Guid? Category)> Add,
        List<Account> NewAccounts, List<Category> NewCategories, IQueryable<Transaction> Replaced);

    /// <summary>Classifies every row against what's already in the ledger (§8.3). Shared by review and commit.</summary>
    private async Task<Plan> BuildAsync(ImportRequest request, CancellationToken ct)
    {
        var preview = await db.ImportPreviews.SingleOrDefaultAsync(p => p.Id == request.PreviewId, ct);
        if (preview is null || preview.ExpiresAtUtc < Now) throw RuleException.NotFound("Import preview (it expires after an hour; upload the file again)");
        var parsed = JsonSerializer.Deserialize<ParsedFile>(preview.PayloadJson)!;
        var (from, to) = Range(parsed);
        var (accounts, newAccounts) = await ResolveAccountsAsync(parsed, request.Accounts, ct);
        var (categories, adjustment, newCategories) = await ResolveCategoriesAsync(parsed, request.Categories, ct);

        // Rows the replace modes move to Trash don't count as "already there".
        var replaced = request.Mode switch
        {
            ImportMode.ReplaceAll => db.Transactions,
            ImportMode.ReplaceRange => db.Transactions.Where(t => t.TxnDate >= from && t.TxnDate <= to),
            _ => db.Transactions.Where(_ => false),
        };
        List<Existing> existing = request.Mode == ImportMode.Merge
            ? await db.Transactions.AsNoTracking().Where(t => t.TxnDate >= from && t.TxnDate <= to)
                .Select(t => new Existing(t.Id, t.TxnDate, t.Type, t.Amount, t.AccountId, t.ImportHash)).ToListAsync(ct)
            : [];
        var fileKeys = parsed.Rows.Select(r => r.Key).ToHashSet();
        var existingKeys = existing.Where(e => e.ImportHash != null).Select(e => e.ImportHash!).ToHashSet();
        var manual = existing.Where(e => e.ImportHash == null).ToLookup(e => (e.TxnDate, e.Type, e.Amount, e.AccountId));
        var earlierImports = existing.Where(e => e.ImportHash != null && !fileKeys.Contains(e.ImportHash))
            .ToLookup(e => (e.TxnDate, e.Type, e.AccountId));

        var decisions = request.Decisions ?? new Dictionary<string, string>();
        var add = new List<(ImportRow, Guid, Guid?, Guid?)>();
        var duplicates = new List<DuplicateRow>();
        var changed = new List<ChangedRow>();
        var replaceIds = new List<Guid>();
        int already = 0, excluded = 0;

        foreach (var row in parsed.Rows)
        {
            var account = accounts[Names.Normalize(row.Account)];
            var toAccount = row.ToAccount is { } t ? accounts[Names.Normalize(t)] : null;
            var category = row.Type == TransactionType.Transfer ? null
                : row.IsAdjustment ? adjustment[Kind(row)]
                : categories[(Kind(row), Names.Normalize(row.Category!))];
            // null = a name the mapping step excluded.
            if (account is null || (row.ToAccount != null && toAccount is null) || (row.Type != TransactionType.Transfer && category is null))
            {
                excluded++;
                continue;
            }
            if (existingKeys.Contains(row.Key))
            {
                already++;
                continue;
            }

            if (manual.Contains((row.Date, row.Type, row.Amount, account.Value)))
            {
                var import = decisions.GetValueOrDefault(row.Key) == "Import";
                duplicates.Add(new DuplicateRow(row.Key, row.Date, row.Type, row.Amount, row.Account, row.Category, row.Note, import));
                if (!import) continue;
            }
            // An earlier import's row on the same day, account and type with another amount: edited in Money Manager since?
            else if (earlierImports[(row.Date, row.Type, account.Value)].FirstOrDefault(e => e.Amount != row.Amount) is { } earlier)
            {
                var decision = decisions.GetValueOrDefault(row.Key) switch { "Replace" => "Replace", "Both" => "Both", _ => "Keep" };
                changed.Add(new ChangedRow(row.Key, row.Date, row.Type, row.Account, row.Amount, earlier.Amount, decision));
                if (decision == "Keep") continue;
                if (decision == "Replace") replaceIds.Add(earlier.Id);
            }
            add.Add((row, account.Value, toAccount, category));
        }

        if (replaceIds.Count > 0) replaced = replaced.Union(db.Transactions.Where(x => replaceIds.Contains(x.Id)));
        var dto = new ImportPlanDto(add.Count, already, excluded, parsed.Flags.Count, await replaced.CountAsync(ct), from, to,
            newAccounts.Count, newCategories.Count, duplicates, changed);
        return new Plan(dto, preview, parsed.Rows.Count + parsed.Flags.Count, add, newAccounts, newCategories, replaced);
    }

    /// <summary>Normalized file name → account id (null = excluded), plus the accounts to create.</summary>
    private async Task<(Dictionary<string, Guid?>, List<Account>)> ResolveAccountsAsync(
        ParsedFile parsed, IReadOnlyList<AccountDecision> decisions, CancellationToken ct)
    {
        var byDecision = decisions.ToDictionary(d => Names.Normalize(d.Name));
        var existing = await db.Accounts.AsNoTracking().ToDictionaryAsync(a => a.Id, ct);
        var sort = existing.Count == 0 ? 0 : existing.Values.Max(a => a.SortOrder) + 1;
        var ids = new Dictionary<string, Guid?>();
        var created = new List<Account>();
        foreach (var (key, name, _) in AccountNames(parsed))
        {
            if (!byDecision.TryGetValue(key, out var d)) throw RuleException.Invalid($"Choose what to do with the account \"{name}\".");
            ids[key] = d.Action switch
            {
                MappingAction.Existing when d.AccountId is { } id && existing.ContainsKey(id) => id,
                MappingAction.Create when existing.Values.Any(a => a.NormalizedName == key) =>
                    throw RuleException.Conflict($"An account named \"{name}\" already exists; use it instead of creating a new one."),
                MappingAction.Create when d.Type is { } type && Enum.IsDefined(type) => Add(new Account { Type = type, SortOrder = sort++ }, name),
                MappingAction.Exclude => null,
                _ => throw RuleException.Invalid($"The choice for the account \"{name}\" is incomplete."),
            };
        }
        return (ids, created);

        Guid Add(Account account, string name)
        {
            account.Rename(name);
            created.Add(account);
            return account.Id;
        }
    }

    /// <summary>(kind, normalized name) → category id (null = excluded), the Balance Adjustment ids, and the categories to create.</summary>
    private async Task<(Dictionary<(CategoryKind, string), Guid?>, Dictionary<CategoryKind, Guid?>, List<Category>)> ResolveCategoriesAsync(
        ParsedFile parsed, IReadOnlyList<CategoryDecision> decisions, CancellationToken ct)
    {
        var all = await db.Categories.AsNoTracking().ToListAsync(ct);
        var adjustment = all.Where(c => c.SystemKey == SystemCategoryKeys.Adjustment).ToDictionary(c => c.Kind, c => (Guid?)c.Id);
        if (parsed.Rows.Any(r => r.IsAdjustment && !adjustment.ContainsKey(Kind(r))))
            throw RuleException.Invalid("The Balance Adjustment category is missing; open the app once so it's created, then retry.");

        var byDecision = decisions.ToDictionary(d => (d.Kind, Names.Normalize(d.Name)));
        var sort = all.GroupBy(c => c.Kind).ToDictionary(g => g.Key, g => g.Max(c => c.SortOrder) + 1);
        var ids = new Dictionary<(CategoryKind, string), Guid?>();
        var created = new List<Category>();
        foreach (var (name, kind, _) in CategoryNames(parsed))
        {
            var key = (kind, Names.Normalize(name));
            if (!byDecision.TryGetValue(key, out var d)) throw RuleException.Invalid($"Choose what to do with the category \"{name}\".");
            ids[key] = d.Action switch
            {
                MappingAction.Existing when d.CategoryId is { } id && all.Any(c => c.Id == id && c.Kind == kind) => id,
                MappingAction.Create when all.Any(c => c.Kind == kind && c.NormalizedName == key.Item2) =>
                    throw RuleException.Conflict($"A {kind.ToString().ToLowerInvariant()} category named \"{name}\" already exists; use it instead."),
                MappingAction.Create => Add(kind, name),
                MappingAction.Exclude => null,
                _ => throw RuleException.Invalid($"The choice for the category \"{name}\" is incomplete."),
            };
        }
        return (ids, adjustment, created);

        Guid Add(CategoryKind kind, string name)
        {
            var category = new Category
            {
                Kind = kind, Icon = NewCategoryIcon, Color = CategoryCatalog.Palette["zinc"], SortOrder = sort.GetValueOrDefault(kind),
            };
            sort[kind] = category.SortOrder + 1;
            category.Rename(name);
            created.Add(category);
            return category.Id;
        }
    }

    private static IEnumerable<(string Key, string Name, int Rows)> AccountNames(ParsedFile parsed) =>
        parsed.Rows.SelectMany(r => new[] { r.Account, r.ToAccount }).OfType<string>()
            .GroupBy(Names.Normalize).Select(g => (g.Key, g.First(), g.Count())).OrderBy(a => a.Item2);

    private static IEnumerable<(string Name, CategoryKind Kind, int Rows)> CategoryNames(ParsedFile parsed) =>
        parsed.Rows.Where(r => !r.IsAdjustment && r.Category != null)
            .GroupBy(r => (Kind(r), Names.Normalize(r.Category!)))
            .Select(g => (g.First().Category!, g.Key.Item1, g.Count()))
            .OrderByDescending(c => c.Item2 == CategoryKind.Expense).ThenBy(c => c.Item1); // expenses first: most rows

    private static CategoryKind Kind(ImportRow row) => row.Type == TransactionType.Income ? CategoryKind.Income : CategoryKind.Expense;

    private static (DateOnly? From, DateOnly? To) Range(ParsedFile parsed) =>
        parsed.Rows.Count == 0 ? (null, null) : (parsed.Rows.Min(r => r.Date), parsed.Rows.Max(r => r.Date));
}
