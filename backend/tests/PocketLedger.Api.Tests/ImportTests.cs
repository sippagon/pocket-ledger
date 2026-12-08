using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using ClosedXML.Excel;
using PocketLedger.Core;
using PocketLedger.Core.Import;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

/// <summary>§8.5 scenarios I1–I8, on workbooks shaped exactly like a real Money Manager export (header row
/// verified against one) but with made-up data. Each test uses its own account names, so tests don't interact.</summary>
public sealed class ImportTests(TestApp app) : IClassFixture<TestApp>
{
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    [Fact]
    public async Task Parses_types_pairs_transfers_and_cleans_names()
    {
        var preview = await Preview(Book(
            Row(At(10, 1, 9), "P Bank", "Modified Bal.", "Income Balance", 1000m),
            Row(At(10, 2, 12), "P Bank", "🍜 P Food", "Exp.", 120.5m, "Lunch"),
            Row(At(10, 3, 9), "P Bank", "💰 P Salary", "Income", 5000m),
            Row(At(10, 4, 14, 30), "P Bank", "P Wallet", "Transfer-Out", 400m),
            Row(At(10, 4, 14, 30), "P Wallet", "P Bank", "Transfer-In", 400m),
            Row(At(10, 5, 8), "P Wallet", "P Bank", "Transfer-In", 9m))); // no matching Transfer-Out

        Assert.Equal(4, preview.RowCount);
        Assert.Equal(["P Bank", "P Wallet"], preview.Accounts.Select(a => a.Name));
        Assert.Equal([("P Food", CategoryKind.Expense), ("P Salary", CategoryKind.Income)], preview.Categories.Select(c => (c.Name, c.Kind!.Value)));
        Assert.Contains("Transfer-In without", Assert.Single(preview.Flagged).Reason);

        var plan = await Commit(preview);
        Assert.Equal(4, plan.New);
        var rows = await Transactions("P Bank");
        Assert.Contains(rows, t => t.Type == TransactionType.Transfer && t.Amount == 400m && t.Time == new TimeOnly(14, 30, 7));
        var categories = await _client.GetFromJsonAsync<List<CategoryDto>>("/api/categories", app.Json);
        var adjustment = categories!.Single(c => c.Kind == CategoryKind.Income && c.IsSystem && c.Name == "Balance Adjustment");
        Assert.Contains(rows, t => t.CategoryId == adjustment.Id && t.Amount == 1000m);
        Assert.Equal(5479.5m, await Balance("P Bank")); // 1,000 correction + 5,000 salary − 120.50 lunch − 400 to the wallet
    }

    [Fact]
    public async Task I1_importing_the_same_file_twice_adds_nothing_the_second_time()
    {
        var file = Book(Row(At(11, 1), "I1 Bank", "I1 Food", "Exp.", 50m), Row(At(11, 2), "I1 Bank", "I1 Food", "Exp.", 60m));
        Assert.Equal(2, (await Commit(await Preview(file))).New);

        var second = await Commit(await Preview(file), dryRun: true);
        Assert.Equal((0, 2), (second.New, second.AlreadyImported));
    }

    [Fact]
    public async Task I2_a_longer_file_adds_only_the_new_months()
    {
        Line[] firstHalf = [Row(At(1, 10), "I2 Bank", "I2 Food", "Exp.", 10m), Row(At(6, 10), "I2 Bank", "I2 Food", "Exp.", 20m)];
        await Commit(await Preview(Book(firstHalf)));

        var plan = await Commit(await Preview(Book([.. firstHalf, Row(At(9, 10), "I2 Bank", "I2 Food", "Exp.", 30m)])));
        Assert.Equal((1, 2), (plan.New, plan.AlreadyImported));
    }

