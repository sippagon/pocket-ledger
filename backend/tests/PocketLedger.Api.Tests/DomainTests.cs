using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

/// <summary>Pure domain rules: no API or database.</summary>
public sealed class DomainTests
{
    [Theory]
    // d = 1: plain calendar month.
    [InlineData(1, 2026, 12, "2026-12-01", "2026-12-31")]
    // d = 25: salary cycle crossing the year end.
    [InlineData(25, 2026, 12, "2026-12-25", "2027-01-24")]
    // d = 31: short months clamp to their last day, on both ends.
    [InlineData(31, 2027, 2, "2027-02-28", "2027-03-30")]
    [InlineData(31, 2027, 1, "2027-01-31", "2027-02-27")]
    // Leap year.
    [InlineData(30, 2028, 2, "2028-02-29", "2028-03-29")]
    public void Period_follows_the_month_start_day_rule(int startDay, int year, int month, string from, string to)
    {
        var period = Period.Of(year, month, startDay);
        Assert.Equal(DateOnly.Parse(from), period.From);
        Assert.Equal(DateOnly.Parse(to), period.To);
    }

    [Theory]
    [InlineData(1, "2026-12-07", 2026, 12)]
    [InlineData(25, "2027-01-10", 2026, 12)] // before the 25th: still December's period
    [InlineData(25, "2027-01-25", 2027, 1)]
    [InlineData(31, "2027-02-28", 2027, 2)] // February's period starts on its last day
    [InlineData(31, "2027-02-27", 2027, 1)]
    public void Containing_finds_the_period_label(int startDay, string date, int year, int month)
    {
        var period = Period.Containing(DateOnly.Parse(date), startDay);
        Assert.Equal((year, month), (period.Year, period.Month));
    }

    [Theory]
    [InlineData("Food & Drink", "FOOD & DRINK")]
    [InlineData("  food   &  drink ", "FOOD & DRINK")]
    [InlineData("Freelance /\tSide income", "FREELANCE / SIDE INCOME")]
    public void Names_normalize_case_and_whitespace(string name, string expected) =>
        Assert.Equal(expected, Names.Normalize(name));
}
