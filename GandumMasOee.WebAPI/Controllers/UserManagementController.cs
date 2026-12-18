using System.Data;
using System.Security.Claims;
using GandumMasOee.Domain.Auth;
using GandumMasOee.Persistence.Context;
using GandumMasOee.Persistence.Services.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Controllers;

[ApiController, Route("api/oee/admin/users"), Authorize(Roles = "ADMIN")]
public class UserManagementController(GandumMasOeeDbContext db) : ControllerBase
{
    public record CreateUserInput(string? Username, string? FullName, string? Email, string? Phone, int AccessRoleId, string? Password);
    public record UpdateUserInput(string? FullName, string? Email, string? Phone, int AccessRoleId, AppUserStatus Status, string? NewPassword);
    private static bool ValidPassword(string? value) => value != null && value.Length is >= 8 and <= 1024 && !string.IsNullOrWhiteSpace(value);
    private static bool ValidDetails(string? name, string? email, string? phone) => !string.IsNullOrWhiteSpace(name) && name.Trim().Length <= 150 && (email?.Trim().Length ?? 0) <= 150 && (phone?.Trim().Length ?? 0) <= 50;
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    [HttpGet]
    public async Task<IActionResult> List() => Ok(await db.Users.AsNoTracking().OrderBy(x => x.Username).Take(1001).Select(x => new { x.Id, x.Username, x.FullName, x.Email, x.Phone, x.Role, x.AccessRoleId, x.Status, x.LastLoginAt }).ToListAsync());
    [HttpPost]
    public async Task<IActionResult> Create(CreateUserInput input)
    {
        var username = input.Username?.Trim();
        if (string.IsNullOrEmpty(username) || username.Length > 80 || username.Any(char.IsWhiteSpace) || !ValidDetails(input.FullName, input.Email, input.Phone) || !ValidPassword(input.Password)) return BadRequest("Enter a valid username, name, role and password (at least 8 characters).");
        var accessRole = input.AccessRoleId == 0 ? null : await db.AccessRoles.FindAsync(input.AccessRoleId);
        if (input.AccessRoleId != 0 && accessRole == null) return BadRequest("Invalid role.");
        var email = Clean(input.Email);
        if (await db.Users.AnyAsync(x => x.Username == username || (email != null && x.Email == email))) return Conflict("Username or email is already in use.");
        var salt = AuthPasswordHasher.CreateSalt();
        var user = new AppUser { Username = username, FullName = input.FullName!.Trim(), Email = email, Phone = Clean(input.Phone), Role = accessRole?.BaseRole ?? AppUserRole.ADMIN, AccessRoleId = accessRole?.Id, Status = AppUserStatus.ACTIVE, PasswordSalt = salt, PasswordHash = AuthPasswordHasher.HashPassword(input.Password!, salt), CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
        db.Users.Add(user); try { await db.SaveChangesAsync(); } catch (DbUpdateException ex) when (ex.InnerException is MySqlConnector.MySqlException { Number: 1062 }) { return Conflict("Username or email is already in use."); } return Ok(new { user.Id, user.Username });
    }
    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, UpdateUserInput input)
    {
        if (!ValidDetails(input.FullName, input.Email, input.Phone) || !Enum.IsDefined(input.Status) || (input.NewPassword != null && !ValidPassword(input.NewPassword))) return BadRequest("Enter valid user details and a password of at least 8 characters if changing it.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id); if (user == null) return NotFound();
        var accessRole = input.AccessRoleId == 0 ? null : await db.AccessRoles.FindAsync(input.AccessRoleId);
        if (input.AccessRoleId != 0 && accessRole == null) return BadRequest("Invalid role.");
        var role = accessRole?.BaseRole ?? AppUserRole.ADMIN;
        var email = Clean(input.Email); if (email != null && await db.Users.AnyAsync(x => x.Id != id && x.Email == email)) return Conflict("Email is already in use.");
        if (user.Role == AppUserRole.ADMIN && user.Status == AppUserStatus.ACTIVE && (role != AppUserRole.ADMIN || input.Status != AppUserStatus.ACTIVE) && !await db.Users.AnyAsync(x => x.Id != id && x.Role == AppUserRole.ADMIN && x.Status == AppUserStatus.ACTIVE)) return Conflict("At least one active administrator is required.");
        if (int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) && actorId == id && ((role != user.Role || accessRole?.Id != user.AccessRoleId) || input.Status != user.Status)) return Conflict("You cannot change your own role or status.");
        var revoke = (role != user.Role || accessRole?.Id != user.AccessRoleId) || input.Status != user.Status || input.NewPassword != null;
        user.FullName = input.FullName!.Trim(); user.Email = email; user.Phone = Clean(input.Phone); user.Role = role; user.AccessRoleId = accessRole?.Id; user.Status = input.Status; user.UpdatedAt = DateTime.UtcNow;
        if (input.NewPassword != null) { user.PasswordSalt = AuthPasswordHasher.CreateSalt(); user.PasswordHash = AuthPasswordHasher.HashPassword(input.NewPassword, user.PasswordSalt); }
        if (revoke) foreach (var session in await db.UserSessions.Where(x => x.UserId == id && x.RevokedAt == null).ToListAsync()) session.RevokedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(new { user.Id });
    }
}
