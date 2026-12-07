using System.Net;
using System.Net.Http.Json;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

/// <summary>Master-data rules from spec §5.3, end to end through the API and a real SQL Server.</summary>
public sealed class CategoryTests(TestApp app) : IClassFixture<TestApp>, IAsyncLifetime
{
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    public async Task InitializeAsync() => (await _client.GetAsync("/api/me")).EnsureSuccessStatusCode();

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task First_sign_in_seeds_the_default_list()
    {
        var all = await List("?includeArchived=true");

        foreach (var d in CategoryCatalog.Defaults)
        {
            var c = Assert.Single(all, c => c.Kind == d.Kind && c.Name == d.Name);
            Assert.Equal(d.Icon, c.Icon);
            Assert.Equal(CategoryCatalog.Palette[d.Color], c.Color);
            Assert.Equal(d.SystemKey is not null, c.IsSystem);
        }
        Assert.Equal(21, CategoryCatalog.Defaults.Count(d => d.Kind == CategoryKind.Expense));
        Assert.Equal(8, CategoryCatalog.Defaults.Count(d => d.Kind == CategoryKind.Income));
    }

    [Fact]
    public async Task Names_are_unique_per_kind_ignoring_case_and_spaces()
    {
        await Create("Pet Care");

        var duplicate = await _client.PostAsJsonAsync("/api/categories", Request("  pet   CARE "), app.Json);
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);

