using System.Net;
using System.Net.Http.Json;
using PocketLedger.Core;
using PocketLedger.Domain;
using static PocketLedger.Domain.TransactionType;

namespace PocketLedger.Api.Tests;

public sealed class TransactionTests(TestApp app) : IClassFixture<TestApp>
{
    private static readonly DateOnly Day0 = new(2026, 1, 1);
    private readonly HttpClient _client = app.ClientFor(TestApp.AllowedOid);

    [Fact]
    public async Task Worked_example_reproduces_every_row()
    {
        // §5.4: opening KBank 10,000 · SCB 5,000 · KTC card 0 · TrueMoney 300. Row n is dated Day0 + n.
        var kbank = await Account(AccountType.Bank, 10000m);
        var scb = await Account(AccountType.Bank, 5000m);
        var ktc = await Account(AccountType.CreditCard, 0m);
        var trueMoney = await Account(AccountType.EWallet, 300m);
        var income = await app.CreateCategoryAsync(CategoryKind.Income);
        var expense = await app.CreateCategoryAsync();
        Guid[] accounts = [kbank, scb, ktc, trueMoney];

        var rows = new (SaveTransactionRequest Txn, decimal[] Balances, decimal NetWorth)[]
        {
            (Txn(Income, 45000m, kbank, category: income, day: 1), [55000m, 5000m, 0m, 300m], 60300m),
            (Txn(Expense, 120m, kbank, category: expense, day: 2), [54880m, 5000m, 0m, 300m], 60180m),
            (Txn(Expense, 1240m, ktc, category: expense, day: 3), [54880m, 5000m, -1240m, 300m], 58940m),
            (Txn(Transfer, 500m, kbank, to: trueMoney, day: 4), [54380m, 5000m, -1240m, 800m], 58940m),
            (Txn(Transfer, 1240m, kbank, to: ktc, day: 5), [53140m, 5000m, 0m, 800m], 58940m),
            (Txn(Income, 200m, ktc, category: income, day: 6), [53140m, 5000m, 200m, 800m], 59140m),
            (Txn(Expense, 200m, trueMoney, category: expense, day: 7), [53140m, 5000m, 200m, 600m], 58940m),
        };

        // asOf before row 1 returns the opening balances.
        Assert.Equal([10000m, 5000m, 0m, 300m], await Balances(accounts, Day0));
        for (var i = 0; i < rows.Length; i++)
        {
            Assert.Equal(HttpStatusCode.Created, (await Post(rows[i].Txn)).StatusCode);
            var balances = await Balances(accounts, Day0.AddDays(i + 1));
            Assert.Equal(rows[i].Balances, balances);
            Assert.Equal(rows[i].NetWorth, balances.Sum());
        }
    }

    [Fact]
    public async Task Deleting_editing_and_restoring_recalculate_balances()
    {
        var kbank = await Account(AccountType.Bank, 10000m);
        var ktc = await Account(AccountType.CreditCard, 0m);
        var expense = await app.CreateCategoryAsync();
        var shopping = await Saved(Txn(Expense, 1240m, ktc, category: expense, day: 3));
        var payment = await Saved(Txn(Transfer, 1240m, kbank, to: ktc, day: 5));
        Assert.Equal([8760m, 0m], await Balances([kbank, ktc]));

        // Deleting the card payment (row 5) puts KTC back to −1,240; Trash is excluded.
        (await Send(HttpMethod.Delete, payment)).EnsureSuccessStatusCode();
        Assert.Equal([10000m, -1240m], await Balances([kbank, ktc]));

        // Moving the shopping (row 3) from KTC to KBank moves the 1,240.
        (await Send(HttpMethod.Put, shopping, Txn(Expense, 1240m, kbank, category: expense, day: 3))).EnsureSuccessStatusCode();
        Assert.Equal([8760m, 0m], await Balances([kbank, ktc]));

        await _client.PostAsync($"/api/transactions/{payment.Id}/restore", null);
        Assert.Equal([7520m, 1240m], await Balances([kbank, ktc]));
    }

    [Fact]
    public async Task Shape_and_reference_rules_are_enforced()
    {
        var bank = await Account(AccountType.Bank, 0m);
        var other = await Account(AccountType.Bank, 0m);
        var expense = await app.CreateCategoryAsync();
        var income = await app.CreateCategoryAsync(CategoryKind.Income);

        SaveTransactionRequest[] invalid =
        [
            Txn(Expense, 0m, bank, category: expense),             // B1
            Txn(Expense, -5m, bank, category: expense),            // B1
            Txn(Expense, 10.005m, bank, category: expense),        // more than 2 decimals
            Txn(Income, 10m, bank, category: expense),             // B2: kind mismatch
            Txn(Expense, 10m, bank),                               // B2: no category
            Txn(Transfer, 10m, bank, to: other, category: expense), // B2: transfer with category
            Txn(Transfer, 10m, bank),                              // B3: no target
            Txn(Transfer, 10m, bank, to: bank),                    // B3: same account
            Txn(Expense, 10m, bank, category: expense, fee: 5m),   // fee only on transfers
            Txn(Expense, 10m, Guid.NewGuid(), category: expense),  // unknown account
        ];
        foreach (var request in invalid)
            Assert.Equal(HttpStatusCode.BadRequest, (await Post(request)).StatusCode);

        Assert.Equal(HttpStatusCode.Created, (await Post(Txn(Income, 10m, bank, category: income))).StatusCode);
    }

