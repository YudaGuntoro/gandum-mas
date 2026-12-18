using GandumMasOee.WebAPI.Oee;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;

namespace GandumMasOee.WebAPI;

public static class ApiFailureHandling
{
    public static async Task Invoke(HttpContext context, RequestDelegate next)
    {
        context.Response.Headers["X-Request-ID"] = context.TraceIdentifier;
        try { await next(context); }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            // The client disconnected; do not attempt to write a response.
        }
        catch (Exception exception) when (!context.Response.HasStarted)
        {
            var (status, message) = Describe(exception);
            var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("ApiFailure");
            // Database exceptions can contain submitted values. Log the type and correlation ID only.
            logger.Log(status >= 500 ? LogLevel.Error : LogLevel.Warning,
                "Request {RequestId} failed with {ExceptionType}; status {StatusCode}",
                context.TraceIdentifier, exception.GetType().Name, status);
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/problem+json";
            context.Response.Headers.CacheControl = "no-store";
            await context.Response.WriteAsJsonAsync(new
            {
                type = "about:blank", title = message, status, detail = message,
                traceId = context.TraceIdentifier, success = false, message
            }, options: (System.Text.Json.JsonSerializerOptions?)null, contentType: "application/problem+json", cancellationToken: context.RequestAborted);
        }
    }

    internal static (int Status, string Message) Describe(Exception exception) => exception switch
    {
        DbUpdateConcurrencyException => (409, "Data has changed. Reload and try again."),
        ReportTooLargeException => (400, "Too many records. Narrow the report filters."),
        BadHttpRequestException bad => (bad.StatusCode, "Invalid request or request body too large."),
        DbUpdateException { InnerException: MySqlException { Number: 1062 } } => (409, "A record with these values already exists."),
        DbUpdateException { InnerException: MySqlException { Number: 1451 or 1452 } } => (409, "Related data has changed or is still in use. Reload and try again."),
        MySqlException { Number: 1205 or 1213 } => (409, "Data is being changed by another request. Reload and try again."),
        DbUpdateException { InnerException: MySqlException { Number: 1205 or 1213 } } => (409, "Data is being changed by another request. Reload and try again."),
        // Pomelo wraps transient connection failures when retry execution is disabled.
        InvalidOperationException { InnerException: MySqlException databaseFailure } => Describe(databaseFailure),
        DbUpdateException { InnerException: MySqlException databaseFailure } => Describe(databaseFailure),
        MySqlException or TimeoutException => (503, "The data service is temporarily unavailable. Try again later."),
        _ => (500, "The request could not be completed. Contact support with the request ID.")
    };
}
