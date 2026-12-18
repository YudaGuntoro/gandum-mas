using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.Services.AuthService;
using GandumMasOee.Persistence.Services.Shared;
using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace GandumMasOee.Tests;

// Real HTTP routing, authentication, authorization, CSRF and JSON binding; isolated in-memory databases.
public class ApiPipelineTests : IAsyncLifetime
{
    private WebApplication app = null!;
    private HttpClient client = null!;
    private readonly Dictionary<string, string> tokens = new();
    public async Task InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = "Development" });
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> {
            ["Jwt:SigningKey"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64)),
            ["Jwt:Issuer"] = "audit-tests", ["Jwt:Audience"] = "audit-tests", ["Jwt:ExpiresHours"] = "1",
            ["ConnectionStrings:DefaultConnection"] = "Server=127.0.0.1;Database=unused;",
            ["Cors:AllowedOrigins:0"] = "http://localhost:3000"
        });
        builder.Services.AddInfrastructure(builder.Configuration);
        builder.Services.AddControllers().AddApplicationPart(typeof(MaintenanceRepairsController).Assembly);
        builder.Services.RemoveAll<DbContextOptions<OeeContext>>();
        builder.Services.RemoveAll<DbContextOptions<GandumMasOeeDbContext>>();
        var name = Guid.NewGuid().ToString();
        builder.Services.AddDbContext<OeeContext>(o => o.UseInMemoryDatabase("oee-" + name));
        builder.Services.AddDbContext<GandumMasOeeDbContext>(o => o.UseInMemoryDatabase("auth-" + name));
        app = builder.Build(); app.UseGandumMasOeeApiPipeline();
        app.MapGet("/test/failure", (Func<IResult>)(() => throw new InvalidOperationException("private-db-value"))).AllowAnonymous();
        app.MapGet("/test/unavailable", (Func<IResult>)(() => throw new TimeoutException("private-host-name"))).AllowAnonymous();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<GandumMasOeeDbContext>();
            var salt = AuthPasswordHasher.CreateSalt(); var hash = AuthPasswordHasher.HashPassword("test-password", salt);
            var roles = new[] { "read", "update", "delete", "both", "none", "operator-only", "admin" };
            for (var i = 0; i < roles.Length; i++) {
                var role = roles[i]; var id = i + 1;
                db.AccessRoles.Add(new AccessRole { Id = id, Name = role, BaseRole = AppUserRole.SUPERVISOR });
                if (role != "none") db.AccessRolePages.Add(new AccessRolePage { RoleId = id,
                    PageKey = role == "operator-only" ? "operator" : "maintenance_mttr",
                    CanUpdate = role is "update" or "both" or "operator-only", CanDelete = role is "delete" or "both" });
                db.Users.Add(new AppUser { Id = id, Username = role, FullName = role, Role = role == "admin" ? AppUserRole.ADMIN : AppUserRole.SUPERVISOR,
                    AccessRoleId = id, Status = AppUserStatus.ACTIVE, PasswordSalt = salt, PasswordHash = hash });
            }
            await db.SaveChangesAsync();
            var auth = scope.ServiceProvider.GetRequiredService<IAuthService>();
            foreach (var role in roles) tokens[role] = (await auth.LoginAsync(new LoginRequest { Username = role, Password = "test-password" })).AccessToken;
            var oee = scope.ServiceProvider.GetRequiredService<OeeContext>(); oee.Machines.Add(new Machine { Id = 1, Name = "Test machine" }); await oee.SaveChangesAsync();
        }
        await app.StartAsync(); client = new HttpClient(new HttpClientHandler { UseCookies = false }) { BaseAddress = new Uri(app.Urls.Single()) };
    }
    public async Task DisposeAsync() { client.Dispose(); await app.StopAsync(); await app.DisposeAsync(); }
    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string? role = null, string? body = null)
    {
        using var request = new HttpRequestMessage(method, path);
        if (role != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokens[role]);
        if (body != null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        return await client.SendAsync(request);
    }
    [Fact] public async Task SwaggerAndLogRouteAreAvailable()
    {
        using var response = await client.GetAsync("/swagger/v1/swagger.json"); Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var paths = doc.RootElement.GetProperty("paths"); Assert.True(paths.GetProperty("/api/oee/workflow/logs").TryGetProperty("get", out _));
        Assert.True(paths.GetProperty("/api/oee/maintenance-repairs/work/{id}").TryGetProperty("delete", out _));
        using var logs = await Send(HttpMethod.Get, "/api/oee/workflow/logs", "admin"); Assert.Equal(HttpStatusCode.OK, logs.StatusCode);
    }
    [Theory]
    [InlineData("read", false, false)] [InlineData("update", true, false)] [InlineData("delete", false, true)]
    [InlineData("both", true, true)] [InlineData("none", false, false)] [InlineData("admin", true, true)]
    public async Task MaintenanceGrantsAreIndependent(string role, bool update, bool delete)
    {
        const string path = "/api/oee/maintenance-repairs/work";
        using var read = await Send(HttpMethod.Get, path, role);
        Assert.Equal(role == "none" ? HttpStatusCode.Forbidden : HttpStatusCode.OK, read.StatusCode);
        var body = "{\"machineId\":1,\"startAt\":\"2026-12-18T08:00:00\",\"endAt\":\"2026-12-18T09:00:00\",\"problem\":\"Test\",\"cause\":\"Test\",\"actionTaken\":\"Test\"}";
        using var create = await Send(HttpMethod.Post, path, role, body);
        Assert.Equal(update ? HttpStatusCode.OK : HttpStatusCode.Forbidden, create.StatusCode);
        using var change = await Send(HttpMethod.Put, path + "/999999", role, body);
        Assert.Equal(update ? HttpStatusCode.NotFound : HttpStatusCode.Forbidden, change.StatusCode);
        using var remove = await Send(HttpMethod.Delete, path + "/999999", role);
        Assert.Equal(delete ? HttpStatusCode.NotFound : HttpStatusCode.Forbidden, remove.StatusCode);
        using var removeRepair = await Send(HttpMethod.Delete, "/api/oee/maintenance-repairs/999999", role);
        Assert.Equal(delete ? HttpStatusCode.NotFound : HttpStatusCode.Forbidden, removeRepair.StatusCode);
    }
    [Theory]
    [InlineData("{}", 400)] [InlineData("[]", 400)] [InlineData("null", 400)] [InlineData("{\"action\":1}", 400)]
    [InlineData("{\"action\":\"approve\"}", 403)] [InlineData("{\"Action\":\"approve\"}", 403)]
    public async Task ApprovalBodyCannotBypassPageGrants(string body, int status)
    {
        foreach (var suffix in new[] { "decision", "decision/", "DECISION/" }) {
            using var response = await Send(HttpMethod.Post, "/api/oee/plans/1/" + suffix, "operator-only", body);
            Assert.Equal(status, (int)response.StatusCode);
        }
    }
    [Fact] public async Task AuthenticationRevocationAndCsrfAreEnforced()
    {
        using var anonymous = await Send(HttpMethod.Get, "/api/oee/masters"); Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        using var cookieRequest = new HttpRequestMessage(HttpMethod.Delete, "/api/oee/maintenance-repairs/work/1");
        cookieRequest.Headers.Add("Cookie", "gm_session=" + tokens["both"]);
        using var csrf = await client.SendAsync(cookieRequest); Assert.Equal(HttpStatusCode.Forbidden, csrf.StatusCode);
        using var logout = await Send(HttpMethod.Post, "/api/auth/logout", "both"); Assert.Equal(HttpStatusCode.OK, logout.StatusCode);
        using var revoked = await Send(HttpMethod.Get, "/api/oee/masters", "both"); Assert.Equal(HttpStatusCode.Unauthorized, revoked.StatusCode);
    }
    [Theory] [InlineData("/test/failure", 500)] [InlineData("/test/unavailable", 503)]
    public async Task ErrorsAreRedactedAndCorrelated(string path, int status)
    {
        using var response = await client.GetAsync(path); Assert.Equal(status, (int)response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync(); Assert.DoesNotContain("private-", body); Assert.DoesNotContain("StackTrace", body);
        using var doc = JsonDocument.Parse(body); Assert.Equal(response.Headers.GetValues("X-Request-ID").Single(), doc.RootElement.GetProperty("traceId").GetString());
    }
    [Fact] public async Task LivenessAndReadinessRespondWithoutAuthentication()
    {
        using var live = await client.GetAsync("/health/live"); Assert.Equal(HttpStatusCode.OK, live.StatusCode);
        using var ready = await client.GetAsync("/health/ready"); Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
    }
    [Theory] [InlineData("expired")] [InlineData("disabled")] [InlineData("role-changed")]
    public async Task InvalidatedSessionsAreRejected(string mode)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<GandumMasOeeDbContext>();
        var user = await db.Users.SingleAsync(x => x.Username == "update");
        if (mode == "expired") foreach (var session in await db.UserSessions.Where(x => x.UserId == user.Id).ToListAsync()) session.ExpiresAt = DateTime.UtcNow.AddMinutes(-1);
        if (mode == "disabled") user.Status = AppUserStatus.INACTIVE;
        if (mode == "role-changed") user.Role = AppUserRole.VIEWER;
        await db.SaveChangesAsync();
        using var response = await Send(HttpMethod.Get, "/api/oee/masters", "update");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
    [Theory] [InlineData("https://untrusted.invalid", true, 403)] [InlineData("http://localhost:3000", false, 403)] [InlineData("http://localhost:3000", true, 404)]
    public async Task CookieWritesRequireTrustedOriginAndHeader(string origin, bool requestedWith, int status)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, "/api/oee/maintenance-repairs/work/999999");
        request.Headers.Add("Cookie", "gm_session=" + tokens["both"]);
        request.Headers.Add("Origin", origin);
        if (requestedWith) request.Headers.Add("X-Requested-With", "XMLHttpRequest");
        using var response = await client.SendAsync(request); Assert.Equal(status, (int)response.StatusCode);
    }

}