    [Fact]
    public async Task Type_is_required_and_must_be_a_name()
    {
        var accountId = await Account(AccountType.Bank, 0m);
        var categoryId = await app.CreateCategoryAsync();
        Task<HttpResponseMessage> PostRaw(object? type) => _client.PostAsJsonAsync("/api/transactions", new Dictionary<string, object?>
        {
            ["id"] = Guid.NewGuid(), ["type"] = type, ["date"] = "2026-01-01", ["time"] = "12:00:00",
            ["amount"] = "10", ["accountId"] = accountId, ["categoryId"] = categoryId,
        }.Where(p => p.Value is not null).ToDictionary());

        Assert.Equal(HttpStatusCode.Created, (await PostRaw("Expense")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostRaw(null)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PostRaw(2)).StatusCode);
    }

    [Fact]
    public async Task Archived_references_are_refused_on_new_but_kept_on_existing()
    {
        var bank = await Account(AccountType.Bank, 100m);
        var expense = await app.CreateCategoryAsync();
        var existing = await Saved(Txn(Expense, 10m, bank, category: expense));
        await _client.PostAsync($"/api/accounts/{bank}/archive?force=true", null);

        Assert.Equal(HttpStatusCode.BadRequest, (await Post(Txn(Expense, 5m, bank, category: expense))).StatusCode);
        var edit = await Send(HttpMethod.Put, existing, Txn(Expense, 12m, bank, category: expense, note: "edited"));
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
    }

    [Fact]
    public async Task Overdraft_and_credit_limit_warn_but_save()
    {
        var wallet = await Account(AccountType.EWallet, 50m);
        var card = await Account(AccountType.CreditCard, 0m, limit: 1000m);
        var expense = await app.CreateCategoryAsync();

        var overdraft = await Post(Txn(Expense, 80m, wallet, category: expense)); // B5
        var overLimit = await Post(Txn(Expense, 1200m, card, category: expense)); // B6

        Assert.Equal(HttpStatusCode.Created, overdraft.StatusCode);
        Assert.Single((await Read(overdraft)).Warnings);
        Assert.Equal(HttpStatusCode.Created, overLimit.StatusCode);
        Assert.Contains("credit limit", Assert.Single((await Read(overLimit)).Warnings));
    }

    [Fact]
    public async Task Posting_the_same_id_twice_stores_one_row()
    {
        var bank = await Account(AccountType.Bank, 0m);
        var request = Txn(Income, 10m, bank, category: await app.CreateCategoryAsync(CategoryKind.Income));

        var first = await Post(request);
        var retry = await Post(request with { Amount = 999m });

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        Assert.Equal(10m, (await Read(retry)).Transaction.Amount);
        Assert.Single(await List($"?accountId={bank}"));
    }

    [Fact]
    public async Task Transfer_fee_is_a_linked_expense_that_follows_the_transfer()
    {
        await _client.GetAsync("/api/me"); // seeds Fees & Charges
        var kbank = await Account(AccountType.Bank, 1000m);
        var wallet = await Account(AccountType.EWallet, 0m);

        var transfer = await Saved(Txn(Transfer, 500m, kbank, to: wallet, fee: 25m));
        var fee = Assert.Single(await List($"?accountId={kbank}"), t => t.LinkedTxnId == transfer.Id);
        Assert.Equal((Expense, 25m), (fee.Type, fee.Amount));
        Assert.Equal(25m, transfer.Fee);
        Assert.Equal([475m, 500m], await Balances([kbank, wallet])); // net worth falls by the fee only

        (await Send(HttpMethod.Delete, transfer)).EnsureSuccessStatusCode();
        Assert.Empty(await List($"?accountId={kbank}"));
        await _client.PostAsync($"/api/transactions/{transfer.Id}/restore", null);
        Assert.Equal(2, (await List($"?accountId={kbank}")).Count);

        var restored = Assert.Single(await List($"?accountId={kbank}"), t => t.Id == transfer.Id);
        (await Send(HttpMethod.Put, restored, Txn(Transfer, 500m, kbank, to: wallet))).EnsureSuccessStatusCode();
        Assert.Equal([500m, 500m], await Balances([kbank, wallet]));
    }

