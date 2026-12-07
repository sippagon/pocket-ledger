using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace PocketLedger.Infrastructure;

/// <summary>
/// Applies EF migrations at startup (§7.5). As a hosted service it runs after startup options
/// validation (so bad Auth config fails before the DB is touched) and after the web server is
/// listening (so /api/health answers while a paused serverless DB resumes).
/// </summary>
public sealed class MigrateDatabase(IServiceScopeFactory scopes) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<PocketLedgerDbContext>().Database.MigrateAsync(cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
