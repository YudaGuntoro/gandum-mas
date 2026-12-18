using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using GandumMasOee.WebAPI.Oee;

namespace GandumMasOee.Tests;
public class ExportTests {
 [Theory]
 [InlineData("performance")][InlineData("calculation")][InlineData("downtime")][InlineData("quality")][InlineData("approval")]
 public async Task ExportCreatesReadableWorkbook(string kind) {
  var options=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db=new OeeContext(options);
  db.Machines.Add(new Machine {Id=1,Name="Machine contoh"});db.Shifts.Add(new Shift {Id=1,Name="Pagi"});db.Products.Add(new Product {Id=1,Name="Product contoh",IdealCycleSeconds=30});
  db.Plans.Add(new Plan {Id=1,Date=new DateTime(2026,1,5),MachineId=1,ShiftId=1,ProductId=1,PlannedMinutes=100,IdealCycleSeconds=30,TotalCount=100,GoodCount=90,CreatedBy="contoh",Status="PENDING"});
  db.DowntimeTypes.Add(new DowntimeType {Id=1,Name="Machine berhenti",CountsForOee=true});
  db.Downtimes.Add(new Downtime {Id=1,PlanId=1,DowntimeTypeId=1,StartAt=new DateTime(2026,1,5,8,0,0),EndAt=new DateTime(2026,1,5,8,10,0),Reason="Perawatan",Verified=true});await db.SaveChangesAsync();
  var repo=new OeeRepository(db);var controller=new OeeController(db,repo,new OeeService(repo));
  var result=await controller.Export(kind,new DateTime(2026,1,1),new DateTime(2026,1,31),null,null,null);
  var file=Assert.IsType<FileContentResult>(result);using var stream=new MemoryStream(file.FileContents);using var book=new XLWorkbook(stream);var sheet=book.Worksheet("Report");
  var executive = book.Worksheet("Executive Summary");
  Assert.Equal(1, executive.Position); Assert.Single(executive.Pictures); Assert.Contains("PT GANDUM MAS KENCANA", executive.Cell(1,4).GetString());
  if(kind is "performance" or "calculation") Assert.Equal(.45, executive.Cell(10,1).GetDouble(), 6);
  Assert.Contains("Gandum Mas Kencana",sheet.Cell(1,1).GetString());Assert.Equal("Machine contoh",sheet.Cell(5,2).GetString()); Assert.False(sheet.ShowGridLines); Assert.Equal("FF172B46", sheet.Cell(4,1).Style.Fill.BackgroundColor.Color.ToArgb().ToString("X8"));
  if(kind is "performance" or "calculation") {Assert.Equal(100d,sheet.Cell(5,9).GetDouble()); Assert.Equal("PENDING",sheet.Cell(5,17).GetString()); Assert.Equal(0.9d,book.Worksheet("Summary").Cell(10,2).GetDouble(),5);}
 }

 [Fact]
 public async Task UserSuppliedExcelTextIsNotAFormula() {
  var options=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db=new OeeContext(options);
  db.Machines.Add(new Machine {Id=1,Name="=1+1"});db.Shifts.Add(new Shift {Id=1,Name="Pagi"});db.Products.Add(new Product {Id=1,Name="Product",IdealCycleSeconds=1});
  db.Plans.Add(new Plan {Id=1,Date=new DateTime(2026,1,5),MachineId=1,ShiftId=1,ProductId=1,PlannedMinutes=100,IdealCycleSeconds=1,TotalCount=1,GoodCount=1});await db.SaveChangesAsync();
  var repo=new OeeRepository(db);var controller=new OeeController(db,repo,new OeeService(repo));
  var result=Assert.IsType<FileContentResult>(await controller.Export("performance",null,null,null,null,null));
  using var stream=new MemoryStream(result.FileContents);using var book=new XLWorkbook(stream);var cell=book.Worksheet("Report").Cell(5,2);
  Assert.Equal("=1+1",cell.GetString());Assert.False(cell.HasFormula);
 }

 [Fact]
 public async Task LocationFilterAppliesToReportAndExport() {
  var options=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
  await using var db=new OeeContext(options);
  db.Locations.AddRange(new Location {Id=1,Name="Building A"},new Location {Id=2,Name="Building B"});
  db.Machines.AddRange(new Machine {Id=1,Name="Mixer",LocationId=1},new Machine {Id=2,Name="Mixer",LocationId=2},new Machine {Id=3,Name="Mixer"});
  db.Shifts.Add(new Shift {Id=1,Name="Morning"});db.Products.Add(new Product {Id=1,Name="Product",IdealCycleSeconds=1});
  foreach(var id in new[]{1,2,3}) db.Plans.Add(new Plan {Id=id,Date=new DateTime(2026,1,5),MachineId=id,ShiftId=1,ProductId=1,PlannedMinutes=100,IdealCycleSeconds=1,TotalCount=1,GoodCount=1});
  await db.SaveChangesAsync();
  var repo=new OeeRepository(db);var controller=new OeeController(db,repo,new OeeService(repo));
  var filtered=await repo.Report(new OeeFilter(null,null,null,null,null,LocationId:2));
  Assert.Equal("Building B - Mixer",Assert.Single(filtered).Machine);
  Assert.Equal(3,Assert.Single(await repo.Report(new OeeFilter(null,null,null,null,null,LocationId:0))).Plan.MachineId);
  var file=Assert.IsType<FileContentResult>(await controller.Export("performance",null,null,null,null,null,locationId:2));
  using var stream=new MemoryStream(file.FileContents);using var book=new XLWorkbook(stream);
  Assert.Equal("Building B - Mixer",book.Worksheet("Report").Cell(5,2).GetString());
  Assert.True(book.Worksheet("Report").Cell(6,2).IsEmpty());
 }

}
