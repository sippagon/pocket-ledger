using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using PocketLedger.Api.Mcp;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

/// <summary>The connector is off unless configured (§6.1).</summary>
public sealed class McpOffTests(TestApp app) : IClassFixture<TestApp>
{
    [Fact]
    public async Task Off_by_default_there_is_no_mcp_route()
    {
        var signedIn = app.ClientFor(TestApp.AllowedOid);
        Assert.Equal(HttpStatusCode.NotFound, (await signedIn.PostAsync("/mcp", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await signedIn.GetAsync("/.well-known/oauth-protected-resource/mcp")).StatusCode);
        Assert.Empty((await app.CreateClient().GetAsync("/api/me")).Headers.WwwAuthenticate
            .Where(h => h.Parameter?.Contains("resource_metadata") == true));
    }

    [Fact]
    public void On_without_resource_url_refuses_to_start()
    {
        using var broken = new TestApp(new Dictionary<string, string?>(TestApp.WithMcp) { ["McpServer:ResourceUrl"] = "" });
        var error = Assert.Throws<InvalidOperationException>(() => broken.CreateClient());
        Assert.Contains("McpServer:ResourceUrl", error.Message);
    }
}

public sealed class McpApp : IAsyncLifetime
{
    public TestApp App { get; } = new(TestApp.WithMcp);
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() => await App.DisposeAsync();
}

/// <summary>Sign-in discovery, the allow-list, and the tools over a real MCP client against LocalDB (§6.1).</summary>
public sealed class McpTests(McpApp fixture) : IClassFixture<McpApp>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly TestApp _app = fixture.App;

