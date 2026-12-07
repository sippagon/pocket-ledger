using Microsoft.Extensions.Options;

namespace PocketLedger.Api.Auth;

public sealed class AuthOptions
{
    public const string Section = "Auth";

    public string ClientId { get; set; } = string.Empty;
    public string Authority { get; set; } = string.Empty;
    public string Audience { get; set; } = string.Empty;
    public string[] AllowedObjectIds { get; set; } = [];
}

/// <summary>Fails startup when the Auth section is missing or incomplete, so the API never runs open (§7.6).</summary>
public sealed class AuthOptionsValidator : IValidateOptions<AuthOptions>
{
    public ValidateOptionsResult Validate(string? name, AuthOptions o)
    {
        List<string> errors = [];
        if (string.IsNullOrWhiteSpace(o.ClientId)) errors.Add("Auth:ClientId is required.");
        if (string.IsNullOrWhiteSpace(o.Authority)) errors.Add("Auth:Authority is required.");
        if (string.IsNullOrWhiteSpace(o.Audience)) errors.Add("Auth:Audience is required.");
        if (!o.AllowedObjectIds.Any(id => !string.IsNullOrWhiteSpace(id)))
            errors.Add("Auth:AllowedObjectIds must contain at least one object id.");

        return errors.Count == 0 ? ValidateOptionsResult.Success : ValidateOptionsResult.Fail(errors);
    }
}
