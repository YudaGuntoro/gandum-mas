using System.IO.Compression;
using System.Globalization;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize(Roles = "ADMIN,SUPERVISOR"), Route("api/oee/workflow/plans/import")]
public class PlanImportWorkbookController : ControllerBase
{
    private const int MaxFileBytes = 1024 * 1024;
    private static readonly string[] Headers = ["Date", "Location", "Machine / line", "Shift", "Product", "Mode", "Reason", "Batch", "Lot Number", "POR"];

    [HttpGet("template")]
    public IActionResult Template()
    {
        using var workbook = new XLWorkbook();
        var sheet = workbook.Worksheets.Add("Production Plans");
        for (var i = 0; i < Headers.Length; i++) sheet.Cell(1, i + 1).Value = Headers[i];
        sheet.Range(1, 1, 1, Headers.Length).Style.Font.Bold = true;
        sheet.SheetView.FreezeRows(1);
        sheet.Column(1).Style.DateFormat.Format = "yyyy-mm-dd";
        sheet.Columns(1, Headers.Length).Width = 22;
        using var output = new MemoryStream();
        workbook.SaveAs(output);
        return File(output.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "production-plan-template.xlsx");
    }

    [HttpPost("preview"), RequestSizeLimit(MaxFileBytes + 65536)]
    public IActionResult Preview(IFormFile? file)
    {
        if (file == null || file.Length == 0 || file.Length > MaxFileBytes || !string.Equals(Path.GetExtension(file.FileName), ".xlsx", StringComparison.OrdinalIgnoreCase))
            return BadRequest("Choose an XLSX file up to 1 MB.");
        try
        {
            using var stream = new MemoryStream(); file.CopyTo(stream); stream.Position = 0;
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true))
            {
                long total = 0;
                foreach (var entry in zip.Entries) { total += entry.Length; if (entry.Length > 10_000_000 || total > 20_000_000) return BadRequest("The workbook is too large to process."); }
            }
            stream.Position = 0;
            using var workbook = new XLWorkbook(stream);
            if (!workbook.Worksheets.Any()) return BadRequest("The workbook has no worksheet.");
            var sheet = workbook.Worksheets.First();
            var lastRow = sheet.LastRowUsed()?.RowNumber() ?? 0;
            var lastColumn = sheet.LastColumnUsed()?.ColumnNumber() ?? 0;
            if (lastRow < 2 || lastRow > 101 || lastColumn < 1 || lastColumn > 30) return BadRequest("The workbook must contain a header and 1 to 100 plans, with at most 30 columns.");
            var rows = new List<string[]>();
            for (var row = 1; row <= lastRow; row++)
            {
                var cells = new string[lastColumn];
                for (var col = 1; col <= lastColumn; col++)
                {
                    var cell = sheet.Cell(row, col);
                    if (cell.HasFormula) return BadRequest($"Row {row}: formulas are not supported.");
                    cells[col - 1] = cell.DataType == XLDataType.DateTime ? cell.GetDateTime().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : cell.GetString();
                    if (cells[col - 1].Length > 1000) return BadRequest($"Row {row}: a cell is too long.");
                }
                if (cells.Any(value => !string.IsNullOrWhiteSpace(value))) rows.Add(cells);
            }
            return Ok(rows);
        }
        catch (Exception ex) when (ex is InvalidDataException or ArgumentException or IOException or FormatException or NotSupportedException or System.Xml.XmlException or System.IO.FileFormatException)
        {
            return BadRequest("Unable to read the workbook. Choose a valid XLSX file.");
        }
    }
}
