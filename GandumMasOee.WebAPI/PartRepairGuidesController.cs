using System.Text;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize, Route("api/oee/part-repair-guides/{machineId:int}/{partId:int}")]
public class PartRepairGuidesController(OeeContext db, IWebHostEnvironment environment, IConfiguration configuration) : ControllerBase
{
    private const long MaxBytes = 1 * 1024 * 1024;
    private string DirectoryFor(int machineId, int partId) => Path.Combine(configuration["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath, "App_Data", "repair-guides"), machineId.ToString(), "parts", partId.ToString());
    private static string EncodeName(string name) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(name));
    private static string DecodeName(string name) { try { return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(name)); } catch (FormatException) { return "Repair guide.pdf"; } }
    private string? Find(int machineId, int partId, Guid guideId) => Directory.Exists(DirectoryFor(machineId, partId)) ? Directory.EnumerateFiles(DirectoryFor(machineId, partId), $"{guideId:N}_*.pdf").SingleOrDefault() : null;
    private static object Describe(string path) { var filename = Path.GetFileNameWithoutExtension(path); return new { id = filename[..32], name = DecodeName(filename[33..]) }; }

    [HttpGet]
    public async Task<IActionResult> List(int machineId, int partId) {
        if (!await db.MachineParts.AnyAsync(x => x.Id == partId && x.MachineId == machineId)) return NotFound("Machine part not found.");
        var dir = DirectoryFor(machineId, partId);
        return Ok(Directory.Exists(dir) ? Directory.EnumerateFiles(dir, "*.pdf").Where(path => { var name = Path.GetFileNameWithoutExtension(path); return name.Length > 33 && name[32] == '_' && Guid.TryParseExact(name[..32], "N", out _); }).Select(Describe).ToArray() : Array.Empty<object>());
    }

    [HttpPost, Authorize(Roles = "ADMIN,SUPERVISOR"), RequestSizeLimit(MaxBytes + 65536)]
    public async Task<IActionResult> Upload(int machineId, int partId, IFormFile file) {
        if (!await db.MachineParts.AnyAsync(x => x.Id == partId && x.MachineId == machineId)) return NotFound("Machine part not found.");
        if (file == null || file.Length < 5 || file.Length > MaxBytes || !string.Equals(Path.GetExtension(file.FileName), ".pdf", StringComparison.OrdinalIgnoreCase)) return BadRequest("Choose a PDF file up to 1 MB.");
        var name = Path.GetFileName(file.FileName.Replace('\\', '/')).Trim();
        if (name.Length > 100 || EncodeName(name).Length > 200 || name.Any(char.IsControl)) return BadRequest("The file name must be 100 characters or less and contain no control characters.");
        await using var input = file.OpenReadStream();
        var signature = new byte[5]; if (await input.ReadAsync(signature) != 5 || !signature.SequenceEqual("%PDF-"u8.ToArray())) return BadRequest("The file is not a valid PDF.");
        var dir = DirectoryFor(machineId, partId); Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, $"{Guid.NewGuid():N}_{EncodeName(name)}.pdf");
        try { await using var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None); await output.WriteAsync(signature); await input.CopyToAsync(output); }
        catch { System.IO.File.Delete(path); throw; }
        return Ok(Describe(path));
    }

    [HttpGet("{guideId:guid}")]
    public async Task<IActionResult> View(int machineId, int partId, Guid guideId) {
        if (!await db.MachineParts.AnyAsync(x => x.Id == partId && x.MachineId == machineId)) return NotFound("Machine part not found.");
        var path = Find(machineId, partId, guideId); if (path == null) return NotFound("Repair guide not found.");
        Response.Headers.XContentTypeOptions = "nosniff"; Response.Headers.ContentSecurityPolicy = "sandbox";
        return PhysicalFile(Path.GetFullPath(path), "application/pdf", enableRangeProcessing: true);
    }

    [HttpDelete("{guideId:guid}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Delete(int machineId, int partId, Guid guideId) {
        if (!await db.MachineParts.AnyAsync(x => x.Id == partId && x.MachineId == machineId)) return NotFound("Machine part not found.");
        var path = Find(machineId, partId, guideId); if (path == null) return NotFound("Repair guide not found.");
        System.IO.File.Delete(path); return Ok(new { deleted = true });
    }
}
