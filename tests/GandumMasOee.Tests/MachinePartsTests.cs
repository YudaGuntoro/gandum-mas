using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;
public class MachinePartsTests {
 [Fact] public async Task PartsAreScopedToMachinesAndValidateLife() {
  await using var db=new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
  db.Machines.AddRange(new Machine {Id=1,Name="Mixer"},new Machine {Id=2,Name="Mixer"});await db.SaveChangesAsync();
  var c=new MachinePartsController(db);var installed=new DateTime(2026,1,31);
  Assert.IsType<BadRequestObjectResult>(await c.Add(1,new("Bearing",installed,0,"MONTHS")));
  Assert.IsType<OkObjectResult>(await c.Add(1,new(" Bearing ",installed,1,"MONTHS")));
  var part=await db.MachineParts.SingleAsync();Assert.Equal("Bearing",part.Name);
  Assert.Equal(new DateTime(2026,2,28),MachinePartsController.ReplacementDate(installed,1,"MONTHS"));
  Assert.Equal(new DateTime(2027,1,31),MachinePartsController.ReplacementDate(installed,1,"YEARS"));
  Assert.IsType<NotFoundObjectResult>(await c.Update(2,part.Id,new("Changed",installed,1,"DAYS")));
  Assert.IsType<NotFoundObjectResult>(await c.Delete(2,part.Id));
  Assert.IsType<OkObjectResult>(await c.Update(1,part.Id,new("Bearing",new DateTime(2026,2,1),7,"DAYS")));
  Assert.Equal(new DateTime(2026,2,8),MachinePartsController.ReplacementDate(part.InstalledDate,part.ServiceLife,part.LifeUnit));
  Assert.IsType<BadRequestObjectResult>(await c.Update(1,part.Id,new("Bearing",installed,1,"MONTHS",installed.AddDays(-1))));
  var lastReplaced=new DateTime(2026,3,31);
  var updated=Assert.IsType<OkObjectResult>(await c.Update(1,part.Id,new("Bearing",installed,1,"MONTHS",lastReplaced)));
  var json=System.Text.Json.JsonSerializer.Serialize(updated.Value);
  Assert.Contains("2026-04-30",json);Assert.Equal(installed,part.InstalledDate);Assert.Equal(lastReplaced,part.LastReplacedDate);
  var cleared=Assert.IsType<OkObjectResult>(await c.Update(1,part.Id,new("Bearing",installed,1,"MONTHS")));
  Assert.Contains("2026-02-28",System.Text.Json.JsonSerializer.Serialize(cleared.Value));Assert.Null(part.LastReplacedDate);
  Assert.IsType<OkObjectResult>(await c.Delete(1,part.Id));
 }
 [Fact] public async Task HistoryTracksRepairsAndLatestReplacementPerMachine() {
  await using var db=new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
  db.Machines.AddRange(new Machine {Id=1,Name="Mixer"},new Machine {Id=2,Name="Mixer"});db.MachineParts.Add(new MachinePart {Id=9,MachineId=1,Name="Bearing",InstalledDate=new DateTime(2020,1,1),ServiceLife=1,LifeUnit="MONTHS"});await db.SaveChangesAsync();
  var c=new MachinePartsController(db) {ControllerContext=new ControllerContext {HttpContext=new Microsoft.AspNetCore.Http.DefaultHttpContext {User=new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity(new[] {new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.Name,"supervisor")},"test"))}}};
  Assert.IsType<NotFoundObjectResult>(await c.AddHistory(2,9,new(new DateTime(2025,1,1),"REPAIR","Check")));
  Assert.IsType<BadRequestObjectResult>(await c.AddHistory(1,9,new(new DateTime(2019,1,1),"REPAIR","Check")));
  Assert.IsType<OkObjectResult>(await c.AddHistory(1,9,new(new DateTime(2025,1,10),"REPAIR","Cleaned bearing")));
  Assert.IsType<OkObjectResult>(await c.AddHistory(1,9,new(new DateTime(2025,2,28),"REPLACEMENT","Changed bearing")));
  Assert.IsType<OkObjectResult>(await c.AddHistory(1,9,new(new DateTime(2025,1,20),"REPLACEMENT","Earlier replacement")));
  var part=await db.MachineParts.SingleAsync();Assert.Equal(new DateTime(2025,2,28),part.LastReplacedDate);Assert.Equal("supervisor",(await db.MachinePartHistories.FirstAsync()).RecordedBy);
  Assert.Equal(new DateTime(2025,3,28),MachinePartsController.ReplacementDate(part.LastReplacedDate.Value,part.ServiceLife,part.LifeUnit));
  Assert.Equal(3,await db.MachinePartHistories.CountAsync());
  Assert.IsType<BadRequestObjectResult>(await c.Update(1,9,new("Bearing",part.InstalledDate,1,"MONTHS",new DateTime(2025,1,1))));
 }

}
