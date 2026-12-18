using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

public class PlanSchedule
{
    public int PlanId { get; set; }
    public decimal GrossMinutes { get; set; }
    public decimal ExcludedMinutes { get; set; }
    public DateTime? BreakStartAt { get; set; }
    public DateTime? BreakEndAt { get; set; }
    public bool OffProduction { get; set; }
    public string Reason { get; set; } = "";
    public string BatchNumber { get; set; } = "";
    public string LotNumber { get; set; } = "";
    public string ProductionOrder { get; set; } = "";
}
public class QualityReject
{
    public int Id { get; set; }
    public int PlanId { get; set; }
    public string Category { get; set; } = "";
    public decimal Quantity { get; set; }
}
public class OperationalStandard
{
    public int Id { get; set; } = 1;
    public decimal CleaningMinutes { get; set; }
    public decimal ChangeoverMinutes { get; set; }
}
public class OeeActivity
{
    public long Id { get; set; }
    public DateTime OccurredAt { get; set; }
    public string Actor { get; set; } = "";
    public string Entity { get; set; } = "";
    public string Action { get; set; } = "";
    public string Reference { get; set; } = "";
}
public record ScheduleDowntimeInput(int DowntimeTypeId, DateTime StartAt, DateTime EndAt, string? Reason);
public record ScheduleInput(DateTime Date, int MachineId, int ShiftId, int ProductId,
    decimal ExcludedMinutes, bool OffProduction, string? Reason, string? BatchNumber, bool UsePlannedDowntime = false, string? LotNumber = null, List<ScheduleDowntimeInput>? PlannedDowntimes = null, string? ProductionOrder = null);
public record RejectInput(string Category, decimal Quantity);
public record QualityInput(decimal TotalCount, List<RejectInput>? Rejects, string? Notes);

public interface IWorkflowRepository
{
    Task<List<OeeActivity>> Activities();
    Task<List<QualityReject>> Rejects(int planId);
    Task<OperationalStandard?> Standard();
    Task<Plan> CreateSchedule(ScheduleInput input, string actor);
    Task<Plan> UpdateSchedule(int id, ScheduleInput input, string actor);
    Task DeleteSchedule(int id);
    Task<int> ImportSchedules(List<ScheduleInput> inputs, string actor);
    Task SaveQuality(int planId, QualityInput input);
    Task SaveStandard(OperationalStandard input);
}

