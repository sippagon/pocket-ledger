using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Core;

public sealed record TransactionDto(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    TimeOnly Time,
    decimal Amount,
    Guid AccountId,
    Guid? ToAccountId,
    Guid? CategoryId,
    string? Note,
    /// <summary>On a fee expense: the transfer it belongs to.</summary>
    Guid? LinkedTxnId,
    /// <summary>On a transfer: its fee, if any (in Trash: the fee trashed with it).</summary>
    decimal? Fee,
    /// <summary>RowVersion; send it back in If-Match to update or delete.</summary>
    byte[] Version,
    /// <summary>Set only on Trash rows.</summary>
    DateTime? DeletedAtUtc);

/// <param name="Id">Client-generated, so a retried POST is idempotent. Not sent on PUT.</param>
/// <param name="Fee">Transfers only: saved as a linked expense in Fees &amp; Charges on the source account.</param>
public sealed record SaveTransactionRequest(
    TransactionType Type,
    DateOnly Date,
    TimeOnly Time,
    decimal Amount,
    Guid AccountId,
    Guid? ToAccountId = null,
    Guid? CategoryId = null,
    [MaxLength(200)] string? Note = null,
    decimal? Fee = null,
    Guid Id = default);

/// <summary>B5/B6 warnings never block the save.</summary>
public sealed record SaveTransactionResult(TransactionDto Transaction, IReadOnlyList<string> Warnings);

public sealed record TransactionFilter(
    DateOnly? From,
    DateOnly? To,
    TransactionType? Type,
    Guid? AccountId,
    Guid? CategoryId,
    string? Q,
    int Page = 1,
    int PageSize = 500);

public sealed class TransactionService(PocketLedgerDbContext db, LedgerClock clock)
{
    private const int MaxPageSize = 1000;
    /// <summary>Keeps a reconcile difference inside the decimal(19,4) column.</summary>
    private const decimal MaxAmount = 1_000_000_000_000m;

    /// <summary>Newest first: date, then time.</summary>
    public async Task<IReadOnlyList<TransactionDto>> ListAsync(TransactionFilter f, CancellationToken ct)
    {
        var query = db.Transactions.AsNoTracking();
        if (f.From is { } from) query = query.Where(t => t.TxnDate >= from);
        if (f.To is { } to) query = query.Where(t => t.TxnDate <= to);
        if (f.Type is { } type) query = query.Where(t => t.Type == type);
        if (f.AccountId is { } account) query = query.Where(t => t.AccountId == account || t.ToAccountId == account);
        if (f.CategoryId is { } category) query = query.Where(t => t.CategoryId == category);
        if (!string.IsNullOrWhiteSpace(f.Q)) query = query.Where(t => t.Note != null && t.Note.Contains(f.Q.Trim()));

        var size = Math.Clamp(f.PageSize, 1, MaxPageSize);
        return await Project(query
                .OrderByDescending(t => t.TxnDate).ThenByDescending(t => t.TxnTime).ThenByDescending(t => t.CreatedAtUtc)
                .Skip((Math.Max(f.Page, 1) - 1) * size).Take(size))
            .ToListAsync(ct);
    }

    /// <summary>A live (not trashed) transaction, with the version to update or delete it.</summary>
    public async Task<TransactionDto> FindAsync(Guid id, CancellationToken ct) =>
        await Project(db.Transactions.Where(t => t.Id == id)).SingleOrDefaultAsync(ct) ?? throw RuleException.NotFound("Transaction");

    /// <summary>
    /// Create for callers without a stable Id (MCP, §6.1). Unless <paramref name="allowDuplicate"/>, a live transaction
    /// with the same date, type, amount, accounts, category and note (time ignored: a retry without one gets a new
    /// "now") is returned instead, with Duplicate true and nothing saved.
    /// </summary>
    public async Task<(SaveTransactionResult Result, bool Duplicate)> CreateUnlessDuplicateAsync(
        SaveTransactionRequest r, bool allowDuplicate, CancellationToken ct)
    {
        var note = CleanNote(r.Note);
        if (!allowDuplicate && await Project(db.Transactions.Where(t => t.TxnDate == r.Date && t.Type == r.Type && t.Amount == r.Amount
                && t.AccountId == r.AccountId && t.ToAccountId == r.ToAccountId && t.CategoryId == r.CategoryId && t.Note == note))
                .FirstOrDefaultAsync(ct) is { } same)
            return (new SaveTransactionResult(same, []), true);
        return ((await CreateAsync(r, ct)).Result, false);
    }

