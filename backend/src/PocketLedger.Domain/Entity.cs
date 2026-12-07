namespace PocketLedger.Domain;

/// <summary>Columns every table carries (§5.2). UserId and timestamps are set by the DbContext, never by callers.</summary>
public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; } = string.Empty;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>The signed-in user's Entra object id, from the access token.</summary>
public interface ICurrentUser
{
    string UserId { get; }
}
