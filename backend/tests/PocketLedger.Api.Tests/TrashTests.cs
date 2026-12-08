using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Api.Controllers;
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
