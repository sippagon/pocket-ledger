namespace PocketLedger.Domain;

/// <summary>Fixed choices for category icons and colors, and the default list seeded on first sign-in (§5.3, Appendix A).</summary>
public static class CategoryCatalog
{
    /// <summary>Light-theme hex per palette color; the UI swaps to the dark hex. Keep in sync with frontend/src/lib/categories.ts.</summary>
    public static readonly IReadOnlyDictionary<string, string> Palette = new Dictionary<string, string>
    {
        ["orange"] = "#ea580c", ["amber"] = "#a16207", ["lime"] = "#4d7c0f", ["teal"] = "#0f766e",
        ["sky"] = "#0284c7", ["blue"] = "#2563eb", ["indigo"] = "#4f46e5", ["purple"] = "#9333ea",
        ["pink"] = "#db2777", ["red"] = "#dc2626", ["stone"] = "#57534e", ["zinc"] = "#71717a",
    };

    /// <summary>Curated lucide icon names. Keep in sync with frontend/src/lib/categories.ts.</summary>
    public static readonly IReadOnlySet<string> Icons = new HashSet<string>
    {
        "utensils", "coffee", "cake", "beer", "shopping-basket", "shopping-cart", "shopping-bag", "shirt",
        "train-front", "bus", "car", "bike", "fuel", "plane", "tree-palm", "ticket",
        "receipt", "home", "building-2", "zap", "droplet", "flame", "wrench", "smartphone", "wifi", "tv",
        "repeat", "heart-pulse", "pill", "stethoscope", "dumbbell", "sparkles", "scissors",
        "clapperboard", "gamepad-2", "music", "camera", "palette", "users", "graduation-cap", "book-open",
        "baby", "dog", "hand-heart", "gift", "shield-check", "umbrella", "package", "truck",
        "briefcase", "award", "laptop", "piggy-bank", "trending-up", "coins", "banknote", "landmark",
        "wallet", "credit-card", "rotate-ccw", "circle-plus", "circle-ellipsis", "badge-percent", "scale",
    };

    public sealed record Default(CategoryKind Kind, string Name, string Icon, string Color, string? SystemKey = null);

    public static readonly IReadOnlyList<Default> Defaults =
    [
        new(CategoryKind.Expense, "Food & Drink", "utensils", "orange"),
        new(CategoryKind.Expense, "Groceries", "shopping-basket", "lime"),
        new(CategoryKind.Expense, "Transport", "train-front", "sky"),
        new(CategoryKind.Expense, "Fuel & Car", "fuel", "stone"),
        new(CategoryKind.Expense, "Shopping", "shopping-bag", "pink"),
        new(CategoryKind.Expense, "Bills & Utilities", "receipt", "amber"),
        new(CategoryKind.Expense, "Rent & Housing", "home", "indigo"),
        new(CategoryKind.Expense, "Phone & Internet", "smartphone", "teal"),
        new(CategoryKind.Expense, "Subscriptions", "repeat", "teal"),
        new(CategoryKind.Expense, "Health & Medical", "heart-pulse", "red"),
        new(CategoryKind.Expense, "Personal Care & Beauty", "sparkles", "pink"),
        new(CategoryKind.Expense, "Entertainment", "clapperboard", "purple"),
        new(CategoryKind.Expense, "Social & Dining Out", "users", "purple"),
        new(CategoryKind.Expense, "Travel", "plane", "sky"),
        new(CategoryKind.Expense, "Education", "graduation-cap", "indigo"),
        new(CategoryKind.Expense, "Family", "baby", "stone"),
        new(CategoryKind.Expense, "Gifts & Donations", "hand-heart", "pink"),
        new(CategoryKind.Expense, "Insurance", "shield-check", "red"),
        new(CategoryKind.Expense, "Other Expense", "circle-ellipsis", "zinc"),
        new(CategoryKind.Expense, "Fees & Charges", "badge-percent", "zinc", SystemCategoryKeys.Fees),
        new(CategoryKind.Expense, "Balance Adjustment", "scale", "zinc", SystemCategoryKeys.Adjustment),
        new(CategoryKind.Income, "Salary", "briefcase", "blue"),
        new(CategoryKind.Income, "Bonus", "award", "blue"),
        new(CategoryKind.Income, "Freelance / Side income", "laptop", "blue"),
        new(CategoryKind.Income, "Interest & Dividends", "piggy-bank", "blue"),
        new(CategoryKind.Income, "Refund & Cashback", "rotate-ccw", "blue"),
        new(CategoryKind.Income, "Gift Received", "gift", "blue"),
        new(CategoryKind.Income, "Other Income", "circle-plus", "blue"),
        new(CategoryKind.Income, "Balance Adjustment", "scale", "zinc", SystemCategoryKeys.Adjustment),
    ];

    public static IEnumerable<Category> CreateDefaults() =>
        Defaults.Select((d, i) =>
        {
            var category = new Category { Kind = d.Kind, Icon = d.Icon, Color = Palette[d.Color], SystemKey = d.SystemKey, SortOrder = i };
            category.Rename(d.Name);
            return category;
        });
}
