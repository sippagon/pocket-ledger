using System.Net;
using System.Net.Http.Json;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

public sealed class AccountTests(TestApp app) : IClassFixture<TestApp>
{
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    [Fact]
    public async Task Money_travels_as_strings()
    {
        var response = await Post(new SaveAccountRequest("KBank", AccountType.Bank, 1000.5m, null));

        var json = await response.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("\"openingBalance\":\"1000.50\"", json);
        Assert.Contains("\"balance\":\"1000.50\"", json);
    }

    [Fact]
    public async Task Names_are_unique_ignoring_case_and_spaces()
    {
        await Post(new SaveAccountRequest("SCB Easy", AccountType.Bank, 0m, null));

        var duplicate = await Post(new SaveAccountRequest("  scb   easy", AccountType.EWallet, 0m, null));

        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
    }

    [Fact]
    public async Task Only_credit_cards_have_a_limit()
    {
        var response = await Post(new SaveAccountRequest("Wallet with limit", AccountType.EWallet, 0m, 1000m));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Credit_cards_show_owed_and_available_credit()
    {
        // A card that starts owing ฿5,000 is stored as −5000 (§5.2).
        var card = await Read(await Post(new SaveAccountRequest("KTC Visa", AccountType.CreditCard, -5000m, 50000m)));

        Assert.Equal(-5000m, card.Balance);
        Assert.Equal(5000m, card.Owed);
        Assert.Equal(45000m, card.AvailableCredit);
    }

    [Fact]
    public async Task Archiving_an_account_with_money_needs_confirmation()
    {
        var account = await Read(await Post(new SaveAccountRequest("Old savings", AccountType.Bank, 100m, null)));

        var refused = await _client.PostAsync($"/api/accounts/{account.Id}/archive", null);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);

        var forced = await _client.PostAsync($"/api/accounts/{account.Id}/archive?force=true", null);
        Assert.Equal(HttpStatusCode.NoContent, forced.StatusCode);
        Assert.DoesNotContain(await List(), a => a.Id == account.Id);
        Assert.Contains(await List("?includeArchived=true"), a => a.Id == account.Id && a.IsArchived);
    }

    [Fact]
    public async Task Archiving_an_empty_account_needs_no_confirmation()
    {
        var account = await Read(await Post(new SaveAccountRequest("Empty wallet", AccountType.EWallet, 0m, null)));

        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"/api/accounts/{account.Id}/archive", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.PostAsync($"/api/accounts/{account.Id}/unarchive", null)).StatusCode);
        Assert.Contains(await List(), a => a.Id == account.Id);
    }

    [Fact]
    public async Task Delete_is_allowed_only_when_no_transaction_uses_it_including_trash()
    {
        var unused = await Read(await Post(new SaveAccountRequest("Typo bank", AccountType.Bank, 50m, null)));
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/accounts/{unused.Id}")).StatusCode);
        Assert.DoesNotContain(await List("?includeArchived=true"), a => a.Id == unused.Id);

        var used = await Read(await Post(new SaveAccountRequest("Used in trash", AccountType.Bank, 0m, null)));
        await app.AddTransactionAsync(used.Id, await app.CreateCategoryAsync(), 10m, deleted: true);

        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"/api/accounts/{used.Id}")).StatusCode);
    }

    [Fact]
    public async Task Users_never_see_each_others_accounts()
    {
        var mine = await Read(await Post(new SaveAccountRequest("Private bank", AccountType.Bank, 10m, null)));
        var other = app.ClientFor(TestApp.OtherAllowedOid);

        var theirs = await other.GetFromJsonAsync<List<AccountDto>>("/api/accounts", app.Json);
        var update = await other.PutAsJsonAsync($"/api/accounts/{mine.Id}",
            new SaveAccountRequest("Hijacked", AccountType.Bank, 0m, null), app.Json);

        Assert.DoesNotContain(theirs!, a => a.Id == mine.Id);
        Assert.Equal(HttpStatusCode.NotFound, update.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/api/accounts/{mine.Id}")).StatusCode);
    }

    private Task<HttpResponseMessage> Post(SaveAccountRequest request) =>
        _client.PostAsJsonAsync("/api/accounts", request, app.Json);

    private async Task<AccountDto> Read(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AccountDto>(app.Json))!;
    }

    private async Task<List<AccountDto>> List(string query = "") =>
        (await _client.GetFromJsonAsync<List<AccountDto>>($"/api/accounts{query}", app.Json))!;
}
