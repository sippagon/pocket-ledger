namespace PocketLedger.Core;

/// <summary>A request that breaks a business rule. The API turns it into RFC 7807 Problem Details with this status.</summary>
public sealed class RuleException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;

    public static RuleException NotFound(string what) => new(404, $"{what} not found.");
    public static RuleException Conflict(string message) => new(409, message);
    public static RuleException Invalid(string message) => new(400, message);
    public static RuleException PreconditionRequired(string message) => new(428, message);
}
