using System.Globalization;
using System.Text;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

public enum ExportFormat { Csv, Xlsx }

public sealed record ExportFile(byte[] Content, string ContentType, string FileName);

/// <summary>§8.6 export: transactions in a date range as CSV (UTF-8 with BOM) or XLSX (plus Accounts and Categories sheets).</summary>
public sealed class ExportService(PocketLedgerDbContext db)
{
    private static readonly string[] Columns = ["Date", "Time", "Type", "Account", "ToAccount", "Category", "Amount", "Currency", "Note", "Id"];

    public async Task<ExportFile> ExportAsync(DateOnly from, DateOnly to, ExportFormat format, CancellationToken ct)
    {
        if (to < from) throw RuleException.Invalid("The end date is before the start date.");
        var accounts = await db.Accounts.AsNoTracking().OrderBy(a => a.SortOrder).ThenBy(a => a.Name).ToListAsync(ct);
        var categories = await db.Categories.AsNoTracking().OrderBy(c => c.Kind).ThenBy(c => c.SortOrder).ToListAsync(ct);
        var accountById = accounts.ToDictionary(a => a.Id);
        var categoryById = categories.ToDictionary(c => c.Id);

        // The SoftDelete filter keeps Trash out (§8.6: soft-deleted transactions are never exported).
        var rows = (await db.Transactions.AsNoTracking()
                .Where(t => t.TxnDate >= from && t.TxnDate <= to)
                .OrderBy(t => t.TxnDate).ThenBy(t => t.TxnTime)
                .ToListAsync(ct))
            .Select(t => new string?[]
            {
                t.TxnDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                t.TxnTime.ToString("HH:mm", CultureInfo.InvariantCulture),
                t.Type.ToString(),
                accountById[t.AccountId].Name,
                t.ToAccountId is { } to ? accountById[to].Name : null,
                t.CategoryId is { } c ? categoryById[c].Name : null,
                t.Amount.ToString("0.00", CultureInfo.InvariantCulture),
                accountById[t.AccountId].Currency,
                t.Note,
                t.Id.ToString(),
            })
            .ToList();

        var name = $"pocket-ledger_{from:yyyy-MM-dd}_{to:yyyy-MM-dd}";
        return format == ExportFormat.Csv
            ? new ExportFile(Csv(rows), "text/csv; charset=utf-8", $"{name}.csv")
            : new ExportFile(Xlsx(rows, accounts, categories), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"{name}.xlsx");
    }

    private static byte[] Csv(List<string?[]> rows)
    {
        var csv = new StringBuilder();
        csv.AppendLine(string.Join(',', Columns));
        foreach (var row in rows) csv.AppendLine(string.Join(',', row.Select(Field)));
        // UTF-8 with BOM so Excel shows Thai text correctly (§8.6).
        return [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(csv.ToString())];
    }

    /// <summary>RFC 4180 quoting, and a leading apostrophe on text Excel would run as a formula (CSV injection).</summary>
    private static string Field(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        if (value[0] is '=' or '+' or '-' or '@' or '\t' or '\r' && !decimal.TryParse(value, CultureInfo.InvariantCulture, out _))
            value = "'" + value;
        return value.IndexOfAny([',', '"', '\n', '\r']) >= 0 ? $"\"{value.Replace("\"", "\"\"")}\"" : value;
    }

    private static byte[] Xlsx(List<string?[]> rows, List<Account> accounts, List<Category> categories)
    {
        using var book = new XLWorkbook();
        var amount = Array.IndexOf(Columns, "Amount");
        // Amount as a number so the sheet can sum it; everything else as text.
        Sheet(book, "Transactions", Columns, rows.Select(r => r.Select((v, i) => i == amount ? (object?)decimal.Parse(v!, CultureInfo.InvariantCulture) : v).ToArray()))
            .Column(amount + 1).Style.NumberFormat.Format = "#,##0.00";
        Sheet(book, "Accounts", ["Name", "Type", "Currency", "OpeningBalance", "CreditLimit", "IncludeInNetWorth", "Archived"],
            accounts.Select(a => new object?[] { a.Name, a.Type.ToString(), a.Currency, a.OpeningBalance, a.CreditLimit, a.IncludeInNetWorth, a.IsArchived }));
        Sheet(book, "Categories", ["Name", "Kind", "Icon", "Color", "System", "Archived"],
            categories.Select(c => new object?[] { c.Name, c.Kind.ToString(), c.Icon, c.Color, c.IsSystem, c.IsArchived }));

        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }

    /// <summary>A sheet with a bold, frozen header row and the rows inserted in one call.</summary>
    private static IXLWorksheet Sheet(XLWorkbook book, string name, string[] headers, IEnumerable<object?[]> rows)
    {
        var sheet = book.AddWorksheet(name);
        sheet.Cell(1, 1).InsertData(new[] { headers }, false);
        sheet.Cell(2, 1).InsertData(rows);
        sheet.Row(1).Style.Font.Bold = true;
        sheet.SheetView.FreezeRows(1);
        sheet.Columns().AdjustToContents(1, 200); // size columns from the first rows; the whole sheet is slow on big exports
        return sheet;
    }
}
