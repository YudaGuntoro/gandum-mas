using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee/break-schedules"), Authorize]
public class BreakSchedulesController(OeeContext db) : ControllerBase
{
    public record BreakScheduleInput(string? Name, string? StartTime, string? EndTime);
    private static bool Valid(BreakScheduleInput input) => !string.IsNullOrWhiteSpace(input.Name) && input.Name.Trim().Length <= 100 &&
        TimeOnly.TryParseExact(input.StartTime, "HH:mm", out var start) && TimeOnly.TryParseExact(input.EndTime, "HH:mm", out var end) && start != end;

    [HttpGet] public async Task<object> List() => await db.BreakSchedules.AsNoTracking().OrderBy(x => x.StartTime).ThenBy(x => x.Id).ToListAsync();
    [HttpPost, Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Create(BreakScheduleInput input) {
        if (!Valid(input)) return BadRequest("Enter a name and valid, different start and end times.");
        var item = new BreakSchedule { Name = input.Name!.Trim(), StartTime = input.StartTime!, EndTime = input.EndTime! };
        db.BreakSchedules.Add(item); await db.SaveChangesAsync(); return Ok(item);
    }
    [HttpPut("{id:int}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Update(int id, BreakScheduleInput input) {
        if (!Valid(input)) return BadRequest("Enter a name and valid, different start and end times.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var item = await db.BreakSchedules.FindAsync(id); if (item == null) return NotFound();
        var affectedShiftIds = await db.ShiftBreaks.Where(x => x.BreakScheduleId == id).Select(x => x.ShiftId).ToListAsync();
        foreach (var shiftId in affectedShiftIds) {
            var shift = await db.Shifts.FindAsync(shiftId); if (shift == null) return Conflict("A linked shift no longer exists.");
            var schedules = await (from link in db.ShiftBreaks join schedule in db.BreakSchedules on link.BreakScheduleId equals schedule.Id where link.ShiftId == shiftId select schedule).ToListAsync();
            var candidate = schedules.Select(x => x.Id == id ? new BreakSchedule { Id = id, Name = input.Name!.Trim(), StartTime = input.StartTime!, EndTime = input.EndTime! } : x);
            if (!ShiftTimes.TryScheduleBreaks(new DateTime(2026, 1, 1), shift, candidate, out _)) return Conflict($"The updated break must fit within shift {shift.Name} and cannot overlap its other breaks.");
        }
        item.Name = input.Name!.Trim(); item.StartTime = input.StartTime!; item.EndTime = input.EndTime!;
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(item);
    }
}
