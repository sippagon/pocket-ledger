using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Api.Controllers;
using PocketLedger.Core;
using PocketLedger.Domain;
using static PocketLedger.Domain.TransactionType;

namespace PocketLedger.Api.Tests;

/// <summary>§3.2 v1.1: templates, recurring transactions, budgets and reconcile.</summary>
public sealed class PlanningTests(TestApp app) : IClassFixture<TestApp>
{
    private static readonly DateOnly Today = TestApp.Today;
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    // ---- Templates

    [Fact]
    public async Task Templates_are_checked_like_transactions()
    {
        var (bank, food) = (await Account(), await app.CreateCategoryAsync());
        var created = await Created<TemplateDto>("/api/templates", new SaveTemplateRequest("  Coffee ", Expense, 65m, bank, CategoryId: food, Note: "Latte"));
        Assert.Equal(("Coffee", 65m, "Latte"), (created.Name, created.Amount, created.Note));
        Assert.Contains(await _client.GetFromJsonAsync<List<TemplateDto>>("/api/templates", app.Json) ?? [], t => t.Id == created.Id);

        // Same rules as a transaction: an expense needs an expense category, a transfer two different accounts.
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/templates", new SaveTemplateRequest("X", Expense, 65m, bank))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/templates", new SaveTemplateRequest("X", Transfer, 65m, bank, ToAccountId: bank))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/templates", new SaveTemplateRequest(" ", Expense, 65m, bank, CategoryId: food))).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/templates/{created.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"/api/templates/{created.Id}")).StatusCode);
    }

    [Fact]
    public async Task Master_data_used_by_a_template_or_rule_cannot_be_deleted_and_merge_moves_them()
    {
        var (bank, source, target) = (await Account(), await app.CreateCategoryAsync(), await app.CreateCategoryAsync());
        var template = await Created<TemplateDto>("/api/templates", new SaveTemplateRequest("Lunch", Expense, 80m, bank, CategoryId: source));
        var rule = await Created<RecurringDto>("/api/recurring", Rule(Expense, bank, source, Today.AddMonths(1)));

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"/api/accounts/{bank}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"/api/categories/{source}")).StatusCode);

        (await _client.PostAsJsonAsync($"/api/categories/{source}/merge", new MergeRequest(target), app.Json)).EnsureSuccessStatusCode();
        await using var db = app.OpenDb();
        Assert.Equal(target, (await db.Templates.SingleAsync(t => t.Id == template.Id)).CategoryId);
        Assert.Equal(target, (await db.RecurringRules.SingleAsync(r => r.Id == rule.Id)).CategoryId);
    }

    // ---- Recurring

    [Fact]
    public async Task A_rule_creates_its_due_occurrences_once()
    {
        var (bank, food) = (await Account(), await app.CreateCategoryAsync());
        var rule = await Created<RecurringDto>("/api/recurring", Rule(Expense, bank, food, Today.AddDays(-9), RepeatFrequency.Daily, interval: 3));

        // Days −9, −6, −3 and 0 are due; the next one is in 3 days.
        Assert.Equal(Today.AddDays(3), rule.NextDate);
        Assert.Equal([Today.AddDays(-9), Today.AddDays(-6), Today.AddDays(-3), Today], await Dates(bank));

        // Loading the app again (and two loads at once) creates nothing new.
        await Task.WhenAll(_client.GetAsync("/api/me"), _client.GetAsync("/api/me"));
        Assert.Equal(4, (await Dates(bank)).Count);

        // A created transaction is an ordinary one: deleting it doesn't bring it back.
        await using (var db = app.OpenDb())
        {
            (await db.Transactions.FirstAsync(t => t.AccountId == bank)).Trash(DateTime.UtcNow);
            await db.SaveChangesAsync();
        }
        await _client.GetAsync("/api/me");
        Assert.Equal(3, (await Dates(bank)).Count);
    }

    [Fact]
    public async Task Due_occurrences_are_created_when_the_app_loads()
    {
        var (bank, food) = (await Account(), await app.CreateCategoryAsync());
        var rule = await Created<RecurringDto>("/api/recurring", Rule(Expense, bank, food, Today.AddDays(1)));
        Assert.Empty(await Dates(bank));

        // As if a day passed: the rule's next date is now today.
        await using (var db = app.OpenDb())
            await db.RecurringRules.Where(r => r.Id == rule.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.NextDate, Today));
        await _client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);
        Assert.Equal([Today], await Dates(bank));
    }

    [Fact]
    public async Task A_transfer_rule_creates_its_fee_and_respects_the_end_date()
    {
        await _client.GetAsync("/api/me"); // default categories (Fees & Charges)
        var (bank, wallet) = (await Account(), await Account());
        var rule = await Created<RecurringDto>("/api/recurring", Rule(Transfer, bank, null, Today.AddMonths(-3), to: wallet, fee: 5m,
            end: Today.AddMonths(-2)));

        Assert.Null(rule.NextDate); // ended
        await using var db = app.OpenDb();
        var rows = await db.Transactions.Where(t => t.AccountId == bank).ToListAsync();
        Assert.Equal(2, rows.Count(t => t.Type == Transfer)); // −3 and −2 months
        Assert.Equal(2, rows.Count(t => t.Type == Expense && t.Amount == 5m && t.LinkedTxnId != null));
    }

    [Fact]
    public async Task A_rule_pauses_while_its_account_is_archived_and_edits_continue_after_the_last_date()
    {
        var (bank, food) = (await Account(), await app.CreateCategoryAsync());
        var rule = await Created<RecurringDto>("/api/recurring", Rule(Expense, bank, food, Today.AddDays(-2), RepeatFrequency.Daily));
        Assert.Equal(3, (await Dates(bank)).Count);

        (await _client.PostAsync($"/api/accounts/{bank}/archive?force=true", null)).EnsureSuccessStatusCode();
        await using (var db = app.OpenDb())
            await db.RecurringRules.Where(r => r.Id == rule.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.NextDate, Today.AddDays(-1)));
        await _client.GetAsync("/api/me");
        Assert.Equal(3, (await Dates(bank)).Count); // B4: nothing new on an archived account

        // Editing (start moved back) never re-creates dates already done; the amount applies from the next one.
        var edited = await (await _client.PutAsJsonAsync($"/api/recurring/{rule.Id}",
            Rule(Expense, bank, food, Today.AddDays(-5), RepeatFrequency.Daily, amount: 99m), app.Json)).Content.ReadFromJsonAsync<RecurringDto>(app.Json);
        Assert.Equal(Today.AddDays(1), edited!.NextDate);
        Assert.Equal(3, (await Dates(bank)).Count);
    }

    [Fact]
    public async Task Rules_are_validated()
    {
        var (bank, food) = (await Account(), await app.CreateCategoryAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/recurring", Rule(Expense, bank, food, Today, interval: 0))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/recurring", Rule(Expense, bank, food, Today, end: Today.AddDays(-1)))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/recurring", Rule(Income, bank, food, Today))).StatusCode); // expense category
        // A mistyped year must not backfill years of transactions.
        Assert.Equal(HttpStatusCode.BadRequest, (await Post("/api/recurring", Rule(Expense, bank, food, Today.AddYears(-10), RepeatFrequency.Daily))).StatusCode);
    }

    // ---- Budgets

    [Fact]
    public async Task Budgets_replace_the_whole_set()
    {
        var (food, travel, salary) = (await app.CreateCategoryAsync(), await app.CreateCategoryAsync(), await app.CreateCategoryAsync(CategoryKind.Income));
        var saved = await Put([new(null, 20000m), new(food, 8000m), new(travel, 3000m)]);
        Assert.Equal(3, saved.Count);
        saved = await Put([new(null, 25000m), new(food, 9000.5m)]);
        Assert.Equal([(null, 25000m), (food, 9000.5m)], saved.OrderBy(b => b.CategoryId.HasValue).Select(b => (b.CategoryId, b.Amount)));

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/budgets", new BudgetDto[] { new(salary, 1m) }, app.Json)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/budgets", new BudgetDto[] { new(food, 0m) }, app.Json)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.PutAsJsonAsync("/api/budgets", new BudgetDto[] { new(food, 1m), new(food, 2m) }, app.Json)).StatusCode);

        // Deleting a category takes its budget with it.
        (await _client.DeleteAsync($"/api/categories/{food}")).EnsureSuccessStatusCode();
        Assert.Equal([(Guid?)null], (await _client.GetFromJsonAsync<List<BudgetDto>>("/api/budgets", app.Json))!.Select(b => b.CategoryId));
    }

    // ---- Reconcile

    [Fact]
    public async Task Reconcile_posts_the_difference_as_a_balance_adjustment()
    {
        await _client.GetAsync("/api/me"); // default categories (Balance Adjustment)
        var bank = await Account(1000m);

        var up = await Reconcile(bank, 1250.50m);
        Assert.Equal((Income, 250.50m, "Reconcile"), (up.Transaction.Type, up.Transaction.Amount, up.Transaction.Note));
        var down = await Reconcile(bank, 900m);
        Assert.Equal((Expense, 350.50m), (down.Transaction.Type, down.Transaction.Amount));

        var accounts = await _client.GetFromJsonAsync<List<AccountDto>>("/api/accounts?includeArchived=true", app.Json);
        Assert.Equal(900m, accounts!.Single(a => a.Id == bank).Balance);
        foreach (var balance in new[] { 900m, 1.005m, 1e15m }) // already matches · 3 decimals · beyond the column
            Assert.Equal(HttpStatusCode.BadRequest,
                (await _client.PostAsJsonAsync($"/api/accounts/{bank}/reconcile", new ReconcileRequest(balance), app.Json)).StatusCode);
    }

    // ---- helpers

    private static SaveRecurringRequest Rule(TransactionType type, Guid account, Guid? category, DateOnly start,
        RepeatFrequency frequency = RepeatFrequency.Monthly, int interval = 1, Guid? to = null, decimal? fee = null,
        DateOnly? end = null, decimal amount = 100m) =>
        new(type, amount, account, frequency, start, new TimeOnly(9, 0), to, category, Fee: fee, Interval: interval, EndDate: end);

    private async Task<SaveTransactionResult> Reconcile(Guid account, decimal balance)
    {
        var response = await _client.PostAsJsonAsync($"/api/accounts/{account}/reconcile", new ReconcileRequest(balance), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<SaveTransactionResult>(app.Json))!;
    }

    private async Task<List<BudgetDto>> Put(BudgetDto[] budgets)
    {
        var response = await _client.PutAsJsonAsync("/api/budgets", budgets, app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<List<BudgetDto>>(app.Json))!;
    }

    private async Task<List<DateOnly>> Dates(Guid account)
    {
        await using var db = app.OpenDb();
        return await db.Transactions.Where(t => t.AccountId == account).OrderBy(t => t.TxnDate).Select(t => t.TxnDate).ToListAsync();
    }

    private Task<HttpResponseMessage> Post<T>(string url, T body) => _client.PostAsJsonAsync(url, body, app.Json);

    private async Task<T> Created<T>(string url, object body)
    {
        var response = await _client.PostAsync(url, JsonContent.Create(body, body.GetType(), options: app.Json));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(app.Json))!;
    }

    private async Task<Guid> Account(decimal opening = 0m)
    {
        var response = await _client.PostAsJsonAsync("/api/accounts",
            new SaveAccountRequest($"Bank {Guid.NewGuid():N}", AccountType.Bank, opening, null), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AccountDto>(app.Json))!.Id;
    }
}