    /// <returns>Created is false when the Id already exists: a retry gets back what the first call stored.</returns>
    public async Task<(SaveTransactionResult Result, bool Created)> CreateAsync(SaveTransactionRequest request, CancellationToken ct)
    {
        if (await InsertAsync(request, ct) is not var (txn, source))
            return (new SaveTransactionResult(await GetAsync(request.Id, ct), []), false);
        return (new SaveTransactionResult(await GetAsync(txn.Id, ct), await WarningsAsync(txn, source, ct)), true);
    }

    /// <summary>The create itself, without the read-back and warnings (recurring generation needs neither).
    /// Null when the Id already exists.</summary>
    internal async Task<(Transaction Txn, Account Source)?> InsertAsync(SaveTransactionRequest request, CancellationToken ct)
    {
        if (request.Id == Guid.Empty) throw RuleException.Invalid("Id is required (generated by the client).");
        if (await db.TransactionsIncludingTrash.AnyAsync(t => t.Id == request.Id, ct)) return null;

        var txn = new Transaction { Id = request.Id };
        var source = await ApplyAsync(txn, request, ct);
        db.Transactions.Add(txn);
        await SyncFeeAsync(txn, request.Fee, ct);
        await db.SaveChangesAsync(ct);
        return (txn, source);
    }

    /// <param name="version">From If-Match (required); a stale one fails with 412 (DbUpdateConcurrencyException).</param>
    public async Task<SaveTransactionResult> UpdateAsync(Guid id, SaveTransactionRequest request, byte[]? version, CancellationToken ct)
    {
        var txn = await db.Transactions.SingleOrDefaultAsync(t => t.Id == id, ct) ?? throw RuleException.NotFound("Transaction");
        ExpectVersion(txn, version);
        var source = await ApplyAsync(txn, request, ct);
        await SyncFeeAsync(txn, request.Fee, ct);
        await db.SaveChangesAsync(ct);
        return new SaveTransactionResult(await GetAsync(id, ct), await WarningsAsync(txn, source, ct));
    }