public class WorkflowRepository(OeeContext db) : IWorkflowRepository
{
    public Task<List<OeeActivity>> Activities() => db.Activities.AsNoTracking().OrderByDescending(x => x.OccurredAt).Take(500).ToListAsync();
    public Task<List<QualityReject>> Rejects(int planId) => db.QualityRejects.AsNoTracking().Where(x => x.PlanId == planId).ToListAsync();
    public Task<OperationalStandard?> Standard() => db.Standards.AsNoTracking().FirstOrDefaultAsync(x => x.Id == 1);
    public Task<Plan> CreateSchedule(ScheduleInput input, string actor) => SaveSchedule(input, actor, null);
    public Task<Plan> UpdateSchedule(int id, ScheduleInput input, string actor) => SaveSchedule(input, actor, id);
    private async Task<Plan> EditablePlan(int id)
    {
        var plan = await db.Plans.Include(x => x.Production).Include(x => x.Schedule).SingleOrDefaultAsync(x => x.Id == id) ?? throw new KeyNotFoundException("Plan not found.");
        if (plan.Status != "DRAFT" || plan.ProductionCompletedAt != null || plan.TotalCount != 0 || plan.GoodCount != 0 || !string.IsNullOrEmpty(plan.DefectReason) || await db.Downtimes.AnyAsync(x => x.PlanId == id) || await db.QualityRejects.AnyAsync(x => x.PlanId == id) || await db.MachineDowntimeEvents.AnyAsync(x => x.PlanId == id))
            throw new InvalidOperationException("Only draft plans without production results, recorded downtime or machine events can be edited or deleted.");
        return plan;
    }
    public async Task DeleteSchedule(int id)
    {
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var plan = await EditablePlan(id);
        db.PlanBreaks.RemoveRange(await db.PlanBreaks.Where(x => x.PlanId == id).ToListAsync());
        if (plan.Schedule != null) db.Schedules.Remove(plan.Schedule);
        db.ProductionResults.Remove(plan.Production); db.Plans.Remove(plan);
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync();
    }
    private async Task<Plan> SaveSchedule(ScheduleInput input, string actor, int? editId)
    {
        await using var transaction = db.Database.IsRelational() && db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var existing = editId.HasValue ? await EditablePlan(editId.Value) : null;
        var product = await db.Products.FindAsync(input.ProductId);
        var shift = await db.Shifts.FindAsync(input.ShiftId);
        if (input.Date == default || input.Date.Year < 2000 || input.Date.Year > 2100 || product == null || shift == null || !await db.Machines.AnyAsync(x => x.Id == input.MachineId))
            throw new ArgumentException("A valid date, machine, product, and shift are required.");
        if (!TimeOnly.TryParse(shift.StartTime, out var start) || !TimeOnly.TryParse(shift.EndTime, out var end))
            throw new ArgumentException("Invalid shift times.");
        var gross = (decimal)(end.ToTimeSpan() - start.ToTimeSpan()).TotalMinutes;
        if (gross <= 0) gross += 1440;
        if (input.ExcludedMinutes < 0 || input.ExcludedMinutes >= gross || (input.Reason?.Length ?? 0) > 500 || (input.BatchNumber?.Length ?? 0) > 100 || (input.LotNumber?.Length ?? 0) > 100 || (input.ProductionOrder?.Length ?? 0) > 100)
            throw new ArgumentException("Excluded time must be shorter than the shift duration. Notes are limited to 500 characters and batch, lot, and production order to 100 characters.");
        if (input.OffProduction && string.IsNullOrWhiteSpace(input.Reason)) throw new ArgumentException("A reason is required for non-production shifts.");
        if (await db.Plans.AnyAsync(x => x.Date == input.Date.Date && x.MachineId == input.MachineId && x.ShiftId == input.ShiftId && x.Id != editId))
            throw new InvalidOperationException("A plan already exists for this machine and shift on this date.");
        var newDowntimes = input.PlannedDowntimes ?? [];
        if (newDowntimes.Count > 50 || (newDowntimes.Count > 0 && (input.OffProduction || !input.UsePlannedDowntime)))
            throw new ArgumentException("Planned downtime requires a production plan with automatic calculation (maximum 50 entries).");
        var windowStart = input.Date.Date + start.ToTimeSpan();
        var windowEnd = input.Date.Date + end.ToTimeSpan();
        if (windowEnd <= windowStart) windowEnd = windowEnd.AddDays(1);
        var newItems = new List<PlannedDowntime>();
        foreach (var item in newDowntimes) {
            if (item.StartAt < windowStart || item.EndAt > windowEnd || item.StartAt >= item.EndAt || string.IsNullOrWhiteSpace(item.Reason) || item.Reason.Length > 500 || !await db.DowntimeTypes.AnyAsync(x => x.Id == item.DowntimeTypeId && x.Category == "PLANNED"))
                throw new ArgumentException("Each planned downtime needs a valid type, reason, and time range within the shift.");
            if (newItems.Any(x => x.StartAt < item.EndAt && x.EndAt > item.StartAt) || await db.PlannedDowntimes.AnyAsync(x => x.MachineId == input.MachineId && x.StartAt < item.EndAt && x.EndAt > item.StartAt))
                throw new InvalidOperationException("Downtime overlaps another downtime plan for this machine.");
            newItems.Add(new PlannedDowntime { Date = input.Date.Date, MachineId = input.MachineId, ShiftId = input.ShiftId, DowntimeTypeId = item.DowntimeTypeId, StartAt = item.StartAt, EndAt = item.EndAt, Reason = item.Reason.Trim(), CreatedBy = actor });
        }
        var excluded = input.ExcludedMinutes;
        (DateTime Start, DateTime End)? savedBreak = null;
        var savedBreaks = new List<(string Name, DateTime Start, DateTime End)>();
        if (!input.UsePlannedDowntime && await db.PlannedDowntimes.AnyAsync(x => x.Date == input.Date.Date && x.MachineId == input.MachineId && x.ShiftId == input.ShiftId)) throw new ArgumentException("Use automatic planned downtime calculation for this shift.");
        if (input.UsePlannedDowntime && !input.OffProduction) {
            if (shift.UseBreakSchedules) {
                var schedules = await (from link in db.ShiftBreaks join b in db.BreakSchedules on link.BreakScheduleId equals b.Id where link.ShiftId == shift.Id select b).ToListAsync();
                if (!ShiftTimes.TryScheduleBreaks(input.Date, shift, schedules, out savedBreaks)) throw new ArgumentException("Selected breaks must fit within the shift and cannot overlap.");
            } else {
                if (shift.BreakMinutes > 0 && string.IsNullOrWhiteSpace(shift.BreakStartTime)) throw new ArgumentException("Set the break start time or select break schedules for the shift before creating a production plan.");
                if (!ShiftTimes.ValidBreak(shift)) throw new ArgumentException("Invalid shift break time.");
                var legacyBreak = ShiftTimes.Break(input.Date, shift);
                if (legacyBreak.HasValue) { savedBreak = legacyBreak; savedBreaks.Add(("Break", legacyBreak.Value.Start, legacyBreak.Value.End)); }
            }
            var planned = await db.PlannedDowntimes.Where(x => x.Date == input.Date.Date && x.MachineId == input.MachineId && x.ShiftId == input.ShiftId).ToListAsync();
            planned.AddRange(newItems);
            excluded = savedBreaks.Sum(b => (decimal)(b.End - b.Start).TotalMinutes) + planned.Sum(x => (decimal)(x.EndAt - x.StartAt).TotalMinutes - savedBreaks.Sum(b => ShiftTimes.OverlapMinutes(x.StartAt, x.EndAt, b.Start, b.End)));
            if (excluded >= gross) throw new ArgumentException("Break and planned downtime leave no production time. Use OFF Production for a full shift.");
        }
        var preserveTiming = existing?.Schedule != null && existing.Date == input.Date.Date && existing.MachineId == input.MachineId && existing.ShiftId == input.ShiftId && existing.Schedule.OffProduction == input.OffProduction && newItems.Count == 0;
        if (preserveTiming) { gross = existing!.Schedule!.GrossMinutes; excluded = existing.Schedule.ExcludedMinutes; savedBreak = existing.Schedule.BreakStartAt.HasValue && existing.Schedule.BreakEndAt.HasValue ? (existing.Schedule.BreakStartAt.Value, existing.Schedule.BreakEndAt.Value) : null; }
        var plan = new Plan { Date = input.Date.Date, MachineId = input.MachineId, ShiftId = input.ShiftId, ProductId = input.ProductId,
            PlannedMinutes = input.OffProduction ? 0 : gross - excluded, IdealCycleSeconds = product.IdealCycleSeconds,
            Unit = product.Unit, CreatedBy = actor,
            Schedule = new PlanSchedule { GrossMinutes = gross, ExcludedMinutes = input.OffProduction ? gross : excluded,
                BreakStartAt = savedBreak?.Start, BreakEndAt = savedBreak?.End,
                OffProduction = input.OffProduction, Reason = input.Reason?.Trim() ?? "", BatchNumber = input.BatchNumber?.Trim() ?? "", LotNumber = input.OffProduction ? "" : input.LotNumber?.Trim() ?? "", ProductionOrder = input.OffProduction ? "" : input.ProductionOrder?.Trim() ?? "" } };
        db.PlannedDowntimes.AddRange(newItems);
        if (existing != null) {
            existing.Date = plan.Date; existing.MachineId = plan.MachineId; existing.ShiftId = plan.ShiftId;
            if (existing.ProductId != plan.ProductId) { existing.IdealCycleSeconds = plan.IdealCycleSeconds; existing.Unit = plan.Unit; }
            existing.ProductId = plan.ProductId; existing.PlannedMinutes = plan.PlannedMinutes; existing.UpdatedAt = DateTime.UtcNow;
            if (existing.Schedule == null) existing.Schedule = plan.Schedule;
            else { var target = existing.Schedule; var source = plan.Schedule!; target.GrossMinutes = source.GrossMinutes; target.ExcludedMinutes = source.ExcludedMinutes; target.BreakStartAt = source.BreakStartAt; target.BreakEndAt = source.BreakEndAt; target.OffProduction = source.OffProduction; target.Reason = source.Reason; target.BatchNumber = source.BatchNumber; target.LotNumber = source.LotNumber; target.ProductionOrder = source.ProductionOrder; }
            if (!preserveTiming) db.PlanBreaks.RemoveRange(await db.PlanBreaks.Where(x => x.PlanId == existing.Id).ToListAsync());
            plan = existing;
        } else db.Plans.Add(plan);
        foreach (var interval in preserveTiming ? [] : savedBreaks) db.PlanBreaks.Add(new PlanBreak { Plan = plan, Name = interval.Name, StartAt = interval.Start, EndAt = interval.End });
        await db.SaveChangesAsync();
        if (transaction != null) await transaction.CommitAsync();
        return plan;
    }
    public async Task<int> ImportSchedules(List<ScheduleInput> inputs, string actor)
    {
        if (inputs.Count is < 1 or > 100) throw new ArgumentException("Import must contain between 1 and 100 plans.");
        if (!db.Database.IsRelational()) throw new InvalidOperationException("Atomic import requires a relational database.");
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        for (var i = 0; i < inputs.Count; i++) {
            try { await CreateSchedule(inputs[i] with { UsePlannedDowntime = true, ExcludedMinutes = 0 }, actor); }
            catch (ArgumentException ex) { throw new ArgumentException($"Row {i + 2}: {ex.Message}"); }
            catch (InvalidOperationException ex) { throw new InvalidOperationException($"Row {i + 2}: {ex.Message}"); }
        }
        await transaction.CommitAsync(); return inputs.Count;
    }
    public async Task SaveQuality(int planId, QualityInput input)
    {
        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var plan = await db.Plans.Include(x => x.Production).Include(x => x.Schedule).SingleOrDefaultAsync(x => x.Id == planId)
            ?? throw new KeyNotFoundException("Plan not found.");
        if (plan.Status is not ("DRAFT" or "REJECTED")) throw new InvalidOperationException("Report is locked. Quality can only be updated for draft or rejected reports.");
        if (plan.Schedule?.OffProduction == true) throw new InvalidOperationException("Production results cannot be entered for non-production shifts.");
        if (plan.ProductionCompletedAt == null) throw new InvalidOperationException("Mark production as finished before entering quality results.");
        var rejects = input.Rejects ?? [];
        if (input.TotalCount < 0 || input.TotalCount > 1000000000 || decimal.Round(input.TotalCount, 4) != input.TotalCount || rejects.Count > 30 ||
            (input.Notes?.Length ?? 0) > 500 || rejects.Any(x => string.IsNullOrWhiteSpace(x.Category) || x.Category.Length > 80 || x.Quantity <= 0 || x.Quantity > input.TotalCount || decimal.Round(x.Quantity, 4) != x.Quantity) ||
            rejects.Sum(x => x.Quantity) > input.TotalCount)
            throw new ArgumentException("Invalid production or reject quantity. Rejects cannot exceed production. Use at most 4 decimal places.");
        if (plan.Unit == "unit" && (decimal.Truncate(input.TotalCount) != input.TotalCount || rejects.Any(x => decimal.Truncate(x.Quantity) != x.Quantity)))
            throw new ArgumentException("Products measured in units require whole-number quantities.");
        db.QualityRejects.RemoveRange(await db.QualityRejects.Where(x => x.PlanId == planId).ToListAsync());
        db.QualityRejects.AddRange(rejects.Select(x => new QualityReject { PlanId = planId, Category = x.Category.Trim(), Quantity = x.Quantity }));
        plan.TotalCount = input.TotalCount;
        plan.GoodCount = input.TotalCount - rejects.Sum(x => x.Quantity);
        plan.DefectReason = input.Notes?.Trim() ?? "";
        plan.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync();
        if (transaction != null) await transaction.CommitAsync();
    }
    public async Task SaveStandard(OperationalStandard input)
    {
        var standard = await db.Standards.FindAsync(1);
        if (standard == null) { standard = new OperationalStandard(); db.Standards.Add(standard); }
        standard.CleaningMinutes = input.CleaningMinutes;
        standard.ChangeoverMinutes = input.ChangeoverMinutes;
        await db.SaveChangesAsync();
    }
}

