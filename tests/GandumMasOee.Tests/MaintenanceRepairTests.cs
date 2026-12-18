using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
namespace GandumMasOee.Tests;
public class MaintenanceRepairTests
{
    [Fact]
    public async Task ManualWorkCanBeCreatedAndUpdatedWithoutMachineDowntime() {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Machines.Add(new Machine { Id=1, Name="Machine" }); await db.SaveChangesAsync();
        var controller=new MaintenanceRepairsController(new MaintenanceService(new MaintenanceRepository(db))) { ControllerContext=new ControllerContext { HttpContext=new DefaultHttpContext { User=new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name,"maintenance-user")],"test")) } } };
        var start=new DateTime(2026,12,16,10,0,0);
        Assert.IsType<BadRequestObjectResult>(await controller.SaveWork(new(1,start,start,"cause","action","problem")));
        Assert.IsType<OkObjectResult>(await controller.SaveWork(new(1,start,start.AddMinutes(30),"cause","action","problem")));
        var work=Assert.Single(await db.MaintenanceWorks.ToListAsync());
        Assert.IsType<OkObjectResult>(await controller.SaveWork(new(1,start,start.AddMinutes(45),"updated","action","problem"),work.Id));
        Assert.Equal("updated",work.Cause); Assert.Equal(45,(work.EndAt-work.StartAt).TotalMinutes); Assert.Empty(db.Downtimes);
    }
    [Fact]
    public async Task RecordsAndUpdatesActualRepairOnlyForConfirmedMachineEvent()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var start = new DateTime(2026, 12, 16, 10, 0, 0);
        db.Downtimes.Add(new Downtime { Id = 1, PlanId = 1, DowntimeTypeId = 1, StartAt = start, EndAt = start.AddHours(1), Verified = true });
        db.MachineDowntimeEvents.Add(new MachineDowntimeEvent { Id = 1, PlanId = 1, DowntimeId = 1, ExternalId = "evt", StartAt = start, EndAt = start.AddHours(1) }); await db.SaveChangesAsync();
        var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "maintenance-user")], "test")) };
        var controller = new MaintenanceRepairsController(new MaintenanceService(new MaintenanceRepository(db))) { ControllerContext = new ControllerContext { HttpContext = http } };
        Assert.IsType<BadRequestObjectResult>(await controller.Save(1, new(start.AddMinutes(-1), start.AddMinutes(10), "cause", "action")));
        Assert.IsType<OkObjectResult>(await controller.Save(1, new(start.AddMinutes(5), start.AddMinutes(35), "cause", "action")));
        Assert.IsType<OkObjectResult>(await controller.Save(1, new(start.AddMinutes(5), start.AddMinutes(45), "updated", "action")));
        var saved = Assert.Single(await db.MaintenanceRepairs.ToListAsync()); Assert.Equal(40, (saved.RepairEndAt - saved.RepairStartAt).TotalMinutes); Assert.Equal("maintenance-user", saved.RecordedBy);
        Assert.IsType<NotFoundObjectResult>(await controller.Save(99, new(start, start.AddMinutes(5), "cause", "action")));
    }
    [Fact] public async Task WorkListRejectsTruncationAndCanBeNarrowedByMachine()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Machines.AddRange(new Machine { Id = 1, Name = "First" }, new Machine { Id = 2, Name = "Second" });
        var start = new DateTime(2026, 12, 18, 8, 0, 0);
        db.MaintenanceWorks.AddRange(Enumerable.Range(1, 10001).Select(id => new MaintenanceWork {
            Id = id, MachineId = id <= 10000 ? 1 : 2, StartAt = start, EndAt = start.AddMinutes(1)
        }));
        await db.SaveChangesAsync();
        var service = new MaintenanceService(new MaintenanceRepository(db));
        await Assert.ThrowsAsync<ReportTooLargeException>(() => service.Work(null, null, null, null));
        Assert.Equal(10000, (await service.Work(null, null, 1, null)).Count);
        Assert.Single(await service.Work(null, null, 2, null));
    }

    [Fact] public async Task DeletingMaintenancePreservesMachineDowntimeAndAuditsTheDeletion()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Downtimes.Add(new Downtime { Id = 1, PlanId = 1, Verified = true });
        db.MachineDowntimeEvents.Add(new MachineDowntimeEvent { Id = 1, PlanId = 1, DowntimeId = 1, ExternalId = "event" });
        db.MaintenanceRepairs.Add(new MaintenanceRepair { Id = 1, DowntimeId = 1 });
        db.MaintenanceWorks.Add(new MaintenanceWork { Id = 1, MachineId = 1 });
        await db.SaveChangesAsync();
        var controller = new MaintenanceRepairsController(new MaintenanceService(new MaintenanceRepository(db)));
        Assert.IsType<NoContentResult>(await controller.DeleteRepair(1));
        Assert.IsType<NoContentResult>(await controller.DeleteWork(1));
        Assert.IsType<NotFoundObjectResult>(await controller.DeleteRepair(1));
        Assert.IsType<NotFoundObjectResult>(await controller.DeleteWork(1));
        Assert.Empty(db.MaintenanceRepairs); Assert.Empty(db.MaintenanceWorks);
        Assert.Single(db.Downtimes); Assert.Single(db.MachineDowntimeEvents);
        Assert.True(await db.Activities.AnyAsync(x => x.Entity == nameof(MaintenanceRepair) && x.Action == "Deleted"));
    }

}
