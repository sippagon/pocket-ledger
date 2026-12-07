namespace PocketLedger.Domain;

public enum Theme : byte { System = 0, Light = 1, Dark = 2 }

public sealed class UserSettings : Entity
{
    public string BaseCurrency { get; set; } = "THB";
    public DayOfWeek WeekStart { get; set; } = DayOfWeek.Monday;
    /// <summary>1–28; the "December" period runs from this day of December (§9.4).</summary>
    public byte MonthStartDay { get; set; } = 1;
    public Theme Theme { get; set; } = Theme.System;
    public string Locale { get; set; } = "en-US";
}
