using ClosedXML.Excel;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;
public class AdditionalReportExportTests {
 [Theory]
 [InlineData("calculation")][InlineData("quality")][InlineData("downtime")][InlineData("analytics")][InlineData("reliability")]
 public async Task ExecutiveSummaryHandlesEmptyFilters(string kind) {
  await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
  var repo = new OeeRepository(db);
  var file = Assert.IsType<FileContentResult>(await new OeeController(db, repo, new OeeService(repo)).Export(kind, null, null, null, null, null));
  using var book = new XLWorkbook(new MemoryStream(file.FileContents));
  var summary = book.Worksheet("Executive Summary");
  Assert.Contains("No data", summary.Cell(14, 1).GetString());
  Assert.Single(summary.Pictures);
  if (kind is "calculation" or "quality" or "analytics" or "reliability") Assert.Equal("N/A", summary.Cell(10, 1).GetString());
 }

 [Fact] public async Task AnalyticsAndReliabilityMatchFilteredPlansAndConfirmedMachineEvents() {
  var options = new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db = new OeeContext(options);
  db.Machines.Add(new Machine { Id = 1, Name = "Line A" }); db.Shifts.Add(new Shift { Id = 1, Name = "Day" }); db.Products.Add(new Product { Id = 1, Name = "Product", IdealCycleSeconds = 60 });
  db.DowntimeTypes.AddRange(new DowntimeType { Id = 1, Name = "Failure", Category = "UNPLANNED", CountsForOee = true }, new DowntimeType { Id = 2, Name = "Other", Category = "UNPLANNED", CountsForOee = true });
  var day = new DateTime(2026, 12, 10);
  db.Plans.Add(new Plan { Id = 1, Date = day, MachineId = 1, ShiftId = 1, ProductId = 1, Status = "APPROVED", PlannedMinutes = 120, IdealCycleSeconds = 60, TotalCount = 80, GoodCount = 72 });
  db.Downtimes.AddRange(new Downtime { Id = 1, PlanId = 1, DowntimeTypeId = 1, StartAt = day.AddHours(8), EndAt = day.AddHours(8.5), Verified = true }, new Downtime { Id = 2, PlanId = 1, DowntimeTypeId = 2, StartAt = day.AddHours(9), EndAt = day.AddHours(9.25), Verified = true });
  db.MachineDowntimeEvents.Add(new MachineDowntimeEvent { Id = 1, PlanId = 1, DowntimeId = 1, ExternalId = "test", StartAt = day.AddHours(8), EndAt = day.AddHours(8.5) });
  db.MaintenanceRepairs.Add(new MaintenanceRepair { Id = 1, DowntimeId = 1, RepairStartAt = day.AddHours(8), RepairEndAt = day.AddHours(8.25) }); await db.SaveChangesAsync();
  var repo = new OeeRepository(db); var controller = new OeeController(db, repo, new OeeService(repo));
  var analytics = Assert.IsType<FileContentResult>(await controller.Export("analytics", null, null, null, null, null, "APPROVED"));
  using var streamA = new MemoryStream(analytics.FileContents); using var bookA = new XLWorkbook(streamA); Assert.Equal(.6, bookA.Worksheet("Report").Cell(5, 6).GetDouble(), 6); Assert.Equal(.5, bookA.Worksheet("Downtime Pareto").Cell(2, 3).GetDouble(), 6);
  var reliability = Assert.IsType<FileContentResult>(await controller.Export("reliability", null, null, null, null, null, "APPROVED", categoryId: 1));
  using var streamR = new MemoryStream(reliability.FileContents); using var bookR = new XLWorkbook(streamR); var sheet = bookR.Worksheet("Report");
  Assert.Equal(1, sheet.Cell(5, 5).GetDouble()); Assert.Equal(1.25, sheet.Cell(5, 7).GetDouble(), 6); Assert.Equal(.25, sheet.Cell(5, 9).GetDouble(), 6);
  var none = Assert.IsType<FileContentResult>(await controller.Export("reliability", null, null, null, null, null, "APPROVED", categoryId: 2));
  using var streamN = new MemoryStream(none.FileContents); using var bookN = new XLWorkbook(streamN); Assert.Equal(0, bookN.Worksheet("Report").Cell(5, 5).GetDouble()); Assert.Equal("Not available", bookN.Worksheet("Report").Cell(5, 7).GetString());
 }
}
