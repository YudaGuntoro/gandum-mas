using System.Security.Claims;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Controllers;

public static class PageAccessCatalog
{
    public static readonly string[] Keys = ["dashboard", "planning", "operator", "results", "approvals", "maintenance_schedule", "maintenance_mttr", "report_oee", "report_analytics", "report_downtime", "report_reliability", "report_quality", "configuration", "activity_log"];
    public static async Task<string[]> ForUser(GandumMasOeeDbContext db, ClaimsPrincipal principal) {
        if (principal.IsInRole("ADMIN")) return Keys;
        if (!int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return [];
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id); if (user == null) return [];
        var roleId = user.AccessRoleId ?? await db.AccessRoles.Where(x => x.IsBuiltIn && x.BaseRole == user.Role).Select(x => (int?)x.Id).FirstOrDefaultAsync();
        return roleId == null ? [] : await db.AccessRolePages.Where(x => x.RoleId == roleId).Select(x => x.PageKey).ToArrayAsync();
    }
    public static async Task<List<AccessRolePage>> GrantsForUser(GandumMasOeeDbContext db, ClaimsPrincipal principal) {
        if (!int.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return [];
        var user=await db.Users.AsNoTracking().SingleOrDefaultAsync(x=>x.Id==id); if(user==null)return [];
        var roleId=user.AccessRoleId ?? await db.AccessRoles.Where(x=>x.IsBuiltIn && x.BaseRole==user.Role).Select(x=>(int?)x.Id).FirstOrDefaultAsync();
        return roleId==null ? [] : await db.AccessRolePages.AsNoTracking().Where(x=>x.RoleId==roleId).ToListAsync();
    }
}

[ApiController, Route("api/oee/access"), Authorize]
public class PageAccessController(GandumMasOeeDbContext db) : ControllerBase
{
    [HttpGet("me")] public async Task<IActionResult> Me() { var isAdmin=User.IsInRole("ADMIN"); var grants=isAdmin ? [] : await PageAccessCatalog.GrantsForUser(db,User); return Ok(new { isAdmin, pages=isAdmin ? PageAccessCatalog.Keys : grants.Select(x=>x.PageKey).ToArray(), actions=grants.Select(x=>new { x.PageKey, x.CanUpdate, x.CanDelete }) }); }
}

[ApiController, Route("api/oee/admin/roles"), Authorize(Roles = "ADMIN")]
public class RoleManagementController(GandumMasOeeDbContext db) : ControllerBase
{
    public record RoleInput(string? Name, AppUserRole BaseRole, string[]? Pages);
    public record PageActionsInput(string PageKey, bool CanUpdate, bool CanDelete);
    public record RolePagesInput(string[]? Pages, PageActionsInput[]? Actions = null);
    private static bool ValidPages(string[]? pages) => pages != null && pages.Distinct().Count() == pages.Length && pages.All(PageAccessCatalog.Keys.Contains);
    [HttpGet] public async Task<IActionResult> List() {
        var roles = await db.AccessRoles.AsNoTracking().OrderBy(x => x.Name).ToListAsync(); var pages = await db.AccessRolePages.AsNoTracking().ToListAsync();
        return Ok(roles.Select(role => new { role.Id, role.Name, role.BaseRole, role.IsBuiltIn, Pages = pages.Where(p => p.RoleId == role.Id).Select(p => p.PageKey).ToArray(), Actions = pages.Where(p => p.RoleId == role.Id).Select(p => new { p.PageKey, p.CanUpdate, p.CanDelete }).ToArray() }));
    }
    [HttpPost] public async Task<IActionResult> Create(RoleInput input) {
        var name = input.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 80 || input.BaseRole == AppUserRole.ADMIN || !Enum.IsDefined(input.BaseRole) || !ValidPages(input.Pages)) return BadRequest("Enter a valid role name, non-admin base role, and page list.");
        if (await db.AccessRoles.AnyAsync(x => x.Name == name)) return Conflict("Role name is already in use.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync() : null;
        var role = new AccessRole { Name = name, BaseRole = input.BaseRole }; db.AccessRoles.Add(role); await db.SaveChangesAsync();
        db.AccessRolePages.AddRange(input.Pages!.Select(page => new AccessRolePage { RoleId = role.Id, PageKey = page })); await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(new { role.Id });
    }
    [HttpPut("{id:int}/pages")] public async Task<IActionResult> UpdatePages(int id, RolePagesInput input) {
        if (!ValidPages(input.Pages) || (input.Actions != null && (input.Actions.Any(a => a == null || !input.Pages!.Contains(a.PageKey)) || input.Actions.Select(a => a.PageKey).Distinct().Count() != input.Actions.Length || input.Actions.Length != input.Pages!.Length))) return BadRequest("Invalid page list or action permissions.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync() : null;
        if (!await db.AccessRoles.AnyAsync(x => x.Id == id)) return NotFound();
        var current = await db.AccessRolePages.Where(x => x.RoleId == id).ToListAsync();
        var wanted = input.Pages!.ToHashSet(StringComparer.Ordinal);
        db.AccessRolePages.RemoveRange(current.Where(x => !wanted.Contains(x.PageKey)));
        var existing = current.Select(x => x.PageKey).ToHashSet(StringComparer.Ordinal);
        var added = wanted.Where(page => !existing.Contains(page)).Select(page => new AccessRolePage { RoleId = id, PageKey = page }).ToList(); db.AccessRolePages.AddRange(added);
        if (input.Actions != null) { var map=input.Actions.ToDictionary(x=>x.PageKey); foreach(var page in current.Where(x=>wanted.Contains(x.PageKey)).Concat(added)) { page.CanUpdate=map[page.PageKey].CanUpdate; page.CanDelete=map[page.PageKey].CanDelete; } }
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return NoContent();
    }
    [HttpDelete("{id:int}")] public async Task<IActionResult> Delete(int id) {
        var role = await db.AccessRoles.FindAsync(id); if (role == null) return NotFound();
        if (role.IsBuiltIn || await db.Users.AnyAsync(x => x.AccessRoleId == id)) return Conflict("Built-in roles and roles assigned to users cannot be deleted.");
        db.AccessRoles.Remove(role); await db.SaveChangesAsync(); return NoContent();
    }
}
