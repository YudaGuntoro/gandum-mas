using System.Data;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee"), Authorize]
public class OeeController(OeeContext db, IOeeRepository repository, OeeService service) : ControllerBase {
    [HttpGet("approvals/pending-count")] public async Task<object> PendingApprovalCount() => new { count = await db.Plans.CountAsync(p => p.Status == "PENDING") };
    [HttpGet("masters")] public async Task<object> Masters() => new { machines=await db.Machines.ToListAsync(), products=await db.Products.ToListAsync(), shifts=await db.Shifts.ToListAsync(), downtimeTypes=await db.DowntimeTypes.ToListAsync(), breakSchedules=await db.BreakSchedules.ToListAsync(), shiftBreaks=await db.ShiftBreaks.ToListAsync() };
    private static bool InvalidReferenceValue(decimal? value) => value.HasValue && (value < 0 || value > 9999999999m || decimal.Round(value.Value, 4) != value);
    [HttpPost("machines"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Machine([FromBody] Machine m) { if(string.IsNullOrWhiteSpace(m.Name) || m.Name.Length>150 || InvalidReferenceValue(m.StandardSpeedPpm)) return BadRequest("Enter a valid machine name and non-negative standard speed."); m.Id=0; db.Machines.Add(m); await db.SaveChangesAsync(); return Ok(m); }
    public record MachineSpeedInput(decimal? StandardSpeedPpm);
    [HttpPut("machines/{id:int}/standard-speed"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> UpdateMachineSpeed(int id, [FromBody] MachineSpeedInput input) {
        if (InvalidReferenceValue(input.StandardSpeedPpm)) return BadRequest("Enter a valid non-negative standard speed.");
        var machine = await db.Machines.FindAsync(id); if (machine == null) return NotFound();
        machine.StandardSpeedPpm = input.StandardSpeedPpm; await db.SaveChangesAsync(); return Ok(machine);
    }
    [HttpPost("products"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Product([FromBody] Product p) {
        if(string.IsNullOrWhiteSpace(p.Name) || p.Name.Length>150 || p.IdealCycleSeconds<=0 || p.IdealCycleSeconds>86400 || !new[]{"unit","kg"}.Contains(p.Unit) || InvalidReferenceValue(p.CapacityPerHour) || InvalidReferenceValue(p.SetupMinutes)) return BadRequest("Enter a name, a positive ideal cycle time, and valid non-negative product values.");
        p.Id=0; db.Products.Add(p); await db.SaveChangesAsync(); return Ok(p);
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
    [HttpPost("downtime-types"), Authorize(Roles="ADMIN,SUPERVISOR")] public async Task<IActionResult> Type([FromBody] DowntimeType t) { if(string.IsNullOrWhiteSpace(t.Name)||t.Name.Length>150 || (t.Category != null && t.Category != "PLANNED" && t.Category != "UNPLANNED")) return BadRequest("Enter a valid downtime name and category."); t.Id=0; db.DowntimeTypes.Add(t); await db.SaveChangesAsync(); return Ok(t); }
    public record DowntimeCategoryInput(string Category);
    [HttpPut("downtime-types/{id:int}/category"), Authorize(Roles="ADMIN,SUPERVISOR")]
    public async Task<IActionResult> SetDowntimeCategory(int id, [FromBody] DowntimeCategoryInput input) {
        if (input.Category != "PLANNED" && input.Category != "UNPLANNED") return BadRequest("Invalid downtime category.");
        var type = await db.DowntimeTypes.FindAsync(id); if (type == null) return NotFound();
        type.Category = input.Category; await db.SaveChangesAsync(); return Ok(type);
    }
    [HttpGet("report")] public async Task<IActionResult> Report([FromQuery] DateTime? from, [FromQuery] DateTime? to, [FromQuery] int? machineId, [FromQuery] int? shiftId, [FromQuery] int? productId, [FromQuery] string? status = null) { if(from>to || to?.Date==DateTime.MaxValue.Date) return BadRequest("Invalid date range."); if (!OeeFilter.ValidStatus(status)) return BadRequest("Invalid report status."); return Ok(await service.Report(new(from,to,machineId,shiftId,productId,status))); }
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
    public record Decision(string Action,string? Note);
    [HttpPost("plans/{id:int}/decision"), Authorize(Roles="ADMIN,SUPERVISOR,OPERATOR")] public async Task<IActionResult> Decide(int id,Decision input) { await using var tx=db.Database.IsRelational()?await db.Database.BeginTransactionAsync(IsolationLevel.Serializable):null; var p=await db.Plans.Include(x=>x.Production).Include(x=>x.Schedule).SingleOrDefaultAsync(x=>x.Id==id);if(p==null)return NotFound(); if((input.Note?.Length??0)>500)return BadRequest("Notes are too long.");
        if(input.Action=="submit" && (p.Status=="DRAFT" || p.Status=="REJECTED")) { if(await db.Downtimes.AnyAsync(x=>x.PlanId==id && !x.Verified))return BadRequest("All downtime must be verified."); var row=(await repository.Report(new(p.Date,p.Date,p.MachineId,p.ShiftId,p.ProductId))).Single(x=>x.Plan.Id==id); if(row.RunMinutes<0)return BadRequest("Downtime exceeds planned production time."); p.Status="PENDING";p.ReviewedBy=null;p.ReviewedAt=null;p.ReviewNote=null; }
        else if((input.Action=="approve" || input.Action=="reject") && p.Status=="PENDING" && (User.IsInRole("ADMIN") || User.IsInRole("SUPERVISOR"))) { if(input.Action=="reject" && string.IsNullOrWhiteSpace(input.Note))return BadRequest("A rejection reason is required.");p.Status=input.Action=="approve"?"APPROVED":"REJECTED";p.ReviewedBy=User.Identity?.Name;p.ReviewedAt=DateTime.UtcNow;p.ReviewNote=input.Note; }
        else return Conflict("Invalid or unauthorized status transition."); p.UpdatedAt=DateTime.UtcNow;await db.SaveChangesAsync();if(tx!=null)await tx.CommitAsync();return Ok(p); }
    [HttpGet("export/{kind}")] public async Task<IActionResult> Export(string kind,[FromQuery] DateTime? from,[FromQuery] DateTime? to,[FromQuery] int? machineId,[FromQuery] int? shiftId,[FromQuery] int? productId,[FromQuery] string? status = null) {
        if(!new[]{"performance","calculation","downtime","quality","approval"}.Contains(kind) || from>to || to?.Date==DateTime.MaxValue.Date)return BadRequest("Invalid report type or date range.");
        if (!OeeFilter.ValidStatus(status)) return BadRequest("Invalid report status.");
        var rows=await repository.Report(new(from,to,machineId,shiftId,productId,status)); var ids=rows.Select(x=>x.Plan.Id).ToArray(); var downs=await repository.Downtimes(ids); var types=await db.DowntimeTypes.ToDictionaryAsync(x=>x.Id,x=>x.Name);
        using var wb=new XLWorkbook(); var ws=wb.Worksheets.Add("Report"); ws.Cell(1,1).Value="Gandum Mas Kencana - "+kind;ws.Cell(2,1).Value=$"Period: {from?.ToString("yyyy-MM-dd") ?? "all"} to {to?.ToString("yyyy-MM-dd") ?? "all"}; Machine: {machineId?.ToString() ?? "all"}; Shift: {shiftId?.ToString() ?? "all"}; Product: {productId?.ToString() ?? "all"}; Status: {status ?? "all"}";
        string[] headers=kind switch { "downtime"=>["Date","Machine","Shift","Start","End","Duration (minutes)","Type","Reason","Verification","Verified by"], "approval"=>["Date","Machine","Shift","Status","Created by","Reviewed by","Review time UTC","Notes"], "quality"=>["Date","Machine","Shift","Product","Total","Good","Defective","Quality","Defect reason","Unit"], _=>["Date","Machine","Shift","Product","Planned (minutes)","Downtime (minutes)","Run time (minutes)","Ideal cycle time (seconds)","Total","Good","Defective","Availability","Performance","Quality","OEE","Unit"] };
        for(int i=0;i<headers.Length;i++)ws.Cell(4,i+1).Value=headers[i];int n=5;
        void Value(int col,object? value) { var c=ws.Cell(n,col); switch(value){case null: c.Value="Not available";break;case string s:c.Value=s;break;case DateTime dt:c.Value=dt;c.Style.DateFormat.Format="yyyy-mm-dd hh:mm";break;case decimal v:c.Value=v;break;case int v:c.Value=v;break;default:c.Value=value.ToString();break;} }
        foreach(var row in rows) { var p=row.Plan;
            if(kind=="downtime") { foreach(var d in downs.Where(x=>x.PlanId==p.Id)) {Value(1,p.Date);Value(2,row.Machine);Value(3,row.Shift);Value(4,d.StartAt);Value(5,d.EndAt);Value(6,(decimal)(d.EndAt-d.StartAt).TotalMinutes);Value(7,types.GetValueOrDefault(d.DowntimeTypeId));Value(8,d.Reason);Value(9,d.Verified?"Verified":"Pending");Value(10,d.VerifiedBy);n++;} continue; }
            Value(1,p.Date);Value(2,row.Machine);Value(3,row.Shift);
            if(kind=="approval") {Value(4,p.Status);Value(5,p.CreatedBy);Value(6,p.ReviewedBy);Value(7,p.ReviewedAt);Value(8,p.ReviewNote);}
            else if(kind=="quality") {Value(4,row.Product);Value(5,p.TotalCount);Value(6,p.GoodCount);Value(7,p.TotalCount-p.GoodCount);Value(8,row.Quality);Value(9,p.DefectReason);Value(10,p.Unit);ws.Cell(n,8).Style.NumberFormat.Format="0.00%";}
            else {Value(4,row.Product);Value(5,p.PlannedMinutes);Value(6,row.DowntimeMinutes);Value(7,row.RunMinutes);Value(8,p.IdealCycleSeconds);Value(9,p.TotalCount);Value(10,p.GoodCount);Value(11,p.TotalCount-p.GoodCount);Value(12,row.Availability);Value(13,row.Performance);Value(14,row.Quality);Value(15,row.Oee);Value(16,p.Unit);ws.Range(n,12,n,15).Style.NumberFormat.Format="0.00%";} n++;
        }
        if(kind=="performance" || kind=="calculation") {
            var sum=wb.Worksheets.Add("Summary"); var planned=rows.Sum(x=>x.Plan.PlannedMinutes); var down=rows.Sum(x=>x.DowntimeMinutes); var total=rows.Sum(x=>x.Plan.TotalCount); var good=rows.Sum(x=>x.Plan.GoodCount); var ideal=rows.Sum(x=>x.Plan.IdealCycleSeconds*x.Plan.TotalCount); var calc=OeeSummary.FromRows(rows);
            sum.Cell(1,1).Value="Gandum Mas Kencana - Calculation summary"; string[] labels=["Planned time (minutes)","Verified downtime (minutes)","Run time (minutes)","Production quantity", "Good quantity", "Reject quantity", "Total ideal cycle time (seconds)","Availability = run time / planned time", "Performance = ideal cycle time / run time", "Quality = good quantity / production quantity", "OEE = Availability × Performance × Quality"];
            for(int i=0;i<labels.Length;i++)sum.Cell(i+3,1).Value=labels[i]; sum.Cell(3,2).Value=planned;sum.Cell(4,2).Value=down;sum.Cell(5,2).Value=planned-down;sum.Cell(6,2).Value=total;sum.Cell(7,2).Value=good;sum.Cell(8,2).Value=total-good;sum.Cell(9,2).Value=ideal;
            decimal?[] metrics=[calc.Availability,calc.Performance,calc.Quality,calc.Oee];for(int i=0;i<metrics.Length;i++){if(metrics[i].HasValue){sum.Cell(10+i,2).Value=metrics[i]!.Value;sum.Cell(10+i,2).Style.NumberFormat.Format="0.00%";}else sum.Cell(10+i,2).Value="Not available";}if(calc.Unit=="mixed") {sum.Cell(6,2).Value="Mixed units: select a product";sum.Cell(7,2).Value="Mixed units: select a product";sum.Cell(8,2).Value="Mixed units: select a product";}
            sum.Cell(15,1).Value="Production unit";sum.Cell(15,2).Value=calc.Unit;sum.Columns().AdjustToContents();
        }
        if(kind=="downtime") {var sum=wb.Worksheets.Add("Summary");sum.Cell(1,1).Value="Downtime type";sum.Cell(1,2).Value="Event count";sum.Cell(1,3).Value="Duration (minutes)";int sr=2;foreach(var group in downs.GroupBy(x=>x.DowntimeTypeId)){sum.Cell(sr,1).Value=types.GetValueOrDefault(group.Key,"Unknown");sum.Cell(sr,2).Value=group.Count();sum.Cell(sr,3).Value=group.Sum(x=>(x.EndAt-x.StartAt).TotalMinutes);sr++;}sum.Columns().AdjustToContents();}
        if(kind=="quality") {
            var detail=wb.Worksheets.Add("Reject categories");string[] labels=["ID shift","Category","Reject quantity","Unit"];
            for(int i=0;i<labels.Length;i++)detail.Cell(1,i+1).Value=labels[i];
            var rejects=await db.QualityRejects.AsNoTracking().Where(x=>ids.Contains(x.PlanId)).ToListAsync();int rn=2;
            foreach(var reject in rejects){detail.Cell(rn,1).Value=reject.PlanId;detail.Cell(rn,2).Value=reject.Category;detail.Cell(rn,3).Value=reject.Quantity;detail.Cell(rn,4).Value=rows.First(x=>x.Plan.Id==reject.PlanId).Plan.Unit;rn++;}
            detail.SheetView.FreezeRows(1);detail.Columns().AdjustToContents();
        }
        if(n==5)ws.Cell(5,1).Value="No data available for these filters.";ws.Range(4,1,4,headers.Length).Style.Font.Bold=true;ws.Range(4,1,4,headers.Length).Style.Fill.BackgroundColor=XLColor.LightBlue;ws.SheetView.FreezeRows(4); if(n>5)ws.Range(4,1,n-1,headers.Length).SetAutoFilter();ws.Columns().AdjustToContents(1,60);using var stream=new MemoryStream();wb.SaveAs(stream);return File(stream.ToArray(),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",$"gandum-mas-{kind}-{from:yyyyMMdd}-{to:yyyyMMdd}.xlsx");
    }
}
