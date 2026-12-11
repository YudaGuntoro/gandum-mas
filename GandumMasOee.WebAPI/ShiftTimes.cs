namespace GandumMasOee.WebAPI.Oee;

public static class ShiftTimes
{
    public static (DateTime Start, DateTime End) Window(DateTime date, Shift shift) {
        var start = date.Date + TimeOnly.Parse(shift.StartTime).ToTimeSpan();
        var end = date.Date + TimeOnly.Parse(shift.EndTime).ToTimeSpan();
        if (end <= start) end = end.AddDays(1);
        return (start, end);
    }
    public static (DateTime Start, DateTime End)? Break(DateTime date, Shift shift) {
        if (shift.BreakMinutes == 0 || string.IsNullOrWhiteSpace(shift.BreakStartTime)) return null;
        var window = Window(date, shift);
        var start = date.Date + TimeOnly.Parse(shift.BreakStartTime).ToTimeSpan();
        if (start < window.Start) start = start.AddDays(1);
        return (start, start.AddMinutes((double)shift.BreakMinutes));
    }
    public static bool ValidBreak(Shift shift) {
        if (!TimeOnly.TryParse(shift.StartTime, out _) || !TimeOnly.TryParse(shift.EndTime, out _) || shift.BreakMinutes < 0 || shift.BreakMinutes >= 1440) return false;
        var window = Window(new DateTime(2026, 1, 1), shift);
        if (shift.BreakMinutes > (decimal)(window.End - window.Start).TotalMinutes) return false;
        if (string.IsNullOrWhiteSpace(shift.BreakStartTime)) return true;
        if (!TimeOnly.TryParseExact(shift.BreakStartTime, "HH:mm", out _)) return false;
        var interval = Break(window.Start.Date, shift);
        return interval == null || (interval.Value.Start >= window.Start && interval.Value.End <= window.End);
    }
    public static decimal OverlapMinutes(DateTime a, DateTime b, DateTime c, DateTime d) => (decimal)Math.Max(0, (Math.Min(b.Ticks, d.Ticks) - Math.Max(a.Ticks, c.Ticks)) / (double)TimeSpan.TicksPerMinute);
    public static bool TryScheduleBreaks(DateTime date, Shift shift, IEnumerable<BreakSchedule> schedules, out List<(string Name, DateTime Start, DateTime End)> intervals) {
        intervals = [];
        if (!TimeOnly.TryParse(shift.StartTime, out _) || !TimeOnly.TryParse(shift.EndTime, out _)) return false;
        var window = Window(date, shift);
        foreach (var schedule in schedules) {
            if (!TimeOnly.TryParse(schedule.StartTime, out var startTime) || !TimeOnly.TryParse(schedule.EndTime, out var endTime) || startTime == endTime) return false;
            var start = date.Date + startTime.ToTimeSpan(); if (start < window.Start) start = start.AddDays(1);
            var end = start.Date + endTime.ToTimeSpan(); if (end <= start) end = end.AddDays(1);
            if (start < window.Start || end > window.End || intervals.Any(x => x.Start < end && x.End > start)) return false;
            intervals.Add((schedule.Name, start, end));
        }
        return true;
    }
}
