using GandumMasOee.WebAPI.Oee;
using Microsoft.EntityFrameworkCore;
namespace GandumMasOee.Tests;

public class MenuWorkflowTests
{
    private static async Task<OeeContext> Database()
    {
        var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Machines.Add(new Machine { Id = 1, Name = "Packaging" });
        db.Products.Add(new Product { Id = 1, Name = "Chocolate", Unit = "kg", IdealCycleSeconds = 10 });
        db.Shifts.Add(new Shift { Id = 1, Name = "Malam", StartTime = "22:00", EndTime = "06:00", BreakMinutes = 60 });
        await db.SaveChangesAsync();
        return db;
    }
    [Fact] public async Task OvernightScheduleUsesNetMinutesAndRejectsDuplicate()
    {
        await using var db = await Database(); var repo = new WorkflowRepository(db);
        var input = new ScheduleInput(new DateTime(2026,12,7), 1, 1, 1, 60, false, "Break", "B-001", LotNumber: "LOT-001", ProductionOrder: "POR-001");
        var plan = await repo.CreateSchedule(input, "planner");
        Assert.Equal(480, plan.Schedule!.GrossMinutes); Assert.Equal(420, plan.PlannedMinutes); Assert.Equal("kg", plan.Unit); Assert.Equal("LOT-001", plan.Schedule.LotNumber); Assert.Equal("POR-001", plan.Schedule.ProductionOrder); Assert.Equal("B-001", plan.Schedule.BatchNumber);
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.CreateSchedule(input, "planner"));
    }
    [Fact] public async Task OffProductionHasZeroPlannedTimeAndCannotReceiveQuality()
    {
        await using var db = await Database(); var repo = new WorkflowRepository(db);
        var plan = await repo.CreateSchedule(new(new DateTime(2026,12,7),1,1,1,0,true,"Holiday",null), "planner");
        Assert.Equal(0, plan.PlannedMinutes);
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.SaveQuality(plan.Id,new(10,[],null)));
    }
    [Fact] public async Task DecimalQualityAllowsPendingEditsAndReturnsApprovedEditsToReview()
    {
        await using var db = await Database(); var repo = new WorkflowRepository(db);
        var plan = await repo.CreateSchedule(new(new DateTime(2026,12,7),1,1,1,60,false,null,null), "planner");
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.SaveQuality(plan.Id,new(10,[],null)));
        var oee = new OeeController(db, new OeeRepository(db), new OeeService(new OeeRepository(db)));
        Assert.IsType<Microsoft.AspNetCore.Mvc.OkObjectResult>(await oee.FinishProduction(plan.Id));
        Assert.NotNull(plan.ProductionCompletedAt);
        await repo.SaveQuality(plan.Id,new(1500.5m,[new("BM",10.25m),new("BC",20m)],"Kualitas"));
        Assert.Equal(1470.25m,plan.GoodCount); Assert.Equal(2,await db.QualityRejects.CountAsync());
        await Assert.ThrowsAsync<ArgumentException>(() => repo.SaveQuality(plan.Id,new(5,[new("BM",6)],null)));
        Assert.Equal(1470.25m,plan.GoodCount);
        plan.Status="PENDING";await db.SaveChangesAsync();
        Assert.IsType<Microsoft.AspNetCore.Mvc.ConflictObjectResult>(await oee.FinishProduction(plan.Id));
        await repo.SaveQuality(plan.Id,new(10,[],null));
        Assert.Equal("PENDING",plan.Status); Assert.Equal(10,plan.GoodCount);
        plan.Status="APPROVED"; plan.ReviewedBy="supervisor"; plan.ReviewedAt=DateTime.UtcNow; plan.ReviewNote="Approved"; await db.SaveChangesAsync();
        await Assert.ThrowsAsync<ArgumentException>(() => repo.SaveQuality(plan.Id,new(5,[new("BM",6)],null)));
        Assert.Equal("APPROVED",plan.Status);
        await repo.SaveQuality(plan.Id,new(20,[],"updated"));
        Assert.Equal("PENDING",plan.Status); Assert.Equal(20,plan.GoodCount);
        Assert.Null(plan.ReviewedBy); Assert.Null(plan.ReviewedAt); Assert.Null(plan.ReviewNote);
        Assert.True(await db.Activities.AnyAsync(x => x.Entity==nameof(ProductionResult)));
    }
    [Fact] public void MixedUnitsDoNotProduceMisleadingQualityOrOee()
    {
        var rows = new List<OeeRow> {
            new(new Plan {Unit="kg",PlannedMinutes=60,TotalCount=10,GoodCount=9,IdealCycleSeconds=60},"M1","Pagi","A",0,60,1,0.5m,0.9m,0.45m),
            new(new Plan {Unit="unit",PlannedMinutes=60,TotalCount=100,GoodCount=95,IdealCycleSeconds=6},"M2","Pagi","B",0,60,1,0.5m,0.95m,0.475m)
        };
        var summary = OeeSummary.FromRows(rows);
        Assert.Null(summary.TotalCount);Assert.Null(summary.Quality);Assert.Null(summary.Oee);Assert.Equal("mixed",summary.Unit);
        Assert.Equal(1,summary.Availability);
    }
    [Fact] public async Task PendingMachineEventPreventsScheduleEditAndDeletion()
    {
        await using var db = await Database(); var repo = new WorkflowRepository(db);
        var input = new ScheduleInput(new DateTime(2026,12,18), 1, 1, 1, 60, false, null, null);
        var plan = await repo.CreateSchedule(input, "planner");
        db.MachineDowntimeEvents.Add(new MachineDowntimeEvent { PlanId = plan.Id, ExternalId = "pending", StartAt = input.Date.AddHours(22), EndAt = input.Date.AddHours(23) });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.UpdateSchedule(plan.Id, input with { Date = input.Date.AddDays(1) }, "planner"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => repo.DeleteSchedule(plan.Id));
        Assert.Equal(input.Date, (await db.Plans.SingleAsync()).Date);
        Assert.Equal(plan.Id, (await db.MachineDowntimeEvents.SingleAsync()).PlanId);
    }

}
