using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;

public class DowntimeCategoryTests
{
    [Fact]
    public async Task CategoryCanBeAssignedWithoutChangingOeeSetting()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var repo = new OeeRepository(db);
        var controller = new OeeController(db, repo, new OeeService(repo));
        var type = new DowntimeType { Name = "Cleaning", CountsForOee = false };
        Assert.IsType<OkObjectResult>(await controller.Type(type));
        Assert.IsType<BadRequestObjectResult>(await controller.SetDowntimeCategory(type.Id, new("OTHER")));
        Assert.Null(type.Category);
        Assert.IsType<OkObjectResult>(await controller.SetDowntimeCategory(type.Id, new("PLANNED")));
        Assert.Equal("PLANNED", type.Category);
        Assert.False(type.CountsForOee);
        Assert.IsType<OkObjectResult>(await controller.SetDowntimeCategory(type.Id, new("UNPLANNED")));
        Assert.Equal("UNPLANNED", type.Category);
        Assert.False(type.CountsForOee);
    }
    [Fact]
    public async Task CauseGroupsAreValidatedAndDoNotChangeOeeSetting()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var repo = new OeeRepository(db); var controller = new OeeController(db, repo, new OeeService(repo));
        var type = new DowntimeType { Name = "Failure", Category = "UNPLANNED", CountsForOee = true };
        Assert.IsType<OkObjectResult>(await controller.Type(type));
        Assert.IsType<BadRequestObjectResult>(await controller.SetCauseGroup(type.Id, new("INVALID")));
        Assert.IsType<OkObjectResult>(await controller.SetCauseGroup(type.Id, new("BREAKDOWN")));
        Assert.Equal("BREAKDOWN", type.CauseGroup); Assert.True(type.CountsForOee);
        Assert.IsType<OkObjectResult>(await controller.SetDowntimeCategory(type.Id, new("PLANNED")));
        Assert.Null(type.CauseGroup); Assert.True(type.CountsForOee);
        Assert.IsType<BadRequestObjectResult>(await controller.SetCauseGroup(type.Id, new("EXTERNAL")));
    }
}
