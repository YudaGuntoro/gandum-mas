using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace GandumMasOee.Tests;
public class MachineDowntimeTests
{
    [Fact]
    public async Task OperatorConfirmsOnceAndVerifiedTimeAppearsInOee()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var date = new DateTime(2026, 12, 16);
        db.Machines.Add(new Machine { Id = 1, Name = "Line" });
        db.Products.Add(new Product { Id = 1, Name = "Product", IdealCycleSeconds = 10 });
        db.Shifts.Add(new Shift { Id = 1, Name = "Day", StartTime = "08:00", EndTime = "16:00" });
        db.DowntimeTypes.Add(new DowntimeType { Id = 1, Name = "Breakdown", Category = "UNPLANNED", CountsForOee = true });
        db.Plans.Add(new Plan { Id = 1, Date = date, MachineId = 1, ProductId = 1, ShiftId = 1, PlannedMinutes = 480, IdealCycleSeconds = 10, Unit = "unit", CreatedBy = "operator" });
        await db.SaveChangesAsync();
        var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "operator")], "test")) };
        var controller = new MachineDowntimeController(db) { ControllerContext = new ControllerContext { HttpContext = http } };
        var input = new MachineDowntimeController.EventInput(1, "machine-a-123", date.AddHours(10), date.AddHours(10).AddMinutes(30));
        Assert.IsType<OkObjectResult>(await controller.Create(input));
        Assert.IsType<OkObjectResult>(await controller.Create(input));
        var detected = Assert.Single(await db.MachineDowntimeEvents.ToListAsync());
        Assert.IsType<OkObjectResult>(await controller.Confirm(detected.Id, new(1, "Mechanical issue")));
        Assert.IsType<ConflictObjectResult>(await controller.Confirm(detected.Id, new(1, "Repeated")));
        var saved = Assert.Single(await db.Downtimes.ToListAsync()); Assert.True(saved.Verified); Assert.Equal("operator", saved.VerifiedBy);
        var report = await new OeeRepository(db).Report(new(date, date, null, null, null));
        Assert.Equal(30, Assert.Single(report).DowntimeMinutes);
        var service = new WorkflowService(new WorkflowRepository(db), new OeeRepository(db), db);
        var json = System.Text.Json.JsonSerializer.Serialize(await service.Downtimes(new(date, date, null, null, null)));
        Assert.Contains("\"isMachineEvent\":true", json);
    }

    [Fact]
    public async Task RejectsEventOutsideShiftAndConflictingBreak()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var date = new DateTime(2026, 12, 16);
        db.Shifts.Add(new Shift { Id = 1, StartTime = "08:00", EndTime = "16:00" });
        db.DowntimeTypes.Add(new DowntimeType { Id = 1, Name = "Breakdown", Category = "UNPLANNED", CountsForOee = true });
        db.Plans.Add(new Plan { Id = 1, Date = date, MachineId = 1, ShiftId = 1, PlannedMinutes = 450, Schedule = new PlanSchedule { GrossMinutes = 480, ExcludedMinutes = 30, BreakStartAt = date.AddHours(12), BreakEndAt = date.AddHours(12).AddMinutes(30) } }); await db.SaveChangesAsync();
        var controller = new MachineDowntimeController(db) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
        Assert.IsType<BadRequestObjectResult>(await controller.Create(new(1, "outside", date.AddHours(7), date.AddHours(8))));
        Assert.IsType<OkObjectResult>(await controller.Create(new(1, "break", date.AddHours(12), date.AddHours(12).AddMinutes(10))));
        var detected = Assert.Single(await db.MachineDowntimeEvents.ToListAsync());
        Assert.IsType<ConflictObjectResult>(await controller.Confirm(detected.Id, new(1, "Issue")));
        Assert.Empty(await db.Downtimes.ToListAsync());
    }
}
