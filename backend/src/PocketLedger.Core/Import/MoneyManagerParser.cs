using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using ClosedXML.Excel;
using PocketLedger.Domain;

namespace PocketLedger.Core.Import;

/// <summary>A file row ready to import. Transfers arrive already paired; adjustments go to Balance Adjustment.</summary>
/// <param name="Key">ImportHash: SHA-256 of the raw Money Manager row (§8.3), unique within the file.</param>
public sealed record ImportRow(
    string Key, int Line, TransactionType Type, DateOnly Date, TimeOnly Time, decimal Amount,
    string Account, string? ToAccount, string? Category, bool IsAdjustment, string? Note, bool NoteShortened);

/// <summary>A row left out of the import, with the reason (§8.5 I7, unpaired transfers, unknown types).</summary>
public sealed record ImportFlag(int Line, string Reason);

public sealed record ParsedFile(List<ImportRow> Rows, List<ImportFlag> Flags);

public sealed record ParseOptions(bool AppendSubcategory = true, bool AppendDescription = false);

/// <summary>
/// Reads Money Manager's "Export to Excel" sheet (§8.1), as verified against a real export: columns Period
/// (date and time to the second), Accounts, Category, Subcategory, Note, the base-currency amount (headed by the
/// currency code, e.g. THB), Income/Expense, Tag, Description, Amount, Currency and a second Accounts column
/// (amount in the account's currency). A transfer is two rows, Transfer-Out and Transfer-In, whose Category is the
/// other account. "Income Balance" / "Expense Balance" rows ("Modified Bal.") are Money Manager's balance corrections.
/// </summary>
public static partial class MoneyManagerParser
{
    private const int MaxRows = 50_000;
    private const int MaxNote = 200;

    public static ParsedFile Parse(Stream file, string baseCurrency, ParseOptions options)
    {
        XLWorkbook book;
        try { book = new XLWorkbook(file); }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            throw RuleException.Invalid("This file isn't a readable Excel workbook (.xlsx).");
        }