    [Fact]
    public async Task Restoring_a_transfer_brings_back_only_the_fee_trashed_with_it()
    {
        await _client.GetAsync("/api/me"); // seeds Fees & Charges
        var kbank = await Account(AccountType.Bank, 1000m);
        var wallet = await Account(AccountType.EWallet, 0m);
        var transfer = await Saved(Txn(Transfer, 500m, kbank, to: wallet, fee: 25m));

        // Remove the fee, then add a different one: the first fee stays in Trash.
        transfer = await Edited(transfer, Txn(Transfer, 500m, kbank, to: wallet));
        transfer = await Edited(transfer, Txn(Transfer, 500m, kbank, to: wallet, fee: 30m));
        (await Send(HttpMethod.Delete, transfer)).EnsureSuccessStatusCode();
        (await _client.PostAsync($"/api/transactions/{transfer.Id}/restore", null)).EnsureSuccessStatusCode();

        var fee = Assert.Single(await List($"?accountId={kbank}"), t => t.LinkedTxnId == transfer.Id);
        Assert.Equal(30m, fee.Amount);
        Assert.Equal([470m, 500m], await Balances([kbank, wallet]));
        var restored = Assert.Single(await List($"?accountId={kbank}"), t => t.Id == transfer.Id);
        await Edited(restored, Txn(Transfer, 500m, kbank, to: wallet, fee: 10m));
    }

    [Fact]
    public async Task Updates_and_deletes_need_the_current_version()
    {
        var bank = await Account(AccountType.Bank, 0m);
        var income = await app.CreateCategoryAsync(CategoryKind.Income);
        var saved = await Saved(Txn(Income, 10m, bank, category: income));

        (await Send(HttpMethod.Put, saved, Txn(Income, 11m, bank, category: income))).EnsureSuccessStatusCode();
        var conflict = await Send(HttpMethod.Put, saved, Txn(Income, 12m, bank, category: income));
        var deleteConflict = await Send(HttpMethod.Delete, saved);
        var missing = await _client.DeleteAsync($"/api/transactions/{saved.Id}");

        Assert.Equal(HttpStatusCode.PreconditionFailed, conflict.StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed, deleteConflict.StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionRequired, missing.StatusCode);
    }

    [Fact]
    public async Task Users_never_see_each_others_transactions()
    {
        var bank = await Account(AccountType.Bank, 0m);
        var mine = await Saved(Txn(Income, 10m, bank, category: await app.CreateCategoryAsync(CategoryKind.Income)));
        var other = app.ClientFor(TestApp.OtherAllowedOid);

        var theirs = await other.GetFromJsonAsync<List<TransactionDto>>("/api/transactions", app.Json);
        Assert.DoesNotContain(theirs!, t => t.Id == mine.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/api/transactions/{mine.Id}")).StatusCode);
    }

    private static SaveTransactionRequest Txn(TransactionType type, decimal amount, Guid account, Guid? to = null,
        Guid? category = null, int day = 0, decimal? fee = null, string? note = null) =>
        new(type, Day0.AddDays(day), new TimeOnly(12, 0), amount, account, to, category, note, fee, Id: Guid.NewGuid());

    private async Task<Guid> Account(AccountType type, decimal opening, decimal? limit = null)
    {
        var response = await _client.PostAsJsonAsync("/api/accounts",
            new SaveAccountRequest($"{type} {Guid.NewGuid():N}", type, opening, limit), app.Json);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<AccountDto>(app.Json))!.Id;
    }

    private async Task<decimal[]> Balances(Guid[] accounts, DateOnly? asOf = null)
    {
        var list = (await _client.GetFromJsonAsync<List<AccountDto>>(
            $"/api/accounts?includeArchived=true&asOf={asOf ?? Day0.AddYears(1):yyyy-MM-dd}", app.Json))!;
        return accounts.Select(id => list.Single(a => a.Id == id).Balance).ToArray();
    }

    private Task<HttpResponseMessage> Post(SaveTransactionRequest request) =>
        _client.PostAsJsonAsync("/api/transactions", request, app.Json);

    private async Task<TransactionDto> Saved(SaveTransactionRequest request)
    {
        var response = await Post(request);
        response.EnsureSuccessStatusCode();
        return (await Read(response)).Transaction;
    }

    private async Task<TransactionDto> Edited(TransactionDto txn, SaveTransactionRequest body)
    {
        var response = await Send(HttpMethod.Put, txn, body);
        response.EnsureSuccessStatusCode();
        return (await Read(response)).Transaction;
    }

    private async Task<SaveTransactionResult> Read(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<SaveTransactionResult>(app.Json))!;

    private async Task<List<TransactionDto>> List(string query) =>
        (await _client.GetFromJsonAsync<List<TransactionDto>>($"/api/transactions{query}", app.Json))!;

    /// <summary>PUT or DELETE with If-Match set to <paramref name="txn"/>'s version.</summary>
    private Task<HttpResponseMessage> Send(HttpMethod method, TransactionDto txn, SaveTransactionRequest? body = null)
    {
        var request = new HttpRequestMessage(method, $"/api/transactions/{txn.Id}")
        {
            Content = body is null ? null : JsonContent.Create(body, options: app.Json),
        };
        request.Headers.TryAddWithoutValidation("If-Match", $"\"{Convert.ToBase64String(txn.Version)}\"");
        return _client.SendAsync(request);
    }
}
