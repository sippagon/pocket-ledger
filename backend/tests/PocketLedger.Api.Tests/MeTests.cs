using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Api.Controllers;
using PocketLedger.Core;
using PocketLedger.Domain;
using PocketLedger.Infrastructure;

namespace PocketLedger.Api.Tests;

public sealed class MeTests(TestApp app) : IClassFixture<TestApp>
{
    [Fact]
    public async Task First_me_creates_default_settings_once()
    {
        var client = app.ClientFor(TestApp.AllowedOid);
        var first = await client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);
        await client.GetFromJsonAsync<MeResponse>("/api/me", app.Json);

        Assert.Equal(new SettingsDto("THB", DayOfWeek.Monday, 1, Theme.System, "en-US"), first!.Settings);
        await using var db = app.OpenDb();
        Assert.Equal(1, await db.UserSettings.IgnoreQueryFilters().CountAsync(s => s.UserId == TestApp.AllowedOid));
    }

    [Fact]
    public async Task Each_user_gets_their_own_settings_row()
    {
        await app.ClientFor(TestApp.AllowedOid).GetFromJsonAsync<MeResponse>("/api/me", app.Json);
        await app.ClientFor(TestApp.OtherAllowedOid).GetFromJsonAsync<MeResponse>("/api/me", app.Json);

        await using var db = app.OpenDb();
        var owners = await db.UserSettings.IgnoreQueryFilters().Select(s => s.UserId).ToListAsync();
        Assert.Contains(TestApp.AllowedOid, owners);
        Assert.Contains(TestApp.OtherAllowedOid, owners);
        // The filtered view only ever shows the current user's row.
        Assert.Equal(TestApp.AllowedOid, (await db.UserSettings.SingleAsync()).UserId);
    }

    [Fact]
    public async Task Every_entity_is_filtered_by_user()
    {
        await using var db = app.OpenDb();
        var unfiltered = db.Model.GetEntityTypes()
            .Where(t => typeof(Entity).IsAssignableFrom(t.ClrType)
                && t.GetDeclaredQueryFilters().All(f => f.Key != PocketLedgerDbContext.UserFilter))
            .Select(t => t.ClrType.Name);
        Assert.Empty(unfiltered);
    }
}