    [Fact]
    public async Task I3_a_manual_entry_matching_a_file_row_is_a_possible_duplicate_skipped_by_default()
    {
        var bank = await Account("I3 Bank");
        await app.AddTransactionAsync(bank, await app.CreateCategoryAsync(), 120m, new DateOnly(2026, 12, 5));
        var file = Book(Row(new DateTime(2026, 12, 5, 12, 0, 0), "I3 Bank", "I3 Food", "Exp.", 120m));

        var preview = await Preview(file);
        var plan = await Commit(preview, dryRun: true);
        var duplicate = Assert.Single(plan.PossibleDuplicates);
        Assert.False(duplicate.Import);
        Assert.Equal(0, plan.New);

        var importAnyway = await Commit(preview, decisions: new() { [duplicate.Key] = "Import" }, dryRun: true);
        Assert.Equal(1, importAnyway.New);
    }

    [Fact]
    public async Task I4_an_amount_changed_in_money_manager_is_flagged_and_the_existing_row_kept()
    {
        await Commit(await Preview(Book(Row(At(3, 3), "I4 Bank", "I4 Food", "Exp.", 100m))));

        var plan = await Commit(await Preview(Book(Row(At(3, 3), "I4 Bank", "I4 Food", "Exp.", 150m))));
        var row = Assert.Single(plan.Changed);
        Assert.Equal((150m, 100m, "Keep"), (row.NewAmount, row.ExistingAmount, row.Decision));
        Assert.Equal(0, plan.New);
        Assert.Equal([100m], (await Transactions("I4 Bank")).Select(t => t.Amount));
    }

    [Fact]
    public async Task I5_replace_date_range_trashes_rows_in_range_only()
    {
        await Commit(await Preview(Book(
            Row(At(1, 10), "I5 Bank", "I5 Food", "Exp.", 10m), Row(At(2, 10), "I5 Bank", "I5 Food", "Exp.", 20m),
            Row(At(4, 1), "I5 Bank", "I5 Food", "Exp.", 99m))));

        var plan = await Commit(await Preview(Book(Row(At(1, 5), "I5 Bank", "I5 Food", "Exp.", 11m), Row(At(2, 20), "I5 Bank", "I5 Food", "Exp.", 22m))),
            ImportMode.ReplaceRange);

        Assert.Equal((2, 2), (plan.New, plan.ToReplace));
        Assert.Equal([11m, 22m, 99m], (await Transactions("I5 Bank")).Select(t => t.Amount).Order());
    }

