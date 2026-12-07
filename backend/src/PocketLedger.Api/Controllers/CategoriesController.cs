using Microsoft.AspNetCore.Mvc;
using PocketLedger.Core;
using PocketLedger.Domain;

namespace PocketLedger.Api.Controllers;

[ApiController]
[Route("api/categories")]
public sealed class CategoriesController(CategoryService categories) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<CategoryDto>> List(CategoryKind? kind, bool includeArchived, CancellationToken ct) =>
        categories.ListAsync(kind, includeArchived, ct);

    [HttpPost]
    public async Task<IActionResult> Create(SaveCategoryRequest request, CancellationToken ct)
    {
        var id = await categories.CreateAsync(request, ct);
        return Created($"/api/categories/{id}", new { id });
    }

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, SaveCategoryRequest request, CancellationToken ct)
    {
        await categories.UpdateAsync(id, request, ct);
        return NoContent();
    }

    [HttpPut("order")]
    public async Task<IActionResult> Reorder(IReadOnlyList<CategoryOrder> order, CancellationToken ct)
    {
        await categories.ReorderAsync(order, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/archive")]
    public async Task<IActionResult> Archive(Guid id, CancellationToken ct)
    {
        await categories.ArchiveAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/unarchive")]
    public async Task<IActionResult> Unarchive(Guid id, CancellationToken ct)
    {
        await categories.UnarchiveAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/merge")]
    public Task<MergeResult> Merge(Guid id, MergeRequest request, CancellationToken ct) =>
        categories.MergeAsync(id, request.TargetId, ct);

    /// <summary>409 when in use (trashed rows count) or a system category: archive or merge instead.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await categories.DeleteAsync(id, ct);
        return NoContent();
    }
}
