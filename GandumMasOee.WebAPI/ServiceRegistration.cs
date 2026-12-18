using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Threading.RateLimiting;
using GandumMasOee.Domain.Auth;
using GandumMasOee.WebAPI.Oee;
using System.Text;
using System.Text.Json.Serialization;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.IoC;
using GandumMasOee.Persistence.Services.AuthService;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

namespace GandumMasOee.WebAPI;

public static class ServiceRegistration
{
    public static void AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var jwtSettings = configuration.GetSection("Jwt").Get<JwtSettings>() ?? new JwtSettings();
        if (string.IsNullOrWhiteSpace(jwtSettings.SigningKey) || Encoding.UTF8.GetByteCount(jwtSettings.SigningKey) < 32)
            throw new InvalidOperationException("Configure Jwt:SigningKey with at least 32 bytes using environment variables or user secrets.");
        if (string.IsNullOrWhiteSpace(jwtSettings.Issuer) || string.IsNullOrWhiteSpace(jwtSettings.Audience) || jwtSettings.ExpiresHours is < 1 or > 24)
            throw new InvalidOperationException("Configure a JWT issuer, audience and expiration between 1 and 24 hours.");
        services.Configure<JwtSettings>(configuration.GetSection("Jwt"));

        services.AddControllers()
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
            });

        services.AddEndpointsApiExplorer();
        var trustedProxies = configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [];
        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.KnownNetworks.Clear(); options.KnownProxies.Clear();
            foreach (var proxy in trustedProxies)
            {
                if (!IPAddress.TryParse(proxy, out var address)) throw new InvalidOperationException("Invalid trusted proxy IP address.");
                options.KnownProxies.Add(address);
            }
        });


        services.AddSwaggerGen(c =>
        {
            c.SwaggerDoc("v1", new OpenApiInfo { Title = "Gandum Mas Kencana API", Version = "v1" });
            c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
            {
                Description = "JWT Authorization header. Example: Bearer {token}",
                Name = "Authorization",
                In = ParameterLocation.Header,
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT"
            });
            c.AddSecurityRequirement(new OpenApiSecurityRequirement
            {
                {
                    new OpenApiSecurityScheme
                    {
                        Reference = new OpenApiReference
                        {
                            Type = ReferenceType.SecurityScheme,
                            Id = "Bearer"
                        }
                    },
                    Array.Empty<string>()
                }
            });
        });

        var allowedOrigins = (configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
            .Where(origin => !string.IsNullOrWhiteSpace(origin))
            .ToArray();
        services.AddCors(options =>
        {
            options.AddDefaultPolicy(policy =>
            {
                if (allowedOrigins.Length > 0)
                    policy.WithOrigins(allowedOrigins).WithMethods("GET", "POST", "PUT", "DELETE")
                        .WithHeaders("Content-Type", "X-Requested-With", "Authorization").WithExposedHeaders("X-Request-ID").AllowCredentials();
            });
        });

        services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
                options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
            })
            .AddJwtBearer(options =>
            {
                options.RequireHttpsMetadata = false;
                options.SaveToken = false;
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        // Public health/login endpoints must not depend on a previous session's database lookup.
                        if (context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<IAllowAnonymous>() is not null)
                        {
                            context.NoResult();
                            return Task.CompletedTask;
                        }
                        // Browser sessions use an HttpOnly cookie; non-browser clients may use Bearer tokens.
                        if (string.IsNullOrEmpty(context.Token) && context.Request.Cookies.TryGetValue("gm_session", out var cookie))
                            context.Token = cookie;
                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        var idValue = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                        var role = context.Principal?.FindFirstValue(ClaimTypes.Role);
                        if (!int.TryParse(idValue, out var id)) { context.Fail("Invalid session"); return; }
                        var db = context.HttpContext.RequestServices.GetRequiredService<GandumMasOeeDbContext>();
                        var user = await db.Users.AsNoTracking().Where(x => x.Id == id)
                            .Select(x => new { x.Status, x.Role }).SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                        var sessionId = context.Principal?.FindFirstValue(JwtRegisteredClaimNames.Jti);
                        var activeSession = sessionId is not null && await db.UserSessions.AsNoTracking().AnyAsync(
                            x => x.SessionId == sessionId && x.UserId == id && x.RevokedAt == null && x.ExpiresAt > DateTime.UtcNow,
                            context.HttpContext.RequestAborted);
                        if (user is null || user.Status != AppUserStatus.ACTIVE || user.Role.ToString() != role || !activeSession)
                            context.Fail("Session no longer valid");
                    }
                };
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = jwtSettings.Issuer,
                    ValidateAudience = true,
                    ValidAudience = jwtSettings.Audience,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSettings.SigningKey)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                    NameClaimType = ClaimTypes.Name,
                    RoleClaimType = ClaimTypes.Role
                };
            });

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy("login", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });

        services.AddAuthorization(options =>
        {
            var authenticatedPolicy = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
                .RequireAuthenticatedUser()
                .Build();

            options.DefaultPolicy = authenticatedPolicy;
            options.FallbackPolicy = authenticatedPolicy;
        });

        var connectionString = configuration.GetConnectionString("DefaultConnection");
        if (string.IsNullOrWhiteSpace(connectionString)) throw new InvalidOperationException("Configure ConnectionStrings:DefaultConnection before starting the API.");
        services.AddDbContext<GandumMasOeeDbContext>(options =>
        {
            options.UseMySql(connectionString, new MySqlServerVersion(new Version(8, 0, 34)));
        });

        services.AddDbContext<OeeContext>(options => options.UseMySql(connectionString, new MySqlServerVersion(new Version(8, 0, 34))));
        services.AddScoped<IOeeRepository, OeeRepository>();
        services.AddScoped<OeeService>();
        services.AddHttpContextAccessor();
        services.AddScoped<IWorkflowRepository, WorkflowRepository>();
        services.AddScoped<IMaintenanceRepository, MaintenanceRepository>();
        services.AddScoped<MaintenanceService>();
        services.AddScoped<WorkflowService>();
        services.AddIoCService();
    }

    public static void UseGandumMasOeeApiPipeline(this WebApplication app)
    {
        app.Use(ApiFailureHandling.Invoke);

        if ((app.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? []).Length > 0)
            app.UseForwardedHeaders();
        if (!app.Environment.IsDevelopment()) app.UseHsts();
        app.Use(async (context, next) =>
        {
            context.Response.Headers.XContentTypeOptions = "nosniff";
            context.Response.Headers["X-Frame-Options"] = "DENY";
            context.Response.Headers["Referrer-Policy"] = "no-referrer";
            context.Response.Headers.CacheControl = "no-store";
            // Cookie-authenticated writes require an explicit browser origin and a non-simple header.
            if (!HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method)
                && !HttpMethods.IsOptions(context.Request.Method)
                && (context.Request.Cookies.ContainsKey("gm_session") || context.Request.Path.StartsWithSegments("/api/auth/login"))
                && context.Request.Headers.ContainsKey("Origin"))
            {
                var origin = context.Request.Headers.Origin.ToString();
                var origins = app.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
                if (!origins.Contains(origin, StringComparer.OrdinalIgnoreCase) || context.Request.Headers["X-Requested-With"] != "XMLHttpRequest")
                { context.Response.StatusCode = StatusCodes.Status403Forbidden; return; }
            }
            else if (!HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method)
                && !HttpMethods.IsOptions(context.Request.Method) && context.Request.Cookies.ContainsKey("gm_session")
                && !context.Request.Headers.ContainsKey("Origin"))
            { context.Response.StatusCode = StatusCodes.Status403Forbidden; return; }
            await next();
        });

        var swaggerEnabled = app.Environment.IsDevelopment() || app.Configuration.GetValue("Swagger:Enabled", false);
        if (swaggerEnabled)
        {
            app.UseSwagger();
            app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Gandum Mas Kencana API v1"));
        }

        app.UseHttpsRedirection();
        app.UseRouting();
        app.UseCors();
        app.UseRateLimiter();
        app.UseAuthentication();
        app.Use(PageAccessEnforcement.Invoke);
        app.UseAuthorization();
        app.MapGet("/health/live", () => Results.Ok(new { status = "healthy" })).AllowAnonymous();
        app.MapGet("/health/ready", async (OeeContext db, HttpContext context) =>
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            try { return await db.Database.CanConnectAsync(timeout.Token) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503); }
            catch (Exception exception) when (!context.RequestAborted.IsCancellationRequested) { app.Logger.LogWarning("Readiness failed with {ExceptionType}", exception.GetType().Name); return Results.StatusCode(503); }
        }).AllowAnonymous();
        app.MapControllers();
    }
}
