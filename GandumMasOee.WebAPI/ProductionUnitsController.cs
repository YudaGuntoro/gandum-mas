using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee/production-units"), Authorize]
public class ProductionUnitsController(OeeContext db) : ControllerBase {
    public record UnitInput(string? Code, string? Name);
    [HttpGet] public async Task<IActionResult> List() => Ok(await db.ProductionUnits.OrderBy(x => x.Name).ToListAsync());
    [HttpPost, Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Add(UnitInput input) {
        var code = input.Code?.Trim().ToLowerInvariant() ?? ""; var name = input.Name?.Trim() ?? "";
        if (!Regex.IsMatch(code, "^[a-z0-9_-]{1,10}$") || name.Length is < 1 or > 100 || code == "mixed") return BadRequest("Enter a code of up to 10 letters, numbers, hyphens or underscores and a name.");
        if (await db.ProductionUnits.AnyAsync(x => x.Code == code)) return Conflict("Unit code already exists.");
        var unit = new ProductionUnit { Code = code, Name = name }; db.ProductionUnits.Add(unit); await db.SaveChangesAsync(); return Ok(unit);
    }
    [HttpPut("{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Update(int id, UnitInput input) {
        var name = input.Name?.Trim() ?? ""; if (name.Length is < 1 or > 100) return BadRequest("Enter a valid unit name.");
        var unit = await db.ProductionUnits.FindAsync(id); if (unit == null) return NotFound(); unit.Name = name; await db.SaveChangesAsync(); return Ok(unit);
    }
    [HttpDelete("{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Delete(int id) {
        var unit = await db.ProductionUnits.FindAsync(id); if (unit == null) return NotFound();
        if (unit.Code is "unit" or "kg" || await db.Products.AnyAsync(x => x.Unit == unit.Code) || await db.Plans.AnyAsync(x => x.Unit == unit.Code)) return Conflict("This unit is in use or is a built-in unit and cannot be deleted.");
        db.ProductionUnits.Remove(unit); await db.SaveChangesAsync(); return Ok(new { deleted = true });
    }
}
