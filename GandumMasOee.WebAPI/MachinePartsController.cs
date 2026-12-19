using System.Data;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;
[ApiController, Authorize, Route("api/oee/machine-parts")]
public class MachinePartsController(OeeContext db, IWebHostEnvironment? environment = null, IConfiguration? configuration = null) : ControllerBase {
    public record PartInput(string? Name, DateTime InstalledDate, int ServiceLife, string? LifeUnit, DateTime? LastReplacedDate = null);
    public static DateTime ReplacementDate(DateTime installedDate, int life, string unit) => unit switch { "DAYS" => installedDate.Date.AddDays(life), "MONTHS" => installedDate.Date.AddMonths(life), "YEARS" => installedDate.Date.AddYears(life), _ => throw new ArgumentException("Invalid service life unit.") };
    private static bool Valid(PartInput input) {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Trim().Length > 150 || input.InstalledDate.Year < 1900 || input.InstalledDate.Year > 2100 || input.ServiceLife < 1 || input.ServiceLife > 36500 || input.LifeUnit is not ("DAYS" or "MONTHS" or "YEARS")) return false;
        if (input.LastReplacedDate.HasValue && (input.LastReplacedDate.Value.Date < input.InstalledDate.Date || input.LastReplacedDate.Value.Year > 2100)) return false;
        try { _ = ReplacementDate(input.LastReplacedDate ?? input.InstalledDate, input.ServiceLife, input.LifeUnit); return true; } catch (ArgumentOutOfRangeException) { return false; }
    }
    private static object Result(MachinePart part) => new { part.Id, part.MachineId, part.Name, installedDate = part.InstalledDate.ToString("yyyy-MM-dd"), lastReplacedDate = part.LastReplacedDate?.ToString("yyyy-MM-dd"), part.ServiceLife, part.LifeUnit, replacementDate = ReplacementDate(part.LastReplacedDate ?? part.InstalledDate, part.ServiceLife, part.LifeUnit).ToString("yyyy-MM-dd") };
    [HttpGet("{machineId:int}")]
    public async Task<IActionResult> List(int machineId) { if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found."); var parts = await db.MachineParts.AsNoTracking().Where(x => x.MachineId == machineId).OrderBy(x => x.Name).ToListAsync(); return Ok(parts.Select(Result)); }
    [HttpPost("{machineId:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Add(int machineId, PartInput input) { if (!Valid(input)) return BadRequest("Enter a valid name and service life. Last replacement cannot be before installation."); if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found."); var part = new MachinePart { MachineId=machineId, Name=input.Name!.Trim(), InstalledDate=input.InstalledDate.Date, LastReplacedDate=input.LastReplacedDate?.Date, ServiceLife=input.ServiceLife, LifeUnit=input.LifeUnit! }; db.MachineParts.Add(part); await db.SaveChangesAsync(); return Ok(Result(part)); }
    [HttpPut("{machineId:int}/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Update(int machineId, int id, PartInput input) { if (!Valid(input)) return BadRequest("Enter a valid name and service life. Last replacement cannot be before installation."); var part=await db.MachineParts.SingleOrDefaultAsync(x=>x.MachineId==machineId && x.Id==id); if(part==null) return NotFound("Part not found."); if (await db.MachinePartHistories.AnyAsync(x => x.PartId == id) && (part.LastReplacedDate?.Date != input.LastReplacedDate?.Date || await db.MachinePartHistories.AnyAsync(x => x.PartId == id && x.WorkDate < input.InstalledDate.Date))) return BadRequest("Record replacements in part history; installation cannot be after recorded work."); part.Name=input.Name!.Trim();part.InstalledDate=input.InstalledDate.Date;part.LastReplacedDate=input.LastReplacedDate?.Date;part.ServiceLife=input.ServiceLife;part.LifeUnit=input.LifeUnit!;await db.SaveChangesAsync();return Ok(Result(part)); }
    public record HistoryInput(DateTime WorkDate, string? WorkType, string? Details);
    [HttpGet("{machineId:int}/{id:int}/history")]
    public async Task<IActionResult> History(int machineId, int id) {
        if (!await db.MachineParts.AnyAsync(x => x.Id == id && x.MachineId == machineId)) return NotFound("Part not found.");
        var entries = await db.MachinePartHistories.AsNoTracking().Where(x => x.PartId == id).OrderByDescending(x => x.WorkDate).ThenByDescending(x => x.Id).ToListAsync();
        var folder = environment == null ? null : Path.Combine(configuration?["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath, "App_Data", "repair-guides"), machineId.ToString(), "parts", id.ToString(), "work-photos");
        return Ok(entries.Select(x => new { x.Id, workDate = x.WorkDate.ToString("yyyy-MM-dd"), x.WorkType, x.Details, x.RecordedBy, hasPhoto = folder != null && System.IO.File.Exists(Path.Combine(folder, $"{x.Id}.photo")) }));
    }
    [HttpPost("{machineId:int}/{id:int}/history"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> AddHistory(int machineId, int id, HistoryInput input) {
        var details = input.Details?.Trim();
        if (input.WorkType is not ("REPAIR" or "REPLACEMENT") || string.IsNullOrWhiteSpace(details) || details.Length > 1000 || input.WorkDate.Year < 1900 || input.WorkDate.Date > DateTime.UtcNow.AddHours(7).Date) return BadRequest("Enter a valid work date, type and description. Work date cannot be in the future.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var part = await db.MachineParts.SingleOrDefaultAsync(x => x.MachineId == machineId && x.Id == id);
        if (part == null) return NotFound("Part not found.");
        if (input.WorkDate.Date < part.InstalledDate.Date) return BadRequest("Work date cannot be before installation.");
        try { _ = ReplacementDate(input.WorkDate, part.ServiceLife, part.LifeUnit); } catch (ArgumentOutOfRangeException) { return BadRequest("The service life makes the next replacement date invalid."); }
        var actor = User.Identity?.Name ?? "Unknown"; if (actor.Length > 80) actor = actor[..80];
        var entry = new MachinePartHistory { PartId = id, WorkDate = input.WorkDate.Date, WorkType = input.WorkType!, Details = details, RecordedBy = actor };
        db.MachinePartHistories.Add(entry);
        if (input.WorkType == "REPLACEMENT" && (!part.LastReplacedDate.HasValue || input.WorkDate.Date > part.LastReplacedDate.Value.Date)) part.LastReplacedDate = input.WorkDate.Date;
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(new { entry.Id, workDate = entry.WorkDate.ToString("yyyy-MM-dd"), entry.WorkType, entry.Details, entry.RecordedBy });
    }
    [HttpDelete("{machineId:int}/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Delete(int machineId,int id) { var part=await db.MachineParts.SingleOrDefaultAsync(x=>x.MachineId==machineId && x.Id==id); if(part==null)return NotFound("Part not found.");
        if (environment != null) { var folder=Path.Combine(configuration?["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath,"App_Data","repair-guides"),machineId.ToString(),"parts",id.ToString()); if (Directory.Exists(folder) && Directory.EnumerateFiles(folder,"*.pdf").Any()) return Conflict("Remove this part's repair guides before deleting the part."); }
        db.MachineParts.Remove(part);await db.SaveChangesAsync();return Ok(new {deleted=true}); }
}
