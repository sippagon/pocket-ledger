using System.Net;
using System.Net.Http.Json;
using PocketLedger.Api.Controllers;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

public sealed class SummaryTests(TestApp app) : IClassFixture<TestApp>
{
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    [Fact]
    public async Task Settings_accept_monday_or_sunday_and_days_1_to_28()
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(DayOfWeek.Tuesday, 1)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(DayOfWeek.Monday, 0)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Put(DayOfWeek.Monday, 29)).StatusCode);

        var saved = await Put(DayOfWeek.Sunday, 28);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var me = await _client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);
        Assert.Equal((DayOfWeek.Sunday, (byte)28), (me!.Settings.WeekStart, me.Settings.MonthStartDay));
        (await Put(DayOfWeek.Monday, 1)).EnsureSuccessStatusCode(); // back to the defaults for the other tests
    }

    [Fact]
    public async Task Monthly_buckets_follow_the_month_start_day()
    {
        (await Put(DayOfWeek.Monday, 25)).EnsureSuccessStatusCode();
        try
        {
            var account = await app.CreateAccountAsync();
            var income = await app.CreateCategoryAsync(CategoryKind.Income);
            var expense = await app.CreateCategoryAsync();
            // With d = 25, "January 2026" runs 25 Jan – 24 Feb and "December 2026" runs 25 Dec – 24 Jan 2027.
            await app.AddTransactionAsync(account, expense, 999m, new DateOnly(2026, 1, 24)); // December 2025: not in 2026
            await app.AddTransactionAsync(account, expense, 40m, new DateOnly(2026, 1, 25));
            await app.AddTransactionAsync(account, income, 100m, new DateOnly(2026, 12, 24), type: TransactionType.Income);
            await app.AddTransactionAsync(account, expense, 30m, new DateOnly(2026, 12, 25));
            await app.AddTransactionAsync(account, expense, 20m, new DateOnly(2027, 1, 24));
            await app.AddTransactionAsync(account, expense, 77m, new DateOnly(2026, 6, 1), deleted: true); // Trash is excluded

            var months = (await _client.GetFromJsonAsync<List<MonthSummary>>("/api/summary/monthly?year=2026", app.Json))!;

            Assert.Equal(12, months.Count);
            Assert.Equal(new MonthSummary(1, new(2026, 1, 25), new(2026, 2, 24), 0m, 40m, 1), months[0]);
            Assert.Equal(new MonthSummary(11, new(2026, 11, 25), new(2026, 12, 24), 100m, 0m, 1), months[10]);
            Assert.Equal(new MonthSummary(12, new(2026, 12, 25), new(2027, 1, 24), 0m, 50m, 2), months[11]);
            Assert.All(months[1..10], m => Assert.Equal(0, m.Count));
        }
        finally
        {
            (await Put(DayOfWeek.Monday, 1)).EnsureSuccessStatusCode();
        }
    }

    [Fact]
    public async Task Reset_deletes_everything_of_this_user_only_and_restores_the_defaults()
    {
        var other = app.ClientFor(TestApp.OtherAllowedOid);
        await other.GetAsync("/api/me");
        var theirs = await other.PostAsJsonAsync("/api/accounts", new SaveAccountRequest("Not mine", AccountType.Bank, 5m), app.Json);
        theirs.EnsureSuccessStatusCode();

        var account = await app.CreateAccountAsync();
        var category = await app.CreateCategoryAsync();
        await app.AddTransactionAsync(account, category, 10m);
        await app.AddTransactionAsync(account, category, 20m, deleted: true);
        (await Put(DayOfWeek.Sunday, 25)).EnsureSuccessStatusCode();

        var reset = await _client.PostAsync("/api/settings/reset", null);

        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        Assert.Empty((await _client.GetFromJsonAsync<List<AccountDto>>("/api/accounts?includeArchived=true", app.Json))!);
        Assert.Empty((await _client.GetFromJsonAsync<List<TransactionDto>>("/api/transactions", app.Json))!);
        var categories = (await _client.GetFromJsonAsync<List<CategoryDto>>("/api/categories?includeArchived=true", app.Json))!;
        Assert.Equal(CategoryCatalog.Defaults.Count, categories.Count);
        var me = await _client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);
        Assert.Equal((DayOfWeek.Monday, (byte)1), (me!.Settings.WeekStart, me.Settings.MonthStartDay));
        Assert.Contains((await other.GetFromJsonAsync<List<AccountDto>>("/api/accounts", app.Json))!, a => a.Name == "Not mine");
    }

    [Fact]
    public async Task Monthly_refuses_an_out_of_range_year()
    {
        var response = await _client.GetAsync("/api/summary/monthly?year=1");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private Task<HttpResponseMessage> Put(DayOfWeek weekStart, byte monthStartDay) =>
        _client.PutAsJsonAsync("/api/settings", new UpdateSettingsRequest(weekStart, monthStartDay), app.Json);

    [Fact]
    public async Task Category_trend_lists_each_period_oldest_first_for_one_kind()
    {
        var account = await app.CreateAccountAsync();
        var (food, travel) = (await app.CreateCategoryAsync(), await app.CreateCategoryAsync());
        var salary = await app.CreateCategoryAsync(CategoryKind.Income);
        // A year no other test uses; the range crosses the year end.
        await app.AddTransactionAsync(account, food, 100m, new DateOnly(2031, 11, 3));
        await app.AddTransactionAsync(account, food, 50m, new DateOnly(2031, 11, 30));
        await app.AddTransactionAsync(account, travel, 900m, new DateOnly(2032, 1, 10));
        await app.AddTransactionAsync(account, food, 77m, new DateOnly(2032, 1, 11), deleted: true); // Trash: left out
        await app.AddTransactionAsync(account, salary, 5000m, new DateOnly(2031, 12, 1), type: TransactionType.Income);

        var trend = (await _client.GetFromJsonAsync<List<TrendPeriod>>("/api/summary/categories?year=2032&month=1&months=3&kind=Expense", app.Json))!;
        Assert.Equal([(2031, 11), (2031, 12), (2032, 1)], trend.Select(p => (p.Year, p.Month)));
        Assert.Equal(150m, trend[0].Totals[food]);
        Assert.Empty(trend[1].Totals); // the salary is income
        Assert.Equal(900m, trend[2].Totals[travel]);
        Assert.False(trend[2].Totals.ContainsKey(food));

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/summary/categories?year=2032&month=1&months=25&kind=Expense")).StatusCode);
    }
}
