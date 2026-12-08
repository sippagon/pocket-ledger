namespace PocketLedger.Domain;

public enum ImportMode : byte { Merge = 1, ReplaceRange = 2, ReplaceAll = 3 }

/// <summary>One committed import (§8.2): what it added, what it replaced, and when it was undone.</summary>
public sealed class ImportBatch : Entity
{
    public string Source { get; set; } = "MoneyManager";
    public string FileName { get; set; } = string.Empty;
    public ImportMode Mode { get; set; }
    public DateOnly? RangeFrom { get; set; }
    public DateOnly? RangeTo { get; set; }
    public int TotalRows { get; set; }
    public int CreatedCount { get; set; }
    public int SkippedCount { get; set; }
    public int ReplacedCount { get; set; }
    public int CreatedAccounts { get; set; }
    public int CreatedCategories { get; set; }
    /// <summary>DeletedAtUtc shared by the rows this import moved to Trash; undo restores exactly those.</summary>
    public DateTime? ReplacedAtUtc { get; set; }
    public DateTime? UndoneAtUtc { get; set; }
}

/// <summary>A parsed upload waiting for the review step (§8.6). Kept in the database because the free App Service can restart.</summary>
public sealed class ImportPreview : Entity
{
    public string FileName { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = string.Empty;
    public DateTime ExpiresAtUtc { get; set; }
}
