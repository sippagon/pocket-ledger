using System.Text.Json.Serialization;
using PocketLedger.Api.Auth;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddPocketLedgerAuth(builder.Configuration);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddPocketLedgerInfrastructure(builder.Configuration);
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();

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

// Anonymous and DB-free: the SPA pings it at boot to wake a cold App Service while sign-in runs.
app.MapGet("/api/health", () => Results.Ok()).AllowAnonymous();

app.Run();
