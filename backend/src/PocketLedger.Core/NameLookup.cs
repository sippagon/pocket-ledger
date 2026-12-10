using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

/// <summary>
/// Accounts and categories by name (the <see cref="Names.Normalize"/> key), for callers that speak names, such as the
/// MCP tools. Only active ones match; a miss lists the valid names so the caller can correct itself. Scoped: both
/// lists are read once per request.
/// </summary>
public sealed class NameLookup(PocketLedgerDbContext db)
{
    private sealed record Item(Guid Id, string Name, string Key, bool IsArchived, CategoryKind? Kind);

    private List<Item>? _items;

    public async Task<Guid> AccountIdAsync(string name, CancellationToken ct)
    {
        var accounts = (await ItemsAsync(ct)).Where(i => i.Kind is null && !i.IsArchived).ToList();
        return accounts.SingleOrDefault(a => a.Key == Names.Normalize(name))?.Id
            ?? throw RuleException.Invalid($"No active account \"{Names.Clean(name)}\". Accounts: {List(accounts)}.");
    }

    /// <param name="kind">Null matches either kind; a name used by both then needs the kind.</param>
    public async Task<Guid> CategoryIdAsync(string name, CategoryKind? kind, CancellationToken ct)
    {
        var categories = (await ItemsAsync(ct)).Where(i => i.Kind is not null && (kind is null || i.Kind == kind) && !i.IsArchived).ToList();
        var matches = categories.Where(c => c.Key == Names.Normalize(name)).ToList();
        if (matches.Count > 1) throw RuleException.Invalid($"\"{Names.Clean(name)}\" is both an income and an expense category. Give the type.");
        var what = kind is null ? "category" : $"{kind.ToString()!.ToLowerInvariant()} category";
        return matches.SingleOrDefault()?.Id
            ?? throw RuleException.Invalid($"No active {what} \"{Names.Clean(name)}\". Categories: {List(categories)}.");
    }

    /// <summary>Every account's and category's name by id, archived included, to show stored transactions by name.</summary>
    public async Task<IReadOnlyDictionary<Guid, string>> AllNamesAsync(CancellationToken ct) =>
        (await ItemsAsync(ct)).ToDictionary(i => i.Id, i => i.Name);

    private static string List(IEnumerable<Item> items) => string.Join(", ", items.Select(i => i.Name));

    /// <summary>Accounts (Kind null) then categories, each in display order.</summary>
    private async Task<List<Item>> ItemsAsync(CancellationToken ct)
    {
        if (_items is not null) return _items;
        var accounts = await db.Accounts.AsNoTracking().OrderBy(a => a.SortOrder)
            .Select(a => new Item(a.Id, a.Name, a.NormalizedName, a.IsArchived, null)).ToListAsync(ct);
        var categories = await db.Categories.AsNoTracking().OrderBy(c => c.Kind).ThenBy(c => c.SortOrder)
            .Select(c => new Item(c.Id, c.Name, c.NormalizedName, c.IsArchived, c.Kind)).ToListAsync(ct);
        return _items = [.. accounts, .. categories];
    }
}