public class WorkflowService(IWorkflowRepository repository, IOeeRepository reports, OeeContext db)
{
    public Task<Plan> CreateSchedule(ScheduleInput input, string actor) => repository.CreateSchedule(input, actor);
    public Task SaveQuality(int id, QualityInput input) => repository.SaveQuality(id, input);
    public async Task<object> Downtimes(OeeFilter filter)
    {
        var rows = await reports.Report(filter);
        var plans = rows.ToDictionary(x => x.Plan.Id);
        var downs = await reports.Downtimes(plans.Keys.ToArray());
        var planIds = plans.Keys.ToArray();
        var machineEventDowntimeIds = (await db.MachineDowntimeEvents.AsNoTracking().Where(x => x.DowntimeId != null && planIds.Contains(x.PlanId)).Select(x => x.DowntimeId!.Value).ToListAsync()).ToHashSet();
        var downtimeIds = downs.Select(x => x.Id).ToArray();
        var repairs = await db.MaintenanceRepairs.AsNoTracking().Where(x => downtimeIds.Contains(x.DowntimeId)).ToDictionaryAsync(x => x.DowntimeId);
        return downs.Select(d => new { d.Id, d.PlanId, d.DowntimeTypeId, d.StartAt, d.EndAt, d.Reason, d.Verified, d.VerifiedBy, isMachineEvent = machineEventDowntimeIds.Contains(d.Id), repair = repairs.GetValueOrDefault(d.Id),
            durationMinutes = (decimal)(d.EndAt - d.StartAt).TotalMinutes, machine = plans[d.PlanId].Machine,
            shift = plans[d.PlanId].Shift, date = plans[d.PlanId].Plan.Date, status = plans[d.PlanId].Plan.Status });
    }
}

