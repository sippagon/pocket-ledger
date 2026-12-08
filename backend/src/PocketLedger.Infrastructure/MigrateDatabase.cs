using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace PocketLedger.Infrastructure;

/// <summary>
/// Applies EF migrations at startup (§7.5). As a hosted service it runs after startup options validation (so bad
/// Auth config fails before the DB is touched). A failure never stops the app: a crash would make App Service
/// restart it in a loop and burn the free plan's daily CPU (the app stops with a 403 when that runs out). The API
/// keeps serving (/api/health answers; data calls fail) and retries in the background with growing delays.
/// </summary>
public sealed class MigrateDatabase(IServiceScopeFactory scopes, ILogger<MigrateDatabase> log) : IHostedService, IDisposable
{
    private static readonly TimeSpan[] RetryDelays =
        [TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(15), TimeSpan.FromHours(1)];

    private readonly CancellationTokenSource _stopping = new();
    private Task? _retries;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (await TryMigrateAsync(cancellationToken)) return;
        _retries = RetryAsync(_stopping.Token);
    }

    private async Task RetryAsync(CancellationToken ct)
    {
        for (var attempt = 0; !ct.IsCancellationRequested; attempt++)
        {
            try { await Task.Delay(RetryDelays[Math.Min(attempt, RetryDelays.Length - 1)], ct); }
            catch (OperationCanceledException) { return; }
            if (await TryMigrateAsync(ct)) return;
        }
    }

    private async Task<bool> TryMigrateAsync(CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<PocketLedgerDbContext>().Database.MigrateAsync(ct);
            return true;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            log.LogError(e, "Database migration failed; the API stays up and retries later. Check the connection string and the API's database access.");
            return false;
        }
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        await _stopping.CancelAsync();
        if (_retries is not null) await _retries.WaitAsync(cancellationToken);
    }

    public void Dispose() => _stopping.Dispose();
}
