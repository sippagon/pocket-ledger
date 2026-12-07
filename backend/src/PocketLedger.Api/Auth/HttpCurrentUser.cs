using PocketLedger.Domain;

namespace PocketLedger.Api.Auth;

/// <summary>The token's oid. Every data endpoint sits behind the allow-list policy, which already requires it.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    public string UserId => accessor.HttpContext?.User.GetObjectId()
        ?? throw new InvalidOperationException("No signed-in user on this request.");
}
