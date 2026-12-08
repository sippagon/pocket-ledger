namespace PocketLedger.Domain;

public enum CategoryKind : byte { Income = 1, Expense = 2 }

public sealed class Category : Entity
{
    public string Name { get; private set; } = string.Empty;
    /// <summary>Unique per user + kind (§5.3).</summary>
    public string NormalizedName { get; private set; } = string.Empty;
    public CategoryKind Kind { get; set; }
    /// <summary>Lucide icon name from <see cref="CategoryCatalog.Icons"/>.</summary>
    public string Icon { get; set; } = string.Empty;
    /// <summary>Light-theme hex from <see cref="CategoryCatalog.Palette"/>.</summary>
    public string Color { get; set; } = string.Empty;
    /// <summary>Non-null for system categories the app relies on.</summary>
    public string? SystemKey { get; set; }
    public bool IsArchived { get; set; }
    public int SortOrder { get; set; }
    /// <summary>The import that created it; undoing that import removes it if nothing else uses it.</summary>
    public Guid? ImportBatchId { get; set; }

    public bool IsSystem => SystemKey is not null;

    public void Rename(string name)
    {
        Name = Names.Clean(name);
        NormalizedName = Names.Normalize(name);
    }
}

public static class SystemCategoryKeys
{
    public const string Fees = "fees";
    public const string Adjustment = "adjustment";
}
