using System.Security.Claims;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.Services.Shared;
using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Controllers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace GandumMasOee.Tests;
public class AccessManagementTests
{
    private static GandumMasOeeDbContext Database() => new(new DbContextOptionsBuilder<GandumMasOeeDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private static DefaultHttpContext Context(int id, string role) => new() { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString()), new Claim(ClaimTypes.Role, role), new Claim(ClaimTypes.Name, "test")], "test")) };
    [Fact] public async Task CustomRoleUsesBaseRoleAndValidatesPages()
    {
        await using var db = Database(); var roles = new RoleManagementController(db);
        Assert.IsType<BadRequestObjectResult>(await roles.Create(new("Bad", AppUserRole.ADMIN, ["operator"])));
        Assert.IsType<BadRequestObjectResult>(await roles.Create(new("Bad", AppUserRole.OPERATOR, ["unknown"])));
        Assert.IsType<OkObjectResult>(await roles.Create(new("Maintenance", AppUserRole.OPERATOR, ["maintenance_mttr"])));
        var role = Assert.Single(await db.AccessRoles.ToListAsync()); Assert.Equal(AppUserRole.OPERATOR, role.BaseRole);
        Assert.IsType<NoContentResult>(await roles.UpdatePages(role.Id, new(["maintenance_mttr", "operator"])));
        Assert.IsType<NoContentResult>(await roles.UpdatePages(role.Id, new(["maintenance_mttr"])));
        db.Users.Add(new AppUser { Id = 4, Username = "m", FullName = "M", Role = AppUserRole.OPERATOR, AccessRoleId = role.Id }); await db.SaveChangesAsync();
        Assert.Equal(new[] { "maintenance_mttr" }, await PageAccessCatalog.ForUser(db, Context(4, "OPERATOR").User));
        Assert.IsType<ConflictObjectResult>(await roles.Delete(role.Id));
    }
    [Fact] public async Task UserRoleChangesRevokeSessionsAndProtectLastAdmin()
    {
        await using var db = Database(); var role = new AccessRole { Id = 1, Name = "Operator", BaseRole = AppUserRole.OPERATOR, IsBuiltIn = true }; db.AccessRoles.Add(role);
        db.Users.AddRange(new AppUser { Id = 1, Username = "admin", FullName = "Admin", Role = AppUserRole.ADMIN, Status = AppUserStatus.ACTIVE }, new AppUser { Id = 2, Username = "person", FullName = "Person", Role = AppUserRole.OPERATOR, Status = AppUserStatus.ACTIVE, AccessRoleId = 1 });
        db.UserSessions.Add(new UserSession { SessionId = "test", UserId = 2, ExpiresAt = DateTime.UtcNow.AddHours(1) }); await db.SaveChangesAsync();
        var controller = new UserManagementController(db) { ControllerContext = new ControllerContext { HttpContext = Context(1, "ADMIN") } };
        Assert.IsType<ConflictObjectResult>(await controller.Update(1, new("Admin", null, null, 1, AppUserStatus.INACTIVE, null)));
        Assert.IsType<OkObjectResult>(await controller.Update(2, new("Person", null, null, 1, AppUserStatus.INACTIVE, "newpassword123")));
        var person = await db.Users.FindAsync(2); Assert.True(AuthPasswordHasher.VerifyPassword("newpassword123", person!.PasswordSalt, person.PasswordHash)); Assert.NotNull((await db.UserSessions.SingleAsync()).RevokedAt);
    }
    [Fact] public async Task ServerRejectsActionsWithoutPageAccessEvenWhenBaseRoleAllowsThem()
    {
        await using var db = Database(); db.AccessRoles.Add(new AccessRole { Id = 1, Name = "Supervisor", BaseRole = AppUserRole.SUPERVISOR, IsBuiltIn = true }); db.AccessRolePages.Add(new AccessRolePage { RoleId = 1, PageKey = "planning" }); db.Users.Add(new AppUser { Id = 1, Username = "supervisor", FullName = "Supervisor", Role = AppUserRole.SUPERVISOR }); await db.SaveChangesAsync();
        var services = new ServiceCollection().AddSingleton(db).BuildServiceProvider(); var context = Context(1, "SUPERVISOR"); context.RequestServices = services; context.Request.Path = "/api/oee/downtime-types"; context.Request.Method = "POST"; context.Response.Body = new MemoryStream(); bool reached = false;
        await PageAccessEnforcement.Invoke(context, _ => { reached = true; return Task.CompletedTask; }); Assert.False(reached); Assert.Equal(403, context.Response.StatusCode);
        context = Context(1, "SUPERVISOR"); context.RequestServices = services; context.Request.Path = "/api/oee/workflow/plans"; context.Request.Method = "POST"; context.Response.Body = new MemoryStream();
        await PageAccessEnforcement.Invoke(context, _ => { reached = true; return Task.CompletedTask; }); Assert.True(reached);
    }
    [Fact] public async Task PageActionGrantsEnforceReadUpdateAndDeleteIndependently()
    {
        await using var db=Database(); db.AccessRoles.Add(new AccessRole { Id=1, Name="Supervisor", BaseRole=AppUserRole.SUPERVISOR, IsBuiltIn=true }); db.AccessRolePages.Add(new AccessRolePage { RoleId=1, PageKey="planning", CanUpdate=false, CanDelete=false }); db.Users.Add(new AppUser { Id=1, Username="supervisor", FullName="Supervisor", Role=AppUserRole.SUPERVISOR }); await db.SaveChangesAsync();
        var services=new ServiceCollection().AddSingleton(db).BuildServiceProvider();
        async Task<bool> Allowed(string method) { var context=Context(1,"SUPERVISOR"); context.RequestServices=services; context.Request.Path="/api/oee/workflow/plans/1"; context.Request.Method=method; context.Response.Body=new MemoryStream(); var reached=false; await PageAccessEnforcement.Invoke(context, _ => { reached=true; return Task.CompletedTask; }); return reached; }
        Assert.True(await Allowed("GET")); Assert.False(await Allowed("PUT")); Assert.False(await Allowed("DELETE"));
        var controller=new RoleManagementController(db); Assert.IsType<NoContentResult>(await controller.UpdatePages(1,new(["planning"],[new("planning",true,false)])));
        Assert.True(await Allowed("PUT")); Assert.False(await Allowed("DELETE"));
        Assert.IsType<NoContentResult>(await controller.UpdatePages(1,new(["planning"],[new("planning",false,true)])));
        Assert.False(await Allowed("PUT")); Assert.True(await Allowed("DELETE"));
    }
}
