using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using GandumMasOee.Persistence.Services.AuthService;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace GandumMasOee.WebAPI.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController(IAuthService service, IWebHostEnvironment environment, GandumMasOeeDbContext db) : ApiControllerBase
{
    [AllowAnonymous, HttpPost("login"), EnableRateLimiting("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (request.Username?.Length > 80 || request.Password?.Length > 1024)
            return ApiUnauthorized("Invalid username or password.");
        try
        {
            var session = await service.LoginAsync(request);
            Response.Cookies.Append("gm_session", session.AccessToken, new CookieOptions
            {
                HttpOnly = true, Secure = !environment.IsDevelopment() || Request.IsHttps,
                SameSite = SameSiteMode.Strict, Path = "/", Expires = new DateTimeOffset(session.ExpiresAt, TimeSpan.Zero), IsEssential = true
            });
            return ApiOk(new { expires_at = session.ExpiresAt, user = session.User }, "Login successful");
        }
        catch (UnauthorizedAccessException) { return ApiUnauthorized("Invalid username or password."); }
        catch (Exception ex) { return ApiBadRequest(ex); }
    }

    [Authorize, HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var sessionId = User.FindFirstValue(JwtRegisteredClaimNames.Jti);
        var session = await db.UserSessions.SingleOrDefaultAsync(x => x.SessionId == sessionId);
        if (session != null) { session.RevokedAt = DateTime.UtcNow; await db.SaveChangesAsync(); }
        Response.Cookies.Delete("gm_session", new CookieOptions { HttpOnly = true, Secure = !environment.IsDevelopment() || Request.IsHttps, SameSite = SameSiteMode.Strict, Path = "/" });
        return ApiOk(new { }, "Signed out");
    }
}
