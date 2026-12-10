using Microsoft.AspNetCore.Authentication;
using ModelContextProtocol.AspNetCore.Authentication;
using ModelContextProtocol.Authentication;
using PocketLedger.Api.Auth;

namespace PocketLedger.Api.Mcp;

/// <summary>Section <c>McpServer</c> (spec §6.1). Read once at startup; off registers nothing.</summary>
public sealed class McpServerOptions
{
    public const string Section = "McpServer";

    public bool Enabled { get; set; }
    /// <summary>The public URL of the endpoint, e.g. https://&lt;api&gt;/mcp.</summary>
    public string ResourceUrl { get; set; } = string.Empty;
    /// <summary>The API scope Claude asks for, e.g. api://&lt;client-id&gt;/access_as_user.</summary>
    public string Scope { get; set; } = string.Empty;
}

/// <summary>
/// The MCP connector for Claude (docs/MCP-HANDOFF.md). Tokens are still read by the JWT bearer scheme and checked by the
/// fallback allow-list policy; the MCP scheme only adds the public metadata document and the 401 that points to it.
/// </summary>
public static class PocketLedgerMcp
{
    public const string Path = "/mcp";

    public static IServiceCollection AddPocketLedgerMcp(this IServiceCollection services, IConfiguration configuration)
    {
        var options = GetOptions(configuration);
        if (!options.Enabled) return services;

        if (!Uri.TryCreate(options.ResourceUrl, UriKind.Absolute, out var resource) || string.IsNullOrWhiteSpace(options.Scope))
            throw new InvalidOperationException("McpServer:ResourceUrl and McpServer:Scope are required when McpServer:Enabled is true.");

        var authority = configuration.GetSection(AuthOptions.Section).Get<AuthOptions>()?.Authority ?? string.Empty;
        services.AddAuthentication()
            .AddMcp(mcp => mcp.ResourceMetadata = new ProtectedResourceMetadata
            {
                Resource = resource.ToString(),
                AuthorizationServers = [AuthSetup.ResolveIssuer(authority)],
                ScopesSupported = [options.Scope.Trim()],
            });
        // App-wide: every 401 (REST too) now names the metadata document. Status codes are unchanged.
        services.Configure<AuthenticationOptions>(auth => auth.DefaultChallengeScheme = McpAuthenticationDefaults.AuthenticationScheme);

        services.AddMcpServer()
            .WithHttpTransport(transport => transport.Stateless = true)
            .WithTools<PocketLedgerMcpTools>();
        return services;
    }

    /// <summary>No policy of its own: the fallback policy (allow-list + scope) covers it.</summary>
    public static WebApplication MapPocketLedgerMcp(this WebApplication app)
    {
        if (GetOptions(app.Configuration).Enabled) app.MapMcp(Path);
        return app;
    }

    private static McpServerOptions GetOptions(IConfiguration configuration) =>
        configuration.GetSection(McpServerOptions.Section).Get<McpServerOptions>() ?? new McpServerOptions();
}
