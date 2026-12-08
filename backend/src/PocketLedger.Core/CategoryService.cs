using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

public sealed record CategoryDto(
    Guid Id,
    string Name,
    CategoryKind Kind,
    string Icon,
    string Color,
    bool IsSystem,
    bool IsArchived,
    int SortOrder,
    /// <summary>Active (not trashed) transactions using it.</summary>
    int TransactionCount,
    /// <summary>Sum of its active transactions in the current ledger month (§9.4 period rule).</summary>
    decimal PeriodTotal,
    /// <summary>Delete is allowed only for non-system categories with no transactions, trashed included (§5.3).</summary>
    bool CanDelete);

public sealed record SaveCategoryRequest(
    [Required, MaxLength(60)] string Name,
    CategoryKind Kind,
    [Required] string Icon,
    [Required] string Color);

public sealed record CategoryOrder(Guid Id, int SortOrder);

public sealed record MergeRequest(Guid TargetId);

public sealed record MergeResult(int MovedCount);

public sealed class CategoryService(PocketLedgerDbContext db, LedgerClock clock)
{
    public async Task<IReadOnlyList<CategoryDto>> ListAsync(CategoryKind? kind, bool includeArchived, CancellationToken ct)
    {
        var categories = await db.Categories.AsNoTracking()
            .Where(c => (kind == null || c.Kind == kind) && (includeArchived || !c.IsArchived))
            .OrderBy(c => c.Kind).ThenBy(c => c.SortOrder)
            .ToListAsync(ct);

        var startDay = await db.UserSettings.Select(s => (int?)s.MonthStartDay).SingleOrDefaultAsync(ct) ?? 1;
        var period = Period.Containing(clock.Today, startDay);

        // One grouped query over all of the user's rows, trashed included (they block delete).
        var usage = await db.TransactionsIncludingTrash
            .Where(t => t.CategoryId != null)
            .GroupBy(t => t.CategoryId!.Value)
            .Select(g => new
            {
                Id = g.Key,
                Active = g.Count(t => !t.IsDeleted),
                All = g.Count(),
                PeriodTotal = g.Where(t => !t.IsDeleted && t.TxnDate >= period.From && t.TxnDate <= period.To)
                    .Sum(t => (decimal?)t.Amount) ?? 0,
            })
            .ToDictionaryAsync(u => u.Id, ct);

        return categories.Select(c =>
        {
            var u = usage.GetValueOrDefault(c.Id);
            return new CategoryDto(c.Id, c.Name, c.Kind, c.Icon, c.Color, c.IsSystem, c.IsArchived, c.SortOrder,
                u?.Active ?? 0, u?.PeriodTotal ?? 0, CanDelete: !c.IsSystem && (u?.All ?? 0) == 0);
        }).ToList();
    }

    public async Task<Guid> CreateAsync(SaveCategoryRequest request, CancellationToken ct)
    {
        var category = new Category { Kind = request.Kind };
        await ApplyAsync(category, request, ct);
        category.SortOrder = (await db.Categories.Where(c => c.Kind == request.Kind)
            .MaxAsync(c => (int?)c.SortOrder, ct) ?? -1) + 1;
        db.Categories.Add(category);
        await db.SaveChangesAsync(ct);
        return category.Id;
    }

    public async Task UpdateAsync(Guid id, SaveCategoryRequest request, CancellationToken ct)
    {
        var category = await FindAsync(id, ct);
        if (request.Kind != category.Kind)
        {
            if (category.IsSystem) throw RuleException.Conflict("A system category's kind can't change.");
            if (await CountAllAsync(id, ct) > 0)
                throw RuleException.Conflict("A category's kind can't change once it has transactions.");
            category.Kind = request.Kind;
        }
        await ApplyAsync(category, request, ct);
        await db.SaveChangesAsync(ct);
    }

