using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/settings")]
public sealed class SettingsController(SettingsService settings) : ControllerBase
{
    [HttpPut]
    public Task<SettingsDto> Update(UpdateSettingsRequest request, CancellationToken ct) => settings.UpdateAsync(request, ct);
}
