using System.Net;
using System.Net.Http.Json;
using System.Text;
using ClosedXML.Excel;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

public sealed class ExportTests(TestApp app) : IClassFixture<TestApp>
{
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    [Fact]
    public async Task Csv_has_a_bom_the_spec_columns_and_quoted_fields_and_skips_trash()
    {
        var (bank, wallet, food) = await Setup();
        await Post(new SaveTransactionRequest(TransactionType.Expense, new(2026, 3, 2), new(8, 5), 120.5m, bank,
            CategoryId: food, Note: "Lunch, with \"team\"", Id: Guid.NewGuid()));
        await Post(new SaveTransactionRequest(TransactionType.Transfer, new(2026, 3, 3), new(9, 0), 500m, bank,
            ToAccountId: wallet, Note: "=HYPERLINK(\"x\")", Id: Guid.NewGuid()));
        await app.AddTransactionAsync(bank, food, 77m, new(2026, 3, 4), deleted: true);
        await Post(new SaveTransactionRequest(TransactionType.Expense, new(2026, 4, 1), new(12, 0), 9m, bank, CategoryId: food, Id: Guid.NewGuid()));

        var response = await _client.GetAsync("/api/export?from=2026-03-01&to=2026-03-31&format=csv");
        var bytes = await response.Content.ReadAsByteArrayAsync();
        var lines = Encoding.UTF8.GetString(bytes[3..]).TrimEnd().Split(Environment.NewLine);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("pocket-ledger_2026-03-01_2026-03-31.csv", response.Content.Headers.ContentDisposition?.FileNameStar);
        Assert.Equal(Encoding.UTF8.GetPreamble(), bytes[..3]);
        Assert.Equal("Date,Time,Type,Account,ToAccount,Category,Amount,Currency,Note,Id", lines[0]);
        Assert.Equal(3, lines.Length); // trashed and out-of-range rows are left out
        Assert.StartsWith("2026-03-02,08:05,Expense,Export bank,,Food test,120.50,THB,\"Lunch, with \"\"team\"\"\",", lines[1]);
        Assert.StartsWith("2026-03-03,09:00,Transfer,Export bank,Export wallet,,500.00,THB,\"'=HYPERLINK(\"\"x\"\")\",", lines[2]);
    }

    [Fact]
    public async Task Xlsx_has_transactions_accounts_and_categories_sheets_with_numeric_amounts()
    {
        var (bank, _, food) = await Setup();
        await Post(new SaveTransactionRequest(TransactionType.Expense, new(2026, 5, 2), new(8, 5), 99.9m, bank, CategoryId: food, Id: Guid.NewGuid()));

        var response = await _client.GetAsync("/api/export?from=2026-05-01&to=2026-05-31&format=xlsx");
        using var book = new XLWorkbook(await response.Content.ReadAsStreamAsync());

        Assert.Equal(["Transactions", "Accounts", "Categories"], book.Worksheets.Select(w => w.Name));
        var sheet = book.Worksheet("Transactions");
        Assert.Equal("Amount", sheet.Cell(1, 7).GetString());
        Assert.Equal(99.9, sheet.Cell(2, 7).GetDouble());
        Assert.Contains(book.Worksheet("Accounts").Column(1).CellsUsed(), c => c.GetString() == "Export bank");
    }

    [Fact]
    public async Task A_range_that_ends_before_it_starts_is_refused()
    {
        var response = await _client.GetAsync("/api/export?from=2026-05-02&to=2026-05-01&format=csv");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private async Task<(Guid Bank, Guid Wallet, Guid Food)> Setup()
    {
        async Task<Guid> Account(string name, AccountType type)
        {
            var existing = (await _client.GetFromJsonAsync<List<AccountDto>>("/api/accounts", app.Json))!.FirstOrDefault(a => a.Name == name);
            if (existing is not null) return existing.Id;
            var created = await _client.PostAsJsonAsync("/api/accounts", new SaveAccountRequest(name, type, 0m), app.Json);
            return (await created.Content.ReadFromJsonAsync<AccountDto>(app.Json))!.Id;
        }
        var categories = await _client.GetFromJsonAsync<List<CategoryDto>>("/api/categories", app.Json);
        var food = categories!.FirstOrDefault(c => c.Name == "Food test")?.Id;
        if (food is null)
        {
            var created = await _client.PostAsJsonAsync("/api/categories",
                new SaveCategoryRequest("Food test", CategoryKind.Expense, "coffee", "#ea580c"), app.Json);
            food = (await created.Content.ReadFromJsonAsync<IdResponse>(app.Json))!.Id;
        }
        return (await Account("Export bank", AccountType.Bank), await Account("Export wallet", AccountType.EWallet), food.Value);
    }

    private async Task Post(SaveTransactionRequest request) =>
        (await _client.PostAsJsonAsync("/api/transactions", request, app.Json)).EnsureSuccessStatusCode();

    private sealed record IdResponse(Guid Id);
}
