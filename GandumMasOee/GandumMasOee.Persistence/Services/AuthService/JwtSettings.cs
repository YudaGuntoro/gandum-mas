namespace GandumMasOee.Persistence.Services.AuthService;

public class JwtSettings
{
    public string Issuer { get; set; } = "GandumMasOee";
    public string Audience { get; set; } = "GandumMasOee.Frontend";
    public string SigningKey { get; set; } = string.Empty;
    public int ExpiresHours { get; set; } = 8;
}
