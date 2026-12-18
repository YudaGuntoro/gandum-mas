using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee"), Authorize]
public class MachineDowntimeController(OeeContext db) : ControllerBase
{
    public record EventInput(int PlanId, string? ExternalId, DateTime StartAt, DateTime EndAt);
    public record ConfirmInput(int DowntimeTypeId, string? Reason);

    // An authenticated administrator can submit a completed machine event; worker credentials are configured separately.
    [HttpPost("machine-downtime-events"), Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Create(EventInput input)
    {
        var externalId = input.ExternalId?.Trim();
        if (string.IsNullOrEmpty(externalId) || externalId.Length > 150 || input.StartAt >= input.EndAt || input.StartAt.Kind != DateTimeKind.Unspecified || input.EndAt.Kind != DateTimeKind.Unspecified) return BadRequest("Enter an event ID and a valid completed interval using local times without a UTC offset.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var existing = await db.MachineDowntimeEvents.SingleOrDefaultAsync(x => x.ExternalId == externalId);
        if (existing != null) return existing.PlanId == input.PlanId && existing.StartAt == input.StartAt && existing.EndAt == input.EndAt ? Ok(existing) : Conflict("Event ID is already used for a different event.");
        var plan = await db.Plans.Include(x => x.Schedule).SingleOrDefaultAsync(x => x.Id == input.PlanId);
        if (plan == null) return NotFound("Production plan not found.");
        if (plan.Status is not ("DRAFT" or "REJECTED") || plan.Schedule?.OffProduction == true) return Conflict("Production plan is locked or off production.");
        var shift = await db.Shifts.FindAsync(plan.ShiftId);
        if (shift == null || !TimeOnly.TryParse(shift.StartTime, out var start) || !TimeOnly.TryParse(shift.EndTime, out var end)) return BadRequest("Invalid shift time.");
        var from = plan.Date.Date + start.ToTimeSpan(); var to = plan.Date.Date + end.ToTimeSpan(); if (to <= from) to = to.AddDays(1);
        if (input.StartAt < from || input.EndAt > to) return BadRequest("Machine event must be within the shift.");
        var item = new MachineDowntimeEvent { PlanId = plan.Id, ExternalId = externalId, StartAt = input.StartAt, EndAt = input.EndAt };
        db.MachineDowntimeEvents.Add(item); await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(item);
    }

    [HttpGet("plans/{planId:int}/machine-downtime-events")]
    public async Task<IActionResult> Pending(int planId) => Ok(await db.MachineDowntimeEvents.AsNoTracking().Where(x => x.PlanId == planId && x.DowntimeId == null).OrderBy(x => x.StartAt).Take(100).ToListAsync());

    [HttpPost("machine-downtime-events/{id:int}/confirm"), Authorize(Roles = "ADMIN,SUPERVISOR,OPERATOR")]
    public async Task<IActionResult> Confirm(int id, ConfirmInput input)
    {
        if (string.IsNullOrWhiteSpace(input.Reason) || input.Reason.Length > 500) return BadRequest("Enter a reason (maximum 500 characters).");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var item = await db.MachineDowntimeEvents.FindAsync(id); if (item == null) return NotFound();
        if (item.DowntimeId != null) return Conflict("This machine event was already confirmed.");
        var plan = await db.Plans.Include(x => x.Schedule).SingleOrDefaultAsync(x => x.Id == item.PlanId);
        if (plan == null || plan.Status is not ("DRAFT" or "REJECTED") || plan.Schedule?.OffProduction == true) return Conflict("The production report is locked.");
        var type = await db.DowntimeTypes.FindAsync(input.DowntimeTypeId);
        if (type == null || type.Category != "UNPLANNED") return BadRequest("Select a valid unplanned downtime category.");
        if (plan.Schedule?.BreakStartAt is DateTime bs && plan.Schedule.BreakEndAt is DateTime be && item.StartAt < be && item.EndAt > bs || await db.PlanBreaks.AnyAsync(x => x.PlanId == plan.Id && item.StartAt < x.EndAt && item.EndAt > x.StartAt) || await db.PlannedDowntimes.AnyAsync(x => x.MachineId == plan.MachineId && x.Date == plan.Date && x.ShiftId == plan.ShiftId && item.StartAt < x.EndAt && item.EndAt > x.StartAt)) return Conflict("Machine event overlaps a scheduled break or planned stop.");
        if (await (from d in db.Downtimes join p in db.Plans on d.PlanId equals p.Id where p.MachineId == plan.MachineId && d.StartAt < item.EndAt && d.EndAt > item.StartAt select d).AnyAsync()) return Conflict("Machine event overlaps an existing downtime.");
        if (type.CountsForOee) { var verified = await (from d in db.Downtimes join t in db.DowntimeTypes on d.DowntimeTypeId equals t.Id where d.PlanId == plan.Id && d.Verified && t.CountsForOee select d).ToListAsync(); if ((decimal)verified.Sum(x => (x.EndAt - x.StartAt).TotalMinutes) + (decimal)(item.EndAt - item.StartAt).TotalMinutes > plan.PlannedMinutes) return BadRequest("Total downtime exceeds planned production time."); }
        var downtime = new Downtime { PlanId = plan.Id, DowntimeTypeId = type.Id, StartAt = item.StartAt, EndAt = item.EndAt, Reason = input.Reason.Trim(), Verified = true, VerifiedBy = User.Identity?.Name };
        db.Downtimes.Add(downtime); await db.SaveChangesAsync(); item.DowntimeId = downtime.Id; item.ConfirmedBy = User.Identity?.Name; item.ConfirmedAt = DateTime.UtcNow; await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(downtime);
    }
}
