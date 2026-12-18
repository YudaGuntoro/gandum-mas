using ClosedXML.Excel;
using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI;

[ApiController, Authorize, Route("api/oee/workflow/plans")]
public class PlanExportWorkbookController(IOeeRepository repository, OeeContext db) : ControllerBase
{
    [HttpGet("export")]
    public async Task<IActionResult> Export(DateTime? from, DateTime? to, int? machineId, int? shiftId, int? productId, string? status, int? locationId)
    {
        if (from > to || to?.Date == DateTime.MaxValue.Date || !OeeFilter.ValidStatus(status)) return BadRequest("Invalid filters.");
        var rows = await repository.Report(new(from, to, machineId, shiftId, productId, status, locationId));
        var machines = await db.Machines.AsNoTracking().ToDictionaryAsync(machine => machine.Id);
        var locations = await db.Locations.AsNoTracking().ToDictionaryAsync(location => location.Id, location => location.Name);
        using var workbook = new XLWorkbook(); var sheet = workbook.Worksheets.Add("Production Plans");
        string[] headers = ["Date", "Location", "Machine / line", "Shift", "Product", "Mode", "Reason", "Batch", "Lot Number", "POR", "Planned production time (minutes)"];
        for (var i = 0; i < headers.Length; i++) sheet.Cell(1, i + 1).Value = headers[i];
        var header = sheet.Range(1, 1, 1, headers.Length); header.Style.Font.Bold = true; header.Style.Font.FontColor = XLColor.White; header.Style.Fill.BackgroundColor = XLColor.FromHtml("#172B46"); header.Style.Alignment.WrapText = true; sheet.Row(1).Height = 32;
        var index = 2;
        foreach (var row in rows) {
            var plan = row.Plan; var machine = machines.GetValueOrDefault(plan.MachineId);
            sheet.Cell(index, 1).Value = plan.Date; sheet.Cell(index, 1).Style.DateFormat.Format = "yyyy-mm-dd";
            sheet.Cell(index, 2).Value = machine?.LocationId is int location ? locations.GetValueOrDefault(location, "") : "";
            sheet.Cell(index, 3).Value = machine?.Name ?? row.Machine;
            sheet.Cell(index, 4).Value = row.Shift; sheet.Cell(index, 5).Value = row.Product;
            sheet.Cell(index, 6).Value = plan.Schedule?.OffProduction == true ? "OFF Production" : "Production";
            sheet.Cell(index, 7).Value = plan.Schedule?.Reason ?? ""; sheet.Cell(index, 8).Value = plan.Schedule?.BatchNumber ?? "";
            sheet.Cell(index, 9).Value = plan.Schedule?.LotNumber ?? ""; sheet.Cell(index, 10).Value = plan.Schedule?.ProductionOrder ?? "";
            sheet.Cell(index, 11).Value = plan.PlannedMinutes;
            index++;
        }
        sheet.ShowGridLines = false; sheet.SheetView.FreezeRows(1); sheet.Columns(1, headers.Length).AdjustToContents(1, Math.Min(index, 500), 14, 36);
        if (index > 2) sheet.Range(1, 1, index - 1, headers.Length).SetAutoFilter();
        using var output = new MemoryStream(); workbook.SaveAs(output);
        return File(output.ToArray(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "production-plans.xlsx");
    }
}
