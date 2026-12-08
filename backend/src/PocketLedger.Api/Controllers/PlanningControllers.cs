using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/templates")]
public sealed class TemplatesController(TemplateService templates) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<TemplateDto>> List(CancellationToken ct) => templates.ListAsync(ct);

    [HttpPost]
    public async Task<ActionResult<TemplateDto>> Create(SaveTemplateRequest request, CancellationToken ct)
    {
        var template = await templates.CreateAsync(request, ct);
        return Created($"/api/templates/{template.Id}", template);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await templates.DeleteAsync(id, ct);
        return NoContent();
    }
}

/// <summary>Saving a rule also creates its occurrences that are already due.</summary>
[ApiController]
[Route("api/recurring")]
public sealed class RecurringController(RecurringService recurring) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<RecurringDto>> List(CancellationToken ct) => recurring.ListAsync(ct);

    [HttpPost]
    public async Task<ActionResult<RecurringDto>> Create(SaveRecurringRequest request, CancellationToken ct)
    {
        var rule = await recurring.CreateAsync(request, ct);
        return Created($"/api/recurring/{rule.Id}", rule);
    }

    [HttpPut("{id:guid}")]
    public Task<RecurringDto> Update(Guid id, SaveRecurringRequest request, CancellationToken ct) => recurring.UpdateAsync(id, request, ct);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await recurring.DeleteAsync(id, ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/budgets")]
public sealed class BudgetsController(BudgetService budgets) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<BudgetDto>> List(CancellationToken ct) => budgets.ListAsync(ct);

    /// <summary>Replaces all budgets; a category left out has none.</summary>
    [HttpPut]
    public Task<IReadOnlyList<BudgetDto>> Replace(IReadOnlyList<BudgetDto> request, CancellationToken ct) => budgets.ReplaceAsync(request, ct);
}
