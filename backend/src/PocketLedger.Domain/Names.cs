using System.Text.RegularExpressions;

namespace PocketLedger.Domain;

/// <summary>Name rules for master data: "  food   &amp; drink " and "Food &amp; Drink" are the same name (§5.3).</summary>
public static partial class Names
{
    /// <summary>Trimmed with inner whitespace collapsed; this is what gets displayed.</summary>
    public static string Clean(string name) => Whitespace().Replace(name.Trim(), " ");

    /// <summary>Comparison key stored in a unique index.</summary>
    public static string Normalize(string name) => Clean(name).ToUpperInvariant();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
