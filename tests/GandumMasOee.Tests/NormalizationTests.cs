using GandumMasOee.WebAPI.Oee;
using Microsoft.EntityFrameworkCore;
namespace GandumMasOee.Tests;
public class NormalizationTests
{
    [Fact]
    public async Task ProductionResultBelongsToOnePlanAndReportReadsIt()
    {
        var options = new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        await using var db = new OeeContext(options);
        db.Machines.Add(new Machine { Id=1, Name="Machine" });
        db.Products.Add(new Product { Id=1, Name="Product", IdealCycleSeconds=10 });
        db.Shifts.Add(new Shift { Id=1, Name="Pagi" });
        db.Plans.Add(new Plan { Id=1, MachineId=1, ProductId=1, ShiftId=1, Date=new DateTime(2026,12,7), PlannedMinutes=480, IdealCycleSeconds=10, TotalCount=100, GoodCount=91, DefectReason="Defective" });
        await db.SaveChangesAsync();
        var result = await db.ProductionResults.SingleAsync();
        Assert.Equal(1,result.PlanId); Assert.Equal(100,result.TotalCount); Assert.Equal(91,result.GoodCount);
        var row = Assert.Single(await new OeeRepository(db).Report(new(null,null,null,null,null)));
        Assert.Equal(100,row.Plan.TotalCount); Assert.Equal("Defective",row.Plan.DefectReason);
    }
}
