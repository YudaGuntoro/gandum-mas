using GandumMasOee.WebAPI.Oee;
namespace GandumMasOee.Tests;
public class ActivityLogTimeTests {
    [Fact] public void ConvertsStoredUtcToServerTimeWithOffset() {
        var zone = TimeZoneInfo.CreateCustomTimeZone("Factory", TimeSpan.FromHours(7), "Factory", "Factory");
        var stored = new DateTime(2026, 12, 16, 22, 26, 58, DateTimeKind.Unspecified);
        var result = WorkflowController.ServerLogTime(stored, zone);
        Assert.Equal(new DateTime(2026, 12, 17, 5, 26, 58), result.DateTime);
        Assert.Equal(TimeSpan.FromHours(7), result.Offset);
    }
}
