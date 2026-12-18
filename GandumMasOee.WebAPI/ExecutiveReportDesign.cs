using ClosedXML.Excel;
using System.Globalization;

namespace GandumMasOee.WebAPI.Oee;

internal static class ExecutiveReportDesign
{
    private static readonly XLColor Navy = XLColor.FromHtml("#172B46");
    private static readonly XLColor Orange = XLColor.FromHtml("#E77719");
    private static readonly XLColor Teal = XLColor.FromHtml("#187F82");
    private static readonly XLColor Pale = XLColor.FromHtml("#F3F6FA");
    private static string Number(decimal? value, string format = "#,##0.0") => value?.ToString(format, CultureInfo.InvariantCulture) ?? "N/A";

    private static decimal? Weighted(List<OeeRow> rows)
    {
        var eligible = rows.Where(x => x.Plan.PlannedMinutes > 0 && x.Plan.Schedule?.OffProduction != true).ToList();
        if (eligible.Count == 0 || eligible.Any(x => !x.Oee.HasValue) || eligible.Select(x => x.Plan.Unit).Distinct(StringComparer.OrdinalIgnoreCase).Count() > 1) return null;
        return eligible.Sum(x => x.Oee!.Value * x.Plan.PlannedMinutes) / eligible.Sum(x => x.Plan.PlannedMinutes);
    }

