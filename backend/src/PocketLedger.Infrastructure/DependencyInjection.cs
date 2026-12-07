using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using PocketLedger.Domain;

namespace PocketLedger.Infrastructure;

public static class DependencyInjection
{
    public const string ConnectionStringName = "PocketLedger";

    public static IServiceCollection AddPocketLedgerInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(ConnectionStringName);
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException($"ConnectionStrings:{ConnectionStringName} is required.");

        // Retries cover transient Azure SQL errors, including the serverless DB resuming from auto-pause.
        services.AddDbContext<PocketLedgerDbContext>(o =>
            o.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));
        services.AddHostedService<MigrateDatabase>();
        return services;
    }
}

/// <summary>Used only by `dotnet ef` to build migrations; no user is involved.</summary>
public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<PocketLedgerDbContext>
{
    public PocketLedgerDbContext CreateDbContext(string[] args) => new(
        new DbContextOptionsBuilder<PocketLedgerDbContext>()
            .UseSqlServer("Server=.;Database=PocketLedger_Design;Trusted_Connection=True;TrustServerCertificate=True")
            .Options,
        new NoUser());

    private sealed class NoUser : ICurrentUser
    {
        public string UserId => string.Empty;
    }
}