    [Fact]
    public async Task Without_a_token_401_names_the_public_metadata_document()
    {
        var response = await _app.CreateClient().PostAsync("/mcp", null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var url = Regex.Match(response.Headers.WwwAuthenticate.ToString(), "resource_metadata=\"([^\"]+)\"").Groups[1].Value;

        var metadata = await _app.CreateClient().GetFromJsonAsync<JsonElement>(new Uri(url).PathAndQuery);
        Assert.Equal("http://localhost/mcp", metadata.GetProperty("resource").GetString());
        Assert.Equal("https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0",
            metadata.GetProperty("authorization_servers")[0].GetString());
        Assert.Equal($"api://{TestApp.ClientId}/access_as_user", metadata.GetProperty("scopes_supported")[0].GetString());
    }

    [Theory]
    [InlineData("99999999-9999-9999-9999-999999999999", "access_as_user")] // not on the allow-list
    [InlineData(TestApp.AllowedOid, "User.Read")]                          // no API scope
    public async Task Other_accounts_and_scopes_get_403(string oid, string scope)
    {
        var response = await _app.ClientFor(oid, scope).PostAsync("/mcp", null);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Tools_list_shows_only_real_arguments()
    {
        await using var client = await Connect();
        var tools = (await client.ListToolsAsync()).ToDictionary(t => t.Name);

        Assert.Equal(["add_transaction", "delete_transaction", "find_transactions", "list_accounts", "list_categories", "month_summary"],
            tools.Keys.Order());
        var args = tools["add_transaction"].JsonSchema.GetProperty("properties").EnumerateObject().Select(p => p.Name).ToList();
        Assert.Equal(["type", "amount", "account", "category", "toAccount", "date", "time", "note", "fee", "allowDuplicate"], args);
        Assert.True(tools["list_accounts"].ProtocolTool.Annotations?.ReadOnlyHint);
        Assert.True(tools["delete_transaction"].ProtocolTool.Annotations?.DestructiveHint);
    }

    [Fact]
    public async Task Add_by_names_saves_and_a_retry_is_a_duplicate()
    {
        await using var client = await Connect();
        var (bank, food) = (await Account(AccountType.Bank, 1000m), await Category(CategoryKind.Expense));
        var args = Args(("type", "expense"), ("amount", 65.5m), ("account", bank.ToLowerInvariant()), ("category", food),
            ("date", "2026-12-01"), ("note", "coffee"));

        var first = await Call<McpAddResult>(client, "add_transaction", args);
        var retry = await Call<McpAddResult>(client, "add_transaction", new(args) { ["time"] = "18:00" }); // time is ignored
        var second = await Call<McpAddResult>(client, "add_transaction", new(args) { ["allowDuplicate"] = true });

        Assert.Equal(("Saved", bank, food, 65.5m, "2026-12-01"),
            (first.Outcome, first.Transaction.Account, first.Transaction.Category, first.Transaction.Amount, first.Transaction.Date));
        Assert.Equal(("Duplicate", first.Transaction.Id), (retry.Outcome, retry.Transaction.Id));
        Assert.Equal("Saved", second.Outcome);
        var found = await Call<List<McpTransaction>>(client, "find_transactions", Args(("account", bank)));
        Assert.Equal(2, found.Count);
    }

    [Fact]
    public async Task Unknown_names_fail_with_the_valid_names()
    {
        await using var client = await Connect();
        var bank = await Account(AccountType.Bank, 0m);

        var result = await client.CallToolAsync("add_transaction",
            Args(("type", "expense"), ("amount", 10m), ("account", "No such bank"), ("category", "x")));

        Assert.True(result.IsError);
        var text = Assert.IsType<TextContentBlock>(Assert.Single(result.Content)).Text;
        Assert.Contains("No active account \"No such bank\"", text);
        Assert.Contains(bank, text);
    }

    [Fact]
    public async Task Rule_warnings_and_errors_reach_claude()
    {
        await using var client = await Connect();
        var (wallet, food) = (await Account(AccountType.EWallet, 50m), await Category(CategoryKind.Expense));

        var overdraft = await Call<McpAddResult>(client, "add_transaction",
            Args(("type", "expense"), ("amount", 80m), ("account", wallet), ("category", food))); // B5
        var invalid = await client.CallToolAsync("add_transaction",
            Args(("type", "expense"), ("amount", 10m), ("account", wallet), ("category", food), ("date", "1/12/2026")));

        Assert.Single(overdraft.Warnings);
        Assert.True(invalid.IsError);
        Assert.Contains("yyyy-MM-dd", ((TextContentBlock)invalid.Content[0]).Text);
    }

    [Fact]
    public async Task Transfer_with_fee_then_delete_moves_both_to_trash()
    {
        await using var client = await Connect();
        await _app.ClientFor(TestApp.AllowedOid).GetAsync("/api/me"); // seeds Fees & Charges
        var (bank, wallet) = (await Account(AccountType.Bank, 1000m), await Account(AccountType.EWallet, 0m));

        var transfer = await Call<McpAddResult>(client, "add_transaction",
            Args(("type", "transfer"), ("amount", 500m), ("account", bank), ("toAccount", wallet), ("fee", 25m)));
        Assert.Equal((wallet, 25m), (transfer.Transaction.ToAccount, transfer.Transaction.Fee));

        var accounts = await Call<List<McpAccount>>(client, "list_accounts", []);
        Assert.Equal(475m, accounts.Single(a => a.Name == bank).Balance);

        await Call<McpTransaction>(client, "delete_transaction", Args(("id", transfer.Transaction.Id)));
        Assert.Empty(await Call<List<McpTransaction>>(client, "find_transactions", Args(("account", bank))));
        var trash = await _app.ClientFor(TestApp.AllowedOid).GetFromJsonAsync<List<JsonElement>>("/api/transactions/trash", _app.Json);
        Assert.Contains(trash!, t => t.GetProperty("id").GetGuid() == transfer.Transaction.Id);
    }

    [Fact]
    public async Task Month_summary_totals_categories_against_budgets()
    {
        await using var client = await Connect();
        var (bank, food, travel, salary) = (await Account(AccountType.Bank, 0m), await Category(CategoryKind.Expense),
            await Category(CategoryKind.Expense), await Category(CategoryKind.Income));
        var travelId = await CategoryIdAsync(travel);
        foreach (var (type, amount, category) in new[] { ("income", 1000m, salary), ("expense", 120m, food), ("expense", 30m, food) })
            await Call<McpAddResult>(client, "add_transaction",
                Args(("type", type), ("amount", amount), ("account", bank), ("category", category), ("date", "2025-03-15")));
        (await _app.ClientFor(TestApp.AllowedOid).PutAsJsonAsync("/api/budgets",
            new object[] { new { categoryId = (Guid?)null, amount = "500" }, new { categoryId = travelId, amount = "200" } }))
            .EnsureSuccessStatusCode();

        var summary = await Call<McpMonthSummary>(client, "month_summary", Args(("month", "2025-03")));

        Assert.Equal((1000m, 150m, 500m), (summary.Income, summary.Expense, summary.TotalBudget));
        Assert.Equal(new McpCategoryTotal(food, 150m, null), summary.ExpenseByCategory[0]);
        Assert.Equal(new McpCategoryTotal(travel, 0m, 200m), summary.ExpenseByCategory[1]);
    }

    private async Task<McpClient> Connect()
    {
        var http = _app.ClientFor(TestApp.AllowedOid);
        var transport = new HttpClientTransport(
            new HttpClientTransportOptions { Endpoint = new Uri(http.BaseAddress!, "/mcp"), TransportMode = HttpTransportMode.StreamableHttp },
            http, ownsHttpClient: true);
        return await McpClient.CreateAsync(transport);
    }

    private static async Task<T> Call<T>(McpClient client, string tool, Dictionary<string, object?> args)
    {
        var result = await client.CallToolAsync(tool, args);
        var text = ((TextContentBlock)result.Content[0]).Text;
        Assert.True(result.IsError is not true, text);
        return JsonSerializer.Deserialize<T>(text, Json)!;
    }

    private static Dictionary<string, object?> Args(params (string Name, object? Value)[] args) =>
        args.ToDictionary(a => a.Name, a => a.Value);

    private async Task<string> Account(AccountType type, decimal opening)
    {
        await using var db = _app.OpenDb();
        var account = new Account { Type = type, OpeningBalance = opening };
        account.Rename($"Acct {Guid.NewGuid():N}"[..13]);
        db.Accounts.Add(account);
        await db.SaveChangesAsync();
        return account.Name;
    }

    private async Task<string> Category(CategoryKind kind)
    {
        await using var db = _app.OpenDb();
        var category = new Category { Kind = kind, Icon = "coffee", Color = "#ea580c" };
        category.Rename($"Cat {Guid.NewGuid():N}"[..12]);
        db.Categories.Add(category);
        await db.SaveChangesAsync();
        return category.Name;
    }

    private async Task<Guid> CategoryIdAsync(string name)
    {
        await using var db = _app.OpenDb();
        return await db.Categories.Where(c => c.Name == name).Select(c => c.Id).SingleAsync();
    }
}