        using (book)
        {
            var sheet = book.Worksheets.First();
            var columns = Columns(sheet, baseCurrency);
            var last = sheet.LastRowUsed()?.RowNumber() ?? 1;
            if (last - 1 > MaxRows) throw RuleException.Invalid($"The file has more than {MaxRows:N0} rows.");

            var raw = new List<RawRow>();
            var flags = new List<ImportFlag>();
            for (var line = 2; line <= last; line++)
            {
                var row = sheet.Row(line);
                if (row.IsEmpty()) continue;
                string Text(string name) => columns.TryGetValue(name, out var c) ? row.Cell(c).GetString().Trim() : "";

                var period = row.Cell(columns["Period"]);
                DateTime when;
                if (period.Value.IsDateTime) when = period.GetDateTime();
                else if (!DateTime.TryParse(period.GetString(), CultureInfo.InvariantCulture, out when))
                {
                    flags.Add(new ImportFlag(line, "The date can't be read."));
                    continue;
                }

                var amountCell = row.Cell(columns["Amount"]);
                if (!amountCell.Value.IsNumber || amountCell.GetDouble() <= 0)
                {
                    flags.Add(new ImportFlag(line, "The amount isn't a positive number."));
                    continue;
                }
                var currency = Text("Currency");
                if (currency.Length > 0 && !currency.Equals(baseCurrency, StringComparison.OrdinalIgnoreCase))
                {
                    flags.Add(new ImportFlag(line, $"Currency {currency} isn't {baseCurrency}; only {baseCurrency} is imported."));
                    continue;
                }

                raw.Add(new RawRow(line, when, Math.Round((decimal)amountCell.GetDouble(), 2), Text("Income/Expense"),
                    Text("Accounts"), Text("Category"), Text("Subcategory"), Text("Note"), Text("Description")));
            }
            return Build(raw, flags, options);
        }
    }

    private sealed record RawRow(int Line, DateTime When, decimal Amount, string Type, string Account, string Category,
        string Subcategory, string Note, string Description);

    /// <summary>Header name → column number; the base-currency column is read as "Amount" (§8.1).</summary>
    private static Dictionary<string, int> Columns(IXLWorksheet sheet, string baseCurrency)
    {
        var columns = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        foreach (var cell in sheet.Row(1).CellsUsed())
            columns.TryAdd(cell.GetString().Trim(), cell.Address.ColumnNumber); // first "Accounts" is the account
        if (columns.TryGetValue(baseCurrency, out var baseAmount)) columns["Amount"] = baseAmount;

        var missing = new[] { "Period", "Accounts", "Category", "Income/Expense", "Amount" }.Where(c => !columns.ContainsKey(c)).ToList();
        if (missing.Count > 0)
            throw RuleException.Invalid($"This doesn't look like a Money Manager export: missing column {string.Join(", ", missing)}.");
        return columns;
    }

    private static ParsedFile Build(List<RawRow> raw, List<ImportFlag> flags, ParseOptions options)
    {
        var rows = new List<ImportRow>();
        var keys = new Dictionary<string, int>();
        var ins = raw.Where(r => r.Type.Equals("Transfer-In", StringComparison.OrdinalIgnoreCase)).ToList();
        // §8.6: a Transfer-Out pairs with the Transfer-In at the same minute and amount that names it back.
        var unpaired = ins.GroupBy(i => (Minute(i.When), i.Amount, Names.Normalize(i.Account), Names.Normalize(i.Category)))
            .ToDictionary(g => g.Key, g => new Queue<RawRow>(g));

        foreach (var r in raw.Except(ins))
        {
            var (note, shortened) = Note(r, options);
            var type = r.Type.ToLowerInvariant();
            if (type == "transfer-out")
            {
                if (!unpaired.TryGetValue((Minute(r.When), r.Amount, Names.Normalize(r.Category), Names.Normalize(r.Account)), out var queue)
                    || !queue.TryDequeue(out _))
                {
                    flags.Add(new ImportFlag(r.Line, "Transfer-Out without its matching Transfer-In."));
                    continue;
                }
                rows.Add(Row(r, TransactionType.Transfer, r.Account, r.Category, null, false, note, shortened));
            }
            else if (type is "exp." or "expense" or "income")
            {
                var kind = type == "income" ? TransactionType.Income : TransactionType.Expense;
                rows.Add(Row(r, kind, r.Account, null, CleanCategory(r.Category), false, note, shortened));
            }
            else if (type.EndsWith("balance"))
            {
                var kind = type.StartsWith("income") ? TransactionType.Income : TransactionType.Expense;
                rows.Add(Row(r, kind, r.Account, null, null, true, note, shortened));
            }
            else flags.Add(new ImportFlag(r.Line, $"Unknown type \"{r.Type}\"."));
        }
        flags.AddRange(unpaired.Values.SelectMany(q => q).Select(i => new ImportFlag(i.Line, "Transfer-In without its matching Transfer-Out.")));
        return new ParsedFile(rows.OrderBy(r => r.Line).ToList(), flags.OrderBy(f => f.Line).ToList());

        ImportRow Row(RawRow r, TransactionType type, string account, string? to, string? category, bool adjustment, string? note, bool shortened)
        {
            // Identical rows in one file get #2, #3… so each keeps its own stable key.
            var hash = Hash(r);
            var n = keys[hash] = keys.GetValueOrDefault(hash) + 1;
            var key = n == 1 ? hash : Hash(r, n);
            return new ImportRow(key, r.Line, type, DateOnly.FromDateTime(r.When), TimeOnly.FromDateTime(r.When), r.Amount,
                account, to, category, adjustment, note, shortened);
        }
    }

    /// <summary>§8.3: the raw row (subcategory included) so the key survives option changes.</summary>
    private static string Hash(RawRow r, int occurrence = 1)
    {
        var text = string.Join('|', r.When.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
            r.Amount.ToString("0.00", CultureInfo.InvariantCulture), r.Type, r.Account, r.Category, r.Subcategory, r.Note);
        if (occurrence > 1) text += $"#{occurrence}";
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }

    private static (string? Note, bool Shortened) Note(RawRow r, ParseOptions options)
    {
        var parts = new List<string>();
        if (r.Note.Length > 0) parts.Add(r.Note);
        if (options.AppendSubcategory && r.Subcategory.Length > 0) parts.Add($"[{r.Subcategory}]");
        if (options.AppendDescription && r.Description.Length > 0) parts.Add(r.Description);
        var note = Names.Clean(string.Join(' ', parts));
        if (note.Length == 0) return (null, false);
        return note.Length > MaxNote ? (note[..MaxNote], true) : (note, false);
    }

    /// <summary>"🍜 Food" → "Food": Money Manager names often lead with an emoji.</summary>
    private static string CleanCategory(string name)
    {
        var clean = Names.Clean(LeadingSymbols().Replace(name, ""));
        return clean.Length > 0 ? clean : Names.Clean(name);
    }

    private static DateTime Minute(DateTime t) => new(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0);

    [GeneratedRegex(@"^[^\p{L}\p{N}]+")]
    private static partial Regex LeadingSymbols();
}