    [Fact]
    public async Task I6_undo_removes_added_rows_restores_replaced_ones_and_drops_unused_new_accounts()
    {
        await Commit(await Preview(Book(Row(At(5, 10), "I6 Bank", "I6 Food", "Exp.", 10m))));
        var before = await Balance("I6 Bank");

        var plan = await Commit(await Preview(Book(
            Row(At(5, 11), "I6 Bank", "I6 Food", "Exp.", 70m),
            Row(At(5, 12), "I6 Bank", "I6 Wallet", "Transfer-Out", 5m), Row(At(5, 12), "I6 Wallet", "I6 Bank", "Transfer-In", 5m))),
            ImportMode.ReplaceRange);
        Assert.Equal(1, plan.CreatedAccounts); // I6 Wallet

        (await _client.PostAsync($"/api/import/batches/{plan.BatchId}/undo", null)).EnsureSuccessStatusCode();

        Assert.Equal([10m], (await Transactions("I6 Bank")).Select(t => t.Amount));
        Assert.Equal(before, await Balance("I6 Bank"));
        var accounts = await _client.GetFromJsonAsync<List<AccountDto>>("/api/accounts?includeArchived=true", app.Json);
        Assert.DoesNotContain(accounts!, a => a.Name == "I6 Wallet");
        var batch = (await _client.GetFromJsonAsync<List<ImportBatchDto>>("/api/import/batches", app.Json))!.Single(b => b.Id == plan.BatchId);
        Assert.False(batch.CanUndo);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync($"/api/import/batches/{plan.BatchId}/undo", null)).StatusCode);
    }

    [Fact]
    public async Task Undo_keeps_created_accounts_and_categories_a_template_or_rule_still_uses()
    {
        var plan = await Commit(await Preview(Book(Row(At(6, 10), "U Bank", "U Food", "Exp.", 10m))));
        var accounts = await Accounts();
        var bank = accounts.Single(a => a.Name == "U Bank").Id;
        var food = (await _client.GetFromJsonAsync<List<CategoryDto>>("/api/categories?includeArchived=true", app.Json))!.Single(c => c.Name == "U Food").Id;
        (await _client.PostAsJsonAsync("/api/templates", new SaveTemplateRequest("Lunch", TransactionType.Expense, 80m, bank, CategoryId: food), app.Json))
            .EnsureSuccessStatusCode();

        (await _client.PostAsync($"/api/import/batches/{plan.BatchId}/undo", null)).EnsureSuccessStatusCode();

        Assert.Empty(await Transactions("U Bank"));
        Assert.Contains(await Accounts(), a => a.Id == bank); // the template still points at them
    }

    [Fact]
    public async Task I7_a_non_thb_row_is_flagged_and_skipped()
    {
        var preview = await Preview(Book(Row(At(7, 1), "I7 Bank", "I7 Food", "Exp.", 10m), Row(At(7, 2), "I7 Bank", "I7 Food", "Exp.", 3m, currency: "USD")));

        Assert.Contains("USD", Assert.Single(preview.Flagged).Reason);
        Assert.Equal(1, (await Commit(preview)).New);
    }

    [Fact]
    public async Task I8_a_failure_during_the_commit_saves_nothing()
    {
        await Commit(await Preview(Book(Row(At(8, 1), "I8 Bank", "I8 Food", "Exp.", 10m))));
        var preview = await Preview(Book(
            Row(At(8, 2), "I8 Bank", "I8 Food", "Exp.", 20m), Row(At(8, 3), "I8 New wallet", "I8 New category", "Exp.", 30m)));

        // Replace range trashes the first row before the inserts; then the transaction inserts fail.
        app.FailTransactionInserts = true;
        try
        {
            var response = await _client.PostAsJsonAsync("/api/import/money-manager/commit", Request(preview, ImportMode.ReplaceRange), app.Json);
            Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        }
        finally
        {
            app.FailTransactionInserts = false;
        }

        Assert.Equal([10m], (await Transactions("I8 Bank")).Select(t => t.Amount)); // the trashed row is back
        Assert.Empty(await Transactions("I8 New wallet"));
        var categories = await _client.GetFromJsonAsync<List<CategoryDto>>("/api/categories", app.Json);
        Assert.DoesNotContain(categories!, c => c.Name == "I8 New category");
        Assert.DoesNotContain((await _client.GetFromJsonAsync<List<ImportBatchDto>>("/api/import/batches", app.Json))!, b => b.ReplacedCount > 0);
    }

    [Fact]
    public async Task Creating_a_name_that_already_exists_is_refused_at_review()
    {
        await Account("Dup Bank");
        var preview = await Preview(Book(Row(At(8, 9), "Dup Bank", "Dup Food", "Exp.", 10m)));
        var response = await _client.PostAsJsonAsync("/api/import/money-manager/plan", new ImportRequest(preview.PreviewId, ImportMode.Merge,
            [new AccountDecision("Dup Bank", MappingAction.Create, Type: AccountType.Bank)],
            [new CategoryDecision("Dup Food", CategoryKind.Expense, MappingAction.Create)]), app.Json);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Every_name_needs_a_decision_and_a_bad_file_is_refused()
    {
        var preview = await Preview(Book(Row(At(9, 1), "D Bank", "D Food", "Exp.", 10m)));
        var undecided = await _client.PostAsJsonAsync("/api/import/money-manager/plan",
            new ImportRequest(preview.PreviewId, ImportMode.Merge, [], []), app.Json);
        Assert.Equal(HttpStatusCode.BadRequest, undecided.StatusCode);

        var notExcel = await Upload([1, 2, 3], "mm.xlsx");
        Assert.Equal(HttpStatusCode.BadRequest, notExcel.StatusCode);
    }

    // --- helpers -------------------------------------------------------------------------------------------------

    private sealed record Line(DateTime When, string Account, string Category, string Type, decimal Amount, string? Note, string Currency);

    private static Line Row(DateTime when, string account, string category, string type, decimal amount, string? note = null, string currency = "THB") =>
        new(when, account, category, type, amount, note, currency);

    private static DateTime At(int month, int day, int hour = 12, int minute = 0) => new(2026, month, day, hour, minute, 7);

    /// <summary>The header row of a real Money Manager "Export to Excel" file, including its second "Accounts" column.</summary>
    private static byte[] Book(params Line[] lines)
    {
        using var book = new XLWorkbook();
        var sheet = book.AddWorksheet("Sheet1");
        string[] headers = ["Period", "Accounts", "Category", "Subcategory", "Note", "THB", "Income/Expense", "Tag", "Description", "Amount", "Currency", "Accounts"];
        for (var i = 0; i < headers.Length; i++) sheet.Cell(1, i + 1).Value = headers[i];
        for (var r = 0; r < lines.Length; r++)
        {
            var l = lines[r];
            var row = sheet.Row(r + 2);
            row.Cell(1).Value = l.When;
            row.Cell(2).Value = l.Account;
            row.Cell(3).Value = l.Category;
            row.Cell(5).Value = l.Note;
            row.Cell(6).Value = l.Amount;
            row.Cell(7).Value = l.Type;
            row.Cell(10).Value = l.Amount;
            row.Cell(11).Value = l.Currency;
            row.Cell(12).Value = l.Amount;
        }
        using var stream = new MemoryStream();
        book.SaveAs(stream);
        return stream.ToArray();
    }

    private async Task<HttpResponseMessage> Upload(byte[] bytes, string name)
    {
        await _client.GetAsync("/api/me"); // seeds settings and Balance Adjustment
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        return await _client.PostAsync("/api/import/money-manager/preview", new MultipartFormDataContent { { file, "file", name } });
    }

    private async Task<ImportPreviewDto> Preview(byte[] bytes)
    {
        var response = await Upload(bytes, "money-manager.xlsx");
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<ImportPreviewDto>(app.Json))!;
    }

    /// <summary>Uses every match the preview found and creates the rest (accounts as Bank).</summary>
    private static ImportRequest Request(ImportPreviewDto preview, ImportMode mode = ImportMode.Merge, Dictionary<string, string>? decisions = null) =>
        new(preview.PreviewId, mode,
            preview.Accounts.Select(a => a.MatchId is { } id
                ? new AccountDecision(a.Name, MappingAction.Existing, id)
                : new AccountDecision(a.Name, MappingAction.Create, Type: AccountType.Bank)).ToList(),
            preview.Categories.Select(c => c.MatchId is { } id
                ? new CategoryDecision(c.Name, c.Kind!.Value, MappingAction.Existing, id)
                : new CategoryDecision(c.Name, c.Kind!.Value, MappingAction.Create)).ToList(),
            decisions);

    /// <summary>Commits, or with dryRun asks for the review plan (nothing written).</summary>
    private async Task<ImportPlanDto> Commit(ImportPreviewDto preview, ImportMode mode = ImportMode.Merge,
        Dictionary<string, string>? decisions = null, bool dryRun = false)
    {
        var response = await _client.PostAsJsonAsync($"/api/import/money-manager/{(dryRun ? "plan" : "commit")}", Request(preview, mode, decisions), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<ImportPlanDto>(app.Json))!;
    }

    private async Task<Guid> Account(string name)
    {
        var response = await _client.PostAsJsonAsync("/api/accounts", new SaveAccountRequest(name, AccountType.Bank, 0m), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AccountDto>(app.Json))!.Id;
    }

    private async Task<List<AccountDto>> Accounts() =>
        (await _client.GetFromJsonAsync<List<AccountDto>>("/api/accounts?includeArchived=true&asOf=2027-12-31", app.Json))!;

    private async Task<decimal> Balance(string account) => (await Accounts()).Single(a => a.Name == account).Balance;

    private async Task<List<TransactionDto>> Transactions(string account)
    {
        var id = (await Accounts()).SingleOrDefault(a => a.Name == account)?.Id;
        return id is null ? [] : (await _client.GetFromJsonAsync<List<TransactionDto>>($"/api/transactions?accountId={id}", app.Json))!;
    }
}
