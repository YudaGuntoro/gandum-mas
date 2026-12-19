using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using System.Security.Claims;

namespace GandumMasOee.Tests;
public class PartWorkTests {
 [Fact] public async Task ReplacementRecordsEvidenceAndLimitsAccessToItsPart() {
  var root=Path.Combine(Path.GetTempPath(),"oee-work-"+Guid.NewGuid().ToString("N"));
  try {
   await using var db=new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
   db.MachineParts.Add(new MachinePart {Id=7,MachineId=1,Name="Bearing",InstalledDate=new DateTime(2020,1,1),ServiceLife=1,LifeUnit="MONTHS"}); await db.SaveChangesAsync();
   var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["RepairGuides:StoragePath"]=root }).Build();
   var controller=new PartWorkController(db,new Env(),config) {ControllerContext=new ControllerContext {HttpContext=new DefaultHttpContext {User=new ClaimsPrincipal(new ClaimsIdentity(new[] {new Claim(ClaimTypes.Name,"operator")},"test"))}}};
   using var bad=new MemoryStream(new byte[] {1,2,3,4,5,6,7,8});
   Assert.IsType<BadRequestObjectResult>(await controller.Record(1,7,new DateTime(2025,1,1),"Done",null,true));
   Assert.IsType<BadRequestObjectResult>(await controller.Record(1,7,new DateTime(2025,1,1),"Done",new FormFile(bad,0,bad.Length,"photo","x.png"),true));
   Assert.Empty(db.MachinePartHistories); Assert.Null((await db.MachineParts.SingleAsync()).LastReplacedDate);
   using var png=new MemoryStream(new byte[] {137,80,78,71,13,10,26,10,1});
   Assert.IsType<BadRequestObjectResult>(await controller.Record(1,7,new DateTime(2025,2,1),"Changed bearing",new FormFile(png,0,png.Length,"photo","x.png"),false));
   Assert.Empty(db.MachinePartHistories);
   Assert.IsType<OkObjectResult>(await controller.Record(1,7,new DateTime(2025,2,1),"Changed bearing",new FormFile(png,0,png.Length,"photo","x.png"),true));
   var entry=await db.MachinePartHistories.SingleAsync(); Assert.Equal("operator",entry.RecordedBy); Assert.Equal(new DateTime(2025,2,1),(await db.MachineParts.SingleAsync()).LastReplacedDate);
   Assert.IsType<FileContentResult>(await controller.Photo(1,7,entry.Id)); Assert.IsType<NotFoundResult>(await controller.Photo(2,7,entry.Id));
   Assert.IsType<BadRequestObjectResult>(await controller.Record(1,7,new DateTime(2025,1,1),"Older",new FormFile(png,0,png.Length,"photo","x.png"),true));
   Assert.Single(db.MachinePartHistories);
   Assert.Equal(new[]{"operator"},PageAccessEnforcement.RequiredPages("POST","/api/oee/part-work/1/7"));
  } finally { if(Directory.Exists(root)) Directory.Delete(root,true); }
 }
 private class Env : IWebHostEnvironment {
  public string ApplicationName {get;set;}="test"; public IFileProvider WebRootFileProvider {get;set;}=new NullFileProvider(); public string WebRootPath {get;set;}=""; public string EnvironmentName {get;set;}="Development"; public string ContentRootPath {get;set;}=""; public IFileProvider ContentRootFileProvider {get;set;}=new NullFileProvider();
 }
}
