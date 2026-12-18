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
 [Fact] public async Task MachinesWithSameNameCanBelongToDifferentLocations() {var (db,c)=Setup();await using(db){db.Locations.AddRange(new Location {Id=1,Name="Building A"},new Location {Id=2,Name="Building B"});await db.SaveChangesAsync();Assert.IsType<OkObjectResult>(await c.Machine(new Machine {Name="Mixer",LocationId=1}));Assert.IsType<OkObjectResult>(await c.Machine(new Machine {Name="Mixer",LocationId=2}));Assert.Equal(2,await db.Machines.CountAsync(x=>x.Name=="Mixer"));Assert.IsType<BadRequestObjectResult>(await c.Machine(new Machine {Name="Mixer",LocationId=99}));}}
 [Fact] public async Task AssignedLocationCannotBeDeleted() {var (db,c)=Setup();await using(db){db.Locations.Add(new Location {Id=1,Name="Building A"});db.Machines.Add(new Machine {Id=1,Name="Mixer",LocationId=1});await db.SaveChangesAsync();Assert.IsType<ConflictObjectResult>(await c.DeleteLocation(1));Assert.IsType<OkObjectResult>(await c.UpdateLocation(1,new Location {Name="Building B"}));Assert.Equal("Building B",(await db.Locations.FindAsync(1))!.Name);}}
 [Fact] public async Task SupervisorCanChangeAnApprovedDecision() {var (db,c)=Setup();await using(db){var p=await db.Plans.FindAsync(1);p!.Status="APPROVED";p.ReviewedBy="previous";await db.SaveChangesAsync();Assert.IsType<OkObjectResult>(await c.Decide(1,new("reject","Correction required")));Assert.Equal("REJECTED",p.Status);Assert.Equal("supervisor",p.ReviewedBy);Assert.Equal("Correction required",p.ReviewNote);Assert.NotNull(p.ReviewedAt);}}
 [Fact] public async Task OperatorCannotChangeAnApprovedDecision() {var (db,c)=Setup();await using(db){var p=await db.Plans.FindAsync(1);p!.Status="APPROVED";await db.SaveChangesAsync();c.HttpContext.User=new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name,"operator"),new Claim(ClaimTypes.Role,"OPERATOR")],"test"));Assert.IsType<ConflictObjectResult>(await c.Decide(1,new("reject","Correction required")));Assert.Equal("APPROVED",p.Status);}}
 [Fact] public async Task DeletingFinishedPlanRemovesAssociatedRecords() {var (db,c)=Setup();await using(db){var p=await db.Plans.FindAsync(1);p!.ProductionCompletedAt=DateTime.UtcNow; db.Downtimes.Add(new Downtime {Id=5,PlanId=1,DowntimeTypeId=1});db.MaintenanceRepairs.Add(new MaintenanceRepair {Id=6,DowntimeId=5});db.MachineDowntimeEvents.Add(new MachineDowntimeEvent {Id=7,PlanId=1,DowntimeId=5,ExternalId="test"});db.QualityRejects.Add(new QualityReject {PlanId=1,Category="test",Quantity=1});await db.SaveChangesAsync();Assert.IsType<OkObjectResult>(await c.DeleteResultAndPlan(1));Assert.Empty(db.Plans);Assert.Empty(db.Downtimes);Assert.Empty(db.MaintenanceRepairs);Assert.Empty(db.MachineDowntimeEvents);Assert.Empty(db.QualityRejects);}}
 [Fact] public async Task BreakSnapshotsAreScopedToPlan() {var (db,c)=Setup();await using(db){db.PlanBreaks.Add(new PlanBreak {PlanId=1,Name="Lunch",StartAt=new DateTime(2026,1,1,12,0,0),EndAt=new DateTime(2026,1,1,12,30,0)});await db.SaveChangesAsync();var ok=Assert.IsType<OkObjectResult>(await c.PlanBreaks(1));Assert.Single((System.Collections.IEnumerable)ok.Value!);Assert.IsType<NotFoundResult>(await c.PlanBreaks(999));}}
 [Fact] public async Task MachineEntityIdCanBeAddedChangedAndCleared() {var (db,c)=Setup();await using(db){Assert.IsType<OkObjectResult>(await c.Machine(new Machine {Name="Mixer",EntityId=" sensor.mixer "}));var machine=await db.Machines.SingleAsync();Assert.Equal("sensor.mixer",machine.EntityId);Assert.IsType<OkObjectResult>(await c.UpdateMachineDetails(machine.Id,new("sensor.updated",10,2,20)));Assert.Equal("sensor.updated",machine.EntityId);Assert.Equal(10,machine.StandardSpeedPpm);Assert.IsType<BadRequestObjectResult>(await c.UpdateMachineDetails(machine.Id,new(new string('x',151),10,2,20)));Assert.Equal("sensor.updated",machine.EntityId);Assert.IsType<OkObjectResult>(await c.UpdateMachineDetails(machine.Id,new(" ",null,null,null)));Assert.Null(machine.EntityId);}}

 [Fact] public async Task SubmissionRequiresFinishedProductionAndConfirmedMachineEvents() {
  var (db,c)=Setup(); await using(db) {
   Assert.IsType<ConflictObjectResult>(await c.Decide(1,new("submit",null)));
   var plan=(await db.Plans.FindAsync(1))!; Assert.Equal("DRAFT",plan.Status);
   plan.ProductionCompletedAt=DateTime.UtcNow;
   db.MachineDowntimeEvents.Add(new MachineDowntimeEvent {PlanId=1,ExternalId="pending",StartAt=plan.Date.AddHours(8),EndAt=plan.Date.AddHours(9)});
   await db.SaveChangesAsync();
   Assert.IsType<ConflictObjectResult>(await c.Decide(1,new("submit",null))); Assert.Equal("DRAFT",plan.Status);
  }
 }

}
