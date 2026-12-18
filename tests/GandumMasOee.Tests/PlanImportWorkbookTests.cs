using ClosedXML.Excel;
using GandumMasOee.WebAPI;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace GandumMasOee.Tests;
public class PlanImportWorkbookTests
{
    [Fact]
    public void TemplateAndPreviewHandleExcelDatesAndText()
    {
        var controller = new PlanImportWorkbookController();
        var template = Assert.IsType<FileContentResult>(controller.Template());
        using var templateStream = new MemoryStream(template.FileContents);
        using var workbook = new XLWorkbook(templateStream);
        var sheet = workbook.Worksheet(1);
        Assert.Equal("Machine / line", sheet.Cell(1, 3).GetString());
        sheet.Cell(2, 1).Value = new DateTime(2026, 12, 17);
        sheet.Cell(2, 3).Value = "Line A"; sheet.Cell(2, 4).Value = "Day"; sheet.Cell(2, 5).Value = "Product";
        using var data = new MemoryStream(); workbook.SaveAs(data); data.Position = 0;
        var file = new FormFile(data, 0, data.Length, "file", "plans.xlsx");
        var result = Assert.IsType<OkObjectResult>(controller.Preview(file));
        var rows = Assert.IsType<List<string[]>>(result.Value);
        Assert.Equal("2026-12-17", rows[1][0]); Assert.Equal("Line A", rows[1][2]);
    }

    [Fact]
    public void PreviewRejectsFormulas()
    {
        using var workbook = new XLWorkbook(); var sheet = workbook.Worksheets.Add("Plans");
        sheet.Cell(1, 1).Value = "Date"; sheet.Cell(2, 1).FormulaA1 = "TODAY()";
        using var data = new MemoryStream(); workbook.SaveAs(data); data.Position = 0;
        var file = new FormFile(data, 0, data.Length, "file", "plans.xlsx");
        Assert.IsType<BadRequestObjectResult>(new PlanImportWorkbookController().Preview(file));
    }
}
