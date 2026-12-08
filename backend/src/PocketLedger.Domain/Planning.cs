namespace PocketLedger.Domain;

/// <summary>The shape of a transaction without a date, shared by templates and recurring rules (§3.2).
/// Validated with the same rules as a transaction (TransactionService).</summary>
public abstract class TransactionDraft : Entity
{
    public TransactionType Type { get; set; }
    public decimal Amount { get; set; }
    public Guid AccountId { get; set; }
    public Guid? ToAccountId { get; set; }
    public Guid? CategoryId { get; set; }
    public string? Note { get; set; }
    /// <summary>Transfers only: saved as a linked Fees &amp; Charges expense.</summary>
    public decimal? Fee { get; set; }
}

/// <summary>A favorite ("Coffee ฿65 · Food · KBank") that prefills the add panel.</summary>
public sealed class TransactionTemplate : TransactionDraft
{
    public string Name { get; set; } = string.Empty;
}

public enum RepeatFrequency : byte { Daily = 1, Weekly = 2, Monthly = 3, Yearly = 4 }

/// <summary>
/// Repeats a transaction every <see cref="Interval"/> days, weeks, months or years from <see cref="StartDate"/>
/// until <see cref="EndDate"/>. Due occurrences become real transactions when the app loads (RecurringService).
/// </summary>
public sealed class RecurringRule : TransactionDraft
{
    public RepeatFrequency Frequency { get; set; }
    public int Interval { get; set; } = 1;
    public DateOnly StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public TimeOnly Time { get; set; }
    /// <summary>The last occurrence already created; edits continue after it.</summary>
    public DateOnly? LastDate { get; set; }
    /// <summary>The next occurrence to create, or null when the rule has ended.</summary>
    public DateOnly? NextDate { get; set; }

    /// <summary>Sets <see cref="NextDate"/> to the first occurrence after <see cref="LastDate"/> (or from the start).</summary>
    public void Schedule()
    {
        var next = Recurrence.FirstOnOrAfter(StartDate, Frequency, Interval, LastDate?.AddDays(1) ?? StartDate);
        NextDate = EndDate is { } end && next > end ? null : next;
    }
}

/// <summary>The dates a rule falls on. Each one counts from the start date, so monthly rules on the 31st land on
/// the last day of shorter months and return to the 31st after.</summary>
public static class Recurrence
{
    public static DateOnly Occurrence(DateOnly start, RepeatFrequency frequency, int interval, int index) => frequency switch
    {
        RepeatFrequency.Daily => start.AddDays(index * interval),
        RepeatFrequency.Weekly => start.AddDays(index * interval * 7),
        RepeatFrequency.Monthly => start.AddMonths(index * interval),
        RepeatFrequency.Yearly => start.AddYears(index * interval),
        _ => throw new ArgumentOutOfRangeException(nameof(frequency)),
    };

    public static DateOnly FirstOnOrAfter(DateOnly start, RepeatFrequency frequency, int interval, DateOnly date)
    {
        if (date <= start) return start;
        // Jump close (one step short, as month lengths vary), then walk forward.
        var units = frequency switch
        {
            RepeatFrequency.Daily => date.DayNumber - start.DayNumber,
            RepeatFrequency.Weekly => (date.DayNumber - start.DayNumber) / 7,
            RepeatFrequency.Monthly => (date.Year - start.Year) * 12 + date.Month - start.Month,
            _ => date.Year - start.Year,
        };
        var index = Math.Max(0, units / interval - 1);
        while (Occurrence(start, frequency, interval, index) < date) index++;
        return Occurrence(start, frequency, interval, index);
    }
}

/// <summary>A monthly spending limit for one expense category, or the total when <see cref="CategoryId"/> is null.
/// The same amount applies to every month period.</summary>
public sealed class Budget : Entity
{
    public Guid? CategoryId { get; set; }
    public decimal Amount { get; set; }
}
