using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using GandumMasOee.WebAPI.Oee;
namespace GandumMasOee.Tests;
public class WorkflowTests {
 static (OeeContext,OeeController) Setup() {
  var db=new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
  db.Plans.Add(new Plan {Id=1,MachineId=1,ProductId=1,ShiftId=1,Date=new DateTime(2026,1,1),PlannedMinutes=480,IdealCycleSeconds=10,CreatedBy="test"});db.SaveChanges();
  var repo=new OeeRepository(db);var c=new OeeController(db,repo,new OeeService(repo));c.ControllerContext=new ControllerContext {HttpContext=new DefaultHttpContext {User=new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name,"supervisor"),new Claim(ClaimTypes.Role,"SUPERVISOR")],"test"))}};return(db,c);
 }
 [Fact] public async Task RejectsInconsistentQualityCounts() {var (db,c)=Setup();await using(db){await c.FinishProduction(1);var result=await c.Production(1,new(10,11,null));Assert.IsType<BadRequestObjectResult>(result);}}
 [Fact] public async Task ApprovedPlanCannotBeChanged() {var (db,c)=Setup();await using(db){var p=await db.Plans.FindAsync(1);p!.Status="APPROVED";await db.SaveChangesAsync();var result=await c.Production(1,new(10,9,null));Assert.IsType<ConflictObjectResult>(result);}}
 [Fact] public async Task RejectRequiresNote() {var (db,c)=Setup();await using(db){var p=await db.Plans.FindAsync(1);p!.Status="PENDING";await db.SaveChangesAsync();var result=await c.Decide(1,new("reject",null));Assert.IsType<BadRequestObjectResult>(result);}}
 [Fact] public async Task BreakSnapshotsAreScopedToPlan() {var (db,c)=Setup();await using(db){db.PlanBreaks.Add(new PlanBreak {PlanId=1,Name="Lunch",StartAt=new DateTime(2026,1,1,12,0,0),EndAt=new DateTime(2026,1,1,12,30,0)});await db.SaveChangesAsync();var ok=Assert.IsType<OkObjectResult>(await c.PlanBreaks(1));Assert.Single((System.Collections.IEnumerable)ok.Value!);Assert.IsType<NotFoundResult>(await c.PlanBreaks(999));}}
}
