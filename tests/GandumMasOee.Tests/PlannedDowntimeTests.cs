using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;

public class PlannedDowntimeTests
{
    private static async Task<OeeContext> Database()
    {
        var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Machines.Add(new Machine { Id = 1, Name = "Line" });
        db.Products.Add(new Product { Id = 1, Name = "Product", IdealCycleSeconds = 10 });
        db.Shifts.Add(new Shift { Id = 1, Name = "Shift", StartTime = "22:00", EndTime = "06:00", BreakMinutes = 60, BreakStartTime = "01:00" });
        db.DowntimeTypes.Add(new DowntimeType { Id = 1, Name = "Cleaning", Category = "PLANNED" });
        await db.SaveChangesAsync(); return db;
    }
    private static PlannedDowntimeController Controller(OeeContext db) => new(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };

    [Fact]
    public async Task OverlapWithOvernightBreakIsDeductedOnlyOnce()
    {
        await using var db = await Database(); var controller = Controller(db); var date = new DateTime(2026, 12, 10);
        var result = await controller.Create(new(date, 1, 1, 1, date.AddDays(1).AddHours(1).AddMinutes(30), date.AddDays(1).AddHours(2).AddMinutes(30), "Cleaning"));
        Assert.IsType<OkObjectResult>(result);
        var plan = await new WorkflowRepository(db).CreateSchedule(new(date, 1, 1, 1, 0, false, null, null, true), "admin");
        Assert.Equal(480, plan.Schedule!.GrossMinutes); Assert.Equal(90, plan.Schedule.ExcludedMinutes); Assert.Equal(390, plan.PlannedMinutes); Assert.Equal(date.AddDays(1).AddHours(1), plan.Schedule.BreakStartAt); Assert.Equal(date.AddDays(1).AddHours(2), plan.Schedule.BreakEndAt);
        Assert.IsType<ConflictObjectResult>(await controller.Create(new(date, 1, 1, 1, date.AddHours(23), date.AddDays(1), "Late change")));
        var downtime = Assert.Single(await db.PlannedDowntimes.ToListAsync());
        Assert.IsType<ConflictObjectResult>(await controller.Delete(downtime.Id));
        var repo = new OeeRepository(db); var oee = new OeeController(db, repo, new OeeService(repo));
        Assert.IsType<ConflictObjectResult>(await oee.AddDowntime(plan.Id, new(1, date.AddDays(1).AddHours(1).AddMinutes(10), date.AddDays(1).AddHours(1).AddMinutes(20), "Break overlap")));
        Assert.IsType<ConflictObjectResult>(await oee.AddDowntime(plan.Id, new(1, date.AddDays(1).AddHours(2), date.AddDays(1).AddHours(2).AddMinutes(10), "Planned overlap")));
    }
    [Fact]
    public async Task RejectsOverlappingPlansAndMissingBreakTime()
    {
        await using var db = await Database(); var controller = Controller(db); var date = new DateTime(2026, 12, 10);
        Assert.IsType<OkObjectResult>(await controller.Create(new(date, 1, 1, 1, date.AddHours(23), date.AddDays(1), "Cleaning")));
        Assert.IsType<ConflictObjectResult>(await controller.Create(new(date, 1, 1, 1, date.AddHours(23).AddMinutes(30), date.AddDays(1).AddMinutes(30), "Overlap")));
        var shift = await db.Shifts.FindAsync(1); shift!.BreakStartTime = null; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(() => new WorkflowRepository(db).CreateSchedule(new(date, 1, 1, 1, 0, false, null, null, true), "admin"));
    }
    [Fact]
    public async Task MultipleBreaksAreSnapshottedAndDowntimeOverlapIsCountedOnce()
    {
        await using var db = await Database(); var date = new DateTime(2026, 12, 10); var shift = await db.Shifts.FindAsync(1); shift!.UseBreakSchedules = true;
        db.BreakSchedules.AddRange(new BreakSchedule { Id = 1, Name = "Evening", StartTime = "23:00", EndTime = "23:30" }, new BreakSchedule { Id = 2, Name = "Midnight", StartTime = "01:00", EndTime = "02:00" });
        db.ShiftBreaks.AddRange(new ShiftBreak { ShiftId = 1, BreakScheduleId = 1 }, new ShiftBreak { ShiftId = 1, BreakScheduleId = 2 }); await db.SaveChangesAsync();
        Assert.IsType<OkObjectResult>(await Controller(db).Create(new(date, 1, 1, 1, date.AddDays(1).AddMinutes(45), date.AddDays(1).AddHours(1).AddMinutes(15), "Cleaning")));
        var plan = await new WorkflowRepository(db).CreateSchedule(new(date, 1, 1, 1, 0, false, null, null, true), "admin");
        Assert.Equal(105, plan.Schedule!.ExcludedMinutes); Assert.Equal(375, plan.PlannedMinutes);
        var snapshots = await db.PlanBreaks.Where(x => x.PlanId == plan.Id).ToListAsync(); Assert.Equal(2, snapshots.Count);
        var breaks = new BreakSchedulesController(db);
        Assert.IsType<ConflictObjectResult>(await breaks.Update(1, new("Evening", "01:30", "02:30")));
        Assert.IsType<OkObjectResult>(await breaks.Update(1, new("Evening updated", "23:00", "23:30")));
        Assert.Contains(snapshots, item => item.Name == "Evening");
        var repo = new OeeRepository(db); var controller = new OeeController(db, repo, new OeeService(repo));
        Assert.IsType<ConflictObjectResult>(await controller.AddDowntime(plan.Id, new(1, date.AddHours(23).AddMinutes(5), date.AddHours(23).AddMinutes(10), "Break overlap")));
        var overlapping = new[] { new BreakSchedule { Name = "A", StartTime = "23:00", EndTime = "23:30" }, new BreakSchedule { Name = "B", StartTime = "23:15", EndTime = "23:45" } };
        Assert.False(ShiftTimes.TryScheduleBreaks(date, shift, overlapping, out _));
    }
    [Fact]
    public async Task CreatesPlanAndDowntimeTogetherAndCountsBreakOverlapOnce()
    {
        await using var db = await Database(); var date = new DateTime(2026, 12, 10);
        var entries = new List<ScheduleDowntimeInput> { new(1, date.AddDays(1).AddHours(1).AddMinutes(30), date.AddDays(1).AddHours(2).AddMinutes(30), "Cleaning") };
        var plan = await new WorkflowRepository(db).CreateSchedule(new(date, 1, 1, 1, 0, false, null, null, true, PlannedDowntimes: entries), "admin");
        Assert.Equal(390, plan.PlannedMinutes);
        Assert.Equal("Cleaning", (await db.PlannedDowntimes.SingleAsync()).Reason);
    }
    [Fact]
    public async Task InvalidDowntimeDoesNotCreatePlanOrDowntime()
    {
        await using var db = await Database(); var date = new DateTime(2026, 12, 10);
        var entries = new List<ScheduleDowntimeInput> { new(1, date.AddHours(23), date.AddDays(1), "Cleaning"), new(1, date.AddHours(23).AddMinutes(30), date.AddDays(1).AddMinutes(30), "Overlap") };
        await Assert.ThrowsAsync<InvalidOperationException>(() => new WorkflowRepository(db).CreateSchedule(new(date, 1, 1, 1, 0, false, null, null, true, PlannedDowntimes: entries), "admin"));
        Assert.Empty(await db.Plans.ToListAsync()); Assert.Empty(await db.PlannedDowntimes.ToListAsync());
    }
    [Fact]
    public async Task DraftPlanCanBeEditedAndDeletedWithoutDeletingPlannedDowntime()
    {
        await using var db = await Database(); var date = new DateTime(2026, 12, 10); var repo = new WorkflowRepository(db);
        var input = new ScheduleInput(date, 1, 1, 1, 0, false, "initial", null, true, PlannedDowntimes: [new(1, date.AddHours(23), date.AddHours(23).AddMinutes(30), "Cleaning")]);
        var plan = await repo.CreateSchedule(input, "admin"); var id = plan.Id;
        await repo.UpdateSchedule(id, input with { Reason = "updated", PlannedDowntimes = null }, "admin");
        Assert.Equal("updated", (await db.Schedules.SingleAsync()).Reason); Assert.Equal(390, plan.PlannedMinutes);
        await repo.DeleteSchedule(id);
        Assert.Empty(await db.Plans.ToListAsync()); Assert.Single(await db.PlannedDowntimes.ToListAsync());
    }
    [Fact]
    public async Task PlanWithRecordedDowntimeCannotBeEditedOrDeleted()
    {
        await using var db = await Database(); var date = new DateTime(2026, 12, 10); var repo = new WorkflowRepository(db);
        var input = new ScheduleInput(date, 1, 1, 1, 0, false, null, null, true);
        var plan = await repo.CreateSchedule(input, "admin");
        db.Downtimes.Add(new Downtime { PlanId = plan.Id, DowntimeTypeId = 1, StartAt = date.AddHours(22), EndAt = date.AddHours(23), Reason = "Issue" }); await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.UpdateSchedule(plan.Id, input, "admin"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.DeleteSchedule(plan.Id));
    }
}
