using ClosedXML.Excel;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;

public class ReportStatusTests
{
    private static async Task<OeeContext> Fixture()
    {
        var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Machines.Add(new Machine { Id = 1, Name = "Line 1" });
        db.Products.Add(new Product { Id = 1, Name = "Chocolate", IdealCycleSeconds = 60 });
        db.Shifts.Add(new Shift { Id = 1, Name = "Morning" });
        db.DowntimeTypes.Add(new DowntimeType { Id = 1, Name = "Breakdown", CountsForOee = true });
        foreach (var (id, status) in new[] { (1, "APPROVED"), (2, "DRAFT"), (3, "PENDING"), (4, "REJECTED") })
        {
            var date = new DateTime(2026, 12, id);
            db.Plans.Add(new Plan { Id = id, Date = date, MachineId = 1, ShiftId = 1, ProductId = 1, Status = status, PlannedMinutes = 100, IdealCycleSeconds = 60, TotalCount = 80, GoodCount = 72 });
            db.Downtimes.Add(new Downtime { Id = id, PlanId = id, DowntimeTypeId = 1, Verified = true, StartAt = date.AddHours(8), EndAt = date.AddHours(8).AddMinutes(10) });
        }
        await db.SaveChangesAsync();
        return db;
    }

    [Theory]
    [InlineData("APPROVED", 1)]
    [InlineData("DRAFT", 2)]
    [InlineData("PENDING", 3)]
    [InlineData("REJECTED", 4)]
    public async Task StatusFiltersRowsBeforeSummaryAndDowntime(string status, int id)
    {
        await using var db = await Fixture();
        var repo = new OeeRepository(db);
        var rows = await repo.Report(new(null, null, null, null, null, status));
        Assert.Equal(id, Assert.Single(rows).Plan.Id);
        var summary = OeeSummary.FromRows(rows);
        Assert.Equal(100, summary.PlannedMinutes);
        Assert.Equal(10, summary.DowntimeMinutes);
        Assert.Equal(0.72m, summary.Oee!.Value, 8);
        Assert.Equal(id, Assert.Single(await repo.Downtimes(rows.Select(r => r.Plan.Id).ToArray())).PlanId);
        Assert.Equal(4, (await repo.Report(new(null, null, null, null, null))).Count);
    }

    [Fact]
    public async Task ExportUsesSameApprovedRowsAndSummary()
    {
        await using var db = await Fixture();
        var repo = new OeeRepository(db);
        var controller = new OeeController(db, repo, new OeeService(repo));
        var file = Assert.IsType<FileContentResult>(await controller.Export("calculation", null, null, null, null, null, "APPROVED"));
        using var stream = new MemoryStream(file.FileContents);
        using var book = new XLWorkbook(stream);
        Assert.Equal(5, book.Worksheet("Report").LastRowUsed()!.RowNumber());
        Assert.Equal(0.72d, book.Worksheet("Summary").Cell(13, 2).GetDouble(), 8);
        Assert.IsType<BadRequestObjectResult>(await controller.Report(null, null, null, null, null, "UNKNOWN"));
        Assert.IsType<BadRequestObjectResult>(await controller.Export("calculation", null, null, null, null, null, "UNKNOWN"));
    }
}
