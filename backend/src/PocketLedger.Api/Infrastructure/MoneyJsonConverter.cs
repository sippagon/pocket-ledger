using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PocketLedger.Api.Infrastructure;

/// <summary>
/// Money travels as strings ("1250.00") so no JSON client turns it into a float (§6). Writes at least
/// two decimals; reads strings or numbers.
/// </summary>
public sealed class MoneyJsonConverter : JsonConverter<decimal>
{
    public override decimal Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        reader.TokenType == JsonTokenType.String
            ? decimal.Parse(reader.GetString()!, NumberStyles.Number, CultureInfo.InvariantCulture)
            : reader.GetDecimal();

    public override void Write(Utf8JsonWriter writer, decimal value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.ToString("0.00##", CultureInfo.InvariantCulture));
}