    /// <summary>Soft delete (Trash); a transfer takes its fee with it.</summary>
    public async Task DeleteAsync(Guid id, byte[]? version, CancellationToken ct)
    {
        var rows = await db.Transactions.Where(t => t.Id == id || t.LinkedTxnId == id).ToListAsync(ct);
        ExpectVersion(rows.SingleOrDefault(t => t.Id == id) ?? throw RuleException.NotFound("Transaction"), version);
        var now = DateTime.UtcNow;
        foreach (var row in rows) row.Trash(now);
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Trash, last deleted first. A fee trashed together with its transfer is not listed on its own: restoring the
    /// transfer brings it back.
    /// </summary>
    public async Task<IReadOnlyList<TransactionDto>> ListTrashAsync(CancellationToken ct)
    {
        var all = db.TransactionsIncludingTrash.AsNoTracking();
        return await Project(all
                .Where(t => t.IsDeleted && !all.Any(p => p.Id == t.LinkedTxnId && p.DeletedAtUtc == t.DeletedAtUtc))
                .OrderByDescending(t => t.DeletedAtUtc)
                .Take(MaxPageSize))
            .ToListAsync(ct);
    }

    /// <summary>
    /// Brings back the transaction and the rows trashed with it, never a fee removed before that. 409 when it would
    /// clash with what is there now: a fee whose transfer is in Trash or already has a fee, or an imported row
    /// whose file row was imported again.
    /// </summary>
    public async Task RestoreAsync(Guid id, CancellationToken ct)
    {
        var rows = await db.TransactionsIncludingTrash.Where(t => t.Id == id || t.LinkedTxnId == id).ToListAsync(ct);
        var txn = rows.SingleOrDefault(t => t.Id == id) ?? throw RuleException.NotFound("Transaction");
        if (!txn.IsDeleted) return;
        if (txn.LinkedTxnId is { } transferId)
        {
            if (!await db.Transactions.AnyAsync(t => t.Id == transferId, ct))
                throw RuleException.Conflict("Its transfer is in Trash. Restore the transfer instead.");
            if (await db.Transactions.AnyAsync(t => t.LinkedTxnId == transferId, ct))
                throw RuleException.Conflict("Its transfer already has a fee.");
        }
        if (txn.ImportHash is { } hash && await db.Transactions.AnyAsync(t => t.ImportHash == hash, ct))
            throw RuleException.Conflict("This row was imported again since it was deleted.");

        var trashedAt = txn.DeletedAtUtc;
        // Read before the loop: restoring the transaction clears its DeletedAtUtc.
        foreach (var row in rows.Where(t => t.Id == id || t.DeletedAtUtc == trashedAt)) row.Restore();
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Deletes for good the rows in Trash longer than <see cref="Transaction.TrashRetention"/>. Runs on every /me (each
    /// app load), so no background job is needed. A row a kept fee still points at stays until that fee goes too.
    /// </summary>
    public async Task PurgeTrashAsync(CancellationToken ct)
    {
        var cutoff = DateTime.UtcNow - Transaction.TrashRetention;
        var all = db.TransactionsIncludingTrash;
        await all
            .Where(t => t.IsDeleted && t.DeletedAtUtc < cutoff
                && !all.Any(f => f.LinkedTxnId == t.Id && !(f.IsDeleted && f.DeletedAtUtc < cutoff)))
            .ExecuteDeleteAsync(ct);
    }

    /// <summary>
    /// Reconcile (§3.2): posts a Balance Adjustment, dated now, for the difference between <paramref name="balance"/>
    /// and the account's balance as of today. Income when the real balance is higher, expense when lower.
    /// </summary>
    public async Task<SaveTransactionResult> ReconcileAsync(Guid accountId, decimal balance, CancellationToken ct)
    {
        if (decimal.Round(balance, 2) != balance || Math.Abs(balance) >= MaxAmount)
            throw RuleException.Invalid("Enter the balance with at most 2 decimal places, below 1,000,000,000,000.");
        var account = await db.Accounts.AsNoTracking().SingleOrDefaultAsync(a => a.Id == accountId, ct) ?? throw RuleException.NotFound("Account");
        var difference = balance - await db.BalanceAsync(account, clock.Today, ct);
        if (difference == 0) throw RuleException.Invalid("The balance already matches.");
        var type = difference > 0 ? TransactionType.Income : TransactionType.Expense;
        var kind = difference > 0 ? CategoryKind.Income : CategoryKind.Expense;
        var category = await db.Categories.Where(c => c.SystemKey == SystemCategoryKeys.Adjustment && c.Kind == kind)
            .Select(c => c.Id).SingleAsync(ct);
        var now = clock.Now;
        var (result, _) = await CreateAsync(new SaveTransactionRequest(type, DateOnly.FromDateTime(now), TimeOnly.FromDateTime(now),
            Math.Abs(difference), accountId, CategoryId: category, Note: "Reconcile", Id: Guid.NewGuid()), ct);
        return result;
    }

    /// <summary>Checks a template's or recurring rule's fields with the transaction rules (B1–B4), then copies them.
    /// Master data the draft already uses may be archived, as for a transaction.</summary>
    internal async Task ApplyDraftAsync(TransactionDraft draft, SaveTransactionRequest r, CancellationToken ct)
    {
        var probe = new Transaction { AccountId = draft.AccountId, ToAccountId = draft.ToAccountId, CategoryId = draft.CategoryId };
        await ApplyAsync(probe, r, ct);
        draft.Type = probe.Type;
        draft.Amount = probe.Amount;
        draft.AccountId = probe.AccountId;
        draft.ToAccountId = probe.ToAccountId;
        draft.CategoryId = probe.CategoryId;
        draft.Note = probe.Note;
        draft.Fee = probe.Type == TransactionType.Transfer && r.Fee > 0 ? r.Fee : null;
    }

    /// <summary>B1–B4 and the transfer shape (§5.4). Returns the source account, for the B5/B6 warnings.</summary>
    private async Task<Account> ApplyAsync(Transaction txn, SaveTransactionRequest r, CancellationToken ct)
    {
        if (r.Amount <= 0) throw RuleException.Invalid("Amount must be greater than zero.");
        if (r.Fee < 0) throw RuleException.Invalid("Fee can't be negative.");
        if (decimal.Round(r.Amount, 2) != r.Amount || (r.Fee is { } f && decimal.Round(f, 2) != f))
            throw RuleException.Invalid("Use at most 2 decimal places.");

        if (r.Type == TransactionType.Transfer)
        {
            if (r.ToAccountId is null) throw RuleException.Invalid("Choose the account to transfer to.");
            if (r.ToAccountId == r.AccountId) throw RuleException.Invalid("Transfer to a different account.");
            if (r.CategoryId is not null) throw RuleException.Invalid("Transfers have no category.");
        }
        else
        {
            if (r.ToAccountId is not null) throw RuleException.Invalid("Only transfers have a To account.");
            if (r.Fee > 0) throw RuleException.Invalid("Only transfers have a fee.");
            var category = await db.Categories.AsNoTracking().SingleOrDefaultAsync(c => c.Id == r.CategoryId, ct)
                ?? throw RuleException.Invalid("Choose a category.");
            var kind = r.Type == TransactionType.Income ? CategoryKind.Income : CategoryKind.Expense;
            if (category.Kind != kind) throw RuleException.Invalid($"{category.Name} is not an {kind.ToString().ToLowerInvariant()} category.");
            if (category.IsArchived && category.Id != txn.CategoryId) throw RuleException.Invalid($"{category.Name} is archived.");
        }

        var ids = new[] { r.AccountId, r.ToAccountId ?? r.AccountId };
        var accounts = await db.Accounts.AsNoTracking().Where(a => ids.Contains(a.Id)).ToListAsync(ct);
        var source = accounts.SingleOrDefault(a => a.Id == r.AccountId) ?? throw RuleException.Invalid("Choose an account.");
        if (r.ToAccountId is { } toId && accounts.All(a => a.Id != toId)) throw RuleException.Invalid("Choose the account to transfer to.");
        // B4: an archived account stays valid only where the transaction already used it.
        foreach (var a in accounts.Where(a => a.IsArchived && a.Id != txn.AccountId && a.Id != txn.ToAccountId))
            throw RuleException.Invalid($"{a.Name} is archived.");

        txn.Type = r.Type;
        txn.TxnDate = r.Date;
        txn.TxnTime = new TimeOnly(r.Time.Hour, r.Time.Minute, r.Time.Second);
        txn.Amount = r.Amount;
        txn.AccountId = r.AccountId;
        txn.ToAccountId = r.ToAccountId;
        txn.CategoryId = r.CategoryId;
        txn.Note = CleanNote(r.Note);
        return source;
    }

    /// <summary>Keeps a transfer's fee expense in step with it: created, updated, or trashed when the fee goes.</summary>
    private async Task SyncFeeAsync(Transaction txn, decimal? amount, CancellationToken ct)
    {
        var fee = db.Entry(txn).State == EntityState.Added
            ? null
            : await db.Transactions.SingleOrDefaultAsync(t => t.LinkedTxnId == txn.Id, ct);
        if (txn.Type != TransactionType.Transfer || amount is null or 0)
        {
            fee?.Trash(DateTime.UtcNow);
            return;
        }

        if (fee is null)
        {
            var category = await db.Categories.SingleAsync(c => c.SystemKey == SystemCategoryKeys.Fees && c.Kind == CategoryKind.Expense, ct);
            fee = new Transaction { Type = TransactionType.Expense, CategoryId = category.Id, LinkedTxnId = txn.Id, Note = "Transfer fee" };
            db.Transactions.Add(fee);
        }
        fee.Amount = amount.Value;
        fee.AccountId = txn.AccountId;
        fee.TxnDate = txn.TxnDate;
        fee.TxnTime = txn.TxnTime;
    }

    /// <summary>B5: a bank or e-wallet goes negative. B6: a card expense passes the credit limit. As of the transaction's date.</summary>
    private async Task<IReadOnlyList<string>> WarningsAsync(Transaction txn, Account source, CancellationToken ct)
    {
        if (txn.Type == TransactionType.Income) return [];
        var balance = await db.BalanceAsync(source, txn.TxnDate, ct);
        if (source.Type != AccountType.CreditCard && balance < 0)
            return [$"{source.Name} goes negative ({balance:N2}) on {txn.TxnDate:d MMM yyyy}."];
        if (source.Type == AccountType.CreditCard && txn.Type == TransactionType.Expense
            && source.CreditLimit is { } limit && -balance > limit)
            return [$"{source.Name} is over its credit limit by {-balance - limit:N2}."];
        return [];
    }

    /// <summary>§6: updates and deletes carry If-Match; SaveChanges then fails with 412 if the row changed since.</summary>
    private void ExpectVersion(Transaction txn, byte[]? version) =>
        db.Entry(txn).Property(t => t.RowVersion).OriginalValue =
            version ?? throw RuleException.PreconditionRequired("Send If-Match with the transaction's version.");

    private static string? CleanNote(string? note) => string.IsNullOrWhiteSpace(note) ? null : note.Trim();

    private Task<TransactionDto> GetAsync(Guid id, CancellationToken ct) =>
        Project(db.TransactionsIncludingTrash.Where(t => t.Id == id)).SingleAsync(ct);

    /// <summary>A transfer's fee is the one in the same state: live with a live transfer, trashed with it in Trash
    /// (rows trashed together share DeletedAtUtc; a live row's is null). The subquery uses db.Transactions: a query
    /// that lifts the SoftDelete filter (Trash) lifts it here too, while a lifted filter here would leak into lists.</summary>
    private IQueryable<TransactionDto> Project(IQueryable<Transaction> query) =>
        query.Select(t => new TransactionDto(
            t.Id, t.Type, t.TxnDate, t.TxnTime, t.Amount, t.AccountId, t.ToAccountId, t.CategoryId, t.Note, t.LinkedTxnId,
            t.Type == TransactionType.Transfer
                ? db.Transactions.Where(f => f.LinkedTxnId == t.Id && f.DeletedAtUtc == t.DeletedAtUtc)
                    .Select(f => (decimal?)f.Amount).FirstOrDefault()
                : null,
            t.RowVersion,
            t.DeletedAtUtc));
}