[ApiController, Route("api/oee/workflow"), Authorize]
public class WorkflowController(IWorkflowRepository repository, WorkflowService service) : ControllerBase
{
    [HttpGet("standards")]
    public async Task<object> Standards() => await repository.Standard() ?? new OperationalStandard();
    [HttpPut("standards"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Standards(OperationalStandard input)
    {
        if (input.CleaningMinutes < 0 || input.ChangeoverMinutes < 0 || input.CleaningMinutes > 1440 || input.ChangeoverMinutes > 1440) return BadRequest("Standard duration must be between 0 and 1440 minutes.");
        await repository.SaveStandard(input); return Ok(new { saved = true });
    }
    public static DateTimeOffset ServerLogTime(DateTime utc, TimeZoneInfo zone) => TimeZoneInfo.ConvertTime(new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)), zone);
    [HttpGet("logs"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<object> Logs() => (await repository.Activities()).Select(entry => new {
        entry.Id, entry.OccurredAt, occurredAtServer = ServerLogTime(entry.OccurredAt, TimeZoneInfo.Local), entry.Actor, entry.Entity, entry.Action, entry.Reference
    }).ToArray();
    [HttpGet("quality/{id:int}")]
    public async Task<object> Quality(int id) => await repository.Rejects(id);
    [HttpPut("quality/{id:int}"), Authorize(Roles = "ADMIN,SUPERVISOR,OPERATOR")]
    public Task<IActionResult> Quality(int id, QualityInput input) => Execute(async () => { await service.SaveQuality(id, input); return new { saved = true }; });
    [HttpPost("plans"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public Task<IActionResult> Plan(ScheduleInput input) => Execute(async () => await service.CreateSchedule(input, User.Identity?.Name ?? ""));
    [HttpPut("plans/{id:int}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public Task<IActionResult> UpdatePlan(int id, ScheduleInput input) => Execute(async () => await repository.UpdateSchedule(id, input, User.Identity?.Name ?? ""));
    [HttpDelete("plans/{id:int}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public Task<IActionResult> DeletePlan(int id) => Execute(async () => { await repository.DeleteSchedule(id); return new { deleted = true }; });
    [HttpPost("plans/import"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public Task<IActionResult> ImportPlans(List<ScheduleInput>? inputs) => Execute(async () => new { imported = await repository.ImportSchedules(inputs ?? [], User.Identity?.Name ?? "") });
    [HttpGet("downtimes")]
    public async Task<IActionResult> Downtimes(DateTime? from, DateTime? to, int? machineId, int? shiftId, int? productId, string? status = null, int? locationId = null)
    {
        if (from > to || to?.Date == DateTime.MaxValue.Date) return BadRequest("Invalid date range.");
        if (!OeeFilter.ValidStatus(status)) return BadRequest("Invalid report status.");
        return Ok(await service.Downtimes(new(from, to, machineId, shiftId, productId, status, locationId)));
    }
    private async Task<IActionResult> Execute(Func<Task<object>> operation)
    {
        try { return Ok(await operation()); }
        catch (ArgumentException ex) { return BadRequest(ex.Message); }
        catch (KeyNotFoundException ex) { return NotFound(ex.Message); }
        catch (InvalidOperationException ex) { return Conflict(ex.Message); }
    }
}
