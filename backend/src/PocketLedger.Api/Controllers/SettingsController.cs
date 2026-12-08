using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/settings")]
public sealed class SettingsController(SettingsService settings) : ControllerBase
{
    [HttpPut]
    public Task<SettingsDto> Update(UpdateSettingsRequest request, CancellationToken ct) => settings.UpdateAsync(request, ct);

    /// <summary>Deletes all of the user's data and starts over with the defaults. The UI asks for a typed confirmation first.</summary>
    [HttpPost("reset")]
    public Task<SettingsDto> Reset(CancellationToken ct) => settings.ResetAsync(ct);
}
