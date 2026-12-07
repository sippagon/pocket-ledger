using System.Net.Http.Headers;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace PocketLedger.Api.Tests;

/// <summary>
/// Runs the real API with a local signing key in place of Microsoft's, so tests can mint tokens.
/// </summary>
public sealed class TestApp : WebApplicationFactory<Program>
{
    private readonly Dictionary<string, string?> _auth;

    public TestApp() : this(ValidAuth) { }

    internal TestApp(Dictionary<string, string?> auth) => _auth = auth; // internal: xUnit fixtures allow one public ctor

    public const string AllowedOid = "11111111-1111-1111-1111-111111111111";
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
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing"); // never load appsettings.Development.json
        foreach (var (key, value) in _auth) builder.UseSetting(key, value);

        builder.ConfigureTestServices(services =>
            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, o =>
            {
                o.ConfigurationManager = null; // no metadata download from Microsoft
                o.TokenValidationParameters.ValidIssuer = Issuer;
                o.TokenValidationParameters.IssuerSigningKey = Key;
            }));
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
}
