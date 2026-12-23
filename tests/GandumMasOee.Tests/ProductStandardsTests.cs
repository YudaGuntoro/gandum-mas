using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;

public class ProductStandardsTests
{
    [Fact]
    public async Task ProductStoresReferenceValuesSeparatelyFromIdealCycle()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.ProductionUnits.Add(new ProductionUnit { Code = "unit", Name = "Unit" }); await db.SaveChangesAsync();
        var repo = new OeeRepository(db);
        var controller = new OeeController(db, repo, new OeeService(repo));
        var result = await controller.Product(new Product { Name = "Chocolate", IdealCycleSeconds = 10, CapacityPerHour = 1250, SetupMinutes = 15 });
        Assert.IsType<OkObjectResult>(result);
        var product = Assert.Single(await db.Products.ToListAsync());
        Assert.Equal(10, product.IdealCycleSeconds);
        Assert.Equal(1250, product.CapacityPerHour);
        Assert.Equal(15, product.SetupMinutes);
    }

    [Fact]
    public async Task UnitsCanBeManagedAndUsedUnitsAreProtected()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var units = new ProductionUnitsController(db);
        Assert.IsType<OkObjectResult>(await units.Add(new("pcs", "Pieces")));
        var unit = Assert.Single(await db.ProductionUnits.ToListAsync());
        var repo = new OeeRepository(db); var products = new OeeController(db, repo, new OeeService(repo));
        Assert.IsType<BadRequestObjectResult>(await products.Product(new Product { Name = "Invalid", Unit = "unknown", IdealCycleSeconds = 10 }));
        Assert.IsType<OkObjectResult>(await products.Product(new Product { Name = "Product", Unit = "pcs", IdealCycleSeconds = 10 }));
        Assert.IsType<OkObjectResult>(await units.Update(unit.Id, new("changed", "Pieces updated")));
        Assert.Equal("pcs", unit.Code);
        Assert.IsType<ConflictObjectResult>(await units.Delete(unit.Id));
    }

    [Fact]
    public async Task MachineSpeedCanBeSavedAndUpdated()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var repo = new OeeRepository(db);
        var controller = new OeeController(db, repo, new OeeService(repo));
        Assert.IsType<OkObjectResult>(await controller.Machine(new Machine { Name = "Line", StandardSpeedPpm = 48 }));
        var machine = Assert.Single(await db.Machines.ToListAsync());
        Assert.Equal(48, machine.StandardSpeedPpm);
        Assert.IsType<BadRequestObjectResult>(await controller.UpdateMachineSpeed(machine.Id, new(-1)));
        Assert.IsType<OkObjectResult>(await controller.UpdateMachineSpeed(machine.Id, new(52)));
        Assert.Equal(52, machine.StandardSpeedPpm);
        Assert.IsType<BadRequestObjectResult>(await controller.UpdateMachineSpeed(machine.Id, new(52, 60, 40)));
        Assert.IsType<OkObjectResult>(await controller.UpdateMachineSpeed(machine.Id, new(52, 40, 60)));
        Assert.Equal(40, machine.MinSpeedPpm); Assert.Equal(60, machine.MaxSpeedPpm);
        Assert.IsType<OkObjectResult>(await controller.UpdateMachineSpeed(machine.Id, new(null, null, null)));
        Assert.Null(machine.MinSpeedPpm); Assert.Null(machine.MaxSpeedPpm);
    }

    [Fact]
    public async Task ProductRejectsNegativeReferenceValues()
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var repo = new OeeRepository(db);
        var result = await new OeeController(db, repo, new OeeService(repo)).Product(new Product { Name = "Chocolate", IdealCycleSeconds = 10, SetupMinutes = -1 });
        Assert.IsType<BadRequestObjectResult>(result);
        Assert.Empty(await db.Products.ToListAsync());
    }
}
