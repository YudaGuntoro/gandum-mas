using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee/planned-downtimes"), Authorize]
public class PlannedDowntimeController(OeeContext db) : ControllerBase
{
    public record Input(DateTime Date, int MachineId, int ShiftId, int DowntimeTypeId, DateTime StartAt, DateTime EndAt, string? Reason);

    [HttpGet]
    public async Task<IActionResult> List(DateTime? date, int? machineId)
    {
        if (date?.Date == DateTime.MaxValue.Date) return BadRequest("Invalid date.");
        var query = db.PlannedDowntimes.AsNoTracking().AsQueryable();
        if (date.HasValue) { var from = date.Value.Date; var to = from.AddDays(1); query = query.Where(x => x.Date >= from && x.Date < to); }
        if (machineId.HasValue) query = query.Where(x => x.MachineId == machineId);
        var rows = await query.OrderByDescending(x => x.Date).ThenBy(x => x.StartAt).Take(5001).ToListAsync();
        return rows.Count > 5000 ? BadRequest("Too many downtime plans. Filter by date and machine.") : Ok(rows);
    }

    [HttpPost, Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Create(Input input)
    {
        if (input.Date == default || input.Date.Year is < 2000 or > 2100 || input.StartAt >= input.EndAt || string.IsNullOrWhiteSpace(input.Reason) || input.Reason.Length > 500) return BadRequest("Enter a valid date, time range, and reason.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var shift = await db.Shifts.FindAsync(input.ShiftId);
        if (shift == null || !TimeOnly.TryParse(shift.StartTime, out var start) || !TimeOnly.TryParse(shift.EndTime, out var end) || !await db.Machines.AnyAsync(x => x.Id == input.MachineId) || !await db.DowntimeTypes.AnyAsync(x => x.Id == input.DowntimeTypeId && x.Category == "PLANNED")) return BadRequest("Select a valid machine, shift, and planned downtime type.");
        var windowStart = input.Date.Date + start.ToTimeSpan(); var windowEnd = input.Date.Date + end.ToTimeSpan(); if (windowEnd <= windowStart) windowEnd = windowEnd.AddDays(1);
        if (input.StartAt < windowStart || input.EndAt > windowEnd) return BadRequest("Downtime must be within the selected shift.");
        if (await db.Plans.AnyAsync(x => x.Date == input.Date.Date && x.MachineId == input.MachineId && x.ShiftId == input.ShiftId)) return Conflict("A production plan already exists for this machine and shift. Existing plans cannot be changed by adding downtime.");
        if (await db.PlannedDowntimes.AnyAsync(x => x.MachineId == input.MachineId && x.StartAt < input.EndAt && x.EndAt > input.StartAt)) return Conflict("Downtime overlaps another downtime plan for this machine.");
        var item = new PlannedDowntime { Date = input.Date.Date, MachineId = input.MachineId, ShiftId = input.ShiftId, DowntimeTypeId = input.DowntimeTypeId, StartAt = input.StartAt, EndAt = input.EndAt, Reason = input.Reason.Trim(), CreatedBy = User.Identity?.Name ?? "" };
        db.PlannedDowntimes.Add(item); await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(item);
    }

    [HttpDelete("{id:int}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Delete(int id)
    {
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var item = await db.PlannedDowntimes.FindAsync(id); if (item == null) return NotFound();
        if (await db.Plans.AnyAsync(x => x.Date == item.Date && x.MachineId == item.MachineId && x.ShiftId == item.ShiftId)) return Conflict("This downtime is included in an existing production plan and cannot be deleted.");
        db.PlannedDowntimes.Remove(item); await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return NoContent();
    }
}
