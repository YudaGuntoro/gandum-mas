using System.Data;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize(Roles = "ADMIN,SUPERVISOR"), Route("api/oee/machines")]
public class MachineDeletionController(OeeContext db, IWebHostEnvironment environment, IConfiguration configuration) : ControllerBase
{
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var machine = await db.Machines.SingleOrDefaultAsync(x => x.Id == id);
        if (machine == null) return NotFound("Machine not found.");
        var references = new List<string>();
        var plans = await db.Plans.CountAsync(x => x.MachineId == id);
        var parts = await db.MachineParts.CountAsync(x => x.MachineId == id);
        var schedules = await db.PlannedDowntimes.CountAsync(x => x.MachineId == id);
        var maintenance = await db.MaintenanceWorks.CountAsync(x => x.MachineId == id);
        var folder = Path.Combine(configuration["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath, "App_Data", "repair-guides"), id.ToString());
        var guides = Directory.Exists(folder) ? Directory.EnumerateFiles(folder, "*.pdf").Count() : 0;
        if (plans > 0) references.Add($"{plans} production plan(s)");
        if (parts > 0) references.Add($"{parts} asset/part(s)");
        if (schedules > 0) references.Add($"{schedules} downtime schedule(s)");
        if (maintenance > 0) references.Add($"{maintenance} maintenance work record(s)");
        if (guides > 0) references.Add($"{guides} repair guide(s)");
        if (references.Count > 0) return Conflict($"Cannot delete this machine because it is still used by {string.Join(", ", references)}. Remove the related data first.");
        db.Machines.Remove(machine);
        await db.SaveChangesAsync();
        if (tx != null) await tx.CommitAsync();
        return Ok(new { deleted = true });
    }
}
