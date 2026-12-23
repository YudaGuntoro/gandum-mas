using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;

namespace GandumMasOee.WebAPI.Oee;

public class Location { public int Id { get; set; } public string Name { get; set; } = ""; }
public class Machine { public string? EntityId { get; set; } public decimal? MinSpeedPpm { get; set; } public decimal? MaxSpeedPpm { get; set; } public int? LocationId { get; set; } public int Id { get; set; } public string Name { get; set; } = ""; public decimal? StandardSpeedPpm { get; set; } }
public class MachinePart { public int Id { get; set; } public int MachineId { get; set; } public string Name { get; set; } = ""; public DateTime InstalledDate { get; set; } public DateTime? LastReplacedDate { get; set; } public int ServiceLife { get; set; } public string LifeUnit { get; set; } = "MONTHS"; }
public class MachinePartHistory { public int Id { get; set; } public int PartId { get; set; } public DateTime WorkDate { get; set; } public string WorkType { get; set; } = ""; public string Details { get; set; } = ""; public string RecordedBy { get; set; } = ""; public DateTime CreatedAt { get; set; } = DateTime.UtcNow; }
public class ProductionUnit { public int Id { get; set; } public string Code { get; set; } = ""; public string Name { get; set; } = ""; }
public class Product { public int Id { get; set; } public string Name { get; set; } = ""; public decimal IdealCycleSeconds { get; set; } public string Unit { get; set; } = "unit"; public decimal? CapacityPerHour { get; set; } public decimal? SetupMinutes { get; set; } }
public class Shift { public int Id { get; set; } public string Name { get; set; } = ""; public string StartTime { get; set; } = ""; public string EndTime { get; set; } = ""; public decimal BreakMinutes { get; set; } public string? BreakStartTime { get; set; } public bool UseBreakSchedules { get; set; } }
public class DowntimeType { public int Id { get; set; } public string Name { get; set; } = ""; public bool CountsForOee { get; set; } = true; public string? Category { get; set; } public string? CauseGroup { get; set; } }
public class BreakSchedule { public int Id { get; set; } public string Name { get; set; } = ""; public string StartTime { get; set; } = ""; public string EndTime { get; set; } = ""; }
public class ShiftBreak { public int ShiftId { get; set; } public int BreakScheduleId { get; set; } }
public class PlanBreak { public int Id { get; set; } public int PlanId { get; set; } [JsonIgnore] public Plan Plan { get; set; } = null!; public string Name { get; set; } = ""; public DateTime StartAt { get; set; } public DateTime EndAt { get; set; } }
public class Plan {
    public int Id { get; set; } public DateTime Date { get; set; } public int MachineId { get; set; } public int ProductId { get; set; } public int ShiftId { get; set; }
    public decimal PlannedMinutes { get; set; } public decimal IdealCycleSeconds { get; set; } public string Unit { get; set; } = "unit";
    public PlanSchedule? Schedule { get; set; }
    [JsonIgnore] public ProductionResult Production { get; set; } = new();
    [NotMapped] public decimal TotalCount { get => Production.TotalCount; set => Production.TotalCount = value; }
    [NotMapped] public decimal GoodCount { get => Production.GoodCount; set => Production.GoodCount = value; }
    [NotMapped] public string DefectReason { get => Production.DefectReason; set => Production.DefectReason = value; }
    public string Status { get; set; } = "DRAFT"; public string CreatedBy { get; set; } = ""; public DateTime? ProductionCompletedAt { get; set; }
    public string? ReviewedBy { get; set; } public DateTime? ReviewedAt { get; set; } public string? ReviewNote { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow; public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
public class ProductionResult {
    public int PlanId { get; set; }
    public decimal TotalCount { get; set; }
    public decimal GoodCount { get; set; }
    public string DefectReason { get; set; } = "";
}
public class Downtime { public int Id { get; set; } public int PlanId { get; set; } public int DowntimeTypeId { get; set; } public DateTime StartAt { get; set; } public DateTime EndAt { get; set; } public string Reason { get; set; } = ""; public string? MachineState { get; set; } public bool Verified { get; set; } public string? VerifiedBy { get; set; } }
public class MaintenanceRepair { public int Id { get; set; } public int DowntimeId { get; set; } public DateTime RepairStartAt { get; set; } public DateTime RepairEndAt { get; set; } public string Cause { get; set; } = ""; public string ActionTaken { get; set; } = ""; public string RecordedBy { get; set; } = ""; public DateTime UpdatedAt { get; set; } = DateTime.UtcNow; }
public class MaintenanceWork { public string Problem { get; set; } = ""; public int Id { get; set; } public int MachineId { get; set; } public DateTime StartAt { get; set; } public DateTime EndAt { get; set; } public string Cause { get; set; } = ""; public string ActionTaken { get; set; } = ""; public string RecordedBy { get; set; } = ""; public DateTime UpdatedAt { get; set; } = DateTime.UtcNow; }
public class MachineDowntimeEvent { public int Id { get; set; } public int PlanId { get; set; } public string ExternalId { get; set; } = ""; public DateTime StartAt { get; set; } public DateTime EndAt { get; set; } public int? DowntimeId { get; set; } public string? ConfirmedBy { get; set; } public DateTime? ConfirmedAt { get; set; } }
public class PlannedDowntime { public int Id { get; set; } public DateTime Date { get; set; } public int MachineId { get; set; } public int ShiftId { get; set; } public int DowntimeTypeId { get; set; } public DateTime StartAt { get; set; } public DateTime EndAt { get; set; } public string Reason { get; set; } = ""; public string CreatedBy { get; set; } = ""; public DateTime CreatedAt { get; set; } = DateTime.UtcNow; }
public class OeeContext(DbContextOptions<OeeContext> options, IHttpContextAccessor? accessor = null) : DbContext(options) {
    public DbSet<ProductionUnit> ProductionUnits => Set<ProductionUnit>();
    public DbSet<Location> Locations => Set<Location>(); public DbSet<Machine> Machines => Set<Machine>(); public DbSet<Product> Products => Set<Product>(); public DbSet<Shift> Shifts => Set<Shift>(); public DbSet<DowntimeType> DowntimeTypes => Set<DowntimeType>(); public DbSet<Plan> Plans => Set<Plan>(); public DbSet<ProductionResult> ProductionResults => Set<ProductionResult>(); public DbSet<Downtime> Downtimes => Set<Downtime>();
    public DbSet<MachinePart> MachineParts => Set<MachinePart>();
    public DbSet<MachinePartHistory> MachinePartHistories => Set<MachinePartHistory>();
    public DbSet<MaintenanceRepair> MaintenanceRepairs => Set<MaintenanceRepair>();
    public DbSet<MaintenanceWork> MaintenanceWorks => Set<MaintenanceWork>();
    public DbSet<MachineDowntimeEvent> MachineDowntimeEvents => Set<MachineDowntimeEvent>();
    public DbSet<PlanSchedule> Schedules => Set<PlanSchedule>();
    public DbSet<PlannedDowntime> PlannedDowntimes => Set<PlannedDowntime>();
    public DbSet<BreakSchedule> BreakSchedules => Set<BreakSchedule>();
    public DbSet<ShiftBreak> ShiftBreaks => Set<ShiftBreak>(); public DbSet<PlanBreak> PlanBreaks => Set<PlanBreak>();
    public DbSet<QualityReject> QualityRejects => Set<QualityReject>();
    public DbSet<OperationalStandard> Standards => Set<OperationalStandard>();
    public DbSet<OeeActivity> Activities => Set<OeeActivity>();
    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default) {
        ChangeTracker.DetectChanges();
        var changes = ChangeTracker.Entries().Where(e => e.Entity is not OeeActivity && e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted).ToList();
        foreach (var entry in changes) {
            var key = entry.Metadata.FindPrimaryKey();
            var reference = key == null ? "" : string.Join("/", key.Properties.Select(p => entry.Property(p.Name).CurrentValue));
            Activities.Add(new OeeActivity { Actor = accessor?.HttpContext?.User.Identity?.Name ?? "system", Entity = entry.Metadata.ClrType.Name, Action = entry.State.ToString(), Reference = entry.State == EntityState.Added ? "New" : reference, OccurredAt = DateTime.UtcNow });
        }
        return base.SaveChangesAsync(cancellationToken);
    }
    protected override void OnModelCreating(ModelBuilder m) {
        m.Entity<ProductionUnit>().ToTable("oee_production_units"); m.Entity<ProductionUnit>().Property(x => x.Code).HasMaxLength(10).IsRequired(); m.Entity<ProductionUnit>().Property(x => x.Name).HasMaxLength(100).IsRequired(); m.Entity<ProductionUnit>().HasIndex(x => x.Code).IsUnique();
        m.Entity<PlanSchedule>().ToTable("oee_plan_schedules").HasKey(x => x.PlanId);
        m.Entity<Plan>().HasOne(x => x.Schedule).WithOne().HasForeignKey<PlanSchedule>(x => x.PlanId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<PlanSchedule>().Property(x => x.GrossMinutes).HasPrecision(18,4);
        m.Entity<PlanSchedule>().Property(x => x.ExcludedMinutes).HasPrecision(18,4);
        m.Entity<PlanSchedule>().Property(x => x.LotNumber).HasMaxLength(100).IsRequired();
        m.Entity<PlanSchedule>().Property(x => x.ProductionOrder).HasMaxLength(100).IsRequired();
        m.Entity<QualityReject>().ToTable("oee_quality_rejects");
        m.Entity<QualityReject>().Property(x => x.Quantity).HasPrecision(18,4);
        m.Entity<QualityReject>().HasOne<Plan>().WithMany().HasForeignKey(x => x.PlanId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<OperationalStandard>().ToTable("oee_operational_standards");
        m.Entity<OperationalStandard>().Property(x => x.CleaningMinutes).HasPrecision(18,4);
        m.Entity<OperationalStandard>().Property(x => x.ChangeoverMinutes).HasPrecision(18,4);
        m.Entity<OeeActivity>().ToTable("oee_activity_logs");
        m.Entity<OeeActivity>().HasIndex(x => x.OccurredAt);
        m.Entity<ProductionResult>().Property(x => x.TotalCount).HasPrecision(18,4);
        m.Entity<ProductionResult>().Property(x => x.GoodCount).HasPrecision(18,4);
        m.Entity<Shift>().Property(x => x.BreakMinutes).HasPrecision(18,4);
        m.Entity<Shift>().Property(x => x.BreakStartTime).HasMaxLength(5);
        m.Entity<MachinePartHistory>().ToTable("oee_machine_part_history"); m.Entity<MachinePartHistory>().HasOne<MachinePart>().WithMany().HasForeignKey(x => x.PartId).OnDelete(DeleteBehavior.Cascade); m.Entity<MachinePartHistory>().Property(x => x.WorkDate).HasColumnType("date"); m.Entity<MachinePartHistory>().Property(x => x.WorkType).HasMaxLength(16).IsRequired(); m.Entity<MachinePartHistory>().Property(x => x.Details).HasMaxLength(1000).IsRequired(); m.Entity<MachinePartHistory>().Property(x => x.RecordedBy).HasMaxLength(80).IsRequired();
        m.Entity<MachinePart>().ToTable("oee_machine_parts"); m.Entity<MachinePart>().HasOne<Machine>().WithMany().HasForeignKey(x => x.MachineId); m.Entity<MachinePart>().Property(x => x.Name).HasMaxLength(150).IsRequired(); m.Entity<MachinePart>().Property(x => x.LifeUnit).HasMaxLength(10).IsRequired(); m.Entity<MachinePart>().Property(x => x.InstalledDate).HasColumnType("date"); m.Entity<MachinePart>().Property(x => x.LastReplacedDate).HasColumnType("date");
        m.Entity<Machine>().Property(x => x.EntityId).HasMaxLength(150); m.Entity<Location>().ToTable("oee_locations"); m.Entity<Machine>().HasOne<Location>().WithMany().HasForeignKey(x => x.LocationId); m.Entity<Machine>().ToTable("oee_machines"); m.Entity<Product>().ToTable("oee_products"); m.Entity<Shift>().ToTable("oee_shifts"); m.Entity<DowntimeType>().ToTable("oee_downtime_types"); m.Entity<Plan>().ToTable("oee_plans"); m.Entity<Downtime>().ToTable("oee_downtimes");
        m.Entity<DowntimeType>().Property(x => x.Category).HasMaxLength(16);
        m.Entity<DowntimeType>().Property(x => x.CauseGroup).HasMaxLength(32);
        m.Entity<Downtime>().Property(x => x.MachineState).HasMaxLength(16);
        m.Entity<BreakSchedule>().ToTable("oee_break_schedules");
        m.Entity<ShiftBreak>().ToTable("oee_shift_breaks").HasKey(x => new { x.ShiftId, x.BreakScheduleId });
        m.Entity<ShiftBreak>().HasOne<Shift>().WithMany().HasForeignKey(x => x.ShiftId); m.Entity<ShiftBreak>().HasOne<BreakSchedule>().WithMany().HasForeignKey(x => x.BreakScheduleId);
        m.Entity<PlanBreak>().ToTable("oee_plan_breaks"); m.Entity<PlanBreak>().HasOne(x => x.Plan).WithMany().HasForeignKey(x => x.PlanId).OnDelete(DeleteBehavior.Cascade);
        m.Entity<MaintenanceRepair>().ToTable("oee_maintenance_repairs");
        m.Entity<MaintenanceWork>().ToTable("oee_maintenance_work");
        m.Entity<MaintenanceWork>().HasOne<Machine>().WithMany().HasForeignKey(x => x.MachineId);
        m.Entity<MaintenanceWork>().Property(x => x.Problem).HasMaxLength(500).IsRequired();
        m.Entity<MaintenanceWork>().Property(x => x.Cause).HasMaxLength(500).IsRequired();
        m.Entity<MaintenanceWork>().Property(x => x.ActionTaken).HasMaxLength(1000).IsRequired();
        m.Entity<MaintenanceWork>().Property(x => x.RecordedBy).HasMaxLength(80).IsRequired();
        m.Entity<MaintenanceRepair>().HasIndex(x => x.DowntimeId).IsUnique();
        m.Entity<MaintenanceRepair>().HasOne<Downtime>().WithMany().HasForeignKey(x => x.DowntimeId);
        m.Entity<MaintenanceRepair>().Property(x => x.Cause).HasMaxLength(500);
        m.Entity<MaintenanceRepair>().Property(x => x.ActionTaken).HasMaxLength(1000);
        m.Entity<MaintenanceRepair>().Property(x => x.RecordedBy).HasMaxLength(80);
        m.Entity<MachineDowntimeEvent>().ToTable("oee_machine_downtime_events");
        m.Entity<MachineDowntimeEvent>().Property(x => x.ExternalId).HasMaxLength(150).IsRequired();
        m.Entity<MachineDowntimeEvent>().Property(x => x.ConfirmedBy).HasMaxLength(80);
        m.Entity<MachineDowntimeEvent>().HasIndex(x => x.ExternalId).IsUnique();
        m.Entity<MachineDowntimeEvent>().HasOne<Plan>().WithMany().HasForeignKey(x => x.PlanId);
        m.Entity<MachineDowntimeEvent>().HasOne<Downtime>().WithMany().HasForeignKey(x => x.DowntimeId);
        m.Entity<PlannedDowntime>().ToTable("oee_planned_downtimes");
        m.Entity<PlannedDowntime>().HasOne<Machine>().WithMany().HasForeignKey(x => x.MachineId);
        m.Entity<PlannedDowntime>().HasOne<Shift>().WithMany().HasForeignKey(x => x.ShiftId);
        m.Entity<PlannedDowntime>().HasOne<DowntimeType>().WithMany().HasForeignKey(x => x.DowntimeTypeId);
        m.Entity<PlannedDowntime>().HasIndex(x => new { x.MachineId, x.Date, x.ShiftId });
        m.Entity<Product>().Property(x=>x.IdealCycleSeconds).HasPrecision(18,4); m.Entity<Plan>().Property(x=>x.IdealCycleSeconds).HasPrecision(18,4); m.Entity<Plan>().Property(x=>x.PlannedMinutes).HasPrecision(18,4);
        m.Entity<Machine>().Property(x=>x.StandardSpeedPpm).HasPrecision(18,4); m.Entity<Machine>().Property(x=>x.MinSpeedPpm).HasPrecision(18,4); m.Entity<Machine>().Property(x=>x.MaxSpeedPpm).HasPrecision(18,4); m.Entity<Product>().Property(x=>x.CapacityPerHour).HasPrecision(18,4); m.Entity<Product>().Property(x=>x.SetupMinutes).HasPrecision(18,4);
        m.Entity<ProductionResult>().ToTable("oee_production_results").HasKey(x => x.PlanId);
        m.Entity<ProductionResult>().Property(x => x.DefectReason).HasMaxLength(500).IsRequired();
        m.Entity<Plan>().HasOne(x => x.Production).WithOne().HasForeignKey<ProductionResult>(x => x.PlanId).OnDelete(DeleteBehavior.Cascade).IsRequired();
        m.Entity<Plan>().Navigation(x => x.Production).IsRequired();
        m.Entity<Plan>().Property(x => x.Status).IsConcurrencyToken();
        m.Entity<Plan>().HasIndex(x => new { x.Date, x.MachineId, x.ShiftId }).IsUnique();
        m.Entity<Plan>().HasOne<Machine>().WithMany().HasForeignKey(x=>x.MachineId); m.Entity<Plan>().HasOne<Product>().WithMany().HasForeignKey(x=>x.ProductId); m.Entity<Plan>().HasOne<Shift>().WithMany().HasForeignKey(x=>x.ShiftId); m.Entity<Downtime>().HasOne<Plan>().WithMany().HasForeignKey(x=>x.PlanId); m.Entity<Downtime>().HasOne<DowntimeType>().WithMany().HasForeignKey(x=>x.DowntimeTypeId);
    }
}
public sealed class ReportTooLargeException : Exception { }
public record OeeFilter(DateTime? From, DateTime? To, int? MachineId, int? ShiftId, int? ProductId, string? Status = null, int? LocationId = null)
{
    public static bool ValidStatus(string? status) => string.IsNullOrEmpty(status) || status is "DRAFT" or "PENDING" or "APPROVED" or "REJECTED";
}
public record OeeRow(Plan Plan, string Machine, string Shift, string Product, decimal DowntimeMinutes, decimal RunMinutes, decimal? Availability, decimal? Performance, decimal? Quality, decimal? Oee);
public static class OeeCalculator {
    public static (decimal? Availability, decimal? Performance, decimal? Quality, decimal? Oee) Calculate(decimal planned, decimal downtime, decimal idealSecondsCount, decimal total, decimal good) {
        var run = planned - downtime;
        decimal? a = planned > 0 && run >= 0 ? run / planned : null;
        decimal? p = run > 0 ? idealSecondsCount / 60m / run : null;
        decimal? q = total > 0 ? (decimal)good / total : null;
        return (a, p, q, a * p * q);
    }
}
public interface IOeeRepository { Task<List<OeeRow>> Report(OeeFilter filter); Task<List<Downtime>> Downtimes(IReadOnlyCollection<int> planIds); }
public class OeeRepository(OeeContext db) : IOeeRepository {
    public async Task<List<Downtime>> Downtimes(IReadOnlyCollection<int> ids) { var data = await db.Downtimes.AsNoTracking().Where(x => ids.Contains(x.PlanId)).Take(20001).ToListAsync(); if (data.Count > 20000) throw new ReportTooLargeException(); return data; }
    public async Task<List<OeeRow>> Report(OeeFilter f) {
        var query = from p in db.Plans.AsNoTracking().Include(x => x.Production).Include(x => x.Schedule) join m in db.Machines on p.MachineId equals m.Id join s in db.Shifts on p.ShiftId equals s.Id join product in db.Products on p.ProductId equals product.Id select new { p, m, s, product };
        if(f.From.HasValue) query=query.Where(x=>x.p.Date>=f.From.Value.Date); if(f.To.HasValue) query=query.Where(x=>x.p.Date<f.To.Value.Date.AddDays(1));
        if(f.LocationId.HasValue) query=f.LocationId.Value==0 ? query.Where(x=>x.m.LocationId==null) : query.Where(x=>x.m.LocationId==f.LocationId);
        if(f.MachineId.HasValue) query=query.Where(x=>x.p.MachineId==f.MachineId); if(f.ShiftId.HasValue) query=query.Where(x=>x.p.ShiftId==f.ShiftId); if(f.ProductId.HasValue) query=query.Where(x=>x.p.ProductId==f.ProductId);
        if (!string.IsNullOrEmpty(f.Status)) query = query.Where(x => x.p.Status == f.Status);
        var data=await query.OrderByDescending(x=>x.p.Date).Take(5001).ToListAsync();
        if (data.Count > 5000) throw new ReportTooLargeException();
        var ids=data.Select(x=>x.p.Id).ToArray();
        var downtime=await (from d in db.Downtimes.AsNoTracking() join t in db.DowntimeTypes on d.DowntimeTypeId equals t.Id where ids.Contains(d.PlanId) && t.CountsForOee && d.Verified select d).Take(20001).ToListAsync();
        if (downtime.Count > 20000) throw new ReportTooLargeException();
        var minutesByPlan = downtime.GroupBy(d => d.PlanId).ToDictionary(g => g.Key, g => (decimal)g.Sum(d => (d.EndAt - d.StartAt).TotalMinutes));
        var locationNames = await db.Locations.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name);
        return data.Select(x=> { var minutes=minutesByPlan.GetValueOrDefault(x.p.Id); var c=OeeCalculator.Calculate(x.p.PlannedMinutes,minutes,x.p.IdealCycleSeconds*x.p.TotalCount,x.p.TotalCount,x.p.GoodCount); return new OeeRow(x.p,x.m.LocationId.HasValue && locationNames.TryGetValue(x.m.LocationId.Value,out var locationName) ? $"{locationName} - {x.m.Name}" : x.m.Name,x.s.Name,x.product.Name,minutes,x.p.PlannedMinutes-minutes,c.Availability,c.Performance,c.Quality,c.Oee); }).ToList();
    }
}
public record OeeSummary(decimal PlannedMinutes, decimal DowntimeMinutes, decimal RunMinutes, decimal? TotalCount, decimal? GoodCount, decimal? Availability, decimal? Performance, decimal? Quality, decimal? Oee, string Unit)
{
    public static OeeSummary FromRows(List<OeeRow> rows)
    {
        var planned = rows.Sum(x => x.Plan.PlannedMinutes);
        var downtime = rows.Sum(x => x.DowntimeMinutes);
        var total = rows.Sum(x => x.Plan.TotalCount);
        var good = rows.Sum(x => x.Plan.GoodCount);
        var ideal = rows.Sum(x => x.Plan.IdealCycleSeconds * x.Plan.TotalCount);
        var units = rows.Select(x => x.Plan.Unit).Distinct().ToArray();
        var mixed = units.Length > 1;
        var c = OeeCalculator.Calculate(planned, downtime, ideal, total, good);
        return new(planned, downtime, planned - downtime, mixed ? null : total, mixed ? null : good,
            c.Availability, c.Performance, mixed ? null : c.Quality, mixed ? null : c.Oee, mixed ? "mixed" : units.FirstOrDefault() ?? "unit");
    }
}
public record WeightedOeePeriod(DateTime PeriodStart, DateTime PeriodEnd, int? ShiftId, string? Shift, int Plans, decimal PlannedMinutes, decimal? Oee, string? UnavailableReason)
{
    private static WeightedOeePeriod Calculate(DateTime start, DateTime end, int? shiftId, string? shift, IEnumerable<OeeRow> source)
    {
        var items = source.ToList(); var planned = items.Sum(row => row.Plan.PlannedMinutes);
        var mixed = items.Select(row => row.Plan.Unit).Distinct(StringComparer.OrdinalIgnoreCase).Count() > 1;
        var missing = items.Any(row => !row.Oee.HasValue);
        var reason = mixed ? "Mixed production units" : missing ? "OEE is unavailable for one or more plans" : null;
        return new(start, end, shiftId, shift, items.Count, planned, reason == null ? items.Sum(row => row.Plan.PlannedMinutes * row.Oee!.Value) / planned : null, reason);
    }
    private static IEnumerable<OeeRow> Eligible(IEnumerable<OeeRow> rows) => rows.Where(row => row.Plan.Schedule?.OffProduction != true && row.Plan.PlannedMinutes > 0);
    public static List<WeightedOeePeriod> Shifts(IEnumerable<OeeRow> rows) => Eligible(rows)
        .GroupBy(row => new { Date = row.Plan.Date.Date, row.Plan.ShiftId, row.Shift })
        .OrderByDescending(group => group.Key.Date).ThenBy(group => group.Key.Shift)
        .Select(group => Calculate(group.Key.Date, group.Key.Date, group.Key.ShiftId, group.Key.Shift, group)).ToList();
    public static List<WeightedOeePeriod> Weeks(IEnumerable<OeeRow> rows) => Eligible(rows)
        .GroupBy(row => row.Plan.Date.Date.AddDays(-(((int)row.Plan.Date.DayOfWeek + 6) % 7)))
        .OrderByDescending(group => group.Key).Select(group => Calculate(group.Key, group.Key.AddDays(6), null, null, group)).ToList();
    public static List<WeightedOeePeriod> Months(IEnumerable<OeeRow> rows) => Eligible(rows)
        .GroupBy(row => new DateTime(row.Plan.Date.Year, row.Plan.Date.Month, 1))
        .OrderByDescending(group => group.Key).Select(group => Calculate(group.Key, group.Key.AddMonths(1).AddDays(-1), null, null, group)).ToList();
}
public class OeeService(IOeeRepository repository) {
    public async Task<object> Report(OeeFilter filter) { var rows = await repository.Report(filter); return new { rows, summary = OeeSummary.FromRows(rows), shiftOee = WeightedOeePeriod.Shifts(rows), weeklyOee = WeightedOeePeriod.Weeks(rows), monthlyOee = WeightedOeePeriod.Months(rows) }; }
}
