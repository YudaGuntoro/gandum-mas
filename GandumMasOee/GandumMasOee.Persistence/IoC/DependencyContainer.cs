using GandumMasOee.Persistence.Services.AuthService;
using Microsoft.Extensions.DependencyInjection;

namespace GandumMasOee.Persistence.IoC;

public static class DependencyContainer
{
    public static void AddIoCService(this IServiceCollection services)
    {
        services.AddScoped<IAuthService, AuthService>();
    }
}
