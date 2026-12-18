using System.Text;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize, Route("api/oee/repair-guides")]
public class RepairGuidesController(OeeContext db, IWebHostEnvironment environment, IConfiguration configuration) : ControllerBase
{
    private const long MaxBytes = 10 * 1024 * 1024;
    private string DirectoryFor(int machineId) => Path.Combine(configuration["RepairGuides:StoragePath"] ?? Path.Combine(environment.ContentRootPath, "App_Data", "repair-guides"), machineId.ToString());
    private static string EncodeName(string name) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(name));
    private static string DecodeName(string name) { try { return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(name)); } catch (FormatException) { return "Repair guide.pdf"; } }
    private string? Find(int machineId, Guid guideId) => Directory.Exists(DirectoryFor(machineId)) ? Directory.EnumerateFiles(DirectoryFor(machineId), $"{guideId:N}_*.pdf").SingleOrDefault() : null;
    private static object Describe(string path) { var filename = Path.GetFileNameWithoutExtension(path); return new { id = filename[..32], name = DecodeName(filename[33..]) }; }

    [HttpGet("{machineId:int}")]
    public async Task<IActionResult> List(int machineId) {
        if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found.");
        var dir = DirectoryFor(machineId);
        return Ok(Directory.Exists(dir) ? Directory.EnumerateFiles(dir, "*.pdf").Where(path => { var name = Path.GetFileNameWithoutExtension(path); return name.Length > 33 && name[32] == '_' && Guid.TryParseExact(name[..32], "N", out _); }).Select(Describe).ToArray() : Array.Empty<object>());
    }

    [HttpPost("{machineId:int}"), Authorize(Roles = "ADMIN,SUPERVISOR"), RequestSizeLimit(MaxBytes + 65536)]
    public async Task<IActionResult> Upload(int machineId, IFormFile file) {
        if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found.");
        if (file == null || file.Length < 5 || file.Length > MaxBytes || !string.Equals(Path.GetExtension(file.FileName), ".pdf", StringComparison.OrdinalIgnoreCase)) return BadRequest("Choose a PDF file up to 10 MB.");
        var name = Path.GetFileName(file.FileName.Replace('\\', '/')).Trim();
        if (name.Length > 100 || EncodeName(name).Length > 200 || name.Any(char.IsControl)) return BadRequest("The file name must be 100 characters or less and contain no control characters.");
        await using var input = file.OpenReadStream();
        var signature = new byte[5]; if (await input.ReadAsync(signature) != 5 || !signature.SequenceEqual("%PDF-"u8.ToArray())) return BadRequest("The file is not a valid PDF.");
        var dir = DirectoryFor(machineId); Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, $"{Guid.NewGuid():N}_{EncodeName(name)}.pdf");
        try { await using var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None); await output.WriteAsync(signature); await input.CopyToAsync(output); }
        catch { System.IO.File.Delete(path); throw; }
        return Ok(Describe(path));
    }

    [HttpGet("{machineId:int}/{guideId:guid}")]
    public async Task<IActionResult> View(int machineId, Guid guideId) {
        if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found.");
        var path = Find(machineId, guideId); if (path == null) return NotFound("Repair guide not found.");
        Response.Headers.XContentTypeOptions = "nosniff"; Response.Headers.ContentSecurityPolicy = "sandbox";
        return PhysicalFile(Path.GetFullPath(path), "application/pdf", enableRangeProcessing: true);
    }

    [HttpDelete("{machineId:int}/{guideId:guid}"), Authorize(Roles = "ADMIN,SUPERVISOR")]
    public async Task<IActionResult> Delete(int machineId, Guid guideId) {
        if (!await db.Machines.AnyAsync(x => x.Id == machineId)) return NotFound("Machine not found.");
        var path = Find(machineId, guideId); if (path == null) return NotFound("Repair guide not found.");
        System.IO.File.Delete(path); return Ok(new { deleted = true });
    }
}
