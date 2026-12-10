using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace PocketLedger.Api.Auth;

public static class AuthSetup
{
    public const string ObjectIdClaim = "oid";
    private const string ObjectIdClaimLong = "http://schemas.microsoft.com/identity/claims/objectidentifier";

    // Personal Microsoft account tokens are issued by this tenant, not by "/consumers".
    private const string ConsumersIssuer =
        "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0";

    public static string? GetObjectId(this ClaimsPrincipal user) =>
        user.FindFirstValue(ObjectIdClaim) ?? user.FindFirstValue(ObjectIdClaimLong);

    /// <summary>The issuer tokens carry, which is also what MCP clients are told to sign in at.</summary>
    public static string ResolveIssuer(string authority) =>
        authority.Contains("/consumers", StringComparison.OrdinalIgnoreCase) ? ConsumersIssuer : authority;

    public static IServiceCollection AddPocketLedgerAuth(this IServiceCollection services, IConfiguration configuration)
    {
        var section = configuration.GetSection(AuthOptions.Section);
        services.AddOptions<AuthOptions>().Bind(section).ValidateOnStart();
        services.AddSingleton<IValidateOptions<AuthOptions>, AuthOptionsValidator>();

        var auth = section.Get<AuthOptions>() ?? new AuthOptions();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.Authority = ResolveIssuer(auth.Authority);
                options.TokenValidationParameters.ValidAudiences = [auth.Audience, auth.ClientId];
                options.MapInboundClaims = false;
            });

        // Fallback policy: every endpoint requires an allow-listed user unless it opts out with AllowAnonymous.
        services.AddAuthorization(options =>
            options.FallbackPolicy = new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .AddRequirements(new AllowListedRequirement())
                .Build());
        services.AddSingleton<IAuthorizationHandler, AllowListedHandler>();

        return services;
    }
}

public sealed class AllowListedRequirement : IAuthorizationRequirement;

public sealed class AllowListedHandler(IOptions<AuthOptions> options) : AuthorizationHandler<AllowListedRequirement>
{
    public const string AccessScope = "access_as_user";

    private readonly HashSet<string> _allowed = new(options.Value.AllowedObjectIds, StringComparer.OrdinalIgnoreCase);

    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, AllowListedRequirement requirement)
    {
        var oid = context.User.GetObjectId();
        var scopes = context.User.FindFirst("scp")?.Value.Split(' ') ?? [];
        if (oid is not null && _allowed.Contains(oid) && scopes.Contains(AccessScope)) context.Succeed(requirement);
        return Task.CompletedTask;
    }
}