    public static void Add(XLWorkbook book, string kind, List<OeeRow> source, List<Downtime> downs, Dictionary<int, string> types)
    {
        var report = book.Worksheet("Report");
        var rows = source.Where(x => x.Plan.Schedule?.OffProduction != true).ToList();
        var summary = OeeSummary.FromRows(rows);
        var page = book.Worksheets.Add("Executive Summary"); page.Position = 1;
        foreach (var sheet in book.Worksheets) sheet.SetTabActive(false);
        page.SetTabActive(); page.TabColor = Orange;
        page.ShowGridLines = false; page.Style.Font.FontName = "Calibri"; page.Style.Font.FontSize = 11;
        page.Style.Font.FontColor = Navy; page.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        page.Columns(1, 12).Width = 11; page.Rows(1, 42).Height = 22;
        void Text(int row, int start, int end, string text, XLColor? fill = null)
        {
            var range = page.Range(row, start, row, end).Merge(); range.FirstCell().Value = text;
            range.Style.Alignment.WrapText = true;
            if (fill != null) range.Style.Fill.BackgroundColor = fill;
        }
        using (var logo = typeof(ExecutiveReportDesign).Assembly.GetManifestResourceStream("ReportLogo.png"))
            if (logo != null) page.AddPicture(logo).MoveTo(page.Cell(1, 1), 8, 6).WithSize(154, 75);
        Text(1, 4, 12, "PT GANDUM MAS KENCANA"); page.Row(1).Height = 28; page.Cell(1, 4).Style.Font.Bold = true; page.Cell(1, 4).Style.Font.FontSize = 18;
        Text(2, 4, 12, report.Cell(1, 1).GetString().Split('|').Last().Trim()); page.Cell(2, 4).Style.Font.FontSize = 15;
        Text(3, 4, 12, "MANAGEMENT REPORT  |  " + DateTimeOffset.Now.ToString("dd MMM yyyy HH:mm zzz", CultureInfo.InvariantCulture)); page.Cell(3, 4).Style.Font.FontSize = 10;
        Text(5, 1, 12, report.Cell(2, 1).GetString(), Pale); page.Row(5).Height = 46;
        void Section(int row, string title) { Text(row, 1, 12, title, Navy); page.Cell(row, 1).Style.Font.FontColor = XLColor.White; page.Cell(row, 1).Style.Font.Bold = true; page.Row(row).Height = 27; }
        Section(7, "01  /  EXECUTIVE SNAPSHOT");
        var cards = new List<(string Label, decimal? Value, string Format, string Note)>();
        var totalDown = downs.Sum(x => (decimal)(x.EndAt - x.StartAt).TotalHours);
        if (kind == "downtime") {
            cards.Add(("Recorded downtime", totalDown, "#,##0.0", "hours; includes pending events"));
            cards.Add(("Events", downs.Count, "#,##0", "all events within selected plans"));
            cards.Add(("Verified events", downs.Count(x => x.Verified), "#,##0", "reviewed downtime records"));
            cards.Add(("Pending verification", downs.Count(x => !x.Verified), "#,##0", "records requiring review"));
        } else if (kind == "reliability") {
            var details = report.RowsUsed().Where(x => x.RowNumber() >= 5 && x.Cell(5).DataType == XLDataType.Number).ToList();
            decimal Sum(int col) => details.Sum(x => x.Cell(col).GetValue<decimal>());
            var failures = Sum(5); var repairs = Sum(8);
            cards.Add(("MTBF", failures > 0 ? Sum(4) / failures : null, "#,##0.00", "hours / confirmed failure"));
            cards.Add(("MTTR", repairs > 0 ? details.Where(x => x.Cell(9).DataType == XLDataType.Number).Sum(x => x.Cell(9).GetValue<decimal>() * x.Cell(8).GetValue<decimal>()) / repairs : null, "#,##0.00", "hours / recorded repair"));
            cards.Add(("Confirmed failures", failures, "#,##0", "machine-detected events"));
            cards.Add(("Repairs recorded", repairs, "#,##0", "available repair records"));
        } else if (kind == "quality") {
            cards.Add(("Quality yield", summary.Quality, "0.0%", "good / total quantity"));
            cards.Add(("Good quantity", summary.GoodCount, "#,##0.##", summary.Unit));
            cards.Add(("Reject quantity", summary.TotalCount - summary.GoodCount, "#,##0.##", summary.Unit));
            cards.Add(("Reject rate", summary.Quality.HasValue ? 1 - summary.Quality : null, "0.0%", "reject / total quantity"));
        } else if (kind == "approval") {
            cards.Add(("Reports", source.Count, "#,##0", "selected reports"));
            cards.Add(("Approved", source.Count(x => x.Plan.Status == "APPROVED"), "#,##0", "review completed"));
            cards.Add(("Awaiting approval", source.Count(x => x.Plan.Status == "PENDING"), "#,##0", "review queue"));
            cards.Add(("Needs correction", source.Count(x => x.Plan.Status == "REJECTED"), "#,##0", "follow-up required"));
        } else {
            cards.Add(("Weighted OEE", Weighted(rows), "0.0%", "weighted by planned time"));
            cards.Add(("Availability", summary.Availability, "0.0%", "run / planned time"));
            cards.Add(("Performance", summary.Performance, "0.0%", "ideal / actual run time"));
            cards.Add(("Quality yield", summary.Quality, "0.0%", "good / total quantity"));
        }
        for (int i = 0; i < cards.Count; i++) {
            var col = i * 3 + 1; var card = cards[i];
            Text(9, col, col + 2, card.Label, Pale); page.Cell(9, col).Style.Font.Bold = true;
            Text(10, col, col + 2, "", Pale); var value = page.Cell(10, col);
            if (card.Value.HasValue) { value.Value = card.Value.Value; value.Style.NumberFormat.Format = card.Format; } else value.Value = "N/A";
            value.Style.Font.FontSize = 26; value.Style.Font.Bold = true; value.Style.Font.FontColor = i == 0 ? Orange : Teal; page.Row(10).Height = 42;
            Text(11, col, col + 2, card.Note, Pale); page.Row(11).Height = 30; page.Cell(11, col).Style.Font.FontSize = 10;
        }
        Section(13, "02  /  MANAGEMENT ATTENTION");
        var pending = source.Count(x => x.Plan.Status != "APPROVED");
        var insights = new List<string> { source.Count == 0 ? "No data for the selected filters. Adjust the period or selection." : $"Coverage: {source.Count:N0} plans, {source.Select(x => x.Plan.MachineId).Distinct().Count():N0} machines. {pending:N0} reports are not approved; results may change after review." };
        var topDown = downs.GroupBy(x => x.DowntimeTypeId).Select(g => new { Name = types.GetValueOrDefault(g.Key, "Unknown"), Hours = g.Sum(x => (decimal)(x.EndAt - x.StartAt).TotalHours) }).OrderByDescending(x => x.Hours).FirstOrDefault();
        if (kind == "reliability") insights.Add("Prioritize assets with the most confirmed failures below. MTTR covers recorded repairs only; missing repairs are not zero-duration repairs.");
        else if (kind == "quality") insights.Add(summary.Quality.HasValue ? $"Reject rate is {Number(1-summary.Quality, "0.0%")}. Review process and defect records for the lowest-yield assets below." : "Quality totals are unavailable when quantities are missing or production units differ. Filter by product to compare like-for-like.");
        else insights.Add(topDown != null ? $"Largest recorded downtime cause: {topDown.Name} ({Number(topDown.Hours)} hours). Review its event details before assigning corrective action." : "No downtime events recorded for these filters. This alone does not confirm that no production losses occurred.");
        insights.Add("Reading guide: N/A means unavailable, not zero. Colors show hierarchy and relative magnitude; no management target has been assumed.");
        for (int i = 0; i < insights.Count; i++) { Text(14 + i, 1, 12, insights[i], i % 2 == 0 ? Pale : XLColor.White); page.Row(14 + i).Height = 36; }
        Section(18, "03  /  PRIORITY VIEW  -  TOP 5");
        Text(19, 1, 7, kind == "downtime" ? "Downtime cause" : "Machine / line", Pale);
        var metric = kind == "downtime" ? "Recorded hours" : kind == "quality" ? "Quality yield" : kind == "reliability" ? "Confirmed failures" : "Weighted OEE";
        Text(19, 8, 10, metric, Pale); Text(19, 11, 12, "Relative size", Pale);
        IEnumerable<(string Name, decimal? Value)> ranking;
        if (kind == "downtime") ranking = downs.GroupBy(x => x.DowntimeTypeId).Select(g => (types.GetValueOrDefault(g.Key, "Unknown"), (decimal?)g.Sum(x => (decimal)(x.EndAt - x.StartAt).TotalHours))).OrderByDescending(x => x.Item2);
        else if (kind == "reliability") ranking = report.RowsUsed().Where(x => x.RowNumber() >= 5 && x.Cell(5).DataType == XLDataType.Number).Select(x => (x.Cell(1).GetString(), (decimal?)x.Cell(5).GetValue<decimal>())).OrderByDescending(x => x.Item2);
        else ranking = rows.GroupBy(x => x.Plan.MachineId).Select(g => (g.First().Machine, kind == "quality" ? OeeSummary.FromRows(g.ToList()).Quality : Weighted(g.ToList()))).OrderBy(x => x.Item2.HasValue ? 0 : 1).ThenBy(x => x.Item2);
        var top = ranking.Take(5).ToList(); var max = top.Where(x => x.Value.HasValue).Select(x => x.Value!.Value).DefaultIfEmpty(0).Max();
        for (int i = 0; i < 5; i++) {
            int r = 20 + i; Text(r, 1, 7, i < top.Count ? top[i].Name : i == 0 ? "No data available" : "", i % 2 == 0 ? Pale : XLColor.White); page.Row(r).Height = 32;
            Text(r, 8, 10, ""); Text(r, 11, 12, "");
            if (i >= top.Count) continue;
            if (top[i].Value.HasValue) { page.Cell(r, 8).Value = top[i].Value!.Value; page.Cell(r, 8).Style.NumberFormat.Format = kind is "downtime" or "reliability" ? "#,##0.0" : "0.0%"; }
            else page.Cell(r, 8).Value = "N/A";
            page.Cell(r, 11).Value = new string('\u2588', max > 0 && top[i].Value.HasValue ? (int)Math.Clamp(top[i].Value!.Value / max * 10, 0, 10) : 0); page.Cell(r, 11).Style.Font.FontColor = Teal;
        }
        Text(26, 1, 12, kind is "downtime" or "reliability" ? "Sorted from largest to smallest. Bars compare only the displayed values." : "Sorted from lowest to highest available score. Bars compare only the displayed values."); page.Row(26).Height = 28;
        Section(28, "04  /  BASIS & DETAIL SHEETS");
        Text(29, 1, 12, "Weighted OEE = sum(plan OEE x planned production minutes) / sum(planned production minutes). Off-production and zero-time plans are excluded; missing OEE or mixed units produce N/A."); page.Row(29).Height = 38;
        Text(30, 1, 12, "Availability, performance and quality use aggregate inputs. Weighted OEE can differ from their product. Downtime report includes all recorded events; OEE uses verified eligible downtime."); page.Row(30).Height = 38;
        Text(31, 1, 12, "Scope: selected filters and returned records (up to 5,000 plans / 20,000 downtime events). A full-limit result should be exported in smaller periods."); page.Row(31).Height = 30;
        int linkRow = 33;
        foreach (var sheet in book.Worksheets.Where(x => x != page)) {
            Text(linkRow, 1, 12, "Open detail: " + sheet.Name); page.Cell(linkRow, 1).SetHyperlink(new XLHyperlink("'" + sheet.Name + "'!A1")); page.Cell(linkRow, 1).Style.Font.FontColor = Teal; linkRow++;
            sheet.TabColor = Navy; sheet.PageSetup.PageOrientation = XLPageOrientation.Landscape; sheet.PageSetup.FitToPages(1, 0);
            sheet.PageSetup.Footer.Left.AddText("PT Gandum Mas Kencana | Internal management report"); sheet.PageSetup.Footer.Right.AddText(XLHFPredefinedText.PageNumber);
        }
        page.SheetView.FreezeRows(7); page.PageSetup.PageOrientation = XLPageOrientation.Landscape; page.PageSetup.PaperSize = XLPaperSize.A4Paper;
        page.PageSetup.FitToPages(1, 1); page.PageSetup.PrintAreas.Add(1, 1, linkRow, 12);
        page.PageSetup.Footer.Left.AddText("PT Gandum Mas Kencana | Internal management report"); page.PageSetup.Footer.Right.AddText(XLHFPredefinedText.PageNumber);
        book.Properties.Title = "PT Gandum Mas Kencana - Management Report"; book.Properties.Author = "PT Gandum Mas Kencana";
    }
}
