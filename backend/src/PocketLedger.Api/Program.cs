using System.Text.Json.Serialization;
using PocketLedger.Api.Auth;
using PocketLedger.Api.Infrastructure;
using PocketLedger.Api.Mcp;
using PocketLedger.Core;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddPocketLedgerAuth(builder.Configuration);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddPocketLedgerInfrastructure(builder.Configuration);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<LedgerClock>();
builder.Services.AddScoped<UserProvisioning>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<CategoryService>();
builder.Services.AddScoped<TransactionService>();
builder.Services.AddScoped<SettingsService>();
builder.Services.AddScoped<SummaryService>();
builder.Services.AddScoped<ExportService>();
builder.Services.AddScoped<PocketLedger.Core.Import.ImportService>();
builder.Services.AddScoped<TemplateService>();
builder.Services.AddScoped<RecurringService>();
builder.Services.AddScoped<BudgetService>();
builder.Services.AddScoped<NameLookup>();
builder.Services.AddControllers()
    .AddJsonOptions(o =>
    {
        // A request body must carry every constructor parameter without a default (missing → 400, not a zero value).
        o.JsonSerializerOptions.RespectRequiredConstructorParameters = true;
        o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter(allowIntegerValues: false));
        o.JsonSerializerOptions.Converters.Add(new MoneyJsonConverter());
    });
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<RuleExceptionHandler>();
builder.Services.AddOpenApi();
builder.Services.AddPocketLedgerMcp(builder.Configuration);

const string CorsPolicy = "Frontend";
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? ["http://localhost:5173"];
builder.Services.AddCors(o => o.AddPolicy(CorsPolicy, p => p
    .WithOrigins(corsOrigins)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .WithExposedHeaders("Content-Disposition", "ETag")));

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
if (app.Environment.IsDevelopment()) app.MapOpenApi().AllowAnonymous();

app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapPocketLedgerMcp();

// Anonymous and DB-free: the SPA pings it at boot to wake a cold App Service while sign-in runs.
app.MapGet("/api/health", () => Results.Ok()).AllowAnonymous();

app.Run();
