using System.Data;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee"), Authorize]
public class OeeController(OeeContext db, IOeeRepository repository, OeeService service) : ControllerBase {
    [HttpGet("approvals/pending-count")] public async Task<object> PendingApprovalCount() => new { count = await db.Plans.CountAsync(p => p.Status == "PENDING") };
    [HttpGet("masters")] public async Task<object> Masters() => new { locations=await db.Locations.ToListAsync(), machines=await db.Machines.ToListAsync(), products=await db.Products.ToListAsync(), shifts=await db.Shifts.ToListAsync(), downtimeTypes=await db.DowntimeTypes.ToListAsync(), breakSchedules=await db.BreakSchedules.ToListAsync(), shiftBreaks=await db.ShiftBreaks.ToListAsync() };
    private static bool InvalidReferenceValue(decimal? value) => value.HasValue && (value < 0 || value > 9999999999m || decimal.Round(value.Value, 4) != value);
    [HttpPost("locations"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> AddLocation([FromBody] Location input) { var name=input.Name?.Trim(); if(string.IsNullOrEmpty(name) || name.Length>150) return BadRequest("Enter a valid location name."); if(await db.Locations.AnyAsync(x=>x.Name==name)) return Conflict("Location already exists."); var location=new Location { Name=name }; db.Locations.Add(location); await db.SaveChangesAsync(); return Ok(location); }
    [HttpPut("locations/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> UpdateLocation(int id,[FromBody] Location input) { var name=input.Name?.Trim(); if(string.IsNullOrEmpty(name) || name.Length>150)return BadRequest("Enter a valid location name."); var location=await db.Locations.FindAsync(id); if(location==null)return NotFound(); if(await db.Locations.AnyAsync(x=>x.Id!=id && x.Name==name))return Conflict("Location already exists."); location.Name=name; await db.SaveChangesAsync(); return Ok(location); }
    [HttpDelete("locations/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> DeleteLocation(int id) { await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var location=await db.Locations.FindAsync(id); if(location==null)return NotFound(); if(await db.Machines.AnyAsync(x=>x.LocationId==id))return Conflict("This location is assigned to machines. Move those machines before deleting it."); db.Locations.Remove(location); await db.SaveChangesAsync(); if(tx!=null)await tx.CommitAsync(); return Ok(new {deleted=true}); }
    public record MachineLocationInput(int? LocationId);
    [HttpPut("machines/{id:int}/location"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> UpdateMachineLocation(int id,MachineLocationInput input) { var machine=await db.Machines.FindAsync(id); if(machine==null)return NotFound(); if(input.LocationId.HasValue && !await db.Locations.AnyAsync(x=>x.Id==input.LocationId.Value))return BadRequest("Location not found."); machine.LocationId=input.LocationId; await db.SaveChangesAsync(); return Ok(machine); }
    [HttpPost("machines"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Machine([FromBody] Machine m) { if(string.IsNullOrWhiteSpace(m.Name) || m.Name.Length>150 || m.EntityId?.Length>150 || InvalidReferenceValue(m.StandardSpeedPpm) || InvalidReferenceValue(m.MinSpeedPpm) || InvalidReferenceValue(m.MaxSpeedPpm) || (m.MinSpeedPpm.HasValue && m.MaxSpeedPpm.HasValue && m.MinSpeedPpm > m.MaxSpeedPpm)) return BadRequest("Enter a valid machine name and non-negative standard speed."); if(m.LocationId.HasValue && !await db.Locations.AnyAsync(x=>x.Id==m.LocationId.Value))return BadRequest("Location not found."); m.EntityId = string.IsNullOrWhiteSpace(m.EntityId) ? null : m.EntityId.Trim(); m.Id=0; db.Machines.Add(m); await db.SaveChangesAsync(); return Ok(m); }
    public record MachineDetailsInput(string? EntityId, decimal? StandardSpeedPpm, decimal? MinSpeedPpm, decimal? MaxSpeedPpm);
    [HttpPut("machines/{id:int}/details"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateMachineDetails(int id, [FromBody] MachineDetailsInput input) {
        if (input.EntityId?.Length > 150 || InvalidReferenceValue(input.StandardSpeedPpm) || InvalidReferenceValue(input.MinSpeedPpm) || InvalidReferenceValue(input.MaxSpeedPpm) || (input.MinSpeedPpm.HasValue && input.MaxSpeedPpm.HasValue && input.MinSpeedPpm > input.MaxSpeedPpm)) return BadRequest("Enter an Entity ID of at most 150 characters and valid non-negative speeds; minimum must not exceed maximum.");
        var machine = await db.Machines.FindAsync(id); if (machine == null) return NotFound();
        machine.EntityId = string.IsNullOrWhiteSpace(input.EntityId) ? null : input.EntityId.Trim(); machine.StandardSpeedPpm = input.StandardSpeedPpm; machine.MinSpeedPpm = input.MinSpeedPpm; machine.MaxSpeedPpm = input.MaxSpeedPpm;
        await db.SaveChangesAsync(); return Ok(machine);
    }
    public record MachineSpeedInput(decimal? StandardSpeedPpm, decimal? MinSpeedPpm = null, decimal? MaxSpeedPpm = null);
    [HttpPut("machines/{id:int}/standard-speed"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateMachineSpeed(int id, [FromBody] MachineSpeedInput input) {
        if (InvalidReferenceValue(input.StandardSpeedPpm) || InvalidReferenceValue(input.MinSpeedPpm) || InvalidReferenceValue(input.MaxSpeedPpm) || (input.MinSpeedPpm.HasValue && input.MaxSpeedPpm.HasValue && input.MinSpeedPpm > input.MaxSpeedPpm)) return BadRequest("Enter valid non-negative speeds; minimum must not exceed maximum.");
        var machine = await db.Machines.FindAsync(id); if (machine == null) return NotFound();
        machine.StandardSpeedPpm = input.StandardSpeedPpm; machine.MinSpeedPpm = input.MinSpeedPpm; machine.MaxSpeedPpm = input.MaxSpeedPpm; await db.SaveChangesAsync(); return Ok(machine);
    }
    [HttpPost("products"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Product([FromBody] Product p) {
        if(string.IsNullOrWhiteSpace(p.Name) || p.Name.Length>150 || p.IdealCycleSeconds<=0 || p.IdealCycleSeconds>86400 || !await db.ProductionUnits.AnyAsync(x => x.Code == p.Unit) || InvalidReferenceValue(p.CapacityPerHour) || InvalidReferenceValue(p.SetupMinutes)) return BadRequest("Enter a name, a positive ideal cycle time, and valid non-negative product values.");
        p.Id=0; db.Products.Add(p); await db.SaveChangesAsync(); return Ok(p);
    }
    [HttpPut("products/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateProduct(int id, Product input) {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 150 || input.IdealCycleSeconds <= 0 || input.IdealCycleSeconds > 86400 || !await db.ProductionUnits.AnyAsync(x => x.Code == input.Unit) || InvalidReferenceValue(input.CapacityPerHour) || InvalidReferenceValue(input.SetupMinutes)) return BadRequest("Invalid product values.");
        var item = await db.Products.FindAsync(id); if (item == null) return NotFound();
        item.Name = input.Name.Trim(); item.Unit = input.Unit; item.IdealCycleSeconds = input.IdealCycleSeconds; item.CapacityPerHour = input.CapacityPerHour; item.SetupMinutes = input.SetupMinutes;
        await db.SaveChangesAsync(); return Ok(item);
    }
    [HttpDelete("products/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> DeleteProduct(int id) {
        var item = await db.Products.FindAsync(id); if (item == null) return NotFound();
        if (await db.Plans.AnyAsync(x => x.ProductId == id)) return Conflict("Product is used by production history and cannot be deleted.");
        db.Products.Remove(item); await db.SaveChangesAsync(); return Ok(new { deleted = true });
    }
    [HttpPut("shifts/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateShift(int id, Shift input) {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 100 || !TimeOnly.TryParse(input.StartTime, out var start) || !TimeOnly.TryParse(input.EndTime, out var end) || input.BreakMinutes < 0 || input.BreakMinutes >= 1440 || (input.BreakMinutes > 0 && string.IsNullOrWhiteSpace(input.BreakStartTime)) || !ShiftTimes.ValidBreak(input)) return BadRequest("Invalid shift or break time.");
        var item = await db.Shifts.FindAsync(id); if (item == null) return NotFound();
        var others = await db.Shifts.Where(x => x.Id != id).ToListAsync();
        if (others.Any(x => TimeOnly.TryParse(x.StartTime, out var a) && TimeOnly.TryParse(x.EndTime, out var b) && ShiftsOverlap(start, end, a, b))) return Conflict("Shift overlaps another shift.");
        var selected = await (from link in db.ShiftBreaks join b in db.BreakSchedules on link.BreakScheduleId equals b.Id where link.ShiftId == id select b).ToListAsync();
        if (item.UseBreakSchedules && !ShiftTimes.TryScheduleBreaks(new DateTime(2026, 1, 1), input, selected, out _)) return BadRequest("Assigned interruptions must fit within the shift.");
        item.Name = input.Name.Trim(); item.StartTime = input.StartTime; item.EndTime = input.EndTime; item.BreakMinutes = input.BreakMinutes; item.BreakStartTime = input.BreakStartTime;
        await db.SaveChangesAsync(); return Ok(item);
    }
    [HttpDelete("shifts/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> DeleteShift(int id) {
        var item = await db.Shifts.FindAsync(id); if (item == null) return NotFound();
        if (await db.Plans.AnyAsync(x => x.ShiftId == id) || await db.PlannedDowntimes.AnyAsync(x => x.ShiftId == id)) return Conflict("Shift is used by production history or scheduled downtime and cannot be deleted.");
        db.ShiftBreaks.RemoveRange(await db.ShiftBreaks.Where(x => x.ShiftId == id).ToListAsync()); db.Shifts.Remove(item); await db.SaveChangesAsync(); return Ok(new { deleted = true });
    }
    [HttpPut("downtime-types/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateDowntimeType(int id, DowntimeType input) {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > 150) return BadRequest("Enter a valid name.");
        var item = await db.DowntimeTypes.FindAsync(id); if (item == null) return NotFound();
        item.Name = input.Name.Trim(); item.CountsForOee = input.CountsForOee; await db.SaveChangesAsync(); return Ok(item);
    }
    [HttpDelete("downtime-types/{id:int}"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> DeleteDowntimeType(int id) {
        var item = await db.DowntimeTypes.FindAsync(id); if (item == null) return NotFound();
        if (await db.Downtimes.AnyAsync(x => x.DowntimeTypeId == id) || await db.PlannedDowntimes.AnyAsync(x => x.DowntimeTypeId == id)) return Conflict("Downtime type is used by history or scheduled downtime and cannot be deleted.");
        db.DowntimeTypes.Remove(item); await db.SaveChangesAsync(); return Ok(new { deleted = true });
    }
    [HttpPost("shifts"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Shift([FromBody] Shift s) {
        if(string.IsNullOrWhiteSpace(s.Name) || s.Name.Length>100 || !TimeOnly.TryParse(s.StartTime,out var start) || !TimeOnly.TryParse(s.EndTime,out var end) || s.BreakMinutes<0 || s.BreakMinutes>=1440 || (s.BreakMinutes > 0 && string.IsNullOrWhiteSpace(s.BreakStartTime)) || !ShiftTimes.ValidBreak(s)) return BadRequest("Invalid shift or break time. The break must fit within the shift.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var shifts = await db.Shifts.ToListAsync();
        foreach (var existing in shifts) {
            if (!TimeOnly.TryParse(existing.StartTime, out var existingStart) || !TimeOnly.TryParse(existing.EndTime, out var existingEnd)) return BadRequest("An existing shift has invalid times. Please correct it before adding a shift.");
            if (ShiftsOverlap(start, end, existingStart, existingEnd)) return Conflict($"Shift time overlaps with {existing.Name} ({existing.StartTime} - {existing.EndTime}).");
        }
        s.Id=0; db.Shifts.Add(s); await db.SaveChangesAsync(); if(tx!=null) await tx.CommitAsync(); return Ok(s);
    }
    public record ShiftBreakInput(string? BreakStartTime);
    public record ShiftBreakSchedulesInput(List<int>? BreakScheduleIds);
    [HttpPut("shifts/{id:int}/break-schedules"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateShiftBreakSchedules(int id, ShiftBreakSchedulesInput input) {
        var ids = input.BreakScheduleIds ?? []; if (ids.Count > 30 || ids.Distinct().Count() != ids.Count) return BadRequest("Select at most 30 distinct breaks.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var shift = await db.Shifts.FindAsync(id); if (shift == null) return NotFound();
        var breaks = await db.BreakSchedules.Where(x => ids.Contains(x.Id)).ToListAsync(); if (breaks.Count != ids.Count) return BadRequest("A selected break was not found.");
        if (!ShiftTimes.TryScheduleBreaks(new DateTime(2026, 1, 1), shift, breaks, out _)) return BadRequest("Selected breaks must fit inside the shift and cannot overlap.");
        db.ShiftBreaks.RemoveRange(await db.ShiftBreaks.Where(x => x.ShiftId == id).ToListAsync());
        db.ShiftBreaks.AddRange(ids.Select(breakId => new ShiftBreak { ShiftId = id, BreakScheduleId = breakId })); shift.UseBreakSchedules = true;
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return Ok(new { saved = true });
    }
    [HttpPut("shifts/{id:int}/break-start"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateShiftBreak(int id, ShiftBreakInput input) {
        var shift = await db.Shifts.FindAsync(id); if (shift == null) return NotFound();
        var candidate = new Shift { StartTime = shift.StartTime, EndTime = shift.EndTime, BreakMinutes = shift.BreakMinutes, BreakStartTime = input.BreakStartTime };
        if (!ShiftTimes.ValidBreak(candidate) || (shift.BreakMinutes > 0 && string.IsNullOrEmpty(input.BreakStartTime))) return BadRequest("Enter a break start time within the shift.");
        shift.BreakStartTime = input.BreakStartTime; await db.SaveChangesAsync(); return Ok(shift);
    }
    private static bool ShiftsOverlap(TimeOnly start, TimeOnly end, TimeOnly otherStart, TimeOnly otherEnd) {
        var day = TimeSpan.TicksPerDay;
        long a = start.Ticks, b = end.Ticks, c = otherStart.Ticks, d = otherEnd.Ticks;
        if (b <= a) b += day;
        if (d <= c) d += day;
        return a < d && c < b || a < d + day && c + day < b || a < d - day && c - day < b;
    }
    [HttpPost("downtime-types"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Type([FromBody] DowntimeType t) { if(string.IsNullOrWhiteSpace(t.Name)||t.Name.Length>150 || (t.Category != null && t.Category != "PLANNED" && t.Category != "UNPLANNED")) return BadRequest("Enter a valid downtime name and category."); if (t.CauseGroup != null && (t.Category != "UNPLANNED" || !ValidCauseGroup(t.CauseGroup))) return BadRequest("Select a valid cause group for unplanned downtime."); t.Id=0; db.DowntimeTypes.Add(t); await db.SaveChangesAsync(); return Ok(t); }
    private static bool ValidCauseGroup(string value) => value is "ADJUSTMENT" or "BREAKDOWN" or "OPERATIONAL" or "EXTERNAL";
    public record DowntimeCauseGroupInput(string? CauseGroup);
    [HttpPut("downtime-types/{id:int}/cause-group"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> SetCauseGroup(int id, [FromBody] DowntimeCauseGroupInput input) {
        if (input.CauseGroup != null && !ValidCauseGroup(input.CauseGroup)) return BadRequest("Invalid cause group.");
        var type = await db.DowntimeTypes.FindAsync(id); if (type == null) return NotFound();
        if (input.CauseGroup != null && type.Category != "UNPLANNED") return BadRequest("Only unplanned downtime can have a cause group.");
        type.CauseGroup = input.CauseGroup; await db.SaveChangesAsync(); return Ok(type);
    }
    public record DowntimeCategoryInput(string Category);
    [HttpPut("downtime-types/{id:int}/category"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> SetDowntimeCategory(int id, [FromBody] DowntimeCategoryInput input) {
        if (input.Category != "PLANNED" && input.Category != "UNPLANNED") return BadRequest("Invalid downtime category.");
        var type = await db.DowntimeTypes.FindAsync(id); if (type == null) return NotFound();
        type.Category = input.Category; if (input.Category != "UNPLANNED") type.CauseGroup = null; await db.SaveChangesAsync(); return Ok(type);
    }
    [HttpGet("report")] public async Task<IActionResult> Report([FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] int? machineId, [FromQuery] int? shiftId, [FromQuery] int? productId, [FromQuery] string? status = null, [FromQuery] int? locationId = null) { if(from>to || to?.Date==DateTime.MaxValue.Date) return BadRequest("Invalid date range."); if (!OeeFilter.ValidStatus(status)) return BadRequest("Invalid report status."); return Ok(await service.Report(new(from,to,machineId,shiftId,productId,status,locationId))); }
    public record CreatePlan(DateTime Date,int MachineId,int ShiftId,int ProductId,decimal PlannedMinutes);
    [HttpPost("plans"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> AddPlan(CreatePlan input) {
        var product=await db.Products.FindAsync(input.ProductId); if(product==null || !await db.Machines.AnyAsync(x=>x.Id==input.MachineId) || !await db.Shifts.AnyAsync(x=>x.Id==input.ShiftId) || input.PlannedMinutes<0 || input.PlannedMinutes>1440 || input.Date==default) return BadRequest("Invalid plan data.");
        if(await db.PlannedDowntimes.AnyAsync(x => x.Date == input.Date.Date && x.MachineId == input.MachineId && x.ShiftId == input.ShiftId)) return BadRequest("Use the planner to include planned downtime in production time.");
        if(await db.Plans.AnyAsync(x=>x.Date==input.Date.Date && x.MachineId==input.MachineId && x.ShiftId==input.ShiftId)) return Conflict("A plan already exists for this machine and shift on this date.");
        var p=new Plan { Date=input.Date.Date,MachineId=input.MachineId,ShiftId=input.ShiftId,ProductId=input.ProductId,PlannedMinutes=input.PlannedMinutes,IdealCycleSeconds=product.IdealCycleSeconds,Unit=product.Unit,CreatedBy=User.Identity?.Name??"" }; db.Plans.Add(p); await db.SaveChangesAsync(); return Ok(p);
    }
    public record ProductionInput(decimal TotalCount,decimal GoodCount,string? DefectReason);
    [HttpPost("plans/{id:int}/finish-production"), Authorize(Roles="ADMIN,SUPERVISOR,OPERATOR")]
    public async Task<IActionResult> FinishProduction(int id) {
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var plan = await db.Plans.Include(x => x.Schedule).SingleOrDefaultAsync(x => x.Id == id);
        if (plan == null) return NotFound();
        if (plan.Status is not ("DRAFT" or "REJECTED") || plan.Schedule?.OffProduction == true) return Conflict("Only draft or rejected production plans can be marked finished.");
        if (plan.ProductionCompletedAt == null) { plan.ProductionCompletedAt = DateTime.UtcNow; plan.UpdatedAt = DateTime.UtcNow; await db.SaveChangesAsync(); }
        if (tx != null) await tx.CommitAsync(); return Ok(new { plan.Id, plan.ProductionCompletedAt });
    }
    [HttpPut("plans/{id:int}/production"), Authorize(Roles="ADMIN,SUPERVISOR,OPERATOR")] public async Task<IActionResult> Production(int id, ProductionInput input) { await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==id); if(p==null) return NotFound(); if(p.Status!="DRAFT" && p.Status!="REJECTED") return Conflict("Report is locked."); if(p.ProductionCompletedAt == null) return Conflict("Mark production as finished before entering quality results."); if(input.TotalCount<0||input.TotalCount>1000000000||input.GoodCount<0||input.GoodCount>input.TotalCount||decimal.Round(input.TotalCount,4)!=input.TotalCount||decimal.Round(input.GoodCount,4)!=input.GoodCount||p.Schedule?.OffProduction==true||(p.Unit=="unit"&&(decimal.Truncate(input.TotalCount)!=input.TotalCount||decimal.Truncate(input.GoodCount)!=input.GoodCount)) || (input.DefectReason?.Length??0)>500) return BadRequest("Invalid production quantity."); db.QualityRejects.RemoveRange(await db.QualityRejects.Where(x=>x.PlanId==id).ToListAsync()); if(input.TotalCount>input.GoodCount) db.QualityRejects.Add(new QualityReject { PlanId=id,Category="Reject",Quantity=input.TotalCount-input.GoodCount }); p.TotalCount=input.TotalCount;p.GoodCount=input.GoodCount;p.DefectReason=input.DefectReason??"";p.UpdatedAt=DateTime.UtcNow;await db.SaveChangesAsync();if(tx!=null)await tx.CommitAsync();return Ok(p); }
    public record DowntimeInput(int DowntimeTypeId,DateTime StartAt,DateTime EndAt,string Reason,string? MachineState = null);
    [HttpPost("plans/{id:int}/downtimes"), Authorize(Roles="ADMIN,SUPERVISOR,OPERATOR")] public async Task<IActionResult> AddDowntime(int id, DowntimeInput input) {
        await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==id); if(p==null) return NotFound(); if(p.Status!="DRAFT" && p.Status!="REJECTED") return Conflict("Report is locked.");
        var shift=await db.Shifts.FindAsync(p.ShiftId);
        if(shift==null || !TimeOnly.TryParse(shift.StartTime,out var shiftStart) || !TimeOnly.TryParse(shift.EndTime,out var shiftEnd))return BadRequest("Invalid shift times.");
        var windowStart=p.Date.Date+shiftStart.ToTimeSpan();var windowEnd=p.Date.Date+shiftEnd.ToTimeSpan();if(windowEnd<=windowStart)windowEnd=windowEnd.AddDays(1);
        if(p.Schedule?.OffProduction==true || input.StartAt<windowStart || input.EndAt>windowEnd)return BadRequest("Downtime must fall within the production shift hours.");
        if (p.Schedule?.BreakStartAt is DateTime breakStart && p.Schedule.BreakEndAt is DateTime breakEnd && input.StartAt < breakEnd && input.EndAt > breakStart) return Conflict("Downtime overlaps the break already excluded from production time.");
        if (await db.PlanBreaks.AnyAsync(x => x.PlanId == p.Id && x.StartAt < input.EndAt && x.EndAt > input.StartAt)) return Conflict("Downtime overlaps a break already excluded from production time.");
        if(await db.PlannedDowntimes.AnyAsync(x => x.MachineId == p.MachineId && x.Date == p.Date.Date && x.ShiftId == p.ShiftId && x.StartAt < input.EndAt && x.EndAt > input.StartAt)) return Conflict("Downtime overlaps planned downtime already excluded from production time.");
        if(input.StartAt>=input.EndAt || string.IsNullOrWhiteSpace(input.Reason) || input.Reason.Length>500 || !await db.DowntimeTypes.AnyAsync(x=>x.Id==input.DowntimeTypeId)) return BadRequest("Invalid downtime data.");
        if (input.MachineState != null && input.MachineState is not ("IDLE" or "HELD" or "STOPPED" or "ABORTED")) return BadRequest("Invalid machine state.");
        if(await (from d in db.Downtimes join plan in db.Plans on d.PlanId equals plan.Id where plan.MachineId==p.MachineId && d.StartAt<input.EndAt && d.EndAt>input.StartAt select d).AnyAsync()) return Conflict("Machine downtime overlaps an existing event.");
        var entry=new Downtime { PlanId=id,DowntimeTypeId=input.DowntimeTypeId,StartAt=input.StartAt,EndAt=input.EndAt,Reason=input.Reason,MachineState=input.MachineState }; db.Downtimes.Add(entry); await db.SaveChangesAsync(); if(tx!=null)await tx.CommitAsync(); return Ok(entry);
    }
    [HttpGet("plans/{id:int}/downtimes")] public async Task<object> PlanDowntimes(int id) => await db.Downtimes.Where(x=>x.PlanId==id).ToListAsync();
    [HttpGet("plans/{id:int}/breaks")] public async Task<IActionResult> PlanBreaks(int id) {
        if (!await db.Plans.AnyAsync(x => x.Id == id)) return NotFound();
        return Ok(await db.PlanBreaks.AsNoTracking().Where(x => x.PlanId == id).OrderBy(x => x.StartAt).Select(x => new { x.Name, x.StartAt, x.EndAt }).ToListAsync());
    }
    [HttpPost("downtimes/{id:int}/verify"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Verify(int id) { await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var d=await db.Downtimes.FindAsync(id); if(d==null)return NotFound(); var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==d.PlanId); if(p==null || (p.Status!="DRAFT" && p.Status!="REJECTED"))return Conflict("Report is locked."); if(d.Verified)return Ok(d); var type=await db.DowntimeTypes.FindAsync(d.DowntimeTypeId); if(type?.CountsForOee==true) {var current=await (from item in db.Downtimes join t in db.DowntimeTypes on item.DowntimeTypeId equals t.Id where item.PlanId==p.Id && item.Verified && t.CountsForOee select item).ToListAsync();if((decimal)current.Sum(x=>(x.EndAt-x.StartAt).TotalMinutes)+(decimal)(d.EndAt-d.StartAt).TotalMinutes>p.PlannedMinutes)return BadRequest("Total downtime exceeds planned production time.");} d.Verified=true;d.VerifiedBy=User.Identity?.Name;await db.SaveChangesAsync();if(tx!=null)await tx.CommitAsync();return Ok(d); }
    [HttpDelete("plans/{id:int}/result-and-plan"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> DeleteResultAndPlan(int id) {
        await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null;
        var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==id);
        if(p==null)return NotFound();
        if(p.ProductionCompletedAt==null)return Conflict("Production has not been finished.");
        var downs=await db.Downtimes.Where(x=>x.PlanId==id).ToListAsync(); var ids=downs.Select(x=>x.Id).ToArray();
        db.MaintenanceRepairs.RemoveRange(await db.MaintenanceRepairs.Where(x=>ids.Contains(x.DowntimeId)).ToListAsync());
        db.MachineDowntimeEvents.RemoveRange(await db.MachineDowntimeEvents.Where(x=>x.PlanId==id || (x.DowntimeId!=null && ids.Contains(x.DowntimeId.Value))).ToListAsync());
        db.Downtimes.RemoveRange(downs); db.QualityRejects.RemoveRange(await db.QualityRejects.Where(x=>x.PlanId==id).ToListAsync());
        db.PlanBreaks.RemoveRange(await db.PlanBreaks.Where(x=>x.PlanId==id).ToListAsync());
        if(p.Schedule!=null)db.Schedules.Remove(p.Schedule); db.ProductionResults.Remove(p.Production); db.Plans.Remove(p);
        await db.SaveChangesAsync(); if(tx!=null)await tx.CommitAsync(); return Ok(new { deleted=true });
    }
    public record Decision(string Action,string? Note);
    [HttpPost("plans/{id:int}/decision"), Authorize(Roles="ADMIN,SUPERVISOR,OPERATOR")] public async Task<IActionResult> Decide(int id,Decision input) { await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==id);if(p==null)return NotFound(); if((input.Note?.Length??0)>500)return BadRequest("Notes are too long.");
        if(input.Action=="submit" && (p.Status=="DRAFT" || p.Status=="REJECTED")) {
            if(p.Schedule?.OffProduction != true && p.ProductionCompletedAt == null) return Conflict("Mark production as finished before submitting the report.");
            if(await db.MachineDowntimeEvents.AnyAsync(x => x.PlanId == id && x.DowntimeId == null)) return Conflict("Confirm all machine downtime events before submitting the report.");
            if(await db.Downtimes.AnyAsync(x=>x.PlanId==id && !x.Verified))return BadRequest("All downtime must be verified."); var row=(await repository.Report(new(p.Date,p.Date,p.MachineId,p.ShiftId,p.ProductId))).Single(x=>x.Plan.Id==id); if(row.RunMinutes<0)return BadRequest("Downtime exceeds planned production time."); p.Status="PENDING";p.ReviewedBy=null;p.ReviewedAt=null;p.ReviewNote=null; }
        else if((input.Action=="approve" || input.Action=="reject") && (p.Status=="PENDING" || p.Status=="APPROVED" || p.Status=="REJECTED") && (User.IsInRole("ADMIN") || User.IsInRole("SUPERVISOR"))) { if(input.Action=="reject" && string.IsNullOrWhiteSpace(input.Note))return BadRequest("A rejection reason is required."); if(input.Action=="approve" && p.Status=="REJECTED") { if(await db.Downtimes.AnyAsync(x=>x.PlanId==id && !x.Verified))return BadRequest("All downtime must be verified."); var row=(await repository.Report(new(p.Date,p.Date,p.MachineId,p.ShiftId,p.ProductId))).Single(x=>x.Plan.Id==id); if(row.RunMinutes<0)return BadRequest("Downtime exceeds planned production time."); } p.Status=input.Action=="approve"?"APPROVED":"REJECTED";p.ReviewedBy=User.Identity?.Name;p.ReviewedAt=DateTime.UtcNow;p.ReviewNote=input.Note; }
        else return Conflict("Invalid or unauthorized status transition."); p.UpdatedAt=DateTime.UtcNow;await db.SaveChangesAsync();if(tx!=null)await tx.CommitAsync();return Ok(p); }
    [HttpGet("export/{kind}")] public async Task<IActionResult> Export(string kind,[FromQuery] DateTime? from,[FromQuery] DateTime? to,[FromQuery] int? machineId,[FromQuery] int? shiftId,[FromQuery] int? productId,[FromQuery] string? status = null,[FromQuery] string? search = null,[FromQuery] int? locationId = null,[FromQuery] int? categoryId = null) {
        if(!new[]{"performance","calculation","downtime","quality","approval","analytics","reliability"}.Contains(kind) || from>to || to?.Date==DateTime.MaxValue.Date)return BadRequest("Invalid report type or date range.");
        if (!OeeFilter.ValidStatus(status)) return BadRequest("Invalid report status.");
        var rows=await repository.Report(new(from,to,machineId,shiftId,productId,status,locationId)); if(kind=="approval") { rows=rows.Where(x=>x.Plan.Status is "PENDING" or "APPROVED" or "REJECTED").ToList(); if(!string.IsNullOrEmpty(search)) rows=rows.Where(x=>System.Text.Json.JsonSerializer.Serialize(x, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web)).Contains(search, StringComparison.OrdinalIgnoreCase)).ToList(); } var ids=rows.Select(x=>x.Plan.Id).ToArray(); var downs=await repository.Downtimes(ids); var types=await db.DowntimeTypes.ToDictionaryAsync(x=>x.Id,x=>x.Name);
        var locationName = locationId == 0 ? "Not assigned" : locationId.HasValue ? await db.Locations.Where(x => x.Id == locationId).Select(x => x.Name).FirstOrDefaultAsync() ?? "Unknown" : "All locations";
        var machineName = machineId.HasValue ? await db.Machines.Where(x => x.Id == machineId).Select(x => x.Name).FirstOrDefaultAsync() ?? "Unknown" : "All machines";
        var shiftName = shiftId.HasValue ? await db.Shifts.Where(x => x.Id == shiftId).Select(x => x.Name).FirstOrDefaultAsync() ?? "Unknown" : "All shifts";
        var productName = productId.HasValue ? await db.Products.Where(x => x.Id == productId).Select(x => x.Name).FirstOrDefaultAsync() ?? "Unknown" : "All products";
        var filterDescription = $"Period: {from?.ToString("yyyy-MM-dd") ?? "All"} to {to?.ToString("yyyy-MM-dd") ?? "All"}  |  Location: {locationName}  |  Machine: {machineName}  |  Shift: {shiftName}  |  Product: {productName}  |  Status: {status ?? "All"}";
        if (kind is "analytics" or "reliability") return await ExportAnalysis(kind, rows, downs, filterDescription, categoryId);
        var reportTitle = kind switch { "calculation" => "OEE Report", "performance" => "OEE Performance", "downtime" => "Downtime Report", "quality" => "Quality Report", _ => "Approval Report" };
        using var wb=new XLWorkbook(); var ws=wb.Worksheets.Add("Report"); ws.Cell(1,1).Value="Gandum Mas Kencana | " + reportTitle;
        ws.Cell(2,1).Value=$"Period: {from?.ToString("yyyy-MM-dd") ?? "All"} to {to?.ToString("yyyy-MM-dd") ?? "All"}  |  Location: {locationName}  |  Machine: {machineName}  |  Shift: {shiftName}  |  Product: {productName}  |  Status: {status ?? "All"}";
        string[] headers=kind switch { "downtime"=>["Date","Machine","Shift","Start","End","Duration (minutes)","Type","Reason","Verification","Verified by"], "approval"=>["Date","Machine","Shift","Status","Created by","Reviewed by","Review time UTC","Notes"], "quality"=>["Date","Machine","Shift","Product","Total","Good","Defective","Quality","Defect reason","Unit"], _=>["Date","Machine","Shift","Product","Planned (minutes)","Downtime (minutes)","Run time (minutes)","Ideal cycle time (seconds)","Total","Good","Defective","Availability","Performance","Quality","OEE","Unit","Report status"] };
        for(int i=0;i<headers.Length;i++)ws.Cell(4,i+1).Value=headers[i];int n=5;
        void Value(int col,object? value) { var c=ws.Cell(n,col); switch(value){case null: c.Value="Not available";break;case string s:c.Value=s;break;case DateTime dt:c.Value=dt;c.Style.DateFormat.Format="yyyy-mm-dd hh:mm";break;case decimal v:c.Value=v;break;case int v:c.Value=v;break;default:c.Value=value.ToString();break;} }
        foreach(var row in rows) { var p=row.Plan;
            if(kind=="downtime") { foreach(var d in downs.Where(x=>x.PlanId==p.Id)) {Value(1,p.Date);ws.Cell(n,1).Style.DateFormat.Format="yyyy-mm-dd";Value(2,row.Machine);Value(3,row.Shift);Value(4,d.StartAt);Value(5,d.EndAt);Value(6,(decimal)(d.EndAt-d.StartAt).TotalMinutes);Value(7,types.GetValueOrDefault(d.DowntimeTypeId));Value(8,d.Reason);Value(9,d.Verified?"Verified":"Pending");Value(10,d.VerifiedBy);n++;} continue; }
            Value(1,p.Date);ws.Cell(n,1).Style.DateFormat.Format="yyyy-mm-dd";Value(2,row.Machine);Value(3,row.Shift);
            if(kind=="approval") {Value(4,p.Status);Value(5,p.CreatedBy);Value(6,p.ReviewedBy);Value(7,p.ReviewedAt);Value(8,p.ReviewNote);}
            else if(kind=="quality") {Value(4,row.Product);Value(5,p.TotalCount);Value(6,p.GoodCount);Value(7,p.TotalCount-p.GoodCount);Value(8,row.Quality);Value(9,p.DefectReason);Value(10,p.Unit);ws.Cell(n,8).Style.NumberFormat.Format="0.00%";}
            else {Value(4,row.Product);Value(5,p.PlannedMinutes);Value(6,row.DowntimeMinutes);Value(7,row.RunMinutes);Value(8,p.IdealCycleSeconds);Value(9,p.TotalCount);Value(10,p.GoodCount);Value(11,p.TotalCount-p.GoodCount);Value(12,row.Availability);Value(13,row.Performance);Value(14,row.Quality);Value(15,row.Oee);Value(16,p.Unit);Value(17,p.Status);ws.Range(n,12,n,15).Style.NumberFormat.Format="0.00%";} n++;
        }
        if(kind=="performance" || kind=="calculation") {
            var sum=wb.Worksheets.Add("Summary"); var planned=rows.Sum(x=>x.Plan.PlannedMinutes); var down=rows.Sum(x=>x.DowntimeMinutes); var total=rows.Sum(x=>x.Plan.TotalCount); var good=rows.Sum(x=>x.Plan.GoodCount); var ideal=rows.Sum(x=>x.Plan.IdealCycleSeconds*x.Plan.TotalCount); var calc=OeeSummary.FromRows(rows);
            sum.Cell(1,1).Value="Gandum Mas Kencana - Calculation summary"; string[] labels=["Planned time (minutes)","Verified downtime (minutes)","Run time (minutes)","Production quantity", "Good quantity", "Reject quantity", "Total ideal cycle time (seconds)","Availability = run time / planned time", "Performance = ideal cycle time / run time", "Quality = good quantity / production quantity", "OEE = Availability × Performance × Quality"];
            for(int i=0;i<labels.Length;i++)sum.Cell(i+3,1).Value=labels[i]; sum.Cell(3,2).Value=planned;sum.Cell(4,2).Value=down;sum.Cell(5,2).Value=planned-down;sum.Cell(6,2).Value=total;sum.Cell(7,2).Value=good;sum.Cell(8,2).Value=total-good;sum.Cell(9,2).Value=ideal;
            decimal?[] metrics=[calc.Availability,calc.Performance,calc.Quality,calc.Oee];for(int i=0;i<metrics.Length;i++){if(metrics[i].HasValue){sum.Cell(10+i,2).Value=metrics[i]!.Value;sum.Cell(10+i,2).Style.NumberFormat.Format="0.00%";}else sum.Cell(10+i,2).Value="Not available";}if(calc.Unit=="mixed") {sum.Cell(6,2).Value="Mixed units: select a product";sum.Cell(7,2).Value="Mixed units: select a product";sum.Cell(8,2).Value="Mixed units: select a product";}
            sum.Cell(15,1).Value="Production unit";sum.Cell(15,2).Value=calc.Unit;sum.Columns().AdjustToContents();
        }
        if (kind == "calculation") {
            WriteWeightedSheet(wb, "Shift OEE", WeightedOeePeriod.Shifts(rows), true);
            WriteWeightedSheet(wb, "Weekly OEE", WeightedOeePeriod.Weeks(rows), false);
            WriteWeightedSheet(wb, "Monthly OEE", WeightedOeePeriod.Months(rows), false);
        }
        if(kind=="downtime") {var sum=wb.Worksheets.Add("Summary");sum.Cell(1,1).Value="Downtime type";sum.Cell(1,2).Value="Event count";sum.Cell(1,3).Value="Duration (minutes)";int sr=2;foreach(var group in downs.GroupBy(x=>x.DowntimeTypeId)){sum.Cell(sr,1).Value=types.GetValueOrDefault(group.Key,"Unknown");sum.Cell(sr,2).Value=group.Count();sum.Cell(sr,3).Value=group.Sum(x=>(x.EndAt-x.StartAt).TotalMinutes);sr++;}sum.Columns().AdjustToContents();}
        if(kind=="quality") {
            var detail=wb.Worksheets.Add("Reject categories");string[] labels=["ID shift","Category","Reject quantity","Unit"];
            for(int i=0;i<labels.Length;i++)detail.Cell(1,i+1).Value=labels[i];
            var rejects=await db.QualityRejects.AsNoTracking().Where(x=>ids.Contains(x.PlanId)).ToListAsync();int rn=2;
            foreach(var reject in rejects){detail.Cell(rn,1).Value=reject.PlanId;detail.Cell(rn,2).Value=reject.Category;detail.Cell(rn,3).Value=reject.Quantity;detail.Cell(rn,4).Value=rows.First(x=>x.Plan.Id==reject.PlanId).Plan.Unit;rn++;}
            detail.SheetView.FreezeRows(1);detail.Columns().AdjustToContents();
        }
        if(n==5)ws.Cell(5,1).Value="No data available for these filters.";
        StyleExportReport(wb, ws, headers.Length, n - 1);
        ExecutiveReportDesign.Add(wb, kind, rows, downs, types);
        using var stream=new MemoryStream();wb.SaveAs(stream);return File(stream.ToArray(),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",$"gandum-mas-{kind}-{from:yyyyMMdd}-{to:yyyyMMdd}.xlsx");
    }
    private async Task<IActionResult> ExportAnalysis(string kind, List<OeeRow> source, List<Downtime> downs, string filters, int? categoryId)
    {
        var rows = source.Where(row => row.Plan.Schedule?.OffProduction != true).ToList();
        var types = await db.DowntimeTypes.AsNoTracking().ToDictionaryAsync(type => type.Id);
        using var wb = new XLWorkbook(); var sheet = wb.Worksheets.Add("Report");
        sheet.Cell(1, 1).Value = "Gandum Mas Kencana | " + (kind == "analytics" ? "Analytical Report" : "MTBF & MTTR by Asset");
        sheet.Cell(2, 1).Value = filters + (kind == "reliability" ? "  |  Downtime category: " + (categoryId.HasValue ? types.GetValueOrDefault(categoryId.Value)?.Name ?? "Unknown" : "All unplanned") : "");
        var rowIndex = 5;
        string[] headers;
        if (kind == "analytics") {
            headers = ["Date", "Plans", "Availability", "Performance", "Quality", "OEE", "Production unit"];
            foreach (var group in rows.GroupBy(row => row.Plan.Date.Date).OrderByDescending(group => group.Key)) {
                var sum = OeeSummary.FromRows(group.ToList());
                sheet.Cell(rowIndex, 1).Value = group.Key; sheet.Cell(rowIndex, 1).Style.DateFormat.Format = "yyyy-mm-dd";
                sheet.Cell(rowIndex, 2).Value = group.Count();
                decimal?[] metrics = [sum.Availability, sum.Performance, sum.Quality, sum.Oee];
                for (var i = 0; i < metrics.Length; i++) { if (metrics[i].HasValue) { sheet.Cell(rowIndex, i + 3).Value = metrics[i]!.Value; sheet.Cell(rowIndex, i + 3).Style.NumberFormat.Format = "0.00%"; } else sheet.Cell(rowIndex, i + 3).Value = "Not available"; }
                sheet.Cell(rowIndex, 7).Value = sum.Unit; rowIndex++;
            }
            var pareto = wb.Worksheets.Add("Downtime Pareto");
            string[] labels = ["Downtime type", "Events", "Duration (hours)", "Cumulative %"];
            for (var i = 0; i < labels.Length; i++) pareto.Cell(1, i + 1).Value = labels[i];
            var groups = downs.Where(item => item.Verified && types.TryGetValue(item.DowntimeTypeId, out var type) && type.CountsForOee).GroupBy(item => item.DowntimeTypeId).Select(group => new { Id = group.Key, Count = group.Count(), Minutes = group.Sum(item => (decimal)(item.EndAt - item.StartAt).TotalMinutes) }).OrderByDescending(group => group.Minutes).ThenBy(group => types[group.Id].Name).ToList();
            var total = groups.Sum(group => group.Minutes); decimal cumulative = 0; var index = 2;
            foreach (var group in groups) { cumulative += group.Minutes; pareto.Cell(index, 1).Value = types[group.Id].Name; pareto.Cell(index, 2).Value = group.Count; pareto.Cell(index, 3).Value = group.Minutes / 60; pareto.Cell(index, 3).Style.NumberFormat.Format = "0.00"; pareto.Cell(index, 4).Value = total > 0 ? cumulative / total : 0; pareto.Cell(index, 4).Style.NumberFormat.Format = "0.00%"; index++; }
        } else {
            headers = ["Machine / line", "Plans", "Planned (hours)", "Operating (hours)", "Failures", "Failure downtime (hours)", "MTBF (hours)", "Repairs recorded", "MTTR (hours)"];
            var planIds = rows.Select(row => row.Plan.Id).ToHashSet();
            var selected = downs.Where(item => planIds.Contains(item.PlanId) && item.Verified && types.TryGetValue(item.DowntimeTypeId, out var type) && type.Category == "UNPLANNED" && (!categoryId.HasValue || item.DowntimeTypeId == categoryId)).ToList();
            var selectedIds = selected.Select(item => item.Id).ToArray();
            var machineEventIds = (await db.MachineDowntimeEvents.AsNoTracking().Where(item => item.DowntimeId.HasValue && selectedIds.Contains(item.DowntimeId.Value)).Select(item => item.DowntimeId!.Value).ToListAsync()).ToHashSet();
            var repairs = await db.MaintenanceRepairs.AsNoTracking().Where(item => selectedIds.Contains(item.DowntimeId)).ToDictionaryAsync(item => item.DowntimeId);
            foreach (var group in rows.GroupBy(row => row.Plan.MachineId).OrderBy(group => group.First().Machine)) {
                var machinePlans = group.Select(row => row.Plan.Id).ToHashSet();
                var failures = selected.Where(item => machinePlans.Contains(item.PlanId) && machineEventIds.Contains(item.Id)).ToList();
                var repairRecords = failures.Where(item => repairs.ContainsKey(item.Id)).Select(item => repairs[item.Id]).ToList();
                var planned = group.Sum(row => row.Plan.PlannedMinutes) / 60m; var operating = group.Sum(row => row.RunMinutes) / 60m;
                var failureHours = failures.Sum(item => (decimal)(item.EndAt - item.StartAt).TotalMinutes) / 60m;
                var repairHours = repairRecords.Sum(item => (decimal)(item.RepairEndAt - item.RepairStartAt).TotalMinutes) / 60m;
                sheet.Cell(rowIndex, 1).Value = group.First().Machine; sheet.Cell(rowIndex, 2).Value = group.Count(); sheet.Cell(rowIndex, 3).Value = planned; sheet.Cell(rowIndex, 4).Value = operating;
                sheet.Cell(rowIndex, 5).Value = failures.Count; sheet.Cell(rowIndex, 6).Value = failureHours;
                if (failures.Count > 0) sheet.Cell(rowIndex, 7).Value = operating / failures.Count; else sheet.Cell(rowIndex, 7).Value = "Not available";
                sheet.Cell(rowIndex, 8).Value = repairRecords.Count;
                if (repairRecords.Count > 0) sheet.Cell(rowIndex, 9).Value = repairHours / repairRecords.Count; else sheet.Cell(rowIndex, 9).Value = "Not available";
                sheet.Cell(rowIndex, 3).Style.NumberFormat.Format = "0.00"; sheet.Cell(rowIndex, 4).Style.NumberFormat.Format = "0.00"; sheet.Cell(rowIndex, 6).Style.NumberFormat.Format = "0.00"; sheet.Cell(rowIndex, 7).Style.NumberFormat.Format = "0.00"; sheet.Cell(rowIndex, 9).Style.NumberFormat.Format = "0.00";
                rowIndex++;
            }
            var notes = wb.Worksheets.Add("Definitions"); notes.Cell(1, 1).Value = "Metric"; notes.Cell(1, 2).Value = "Definition";
            notes.Cell(2, 1).Value = "MTBF"; notes.Cell(2, 2).Value = "Operating hours / confirmed machine-detected unplanned events";
            notes.Cell(3, 1).Value = "MTTR"; notes.Cell(3, 2).Value = "Recorded repair hours / number of repair records";
            notes.Cell(4, 1).Value = "Operating time"; notes.Cell(4, 2).Value = "Planned production time minus verified OEE downtime; not live telemetry";
            notes.Cell(5, 1).Value = "Failure"; notes.Cell(5, 2).Value = "Confirmed machine-detected unplanned event; provisional classification";
        }
        for (var i = 0; i < headers.Length; i++) sheet.Cell(4, i + 1).Value = headers[i];
        if (rowIndex == 5) sheet.Cell(5, 1).Value = "No data available for these filters.";
        StyleExportReport(wb, sheet, headers.Length, rowIndex - 1);
        ExecutiveReportDesign.Add(wb, kind, rows, downs, types.ToDictionary(x => x.Key, x => x.Value.Name));
        using var stream = new MemoryStream(); wb.SaveAs(stream);
        return File(stream.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"gandum-mas-{kind}.xlsx");
    }
    private static void WriteWeightedSheet(XLWorkbook workbook, string name, IEnumerable<WeightedOeePeriod> periods, bool byShift)
    {
        var sheet = workbook.Worksheets.Add(name);
        string[] headers = ["Period start", "Period end", "Shift", "Plans", "Planned time (hours)", "Weighted OEE", "Notes"];
        for (var i = 0; i < headers.Length; i++) sheet.Cell(1, i + 1).Value = headers[i];
        var index = 2;
        foreach (var period in periods) {
            sheet.Cell(index, 1).Value = period.PeriodStart; sheet.Cell(index, 2).Value = period.PeriodEnd;
            sheet.Range(index, 1, index, 2).Style.DateFormat.Format = "yyyy-mm-dd";
            sheet.Cell(index, 3).Value = byShift ? period.Shift ?? "" : "All shifts";
            sheet.Cell(index, 4).Value = period.Plans; sheet.Cell(index, 5).Value = period.PlannedMinutes / 60m;
            sheet.Cell(index, 5).Style.NumberFormat.Format = "0.00";
            if (period.Oee.HasValue) { sheet.Cell(index, 6).Value = period.Oee.Value; sheet.Cell(index, 6).Style.NumberFormat.Format = "0.00%"; }
            else sheet.Cell(index, 6).Value = "Not available";
            sheet.Cell(index, 7).Value = period.UnavailableReason ?? ""; index++;
        }
    }
    private static void StyleExportReport(XLWorkbook workbook, IXLWorksheet report, int columnCount, int lastRow)
    {
        var navy = XLColor.FromHtml("#172B46");
        var orange = XLColor.FromHtml("#E77719");
        var slate = XLColor.FromHtml("#52647A");
        var pale = XLColor.FromHtml("#F3F6FA");
        var white = XLColor.White;
        report.ShowGridLines = false;
        report.Style.Font.FontName = "Calibri";
        report.Style.Font.FontSize = 11;
        report.Range(1, 1, 1, columnCount).Merge();
        report.Row(1).Height = 34;
        var title = report.Range(1, 1, 1, columnCount);
        title.Style.Fill.BackgroundColor = navy; title.Style.Font.FontColor = white; title.Style.Font.Bold = true; title.Style.Font.FontSize = 16; title.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        report.Range(2, 1, 2, columnCount).Merge();
        report.Row(2).Height = 30;
        var filters = report.Range(2, 1, 2, columnCount);
        filters.Style.Font.FontColor = slate; filters.Style.Font.FontSize = 10; filters.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center; filters.Style.Alignment.WrapText = true;
        report.Row(3).Height = 8;
        var header = report.Range(4, 1, 4, columnCount);
        header.Style.Fill.BackgroundColor = navy; header.Style.Font.FontColor = white; header.Style.Font.Bold = true; header.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center; header.Style.Alignment.WrapText = true;
        report.Row(4).Height = 32;
        if (lastRow >= 5) {
            var body = report.Range(5, 1, lastRow, columnCount);
            body.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            body.Style.Border.BottomBorder = XLBorderStyleValues.Hair;
            body.Style.Border.BottomBorderColor = XLColor.FromHtml("#E6EBF0");
            for (var row = 6; row <= lastRow; row += 2) report.Range(row, 1, row, columnCount).Style.Fill.BackgroundColor = pale;
            report.Range(4, 1, lastRow, columnCount).SetAutoFilter();
        }
        report.SheetView.FreezeRows(4);
        report.Columns(1, columnCount).AdjustToContents(4, Math.Max(5, Math.Min(lastRow, 500)), 12, 36);
        report.Column(1).Width = 19;
        report.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        report.PageSetup.FitToPages(1, 0);
        report.PageSetup.PrintAreas.Add(1, 1, Math.Max(lastRow, 5), columnCount);
        report.PageSetup.SetRowsToRepeatAtTop(1, 4);
        foreach (var sheet in workbook.Worksheets.Where(x => x != report)) {
            sheet.ShowGridLines = false; sheet.Style.Font.FontName = "Calibri"; sheet.Style.Font.FontSize = 11;
            var lastColumn = sheet.LastColumnUsed()?.ColumnNumber() ?? 1;
            var usedRows = sheet.LastRowUsed()?.RowNumber() ?? 1;
            if (sheet.Name == "Summary" && columnCount >= 16) {
                sheet.Range(1, 1, 1, 2).Merge(); sheet.Row(1).Height = 32;
                sheet.Range(1, 1, 1, 2).Style.Fill.BackgroundColor = navy;
                sheet.Cell(1, 1).Style.Font.FontColor = white; sheet.Cell(1, 1).Style.Font.Bold = true; sheet.Cell(1, 1).Style.Font.FontSize = 15;
                sheet.Range(3, 1, 13, 1).Style.Font.FontColor = slate;
                sheet.Range(10, 1, 13, 2).Style.Fill.BackgroundColor = pale;
                sheet.Range(10, 2, 13, 2).Style.Font.Bold = true;
                sheet.Cell(13, 2).Style.Font.FontColor = orange;
                sheet.Column(1).Width = 48; sheet.Column(2).Width = 32;
            } else {
                var heading = sheet.Range(1, 1, 1, lastColumn); heading.Style.Fill.BackgroundColor = navy; heading.Style.Font.FontColor = white; heading.Style.Font.Bold = true; sheet.Row(1).Height = 25;
                for (var row = 3; row <= usedRows; row += 2) sheet.Range(row, 1, row, lastColumn).Style.Fill.BackgroundColor = pale;
                sheet.Columns(1, lastColumn).AdjustToContents(1, Math.Min(usedRows, 500), 12, 36);
            }
            sheet.SheetView.FreezeRows(1);
        }
    }

}
