using System.Data;
using Microsoft.EntityFrameworkCore;

namespace GandumMasOee.WebAPI.Oee;

public class MaintenanceRepository(OeeContext db) : IMaintenanceRepository
{
    public async Task<List<MaintenanceWorkRow>> Work(DateTime? from, DateTime? to, int? machineId, int? locationId)
    {
        var query = db.MaintenanceWorks.AsNoTracking().AsQueryable();
        if (from.HasValue) query = query.Where(x => x.StartAt >= from.Value.Date);
        if (to.HasValue) { var end = to.Value.Date.AddDays(1); query = query.Where(x => x.StartAt < end); }
        if (machineId.HasValue) query = query.Where(x => x.MachineId == machineId);
        if (locationId.HasValue) query = query.Where(x => db.Machines.Any(m => m.Id == x.MachineId && (locationId == 0 ? m.LocationId == null : m.LocationId == locationId)));
        var rows = await (from work in query join machine in db.Machines on work.MachineId equals machine.Id
            orderby work.StartAt descending, work.Id descending
            select new MaintenanceWorkRow(work.Id, work.MachineId, machine.Name, work.StartAt, work.EndAt,
                work.Problem, work.Cause, work.ActionTaken, work.RecordedBy, work.UpdatedAt)).Take(10001).ToListAsync();
        if (rows.Count > 10000) throw new ReportTooLargeException();
        return rows;
    }
    public async Task<MaintenanceWork> SaveWork(MaintenanceWorkInput input, int? id, string actor)
    {
        if (!await db.Machines.AnyAsync(x => x.Id == input.MachineId)) throw new MaintenanceValidationException("Select a valid machine.");
        var work = id.HasValue ? await db.MaintenanceWorks.FindAsync(id.Value) : new MaintenanceWork();
        if (work == null) throw new KeyNotFoundException("Maintenance work not found.");
        if (!id.HasValue) db.MaintenanceWorks.Add(work);
        work.MachineId = input.MachineId; work.StartAt = input.StartAt; work.EndAt = input.EndAt;
        work.Problem = input.Problem!.Trim(); work.Cause = input.Cause!.Trim(); work.ActionTaken = input.ActionTaken!.Trim();
        work.RecordedBy = actor; work.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(); return work;
    }
    public async Task<MaintenanceRepair> SaveRepair(int downtimeId, MaintenanceRepairInput input, string actor)
    {
        // Keep the eligibility check and one-record-per-event upsert in the same transaction.
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable) : null;
        var downtime = await db.Downtimes.SingleOrDefaultAsync(x => x.Id == downtimeId);
        if (downtime == null || !downtime.Verified || !await db.MachineDowntimeEvents.AnyAsync(x => x.DowntimeId == downtimeId))
            throw new KeyNotFoundException("Confirmed machine downtime not found.");
        if (input.RepairStartAt < downtime.StartAt) throw new MaintenanceValidationException("Repair cannot start before the machine downtime.");
        var repair = await db.MaintenanceRepairs.SingleOrDefaultAsync(x => x.DowntimeId == downtimeId);
        if (repair == null) { repair = new MaintenanceRepair { DowntimeId = downtimeId }; db.MaintenanceRepairs.Add(repair); }
        repair.RepairStartAt = input.RepairStartAt; repair.RepairEndAt = input.RepairEndAt;
        repair.Cause = input.Cause!.Trim(); repair.ActionTaken = input.ActionTaken!.Trim(); repair.RecordedBy = actor; repair.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(); if (tx != null) await tx.CommitAsync(); return repair;
    }
    public async Task<bool> DeleteWork(int id)
    {
        var work = await db.MaintenanceWorks.FindAsync(id); if (work == null) return false;
        db.MaintenanceWorks.Remove(work); await db.SaveChangesAsync(); return true;
    }
    public async Task<bool> DeleteRepair(int downtimeId)
    {
        var repair = await db.MaintenanceRepairs.SingleOrDefaultAsync(x => x.DowntimeId == downtimeId); if (repair == null) return false;
        db.MaintenanceRepairs.Remove(repair); await db.SaveChangesAsync(); return true;
    }
}
