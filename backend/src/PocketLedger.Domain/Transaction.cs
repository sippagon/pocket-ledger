namespace PocketLedger.Domain;

public enum TransactionType : byte { Income = 1, Expense = 2, Transfer = 3 }

/// <summary>Schema per §5.2. Endpoints and validation (B1–B10) arrive in M3.</summary>
public sealed class Transaction : Entity
{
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
    /// <summary>A transfer and its fee expense point at each other.</summary>
    public Guid? LinkedTxnId { get; set; }
    public Guid? ImportBatchId { get; set; }
    public string? ImportHash { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAtUtc { get; set; }
}
