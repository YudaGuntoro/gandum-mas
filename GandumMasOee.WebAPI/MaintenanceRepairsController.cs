using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GandumMasOee.WebAPI.Oee;

[ApiController, Route("api/oee/maintenance-repairs"), Authorize]
public class MaintenanceRepairsController(MaintenanceService service) : ControllerBase
{
    [HttpGet("work")]
    public Task<IActionResult> Work(DateTime? from, DateTime? to, int? machineId, int? locationId = null) =>
        Execute(async () => Ok(await service.Work(from, to, machineId, locationId)));

    [HttpPost("work"), HttpPut("work/{id:int}")]
    public Task<IActionResult> SaveWork(MaintenanceWorkInput input, int? id = null) =>
        Execute(async () => Ok(await service.SaveWork(input, id, User.Identity?.Name)));

    [HttpPut("{downtimeId:int}")]
    public Task<IActionResult> Save(int downtimeId, MaintenanceRepairInput input) =>
        Execute(async () => Ok(await service.SaveRepair(downtimeId, input, User.Identity?.Name)));

    [HttpDelete("work/{id:int}")]
    public Task<IActionResult> DeleteWork(int id) => Execute(async () => {
        await service.DeleteWork(id); return NoContent();
    });

    [HttpDelete("{downtimeId:int}")]
    public Task<IActionResult> DeleteRepair(int downtimeId) => Execute(async () => {
        await service.DeleteRepair(downtimeId); return NoContent();
    });

    private async Task<IActionResult> Execute(Func<Task<IActionResult>> action)
    {
        try { return await action(); }
        catch (MaintenanceValidationException ex) { return BadRequest(ex.Message); }
        catch (KeyNotFoundException ex) { return NotFound(ex.Message); }
        catch (UnauthorizedAccessException) { return Unauthorized(); }
    }
}
