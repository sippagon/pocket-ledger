using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Api.Tests;

/// <summary>
/// Runs the real API against a throwaway SQL Server database, with a local signing key in place of
/// Microsoft's so tests can mint tokens. Set POCKETLEDGER_TEST_SQL to point at another server (CI does).
/// </summary>
public sealed class TestApp : WebApplicationFactory<Program>
{
    public const string AllowedOid = "11111111-1111-1111-1111-111111111111";
    public const string OtherAllowedOid = "33333333-3333-3333-3333-333333333333";
    public const string ClientId = "22222222-2222-2222-2222-222222222222";
    private const string Audience = "api://" + ClientId;
    private const string Issuer = "https://test-issuer/v2.0";
    private static readonly SymmetricSecurityKey Key = new("pocket-ledger-test-signing-key-32bytes!!"u8.ToArray());

    public static readonly Dictionary<string, string?> ValidAuth = new()
    {
        ["Auth:ClientId"] = ClientId,
        ["Auth:Authority"] = "https://login.microsoftonline.com/consumers",
        ["Auth:Audience"] = Audience,
        ["Auth:AllowedObjectIds:0"] = AllowedOid,
        ["Auth:AllowedObjectIds:1"] = OtherAllowedOid,
    };

    /// <summary><see cref="ValidAuth"/> with the MCP connector on (§6.1).</summary>
    public static Dictionary<string, string?> WithMcp => new(ValidAuth)
    {
        ["McpServer:Enabled"] = "true",
        ["McpServer:ResourceUrl"] = "http://localhost/mcp",
        ["McpServer:Scope"] = Audience + "/access_as_user",
    };

    /// <summary>The API's own JSON settings, so tests read responses exactly as clients do.</summary>
    public JsonSerializerOptions Json => Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private readonly Dictionary<string, string?> _auth;

    public string ConnectionString { get; } = new SqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("POCKETLEDGER_TEST_SQL")
        ?? @"Server=(localdb)\MSSQLLocalDB;Trusted_Connection=True;TrustServerCertificate=True")
    {
        InitialCatalog = $"PocketLedger_Test_{Guid.NewGuid():N}",
    }.ConnectionString;

    public TestApp() : this(ValidAuth) { }

    internal TestApp(Dictionary<string, string?> auth) => _auth = auth; // internal: xUnit fixtures allow one public ctor

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing"); // never load appsettings.Development.json
        builder.UseSetting($"ConnectionStrings:{DependencyInjection.ConnectionStringName}", ConnectionString);
        foreach (var (key, value) in _auth) builder.UseSetting(key, value);

        builder.ConfigureTestServices(services =>
        {
            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, o =>
            {
                o.ConfigurationManager = null; // no metadata download from Microsoft
                o.TokenValidationParameters.ValidIssuer = Issuer;
                o.TokenValidationParameters.IssuerSigningKey = Key;
            });
            services.ConfigureDbContext<PocketLedgerDbContext>(o => o.AddInterceptors(new FailingTransactionInserts(this)));
        });
    }

    /// <summary>While true, every INSERT into [Transaction] fails: a failure in the middle of a write (§8.5 I8).</summary>
    public bool FailTransactionInserts { get; set; }

    private sealed class FailingTransactionInserts(TestApp app) : DbCommandInterceptor
    {
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData,
            InterceptionResult<DbDataReader> result, CancellationToken ct = default)
        {
            // EF sends one-row inserts as INSERT and multi-row inserts as MERGE.
            if (app.FailTransactionInserts && (command.CommandText.Contains("INSERT INTO [Transaction]") || command.CommandText.Contains("MERGE [Transaction]")))
                throw new InvalidOperationException("Simulated database failure.");
            return base.ReaderExecutingAsync(command, eventData, result, ct);
        }
    }

    public HttpClient ClientFor(string oid, string scope = "access_as_user")
    {
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = Audience,
            Subject = new ClaimsIdentity([new("oid", oid), new("scp", scope), new("name", "Test User")]),
            SigningCredentials = new SigningCredentials(Key, SecurityAlgorithms.HmacSha256),
        });
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    /// <summary>Test database as <see cref="AllowedOid"/>; use IgnoreQueryFilters() to see other users' rows.</summary>
    public PocketLedgerDbContext OpenDb() => new(
        new DbContextOptionsBuilder<PocketLedgerDbContext>().UseSqlServer(ConnectionString).Options,
        new FixedUser(AllowedOid));

    /// <summary>Inserts a transaction for <see cref="AllowedOid"/> directly, bypassing the API rules.</summary>
    public async Task<Guid> AddTransactionAsync(Guid accountId, Guid categoryId, decimal amount,
        DateOnly? date = null, bool deleted = false, TransactionType type = TransactionType.Expense)
    {
        await using var db = OpenDb();
        var txn = new Transaction
        {
            Type = type, AccountId = accountId, CategoryId = categoryId, Amount = amount,
            TxnDate = date ?? Today, TxnTime = new TimeOnly(12, 0),
        };
        if (deleted) txn.Trash(DateTime.UtcNow);
        db.Transactions.Add(txn);
        await db.SaveChangesAsync();
        return txn.Id;
    }

    /// <summary>Inserts a bank account for <see cref="AllowedOid"/> directly.</summary>
    public async Task<Guid> CreateAccountAsync()
    {
        await using var db = OpenDb();
        var account = new Account { Type = AccountType.Bank };
        account.Rename($"Bank {Guid.NewGuid():N}");
        db.Accounts.Add(account);
        await db.SaveChangesAsync();
        return account.Id;
    }

    /// <summary>Inserts a category for <see cref="AllowedOid"/> directly.</summary>
    public async Task<Guid> CreateCategoryAsync(CategoryKind kind = CategoryKind.Expense)
    {
        await using var db = OpenDb();
        var category = new Category { Kind = kind, Icon = "coffee", Color = "#ea580c" };
        category.Rename($"Category {Guid.NewGuid():N}");
        db.Categories.Add(category);
        await db.SaveChangesAsync();
        return category.Id;
    }

    /// <summary>Ledger "today" (Asia/Bangkok), as the API computes it.</summary>
    public static DateOnly Today => new Core.LedgerClock(TimeProvider.System).Today;

    public override async ValueTask DisposeAsync()
    {
        await using (var db = OpenDb()) await db.Database.EnsureDeletedAsync();
        await base.DisposeAsync();
    }

    private sealed class FixedUser(string userId) : ICurrentUser
    {
        public string UserId => userId;
    }
}
