using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Options;
using PocketLedger.Api.Controllers;

namespace PocketLedger.Api.Tests;

public sealed class AuthTests : IClassFixture<TestApp>
{
    private readonly TestApp _app;

    public AuthTests(TestApp app) => _app = app;

    [Fact]
    public async Task Me_without_token_returns_401()
    {
        var response = await _app.CreateClient().GetAsync("/api/me");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Me_for_allow_listed_oid_returns_200()
    {
        var me = await _app.ClientFor(TestApp.AllowedOid).GetFromJsonAsync<MeResponse>("/api/me", _app.Json);
        Assert.Equal(TestApp.AllowedOid, me!.ObjectId);
        Assert.Equal("Test User", me.Name);
    }

    [Fact]
    public async Task Me_for_other_oid_returns_403()
    {
        var response = await _app.ClientFor("99999999-9999-9999-9999-999999999999").GetAsync("/api/me");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Me_without_api_scope_returns_403()
    {
        var response = await _app.ClientFor(TestApp.AllowedOid, scope: "User.Read").GetAsync("/api/me");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Health_is_anonymous()
    {
        var response = await _app.CreateClient().GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public void Api_refuses_to_start_with_empty_auth_section()
    {
        using var app = new TestApp(new Dictionary<string, string?>());
        var error = Assert.Throws<OptionsValidationException>(() => app.CreateClient());
        Assert.Contains("Auth:AllowedObjectIds", error.Message);
    }
}


