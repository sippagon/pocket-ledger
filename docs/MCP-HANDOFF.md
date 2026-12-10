# MCP connector for Claude (handoff)

**Source:** Worklog (`sippagon/worklog`), `backend/src/Worklog.Api/Mcp/`.
**For:** any app in the Tempo family (Pocket Ledger, future apps) that wants Claude to read and write its data.

**Goal:** the owner says "log today: standup, then Project X until 6" in Claude (web, desktop, phone or Claude Code)
and the app saves it, with the same rules and the same sign-in as the app's own UI.

**Status (2026-12-10):** code done and tested locally, off by default. **Not yet proven on Azure:** the Claude ↔ Entra
sign-in still has to be tested on the deployed API (see [Risks](#risks)). Copy the design, but run that test before
building many tools.

---

## Architecture

```text
 Claude (web / desktop / phone)          Claude Code
            │  Anthropic's servers call out   │  runs on your PC
            └──────────────┬──────────────────┘
                           │ HTTPS, MCP Streamable HTTP, Authorization: Bearer <Entra token>
                           ▼
 ┌────────────────────────── App's existing API (ASP.NET Core, App Service) ─────────────────────────┐
 │  /.well-known/oauth-protected-resource[/mcp]   public: "sign in at Entra, scope api://…/access_as_user" │
 │  /mcp  ── JWT bearer (existing) ── allow-list policy (existing) ── MCP server (stateless) ── tools │
 │                                                                                    │              │
 │  /api/... controllers (existing, unchanged)                        existing Core services (same rules)│
 └────────────────────────────────────────────────────────────────────────────────────┼──────────────┘
                                                                                      ▼
                                                                                  Azure SQL
 Microsoft Entra (consumers)  ◄── Claude signs the user in here (OAuth code + PKCE), gets tokens for the app's API
```

Design decisions:

| Decision | Why |
|---|---|
| **Remote** MCP inside the existing API, not a separate service | Works in every Claude client; no new host to deploy, pay for or warm up; tools call services in-process. |
| **Streamable HTTP, stateless** (`Stateless = true`) | Free-tier App Service recycles the process; no session to lose. |
| **Same Entra tokens + same allow-list** as the REST API | One security model. Nothing new to trust; `oid` allow-list works unchanged. |
| **Entra directly as the OAuth server** (no broker) | Least code. Claude does OAuth itself; the API only validates tokens. Fallback if it fails: see Risks. |
| **Tools are thin wrappers over Core services** | Validation, holidays, leave rules etc. are identical to the UI. No business logic in the MCP layer. |
| **Writes are retry-safe and never silently overwrite** | Claude may retry after a timeout (cold start). Same content again → `Unchanged`; different → `Conflict` unless `overwrite`. |
| **Off by default** (`McpServer:Enabled`) | Deploying changes nothing until the owner turns it on; turning off is one setting + restart. |

---

## Sign-in flow

1. Claude calls `POST /mcp` without a token.
2. API answers **401** with
   `WWW-Authenticate: Bearer resource_metadata="https://<api>/.well-known/oauth-protected-resource/mcp"`.
3. Claude reads that public document:
   ```json
   { "resource": "https://<api>/mcp",
     "authorization_servers": ["https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0"],
     "scopes_supported": ["api://<app-client-id>/access_as_user"],
     "bearer_methods_supported": ["header"] }
   ```
4. Claude opens the Microsoft sign-in (using the **client ID/secret** you pasted into the connector), the user
   approves, Claude gets an access token + refresh token for the app's API.
5. Every tool call carries `Authorization: Bearer <token>`. The API validates it with the **existing** JWT bearer
   setup (issuer, audience) and the **existing** allow-list policy. Wrong account → 403.
6. Claude refreshes tokens itself; the user signs in again only if access is revoked.

Why the authorization server is the `9188040d…/v2.0` URL and not `consumers/v2.0`: MCP clients check that the
`issuer` in Entra's discovery document equals the server URL they were given. For personal accounts Entra's issuer
is the `9188040d…` tenant, so advertising that URL keeps them equal. Worklog reuses
`JwtAuthorityResolver.Resolve(Auth:Authority)`, which already maps `consumers` to it.

---

## Code (Worklog's, adapt names)

Package: `ModelContextProtocol.AspNetCore` (official C# SDK; Worklog uses 2.4.1).

### Options (`Utility/McpServerOptions.cs`, section `McpServer`)

```csharp
public sealed class McpServerOptions
{
    public bool Enabled { get; set; }
    public string ResourceUrl { get; set; } = string.Empty; // https://<api>/mcp
    public string Scope { get; set; } = string.Empty;       // api://<client-id>/access_as_user
}
```

`appsettings.json`: `"McpServer": { "Enabled": false, "ResourceUrl": "", "Scope": "" }`. Real values only in App
Service settings (`McpServer__Enabled`, `McpServer__ResourceUrl`, `McpServer__Scope`).

### Wiring (`Api/Mcp/WorklogMcp.cs`)

```csharp
public static IServiceCollection AddWorklogMcp(this IServiceCollection services, IConfiguration configuration)
{
    var options = GetOptions(configuration);
    if (!options.Enabled) return services;                       // off: nothing registered

    if (!Uri.TryCreate(options.ResourceUrl, UriKind.Absolute, out var resource) || string.IsNullOrWhiteSpace(options.Scope))
        throw new InvalidOperationException("McpServer:ResourceUrl and McpServer:Scope are required when enabled.");

    var authority = configuration.GetSection(OptionKeys.Auth).Get<AuthOptions>()?.Authority ?? "";

    services.AddAuthentication()                                  // adds a scheme; JWT bearer stays the default
        .AddMcp(mcp => mcp.ResourceMetadata = new ProtectedResourceMetadata
        {
            Resource = resource.ToString(),
            AuthorizationServers = [JwtAuthorityResolver.Resolve(authority)],
            ScopesSupported = [options.Scope.Trim()],
        });

    // Tokens are still read by JWT bearer; only the 401 changes so MCP clients can discover sign-in.
    services.Configure<AuthenticationOptions>(auth =>
        auth.DefaultChallengeScheme = McpAuthenticationDefaults.AuthenticationScheme);

    services.AddMcpServer()
        .WithHttpTransport(transport => transport.Stateless = true)
        .WithTools<WorklogMcpTools>();
    return services;
}

public static WebApplication MapWorklogMcp(this WebApplication app)
{
    if (GetOptions(app.Configuration).Enabled)
        app.MapMcp(ApiRouteConstants.Mcp).RequireAuthorization(AuthConstants.PolicyName); // existing allow-list policy
    return app;
}
```

`Program.cs`: `builder.Services.AddWorklogMcp(builder.Configuration);` and, after `MapControllers`,
`app.MapWorklogMcp();`. `UseAuthentication()` must run before it (it also serves the metadata document).

### Tools (`Api/Mcp/WorklogMcpTools.cs`)

Pattern for every tool: services injected as parameters (resolved from DI, not shown to Claude), dates as
`yyyy-MM-dd` strings, service validation errors turned into tool errors.

```csharp
[McpServerToolType]
public sealed class WorklogMcpTools
{
    [McpServerTool(Name = "get_month", ReadOnly = true)]
    [Description("Lists every day of a month: kind, holiday label, and the saved entry if any. ...")]
    public static Task<WorklogMonth> GetMonth(IWorklogService worklogs, int year, int month, CancellationToken ct) =>
        Run(() => worklogs.GetMonthAsync(year, month, ct));

    [McpServerTool(Name = "log_day")]
    [Description("Saves a working day's entry. ... nothing is saved unless overwrite is true. Ask the user before using overwrite.")]
    public static Task<SaveNewResult> LogDay(IWorklogService worklogs, string date, string timeIn, string timeOut,
        string[]? meetings = null, McpProject[]? projects = null, string? remark = null, bool overwrite = false,
        CancellationToken ct = default)
    {
        var description = WorklogDraftFormatter.Format(meetings, projects?.Select(...)); // app's own text layout
        var request = new SaveWorklogEntryRequest { TimeIn = timeIn, TimeOut = timeOut, Description = description, Remark = remark };
        return Run(() => worklogs.SaveNewAsync(ParseDate(date), request, overwrite, ct));
    }

    private static async Task<T> Run<T>(Func<Task<T>> action)
    {
        try { return await action(); }
        catch (Exception ex) when (ex is ArgumentException or WorklogDraftException)
        { throw new McpException(ex.Message); }                 // Claude sees the real validation message
    }
}
```

Worklog's tools: `get_month`, `log_day`, `mark_leave`, `draft_from_notes`, `get_insights`.

### Retry-safe write (`Core/Services/WorklogService.SaveNewAsync`)

```csharp
public async Task<SaveNewResult> SaveNewAsync(DateOnly date, SaveWorklogEntryRequest request, bool overwrite, CancellationToken ct = default)
{
    var entry = Normalize(date, request);                         // same validation as the UI
    var existing = (await _store.GetAllAsync(ct)).FirstOrDefault(row => row.Date == date);
    if (existing is not null && SameContent(existing, entry)) return new() { Outcome = SaveNewOutcome.Unchanged, Entry = existing };
    if (existing is not null && !overwrite)                    return new() { Outcome = SaveNewOutcome.Conflict,  Entry = existing };
    return new() { Outcome = SaveNewOutcome.Saved, Entry = await SaveAsync(date, request, ct) };
}
```

It lives in Core (not the MCP layer) so it's unit-tested. For another app, apply the same idea to whatever record a
tool creates: find the natural key (date, transaction id, …), compare, and only replace on explicit `overwrite`.

---

## Entra + Claude setup (once per app)

1. The app's **own** API registration exposes a scope (`api://<app-client-id>/access_as_user`). See the portal
   handoff: apps must not share a registration.
2. A **second** registration for the Claude side, e.g. "Worklog Claude connector":
   - Supported accounts: same as the app (personal Microsoft accounts).
   - Platform **Web**, redirect URI = Claude's custom-connector OAuth callback (take it from Claude's connector docs).
   - A **client secret** (note its expiry date).
   - API permissions → My APIs → the app → `access_as_user` (delegated).
   Entra doesn't support the automatic client registration some MCP clients use, so this one is created by hand.
3. App Service settings: `McpServer__Enabled=true`, `McpServer__ResourceUrl=https://<api>/mcp`,
   `McpServer__Scope=api://<app-client-id>/access_as_user`. Restart.
4. Claude → Settings → Connectors → **Add custom connector** → `https://<api>/mcp`; **Advanced settings**: client ID +
   secret from step 2 → Connect → Microsoft sign-in.
   Claude Code: `claude mcp add --transport http <name> https://<api>/mcp`, then `/mcp` to sign in.

No CORS change: Claude calls from servers (or your PC), not from a browser page.

---

## Gotchas

- **Default challenge scheme is app-wide.** When enabled, *every* 401 (REST too) carries the `resource_metadata`
  header. Status codes are unchanged, so SPAs that only check the status are unaffected.
- **One MCP server per app.** `AddMcpServer().WithTools<…>()` registers tools globally: two `MapMcp` endpoints serve
  the **same** tools. Worklog's startup refuses to run with its anonymous timeout POC and the real connector both on.
- **Tool parameters of registered service types are injected, not exposed.** If a service isn't in DI, the SDK
  shows it to Claude as an argument. Check `tools/list` after wiring.
- **Use the app's own formatting for text Claude writes.** Worklog builds descriptions with `WorklogDraftFormatter`
  so Insights can parse them back; don't let the model write free-form text into fields other features parse.
- **When off, `/mcp` answers 401, not 404**: the API's fallback policy requires sign-in for any unknown path.
- **Cold start.** Free App Service sleeps; the first call of the day may be slow. Writes must be retry-safe (above).
  Worklog has a temporary POC to measure Claude's timeout: `ping`, `ping_db`, `wait` at `/mcp/<PathKey>`
  (`Mcp:Enabled`, `docs/DEVELOPMENT.md` → "MCP POC (temporary)"). Remove it after measuring (`git revert 871b999`).

## Risks

| Risk | Sign | Fallback |
|---|---|---|
| Entra rejects Claude's sign-in request (e.g. the `resource` parameter, or scope format) | Connect fails with an `AADSTS…` error | Make the API a small OAuth broker: its own `/authorize`, `/token` (and registration) that send the user to Entra, check the allow-list, and issue the API's own tokens. More code and security-sensitive; decide after the test. |
| Claude's tool timeout shorter than a cold start | First call of the day fails | Keep-warm ping (GitHub Action every 10–15 min in working hours) or Always On (paid plan). |
| Client secret expires | Connector stops working | Calendar reminder; rotate in Entra and update the connector. |

## Checklist for a new app

- [ ] Own Entra API registration + scope; Claude connector registration with Web redirect + secret.
- [ ] `ModelContextProtocol.AspNetCore`; options class + `McpServer` section (off); `AddXxxMcp` / `MapXxxMcp`.
- [ ] Tools are thin wrappers; read-only ones marked `ReadOnly = true`; validation → `McpException`.
- [ ] Every write tool is retry-safe with an explicit `overwrite`; its rule is in Core with unit tests.
- [ ] Throwaway local host check: off → no route; on → 401 with `resource_metadata`; metadata lists Entra + scope;
      `tools/list` shows only real arguments.
- [ ] Deployed test: connector connects, a read tool returns data, another account gets 403.
- [ ] Docs: settings, Entra steps, how to turn off (setting → restart; remove connector; delete the Claude registration).

## Don'ts

- **Don't** expose an MCP endpoint without sign-in once it can touch real data (the POC is timing-only for a reason).
- **Don't** put business rules in the MCP layer; reuse the services so the UI and Claude can't disagree.
- **Don't** let a write tool overwrite silently, or Claude's retries and guesses will replace real entries.
- **Don't** commit client IDs, secrets or allow-list IDs; they live in App Service settings and Entra.
