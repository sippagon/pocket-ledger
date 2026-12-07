using Microsoft.AspNetCore.Mvc;
using PocketLedger.Api.Auth;

namespace PocketLedger.Api.Controllers;

public sealed record MeResponse(string ObjectId, string? Name, string? Email);

[ApiController]
[Route("api/me")]
public sealed class MeController : ControllerBase
{
    [HttpGet]
    public MeResponse Get() => new(
        User.GetObjectId()!, // the allow-list policy has already required it
        User.FindFirst("name")?.Value,
        User.FindFirst("preferred_username")?.Value ?? User.FindFirst("email")?.Value);
}
