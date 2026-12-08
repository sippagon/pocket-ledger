namespace PocketLedger.Domain;

public enum AccountType : byte { Bank = 1, CreditCard = 2, EWallet = 3 }

public sealed class Account : Entity
{
    public string Name { get; private set; } = string.Empty;
    /// <summary>Trimmed, single-spaced, upper-case name; unique per user (§5.2).</summary>
    public string NormalizedName { get; private set; } = string.Empty;
    public AccountType Type { get; set; }
    public string Currency { get; set; } = "THB";
    /// <summary>Signed from the owner's view: a card that starts owing ฿5,000 is −5000 (§5.4).</summary>
    public decimal OpeningBalance { get; set; }
    /// <summary>Credit cards only.</summary>
    public decimal? CreditLimit { get; set; }
    public bool IncludeInNetWorth { get; set; } = true;
    public bool IsArchived { get; set; }
    public int SortOrder { get; set; }
    /// <summary>The import that created it; undoing that import removes it if nothing else uses it.</summary>
    public Guid? ImportBatchId { get; set; }

    public void Rename(string name)
    {
        Name = Names.Clean(name);
        NormalizedName = Names.Normalize(name);
    }
}
