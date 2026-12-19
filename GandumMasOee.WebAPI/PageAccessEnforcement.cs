using System.Text.Json;
using GandumMasOee.Persistence.Context;
using GandumMasOee.WebAPI.Controllers;
using Microsoft.AspNetCore.Http;

namespace GandumMasOee.WebAPI;

public static class PageAccessEnforcement
{
    public static async Task Invoke(HttpContext context, RequestDelegate next)
    {
        var path = context.Request.Path.Value?.TrimEnd('/').ToLowerInvariant() ?? "";
        if (!path.StartsWith("/api/oee/") || path.StartsWith("/api/oee/access/") || context.User.Identity?.IsAuthenticated != true || context.User.IsInRole("ADMIN") || HttpMethods.IsOptions(context.Request.Method)) { await next(context); return; }
        var grants = await PageAccessCatalog.GrantsForUser(context.RequestServices.GetRequiredService<GandumMasOeeDbContext>(), context.User);
        var allowed = RequiredPages(context.Request.Method, path);
        if (path.EndsWith("/decision") && HttpMethods.IsPost(context.Request.Method)) {
            context.Request.EnableBuffering();
            try {
                using var doc = await JsonDocument.ParseAsync(context.Request.Body, cancellationToken: context.RequestAborted);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new JsonException();
                var node = doc.RootElement.EnumerateObject().LastOrDefault(p => p.Name.Equals("action", StringComparison.OrdinalIgnoreCase)).Value;
                if (node.ValueKind != JsonValueKind.String) throw new JsonException();
                allowed = node.GetString() switch { "submit" => ["results"], "approve" or "reject" => ["approvals"], _ => [] };
                if (allowed.Length == 0) throw new JsonException();
            }
            catch (JsonException) { context.Response.StatusCode = StatusCodes.Status400BadRequest; await context.Response.WriteAsync("Enter a valid approval action."); return; }
            finally { context.Request.Body.Position = 0; }
        }
        var read = HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method);
        var delete = HttpMethods.IsDelete(context.Request.Method);
        if (!grants.Any(grant => allowed.Contains(grant.PageKey) && (read || (delete ? grant.CanDelete : grant.CanUpdate)))) { context.Response.StatusCode = StatusCodes.Status403Forbidden; await context.Response.WriteAsync(read ? "Page access denied." : delete ? "You do not have permission to delete this data." : "You do not have permission to create or update this data."); return; }
        await next(context);
    }
    public static string[] RequiredPages(string method, string path)
    {
        path = path.TrimEnd('/').ToLowerInvariant();
        var read = HttpMethods.IsGet(method) || HttpMethods.IsHead(method);
        if (path.StartsWith("/api/oee/admin/")) return [];
        if (path == "/api/oee/approvals/pending-count") return ["approvals"];
        if (path == "/api/oee/masters" || path == "/api/oee/report") return PageAccessCatalog.Keys;
        if (path == "/api/oee/workflow/downtimes") return ["operator", "results", "approvals", "maintenance_mttr", "report_oee", "report_analytics", "report_downtime", "report_reliability", "report_quality"];
        if (path == "/api/oee/workflow/logs") return ["activity_log"];
        if (path.StartsWith("/api/oee/workflow/quality/")) return read ? ["results", "approvals", "report_oee", "report_quality"] : ["results"];
        if (path.StartsWith("/api/oee/workflow/plans") || path == "/api/oee/plans") return ["planning"];
        if (path.StartsWith("/api/oee/workflow/standards")) return ["configuration"];
        if (path.StartsWith("/api/oee/planned-downtimes")) return read ? ["maintenance_schedule", "planning", "operator"] : ["maintenance_schedule"];
        if (path.StartsWith("/api/oee/locations") || path.StartsWith("/api/oee/break-schedules") || path.StartsWith("/api/oee/downtime-types") || path.StartsWith("/api/oee/machines") || path.StartsWith("/api/oee/products") || path.StartsWith("/api/oee/shifts")) return ["configuration"];
        if (path.StartsWith("/api/oee/machine-parts/")) return read ? ["configuration", "operator"] : ["configuration"];
        if (path.StartsWith("/api/oee/part-work/")) return read ? ["configuration", "operator"] : ["operator"];
        if (path.StartsWith("/api/oee/part-repair-guides/")) return read ? ["operator", "configuration"] : ["configuration"];
        if (path.StartsWith("/api/oee/repair-guides/")) return read ? ["operator", "configuration"] : ["configuration"];
        if (path.StartsWith("/api/oee/maintenance-repairs")) return ["maintenance_mttr"];
        if (path.StartsWith("/api/oee/machine-downtime-events")) return ["operator"];
        if (path.StartsWith("/api/oee/downtimes/")) return ["operator"];
        if (path.StartsWith("/api/oee/plans/")) {
            if (path.EndsWith("/result-and-plan")) return ["results", "approvals"];
            if (path.EndsWith("/decision")) return ["results", "approvals"];
            if (read && path.EndsWith("/machine-downtime-events")) return ["operator"];
            if (read && (path.EndsWith("/downtimes") || path.EndsWith("/breaks"))) return ["operator", "results", "approvals", "report_oee", "report_downtime", "report_analytics", "report_reliability", "report_quality"];
            if (path.EndsWith("/production")) return ["results"];
            return ["operator"];
        }
        if (path.StartsWith("/api/oee/export/")) return path.Split('/').Last() switch { "approval" => ["approvals"], "downtime" => ["report_downtime"], "quality" => ["report_quality", "results"], "analytics" => ["report_analytics"], "reliability" => ["report_reliability"], _ => ["report_oee", "report_analytics"] };
        return [];
    }
}
