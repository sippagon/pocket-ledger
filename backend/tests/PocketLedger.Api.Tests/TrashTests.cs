using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Api.Controllers;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Tests;

/// <summary>§4: Trash keeps rows for 30 days; older ones are deleted for good when the app loads (/me).</summary>
public sealed class TrashTests(TestApp app) : IClassFixture<TestApp>
{
    private static readonly DateTime Expired = DateTime.UtcNow - Transaction.TrashRetention - TimeSpan.FromHours(1);
    private static readonly DateTime Recent = DateTime.UtcNow - Transaction.TrashRetention + TimeSpan.FromHours(1);

    [Fact]
    public async Task Rows_older_than_30_days_in_Trash_are_deleted_on_me()
    {
        var client = app.ClientFor(TestApp.AllowedOid); // starts the API, which creates the database
        var (bank, wallet, food) = (await app.CreateAccountAsync(), await app.CreateAccountAsync(), await app.CreateCategoryAsync());
        var expired = Expense(bank, food, Expired);
        var recent = Expense(bank, food, Recent);
        var live = Expense(bank, food, null);

        // Transfer and fee trashed together long ago: both go.
        var oldTransfer = Transfer(bank, wallet, Expired);
        var oldFee = Fee(bank, food, oldTransfer, Expired);
        // A fee restored on its own keeps its transfer, which it still points at.
        var keptTransfer = Transfer(bank, wallet, Expired);
        var restoredFee = Fee(bank, food, keptTransfer, null);
        // A fee removed long ago from a live transfer goes; the transfer stays.
        var liveTransfer = Transfer(bank, wallet, null);
        var removedFee = Fee(bank, food, liveTransfer, Expired);

        await using (var db = app.OpenDb())
        {
            db.Transactions.AddRange(expired, recent, live, oldTransfer, oldFee, keptTransfer, restoredFee, liveTransfer, removedFee);
            await db.SaveChangesAsync();
        }

        await client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);

        await using var check = app.OpenDb();
        var left = await check.TransactionsIncludingTrash.Select(t => t.Id).ToListAsync();
        Assert.DoesNotContain(expired.Id, left);
        Assert.DoesNotContain(oldTransfer.Id, left);
        Assert.DoesNotContain(oldFee.Id, left);
        Assert.DoesNotContain(removedFee.Id, left);
        Assert.Contains(recent.Id, left);
        Assert.Contains(live.Id, left);
        Assert.Contains(keptTransfer.Id, left);
        Assert.Contains(restoredFee.Id, left);
        Assert.Contains(liveTransfer.Id, left);
    }

    [Fact]
    public async Task Trash_lists_deleted_rows_last_deleted_first_and_a_transfer_carries_the_fee_trashed_with_it()
    {
        var client = app.ClientFor(TestApp.AllowedOid);
        var (bank, wallet, food) = (await app.CreateAccountAsync(), await app.CreateAccountAsync(), await app.CreateCategoryAsync());
        var first = Recent + TimeSpan.FromMinutes(1);
        var second = first + TimeSpan.FromMinutes(1);
        var third = second + TimeSpan.FromMinutes(1);

        var live = Expense(bank, food, null);
        var expense = Expense(bank, food, first);
        var transfer = Transfer(bank, wallet, second);
        var feeWithTransfer = Fee(bank, food, transfer, second);
        var liveTransfer = Transfer(bank, wallet, null);
        var removedFee = Fee(bank, food, liveTransfer, third); // a fee removed on its own is listed

        await using (var db = app.OpenDb())
        {
            db.Transactions.AddRange(live, expense, transfer, feeWithTransfer, liveTransfer, removedFee);
            await db.SaveChangesAsync();
        }

        var trash = (await client.GetFromJsonAsync<List<TransactionDto>>("/api/transactions/trash", app.Json))!
            .Where(r => r.AccountId == bank).ToList();

        Assert.Equal([removedFee.Id, transfer.Id, expense.Id], trash.Select(r => r.Id));
        Assert.Equal(10m, trash.Single(r => r.Id == transfer.Id).Fee);
        Assert.All(trash, r => Assert.Equal(DateTimeKind.Utc, r.DeletedAtUtc!.Value.Kind));
    }

    [Fact]
    public async Task Restore_refuses_rows_that_would_clash_with_what_is_there_now()
    {
        var client = app.ClientFor(TestApp.AllowedOid);
        var (bank, wallet, food) = (await app.CreateAccountAsync(), await app.CreateAccountAsync(), await app.CreateCategoryAsync());

        // A fee whose transfer is in Trash (trashed later, on its own).
        var trashedTransfer = Transfer(bank, wallet, Recent + TimeSpan.FromMinutes(5));
        var orphanFee = Fee(bank, food, trashedTransfer, Recent);
        // A fee whose transfer has a new fee since.
        var transfer = Transfer(bank, wallet, null);
        var oldFee = Fee(bank, food, transfer, Recent);
        var newFee = Fee(bank, food, transfer, null);
        // A fee whose transfer has none now: fine.
        var bareTransfer = Transfer(bank, wallet, null);
        var restorableFee = Fee(bank, food, bareTransfer, Recent);
        // An imported row whose file row was imported again.
        var hash = Guid.NewGuid().ToString("N");
        var replaced = Expense(bank, food, Recent);
        replaced.ImportHash = hash;
        var reimported = Expense(bank, food, null);
        reimported.ImportHash = hash;

        await using (var db = app.OpenDb())
        {
            db.Transactions.AddRange(trashedTransfer, orphanFee, transfer, oldFee, newFee, bareTransfer, restorableFee, replaced, reimported);
            await db.SaveChangesAsync();
        }

        foreach (var refused in new[] { orphanFee, oldFee, replaced })
            Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsync($"/api/transactions/{refused.Id}/restore", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"/api/transactions/{restorableFee.Id}/restore", null)).StatusCode);

        await using var check = app.OpenDb();
        var active = await check.Transactions.Where(t => t.AccountId == bank).Select(t => t.Id).ToListAsync();
        Assert.Contains(restorableFee.Id, active);
        Assert.DoesNotContain(orphanFee.Id, active);
        Assert.DoesNotContain(oldFee.Id, active);
        Assert.DoesNotContain(replaced.Id, active);
    }

    private static Transaction Expense(Guid account, Guid category, DateTime? trashedAt) =>
        Trashed(new Transaction { Type = TransactionType.Expense, AccountId = account, CategoryId = category, Amount = 10m }, trashedAt);

    private static Transaction Fee(Guid account, Guid category, Transaction transfer, DateTime? trashedAt)
    {
        var fee = Expense(account, category, trashedAt);
        fee.LinkedTxnId = transfer.Id;
        return fee;
    }

    private static Transaction Transfer(Guid from, Guid to, DateTime? trashedAt) =>
        Trashed(new Transaction { Type = TransactionType.Transfer, AccountId = from, ToAccountId = to, Amount = 100m }, trashedAt);

    private static Transaction Trashed(Transaction txn, DateTime? trashedAt)
    {
        txn.TxnDate = TestApp.Today;
        txn.TxnTime = new TimeOnly(12, 0);
        if (trashedAt is { } at) txn.Trash(at);
        return txn;
    }
}
