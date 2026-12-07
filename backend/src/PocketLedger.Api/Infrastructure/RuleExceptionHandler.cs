using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using PocketLedger.Core;

namespace PocketLedger.Api.Infrastructure;

/// <summary>
/// Maps <see cref="RuleException"/> to RFC 7807 Problem Details. A stale If-Match becomes a 412; a unique-index or
/// foreign-key violation (a race the service's pre-check missed, e.g. a double submit) a 409. Anything else stays a
/// 500 with no details.
/// </summary>
public sealed class RuleExceptionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var (status, detail) = exception switch
        {
            RuleException rule => (rule.Status, rule.Message),
            DbUpdateConcurrencyException =>
                (StatusCodes.Status412PreconditionFailed, "Changed somewhere else since you opened it. Reload and try again."),
            DbUpdateException { InnerException: SqlException { Number: 2601 or 2627 or 547 } } =>
                (StatusCodes.Status409Conflict, "This conflicts with a change made at the same time. Reload and try again."),
            _ => (0, null),
        };
        if (detail is null) return false;
        context.Response.StatusCode = status;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = new ProblemDetails { Status = status, Detail = detail },
        });
    }
}
