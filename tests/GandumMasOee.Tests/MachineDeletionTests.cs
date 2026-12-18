using GandumMasOee.WebAPI;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
namespace GandumMasOee.Tests;
public class MachineDeletionTests {
 [Fact] public async Task DeletesUnusedMachineAndExplainsDependencies() {
  var root=Path.Combine(Path.GetTempPath(),"oee-machine-delete-"+Guid.NewGuid().ToString("N"));
  try {
   var opts=new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
   await using var db=new OeeContext(opts); db.Machines.AddRange(new Machine {Id=1,Name="Free"},new Machine {Id=2,Name="Used"},new Machine {Id=3,Name="PDF"});
   db.Plans.Add(new Plan {Id=1,MachineId=2});db.MachineParts.Add(new MachinePart {Id=1,MachineId=2,Name="Bearing"});await db.SaveChangesAsync();
   var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> { ["RepairGuides:StoragePath"]=root }).Build();
   var c=new MachineDeletionController(db,new EnvironmentStub(),config);
   var blocked=Assert.IsType<ConflictObjectResult>(await c.Delete(2));Assert.Contains("production plan",blocked.Value!.ToString());Assert.Contains("asset/part",blocked.Value!.ToString());Assert.NotNull(await db.Machines.FindAsync(2));
   Directory.CreateDirectory(Path.Combine(root,"3"));await File.WriteAllTextAsync(Path.Combine(root,"3","guide.pdf"),"%PDF-");
   Assert.Contains("repair guide",Assert.IsType<ConflictObjectResult>(await c.Delete(3)).Value!.ToString());
   Assert.IsType<OkObjectResult>(await c.Delete(1));Assert.Null(await db.Machines.FindAsync(1));Assert.IsType<NotFoundObjectResult>(await c.Delete(999));
  } finally { if(Directory.Exists(root)) Directory.Delete(root,true); }
 }
 private sealed class EnvironmentStub : IWebHostEnvironment {
  public string ApplicationName {get;set;}="Test"; public IFileProvider WebRootFileProvider {get;set;}=new NullFileProvider(); public string WebRootPath {get;set;}="";
  public string EnvironmentName {get;set;}="Test"; public string ContentRootPath {get;set;}=""; public IFileProvider ContentRootFileProvider {get;set;}=new NullFileProvider();
 }
}
