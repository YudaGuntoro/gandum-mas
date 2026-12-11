using GandumMasOee.Domain.Auth;

namespace GandumMasOee.Persistence.Services.AuthService;

public interface IAuthService
{
    Task<LoginResponse> LoginAsync(LoginRequest request);
}
