using System.Data;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize, Route("api/oee/part-work/{machineId:int}/{partId:int}")]
public class PartWorkController(OeeContext db, IWebHostEnvironment environment, IConfiguration configuration) : ControllerBase
{
    private const long MaxPhotoBytes = 5 * 1024 * 1024;
    private string Folder(int machineId, int partId) => Path.Combine(configuration["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath, "App_Data", "repair-guides"), machineId.ToString(), "parts", partId.ToString(), "work-photos");
    private string PhotoPath(int machineId, int partId, int historyId) => Path.Combine(Folder(machineId, partId), $"{historyId}.photo");

    [HttpPost, Authorize(Roles = "ADMIN,SUPERVISOR,OPERATOR"), RequestSizeLimit(MaxPhotoBytes + 65536)]
    public async Task<IActionResult> Record([FromRoute] int machineId, [FromRoute] int partId, [FromForm] DateTime workDate, [FromForm] string? notes, [FromForm] IFormFile? photo, [FromForm] bool completed)
    {
        notes = notes?.Trim();
        if (!completed) return BadRequest("Confirm that the replacement is complete.");
        if (workDate.Year < 1900 || workDate.Date > DateTime.UtcNow.AddHours(7).Date || string.IsNullOrWhiteSpace(notes) || notes.Length > 1000) return BadRequest("Enter a valid work date and notes (up to 1000 characters). Work date cannot be in the future.");
        if (photo == null || photo.Length < 8 || photo.Length > MaxPhotoBytes) return BadRequest("A JPEG or PNG photo is required, up to 5 MB.");
        await using var memory = new MemoryStream(); await photo.CopyToAsync(memory); var bytes = memory.ToArray();
        if (!IsJpeg(bytes) && !IsPng(bytes)) return BadRequest("Choose a JPEG or PNG photo up to 5 MB.");
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var part = await db.MachineParts.SingleOrDefaultAsync(x => x.MachineId == machineId && x.Id == partId);
        if (part == null) return NotFound("Part not found.");
        if (workDate.Date < part.InstalledDate.Date) return BadRequest("Work date cannot be before installation.");
        if (part.LastReplacedDate.HasValue && workDate.Date < part.LastReplacedDate.Value.Date) return BadRequest("Work date cannot be before the latest recorded replacement.");
        try { _ = MachinePartsController.ReplacementDate(workDate, part.ServiceLife, part.LifeUnit); } catch (ArgumentOutOfRangeException) { return BadRequest("Invalid next replacement date."); }
        var actor = User.Identity?.Name ?? "Unknown"; if (actor.Length > 80) actor = actor[..80];
        var entry = new MachinePartHistory { PartId = partId, WorkDate = workDate.Date, WorkType = "REPLACEMENT", Details = notes, RecordedBy = actor };
        db.MachinePartHistories.Add(entry);
        if (!part.LastReplacedDate.HasValue || workDate.Date > part.LastReplacedDate.Value.Date) part.LastReplacedDate = workDate.Date;
        string? path = null;
        try {
            await db.SaveChangesAsync();
            Directory.CreateDirectory(Folder(machineId, partId)); path = PhotoPath(machineId, partId, entry.Id); await System.IO.File.WriteAllBytesAsync(path, bytes);
            if (tx != null) await tx.CommitAsync();
        } catch { if (path != null && System.IO.File.Exists(path)) System.IO.File.Delete(path); throw; }
        return Ok(new { entry.Id, workDate = entry.WorkDate.ToString("yyyy-MM-dd"), entry.WorkType, entry.Details, entry.RecordedBy, hasPhoto = true });
    }
    [HttpGet("{historyId:int}/photo")]
    public async Task<IActionResult> Photo(int machineId, int partId, int historyId) {
        if (!await db.MachinePartHistories.AnyAsync(x => x.Id == historyId && x.PartId == partId) || !await db.MachineParts.AnyAsync(x => x.Id == partId && x.MachineId == machineId)) return NotFound();
        var path = PhotoPath(machineId, partId, historyId); if (!System.IO.File.Exists(path)) return NotFound();
        var bytes = await System.IO.File.ReadAllBytesAsync(path); Response.Headers.XContentTypeOptions = "nosniff"; Response.Headers.ContentSecurityPolicy = "sandbox";
        return File(bytes, IsPng(bytes) ? "image/png" : "image/jpeg");
    }
    private static bool IsJpeg(byte[] bytes) => bytes.Length >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff;
    private static bool IsPng(byte[] bytes) => bytes.Length >= 8 && bytes.Take(8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
}
