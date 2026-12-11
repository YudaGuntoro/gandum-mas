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
  db.Plans.Add(new Plan {Id=1,Date=new DateTime(2026,1,5),MachineId=1,ShiftId=1,ProductId=1,PlannedMinutes=100,IdealCycleSeconds=30,TotalCount=100,GoodCount=90,CreatedBy="contoh"});
  db.DowntimeTypes.Add(new DowntimeType {Id=1,Name="Machine berhenti",CountsForOee=true});
  db.Downtimes.Add(new Downtime {Id=1,PlanId=1,DowntimeTypeId=1,StartAt=new DateTime(2026,1,5,8,0,0),EndAt=new DateTime(2026,1,5,8,10,0),Reason="Perawatan",Verified=true});await db.SaveChangesAsync();
  var repo=new OeeRepository(db);var controller=new OeeController(db,repo,new OeeService(repo));
  var result=await controller.Export(kind,new DateTime(2026,1,1),new DateTime(2026,1,31),null,null,null);
  var file=Assert.IsType<FileContentResult>(result);using var stream=new MemoryStream(file.FileContents);using var book=new XLWorkbook(stream);var sheet=book.Worksheet("Report");
  Assert.Contains("Gandum Mas Kencana",sheet.Cell(1,1).GetString());Assert.Equal("Machine contoh",sheet.Cell(5,2).GetString());
  if(kind is "performance" or "calculation") {Assert.Equal(100d,sheet.Cell(5,9).GetDouble()); Assert.Equal(0.9d,book.Worksheet("Summary").Cell(10,2).GetDouble(),5);}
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
}
