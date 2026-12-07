namespace PocketLedger.Core;

/// <summary>"Today" in the ledger's timezone, Asia/Bangkok (§2, §4).</summary>
public sealed class LedgerClock(TimeProvider time)
{
    private static readonly TimeZoneInfo Bangkok = TimeZoneInfo.FindSystemTimeZoneById("Asia/Bangkok");

    public DateTime Now => TimeZoneInfo.ConvertTime(time.GetUtcNow(), Bangkok).DateTime;
    public DateOnly Today => DateOnly.FromDateTime(Now);
}
