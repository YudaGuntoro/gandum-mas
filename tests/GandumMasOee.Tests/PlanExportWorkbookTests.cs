using ClosedXML.Excel;
using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;
public class PlanExportWorkbookTests {
 [Fact] public async Task ExportUsesFiltersAndProducesImportableWorkbookWithLiteralText() {
  var options = new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db = new OeeContext(options);
  db.Locations.Add(new Location { Id = 1, Name = "Building A" });
  db.Machines.Add(new Machine { Id = 1, Name = "=Line", LocationId = 1 });
  db.Shifts.Add(new Shift { Id = 1, Name = "Day" }); db.Products.Add(new Product { Id = 1, Name = "Product", IdealCycleSeconds = 10 });
  db.Plans.Add(new Plan { Id = 1, Date = new DateTime(2026, 12, 10), MachineId = 1, ShiftId = 1, ProductId = 1, PlannedMinutes = 300, IdealCycleSeconds = 10, Schedule = new PlanSchedule { BatchNumber = "=BATCH" } });
  db.Plans.Add(new Plan { Id = 2, Date = new DateTime(2026, 12, 11), MachineId = 1, ShiftId = 1, ProductId = 1, PlannedMinutes = 300, IdealCycleSeconds = 10 }); await db.SaveChangesAsync();
  var result = await new PlanExportWorkbookController(new OeeRepository(db), db).Export(new DateTime(2026, 12, 10), new DateTime(2026, 12, 10), null, null, null, null, null);
  var file = Assert.IsType<FileContentResult>(result); Assert.EndsWith(".xlsx", file.FileDownloadName);
  using var stream = new MemoryStream(file.FileContents); using var workbook = new XLWorkbook(stream); var sheet = workbook.Worksheet(1);
  Assert.Equal("Building A", sheet.Cell(2, 2).GetString()); Assert.Equal("=Line", sheet.Cell(2, 3).GetString()); Assert.False(sheet.Cell(2, 3).HasFormula); Assert.False(sheet.Cell(2, 8).HasFormula); Assert.True(sheet.Cell(3, 1).IsEmpty());
  stream.Position = 0; var uploaded = new FormFile(stream, 0, stream.Length, "file", "plans.xlsx");
  var preview = Assert.IsType<OkObjectResult>(new PlanImportWorkbookController().Preview(uploaded)); var rows = Assert.IsType<List<string[]>>(preview.Value);
  Assert.Equal("2026-12-10", rows[1][0]); Assert.Equal("=BATCH", rows[1][7]);
 }
}
