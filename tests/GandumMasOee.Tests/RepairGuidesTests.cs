using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using System.Text;

namespace GandumMasOee.Tests;
public class RepairGuidesTests {
 [Fact] public async Task GuidesAreStoredPerMachineAndRejectInvalidFiles() {
  var root=Path.Combine(Path.GetTempPath(),"oee-guides-"+Guid.NewGuid().ToString("N"));
  try {
   var opts=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
   await using var db=new OeeContext(opts);db.Machines.AddRange(new Machine {Id=1,Name="Mixer"},new Machine {Id=2,Name="Mixer"});await db.SaveChangesAsync();
   var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["RepairGuides:StoragePath"]=root }).Build();
   var controller=new RepairGuidesController(db,new EnvironmentStub(),config) {ControllerContext=new ControllerContext {HttpContext=new DefaultHttpContext()}};
   using var badStream=new MemoryStream(Encoding.UTF8.GetBytes("wrong content"));
   Assert.IsType<BadRequestObjectResult>(await controller.Upload(1,new FormFile(badStream,0,badStream.Length,"file","guide.pdf")));
   using var pdfStream=new MemoryStream(Encoding.UTF8.GetBytes("%PDF-1.4\nexample"));
   Assert.IsType<OkObjectResult>(await controller.Upload(1,new FormFile(pdfStream,0,pdfStream.Length,"file","guide.pdf")));
   var saved=Assert.Single(Directory.GetFiles(Path.Combine(root,"1")));var id=Guid.ParseExact(Path.GetFileName(saved)[..32],"N");
   Assert.IsType<PhysicalFileResult>(await controller.View(1,id));
   Assert.IsType<NotFoundObjectResult>(await controller.View(2,id));
   Assert.IsType<OkObjectResult>(await controller.Delete(1,id));
   Assert.Empty(Directory.GetFiles(Path.Combine(root,"1")));
  } finally { if(Directory.Exists(root)) Directory.Delete(root,true); }
 }
 [Fact] public async Task GuidesAreScopedToTheCorrectPartAndMachine() {
  var root=Path.Combine(Path.GetTempPath(),"oee-part-guides-"+Guid.NewGuid().ToString("N"));
  try {
   var opts=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
   await using var db=new OeeContext(opts);db.Machines.AddRange(new Machine {Id=1,Name="Mixer"},new Machine {Id=2,Name="Mixer"});db.MachineParts.AddRange(new MachinePart {Id=10,MachineId=1,Name="Bearing"},new MachinePart {Id=11,MachineId=1,Name="Belt"},new MachinePart {Id=12,MachineId=2,Name="Bearing"});await db.SaveChangesAsync();
   var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["RepairGuides:StoragePath"]=root }).Build();
   var controller=new PartRepairGuidesController(db,new EnvironmentStub(),config) {ControllerContext=new ControllerContext {HttpContext=new DefaultHttpContext()}};
   using var oversized = new MemoryStream(new byte[1024 * 1024 + 1]);
   Assert.IsType<BadRequestObjectResult>(await controller.Upload(1,10,new FormFile(oversized,0,oversized.Length,"file","large.pdf")));
   var boundary = new byte[1024 * 1024]; Encoding.ASCII.GetBytes("%PDF-1.4\n").CopyTo(boundary,0);
   using var stream=new MemoryStream(boundary);
   Assert.IsType<OkObjectResult>(await controller.Upload(1,10,new FormFile(stream,0,stream.Length,"file","bearing.pdf")));
   var file=Assert.Single(Directory.GetFiles(Path.Combine(root,"1","parts","10")));var id=Guid.ParseExact(Path.GetFileName(file)[..32],"N");
   Assert.IsType<PhysicalFileResult>(await controller.View(1,10,id));Assert.IsType<NotFoundObjectResult>(await controller.View(1,11,id));Assert.IsType<NotFoundObjectResult>(await controller.View(2,10,id));
   var partsController=new MachinePartsController(db,new EnvironmentStub(),config);
   Assert.Contains("repair guides",Assert.IsType<ConflictObjectResult>(await partsController.Delete(1,10)).Value!.ToString());
   Assert.IsType<OkObjectResult>(await controller.Delete(1,10,id));Assert.IsType<OkObjectResult>(await partsController.Delete(1,10));
  } finally { if(Directory.Exists(root)) Directory.Delete(root,true); }
 }
 private sealed class EnvironmentStub : IWebHostEnvironment {
  public string ApplicationName {get;set;}="Test"; public IFileProvider WebRootFileProvider {get;set;}=new NullFileProvider(); public string WebRootPath {get;set;}="";
  public string EnvironmentName {get;set;}="Test"; public string ContentRootPath {get;set;}=""; public IFileProvider ContentRootFileProvider {get;set;}=new NullFileProvider();
 }
}
