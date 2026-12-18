using GandumMasOee.WebAPI.Oee;

namespace GandumMasOee.Tests;
public class WeeklyOeeTests
{
    private static OeeRow Row(DateTime date, decimal minutes, decimal? oee, string unit = "unit") =>
        new(new Plan { Date = date, PlannedMinutes = minutes, Unit = unit }, "Line", "Shift", "Product", 0, minutes, null, null, null, oee);

    [Fact] public void UsesPlannedTimeWeightsAndMondayWeeks()
    {
        var rows = new[] { Row(new DateTime(2026, 12, 14), 360, .90m), Row(new DateTime(2026, 12, 20), 120, .85m), Row(new DateTime(2026, 12, 21), 60, .5m), Row(new DateTime(2026, 12, 15), 0, null) };
        var weeks = WeightedOeePeriod.Weeks(rows);
        Assert.Equal(2, weeks.Count);
        var week = weeks[1]; Assert.Equal(new DateTime(2026, 12, 14), week.PeriodStart); Assert.Equal(new DateTime(2026, 12, 20), week.PeriodEnd);
        Assert.Equal(2, week.Plans); Assert.Equal(480m, week.PlannedMinutes); Assert.Equal(.8875m, week.Oee);
    }
    [Fact] public void MissingShiftAndMixedUnitsDoNotProducePartialResult()
    {
        var date = new DateTime(2026, 12, 14);
        var missing = Assert.Single(WeightedOeePeriod.Weeks([Row(date, 360, .9m), Row(date, 120, null)]));
        Assert.Null(missing.Oee); Assert.NotNull(missing.UnavailableReason);
        var mixed = Assert.Single(WeightedOeePeriod.Weeks([Row(date, 360, .9m), Row(date, 120, .85m, "kg")]));
        Assert.Null(mixed.Oee); Assert.Equal("Mixed production units", mixed.UnavailableReason);
    }
    [Fact] public void ShiftAndMonthlyUseTheSameWeights()
    {
        var rows = new[] { Row(new DateTime(2026, 12, 14), 360, .90m), Row(new DateTime(2026, 12, 14), 120, .85m), Row(new DateTime(2027, 1, 1), 60, .5m) };
        var shift = WeightedOeePeriod.Shifts(rows).Single(x => x.PeriodStart.Month == 12);
        Assert.Equal(.8875m, shift.Oee); Assert.Equal(480, shift.PlannedMinutes);
        var december = WeightedOeePeriod.Months(rows).Single(x => x.PeriodStart.Month == 12);
        Assert.Equal(.8875m, december.Oee); Assert.Equal(new DateTime(2026, 12, 31), december.PeriodEnd);
    }
}
