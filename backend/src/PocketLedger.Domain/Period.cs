namespace PocketLedger.Domain;

/// <summary>
/// A ledger month (§9.4): with MonthStartDay = d, "December 2026" runs from d December to the day before
/// d January. When d is past a month's last day, that month's last day is used. d = 1 is the calendar month.
/// </summary>
public readonly record struct Period(int Year, int Month, DateOnly From, DateOnly To)
{
    public static Period Of(int year, int month, int startDay)
    {
        var from = StartOf(year, month, startDay);
        var next = new DateOnly(year, month, 1).AddMonths(1);
        return new Period(year, month, from, StartOf(next.Year, next.Month, startDay).AddDays(-1));
    }

    /// <summary>The period a date falls in.</summary>
    public static Period Containing(DateOnly date, int startDay)
    {
        var current = Of(date.Year, date.Month, startDay);
        if (date >= current.From) return current;
        var previous = new DateOnly(date.Year, date.Month, 1).AddMonths(-1);
        return Of(previous.Year, previous.Month, startDay);
    }

    private static DateOnly StartOf(int year, int month, int startDay) =>
        new(year, month, Math.Min(startDay, DateTime.DaysInMonth(year, month)));
}