        var otherKind = await _client.PostAsJsonAsync("/api/categories", Request("Pet Care", CategoryKind.Income), app.Json);
        Assert.Equal(HttpStatusCode.Created, otherKind.StatusCode);
    }

    [Fact]
    public async Task Icon_and_color_must_come_from_the_catalog()
    {
        var badIcon = await _client.PostAsJsonAsync("/api/categories", Request("Bad icon", icon: "not-an-icon"), app.Json);
        var badColor = await _client.PostAsJsonAsync("/api/categories", Request("Bad color", color: "#123456"), app.Json);
        Assert.Equal(HttpStatusCode.BadRequest, badIcon.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, badColor.StatusCode);
    }

    [Fact]
    public async Task System_categories_can_be_renamed_but_not_archived_merged_or_deleted()
    {
        var fees = (await List()).Single(c => c.Kind == CategoryKind.Expense && c.IsSystem && c.Icon == "badge-percent");
        var other = (await List()).Single(c => c.Name == "Other Expense");

        var rename = await _client.PutAsJsonAsync($"/api/categories/{fees.Id}", Request("Bank Fees", icon: fees.Icon, color: fees.Color), app.Json);
        Assert.Equal(HttpStatusCode.NoContent, rename.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.PostAsync($"/api/categories/{fees.Id}/archive", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Merge(fees.Id, other.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"/api/categories/{fees.Id}")).StatusCode);

        // Put the seeded name back for the other tests in this class.
        await _client.PutAsJsonAsync($"/api/categories/{fees.Id}", Request("Fees & Charges", icon: fees.Icon, color: fees.Color), app.Json);
    }

    [Fact]
    public async Task Archived_categories_are_hidden_until_unarchived()
    {
        var id = await Create("Hobbies");

        await _client.PostAsync($"/api/categories/{id}/archive", null);
        Assert.DoesNotContain(await List(), c => c.Id == id);
        Assert.True((await List("?includeArchived=true")).Single(c => c.Id == id).IsArchived);

        await _client.PostAsync($"/api/categories/{id}/unarchive", null);
        Assert.Contains(await List(), c => c.Id == id);
    }

    [Fact]
    public async Task Delete_is_allowed_only_when_no_transaction_uses_it_including_trash()
    {
        var unused = await Create("Unused");
        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/categories/{unused}")).StatusCode);

        var trashedOnly = await Create("Used in trash");
        await app.AddTransactionAsync(await app.CreateAccountAsync(), trashedOnly, 10m, deleted: true);

        Assert.False((await List()).Single(c => c.Id == trashedOnly).CanDelete);
        Assert.Equal(HttpStatusCode.Conflict, (await _client.DeleteAsync($"/api/categories/{trashedOnly}")).StatusCode);
    }

    [Fact]
    public async Task Merge_moves_every_transaction_and_archives_the_source()
    {
        var account = await app.CreateAccountAsync();
        var source = await Create("Coffee");
        var target = await Create("Cafes");
        await app.AddTransactionAsync(account, source, 65m);
        await app.AddTransactionAsync(account, source, 80m);
        await app.AddTransactionAsync(account, source, 50m, deleted: true);

        var result = await (await Merge(source, target)).Content.ReadFromJsonAsync<MergeResult>(app.Json);

        Assert.Equal(3, result!.MovedCount);
        var all = await List("?includeArchived=true");
        Assert.True(all.Single(c => c.Id == source).IsArchived);
        Assert.Equal(0, all.Single(c => c.Id == source).TransactionCount);
        Assert.Equal(2, all.Single(c => c.Id == target).TransactionCount);
    }

    [Fact]
    public async Task Merge_needs_an_active_target_of_the_same_kind()
    {
        var source = await Create("Snacks");
        var income = await Create("Snack sales", CategoryKind.Income);
        var archived = await Create("Old snacks");
        await _client.PostAsync($"/api/categories/{archived}/archive", null);

        Assert.Equal(HttpStatusCode.Conflict, (await Merge(source, income)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Merge(source, archived)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Merge(source, source)).StatusCode);
    }

    [Fact]
    public async Task Kind_is_fixed_once_a_category_has_transactions()
    {
        var used = await Create("Parking");
        await app.AddTransactionAsync(await app.CreateAccountAsync(), used, 40m);
        var unused = await Create("Tips");

        var change = await _client.PutAsJsonAsync($"/api/categories/{used}", Request("Parking", CategoryKind.Income), app.Json);
        Assert.Equal(HttpStatusCode.Conflict, change.StatusCode);

        var allowed = await _client.PutAsJsonAsync($"/api/categories/{unused}", Request("Tips", CategoryKind.Income), app.Json);
        Assert.Equal(HttpStatusCode.NoContent, allowed.StatusCode);
        Assert.Equal(CategoryKind.Income, (await List()).Single(c => c.Id == unused).Kind);
    }

    [Fact]
    public async Task Reorder_sets_the_list_order()
    {
        var first = await Create("Reorder A");
        var second = await Create("Reorder B");

        var response = await _client.PutAsJsonAsync("/api/categories/order",
            new[] { new CategoryOrder(first, 1001), new CategoryOrder(second, 1000) }, app.Json);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var ids = (await List("?kind=Expense")).Select(c => c.Id).ToList();
        Assert.True(ids.IndexOf(second) < ids.IndexOf(first));
    }

    [Fact]
    public async Task Usage_counts_active_transactions_and_totals_the_current_period()
    {
        var account = await app.CreateAccountAsync();
        var id = await Create("Books");
        await app.AddTransactionAsync(account, id, 100m);
        await app.AddTransactionAsync(account, id, 50m, deleted: true);
        await app.AddTransactionAsync(account, id, 30m, date: TestApp.Today.AddMonths(-2));

        var books = (await List()).Single(c => c.Id == id);

        Assert.Equal(2, books.TransactionCount);
        Assert.Equal(100m, books.PeriodTotal);
    }

    private static SaveCategoryRequest Request(string name, CategoryKind kind = CategoryKind.Expense,
        string icon = "coffee", string color = "#ea580c") => new(name, kind, icon, color);

    private async Task<Guid> Create(string name, CategoryKind kind = CategoryKind.Expense)
    {
        var response = await _client.PostAsJsonAsync("/api/categories", Request(name, kind), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdResponse>(app.Json))!.Id;
    }

    private Task<HttpResponseMessage> Merge(Guid source, Guid target) =>
        _client.PostAsJsonAsync($"/api/categories/{source}/merge", new MergeRequest(target), app.Json);

    private async Task<List<CategoryDto>> List(string query = "") =>
        (await _client.GetFromJsonAsync<List<CategoryDto>>($"/api/categories{query}", app.Json))!;

    private sealed record IdResponse(Guid Id);
}
