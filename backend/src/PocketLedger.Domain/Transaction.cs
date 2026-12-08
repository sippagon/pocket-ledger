namespace PocketLedger.Domain;

public enum TransactionType : byte { Income = 1, Expense = 2, Transfer = 3 }

/// <summary>§5.2. Validation (B1–B6) lives in TransactionService; the DB checks the shape too (CK_Txn_Shape).</summary>
public sealed class Transaction : Entity
{
    /// <summary>How long a row stays in Trash before it is deleted for good (§4).</summary>
    public static readonly TimeSpan TrashRetention = TimeSpan.FromDays(30);

    public TransactionType Type { get; set; }
    /// <summary>Local Asia/Bangkok date and time (§4).</summary>
    public DateOnly TxnDate { get; set; }
    public TimeOnly TxnTime { get; set; }
    /// <summary>Always positive; direction comes from <see cref="Type"/> (B1).</summary>
    public decimal Amount { get; set; }
    /// <summary>Income: target. Expense: source. Transfer: source.</summary>
    public Guid AccountId { get; set; }
    /// <summary>Transfer target only.</summary>
    public Guid? ToAccountId { get; set; }
    /// <summary>Required for income/expense, null for transfers.</summary>
    public Guid? CategoryId { get; set; }
    public string? Note { get; set; }
    /// <summary>On a transfer's fee expense: the transfer it belongs to.</summary>
    public Guid? LinkedTxnId { get; set; }
    public Guid? ImportBatchId { get; set; }
    public string? ImportHash { get; set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAtUtc { get; private set; }

    /// <summary>Moves it to Trash (soft delete, §4). Rows trashed together share <paramref name="atUtc"/>, which is how
    /// a restore tells them apart from rows trashed earlier.</summary>
    public void Trash(DateTime atUtc)
    {
        IsDeleted = true;
        DeletedAtUtc = atUtc;
    }

    public void Restore()
    {
        IsDeleted = false;
        DeletedAtUtc = null;
    }
}
