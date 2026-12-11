using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.Services.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace GandumMasOee.Persistence.Services.AuthService;

public class AuthService : IAuthService
{
    private readonly GandumMasOeeDbContext _db;
    private readonly JwtSettings _jwtSettings;

    public AuthService(GandumMasOeeDbContext db, IOptions<JwtSettings> jwtOptions)
    {
        _db = db;
        _jwtSettings = jwtOptions.Value;
    }

    public async Task<LoginResponse> LoginAsync(LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            throw new UnauthorizedAccessException("Invalid username or password.");
        }

        var username = request.Username.Trim();
        var user = await _db.Users.FirstOrDefaultAsync(x => x.Username == username);
        // Always run PBKDF2 to reduce username enumeration through timing.
        const string dummySalt = "AAAAAAAAAAAAAAAAAAAAAA==";
        const string dummyHash = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
        var validPassword = AuthPasswordHasher.VerifyPassword(request.Password, user?.PasswordSalt ?? dummySalt, user?.PasswordHash ?? dummyHash);
        if (user == null || !validPassword)
        {
            throw new UnauthorizedAccessException("Invalid username or password.");
        }

        if (user.Status != AppUserStatus.ACTIVE)
        {
            throw new UnauthorizedAccessException("Invalid username or password.");
        }

        var loginAt = DateTime.UtcNow;
        var expiresAt = loginAt.AddHours(_jwtSettings.ExpiresHours);
        var sessionId = Guid.NewGuid().ToString("N");
        _db.UserSessions.Add(new UserSession { SessionId = sessionId, UserId = user.Id, ExpiresAt = expiresAt });
        user.LastLoginAt = loginAt;
        user.UpdatedAt = loginAt;
        await _db.SaveChangesAsync();

        return new LoginResponse
        {
            AccessToken = CreateJwt(user, sessionId, loginAt, expiresAt),
            TokenType = "Bearer",
            ExpiresAt = expiresAt,
            User = ToResponse(user)
        };
    }

    private string CreateJwt(AppUser user, string sessionId, DateTime issuedAt, DateTime expiresAt)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwtSettings.SigningKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, sessionId),
            new(JwtRegisteredClaimNames.Iat, new DateTimeOffset(issuedAt).ToUnixTimeSeconds().ToString(), ClaimValueTypes.Integer64),
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new(ClaimTypes.Role, user.Role.ToString()),
            new("username", user.Username),
            new("full_name", user.FullName),
            new("role", user.Role.ToString())
        };

        if (!string.IsNullOrWhiteSpace(user.Email))
        {
            claims.Add(new Claim(ClaimTypes.Email, user.Email));
            claims.Add(new Claim(JwtRegisteredClaimNames.Email, user.Email));
        }

        var token = new JwtSecurityToken(
            issuer: _jwtSettings.Issuer,
            audience: _jwtSettings.Audience,
            claims: claims,
            notBefore: issuedAt,
            expires: expiresAt,
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static UserResponse ToResponse(AppUser user)
    {
        return new UserResponse
        {
            Id = user.Id,
            Username = user.Username,
            FullName = user.FullName,
            Email = user.Email,
            Phone = user.Phone,
            Role = user.Role,
            Status = user.Status,
            LastLoginAt = user.LastLoginAt,
            CreatedAt = user.CreatedAt,
            UpdatedAt = user.UpdatedAt
        };
    }
}