    public async Task ReorderAsync(IReadOnlyList<CategoryOrder> order, CancellationToken ct)
    {
        var ids = order.Select(o => o.Id).ToList();
        var categories = await db.Categories.Where(c => ids.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        if (categories.Count != ids.Distinct().Count()) throw RuleException.NotFound("Category");
        foreach (var o in order) categories[o.Id].SortOrder = o.SortOrder;
        await db.SaveChangesAsync(ct);
    }

    public Task ArchiveAsync(Guid id, CancellationToken ct) => SetArchivedAsync(id, true, ct);

    public Task UnarchiveAsync(Guid id, CancellationToken ct) => SetArchivedAsync(id, false, ct);

    /// <summary>Moves every transaction (trashed included) to the target, then archives the source, in one DB transaction.</summary>
    public async Task<MergeResult> MergeAsync(Guid id, Guid targetId, CancellationToken ct)
    {
        var source = await FindAsync(id, ct);
        var target = await FindAsync(targetId, ct);
        if (source.IsSystem) throw RuleException.Conflict("System categories can't be merged.");
        if (source.Id == target.Id) throw RuleException.Invalid("Pick a different category to merge into.");
        if (source.Kind != target.Kind) throw RuleException.Conflict("Categories can only merge into one of the same kind.");
        if (target.IsArchived) throw RuleException.Conflict("Unarchive the target category before merging into it.");

        // The retrying execution strategy requires user transactions to run inside it.
        return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var moved = await db.TransactionsIncludingTrash
                .Where(t => t.CategoryId == source.Id)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(t => t.CategoryId, target.Id)
                    .SetProperty(t => t.UpdatedAtUtc, DateTime.UtcNow), ct);
            // Templates and recurring rules follow; the target keeps its own budget.
            await db.Templates.Where(t => t.CategoryId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(t => t.CategoryId, target.Id), ct);
            await db.RecurringRules.Where(r => r.CategoryId == source.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.CategoryId, target.Id), ct);
            await db.Budgets.Where(b => b.CategoryId == source.Id).ExecuteDeleteAsync(ct);
            source.IsArchived = true;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return new MergeResult(moved);
        });
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var category = await FindAsync(id, ct);
        if (category.IsSystem) throw RuleException.Conflict("System categories can't be deleted.");
        var count = await CountAllAsync(id, ct);
        if (count > 0)
            throw RuleException.Conflict($"In use by {count} transaction{(count == 1 ? "" : "s")} (including Trash). Archive or merge instead.");
        if (await db.Templates.AnyAsync(t => t.CategoryId == id, ct) || await db.RecurringRules.AnyAsync(r => r.CategoryId == id, ct))
            throw RuleException.Conflict("Used by a template or recurring transaction. Remove those first.");
        db.Categories.Remove(category);
        await db.SaveChangesAsync(ct);
    }

    private async Task SetArchivedAsync(Guid id, bool archived, CancellationToken ct)
    {
        var category = await FindAsync(id, ct);
        if (category.IsSystem && archived) throw RuleException.Conflict("System categories can't be archived.");
        category.IsArchived = archived;
        await db.SaveChangesAsync(ct);
    }

    private async Task ApplyAsync(Category category, SaveCategoryRequest request, CancellationToken ct)
    {
        if (!CategoryCatalog.Icons.Contains(request.Icon)) throw RuleException.Invalid($"Unknown icon \"{request.Icon}\".");
        if (!CategoryCatalog.Palette.Values.Contains(request.Color, StringComparer.OrdinalIgnoreCase))
            throw RuleException.Invalid("Color must come from the category palette.");

        var normalized = Names.Normalize(request.Name);
        if (normalized.Length == 0) throw RuleException.Invalid("Name is required.");
        if (await db.Categories.AnyAsync(c => c.Id != category.Id && c.Kind == request.Kind && c.NormalizedName == normalized, ct))
            throw RuleException.Conflict($"A {request.Kind.ToString().ToLowerInvariant()} category named \"{Names.Clean(request.Name)}\" already exists.");

        category.Rename(request.Name);
        category.Icon = request.Icon;
        category.Color = request.Color.ToLowerInvariant();
    }

    private Task<int> CountAllAsync(Guid categoryId, CancellationToken ct) =>
        db.TransactionsIncludingTrash.CountAsync(t => t.CategoryId == categoryId, ct);

    private async Task<Category> FindAsync(Guid id, CancellationToken ct) =>
        await db.Categories.SingleOrDefaultAsync(c => c.Id == id, ct) ?? throw RuleException.NotFound("Category");
}
