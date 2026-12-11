using GandumMasOee.WebAPI.Oee;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.Tests;

public class ShiftOverlapTests
{
    [Theory]
    [InlineData("22:00", "06:00", "23:00", "02:00", true)]
    [InlineData("22:00", "06:00", "05:00", "07:00", true)]
    [InlineData("22:00", "06:00", "06:00", "14:00", false)]
    [InlineData("06:00", "14:00", "14:00", "22:00", false)]
    [InlineData("06:00", "14:00", "05:00", "15:00", true)]
    [InlineData("06:00", "14:00", "14:00", "06:01", true)]
    [InlineData("06:00", "06:00", "14:00", "15:00", true)]
    [InlineData("14:00", "15:00", "06:00", "06:00", true)]
    public async Task ShiftCreationChecksOverlap(string existingStart, string existingEnd, string start, string end, bool conflict)
    {
        await using var db = new OeeContext(new DbContextOptionsBuilder<OeeContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Shifts.Add(new Shift { Name = "Existing", StartTime = existingStart, EndTime = existingEnd });
        await db.SaveChangesAsync();
        var repo = new OeeRepository(db);
        var controller = new OeeController(db, repo, new OeeService(repo));

        var result = await controller.Shift(new Shift { Name = "New", StartTime = start, EndTime = end });

        if (conflict) {
            var response = Assert.IsType<ConflictObjectResult>(result);
            Assert.Contains("Existing", Assert.IsType<string>(response.Value));
            Assert.Single(await db.Shifts.ToListAsync());
        } else {
            Assert.IsType<OkObjectResult>(result);
            Assert.Equal(2, await db.Shifts.CountAsync());
        }
    }
}
