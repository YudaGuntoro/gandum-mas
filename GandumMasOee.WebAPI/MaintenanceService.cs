namespace GandumMasOee.WebAPI.Oee;

public record MaintenanceRepairInput(DateTime RepairStartAt, DateTime RepairEndAt, string? Cause, string? ActionTaken);
public record MaintenanceWorkInput(int MachineId, DateTime StartAt, DateTime EndAt, string? Cause, string? ActionTaken, string? Problem);
public record MaintenanceWorkRow(int Id, int MachineId, string Machine, DateTime StartAt, DateTime EndAt,
    string Problem, string Cause, string ActionTaken, string RecordedBy, DateTime UpdatedAt);
public sealed class MaintenanceValidationException(string message) : Exception(message);

public interface IMaintenanceRepository
{
    Task<List<MaintenanceWorkRow>> Work(DateTime? from, DateTime? to, int? machineId, int? locationId);
    Task<MaintenanceWork> SaveWork(MaintenanceWorkInput input, int? id, string actor);
    Task<MaintenanceRepair> SaveRepair(int downtimeId, MaintenanceRepairInput input, string actor);
    Task<bool> DeleteWork(int id);
    Task<bool> DeleteRepair(int downtimeId);
}

public class MaintenanceService(IMaintenanceRepository repository)
{
    private static bool ValidText(string? text, int maximum) => !string.IsNullOrWhiteSpace(text) && text.Length <= maximum;
    private static bool ValidInterval(DateTime start, DateTime end) => start < end &&
        start.Kind == DateTimeKind.Unspecified && end.Kind == DateTimeKind.Unspecified && start.Year >= 1000;
    private static string Actor(string? actor) => !string.IsNullOrWhiteSpace(actor) && actor.Length <= 80 ? actor : throw new UnauthorizedAccessException();

    public Task<List<MaintenanceWorkRow>> Work(DateTime? from, DateTime? to, int? machineId, int? locationId)
    {
        if (from > to || to?.Date == DateTime.MaxValue.Date) throw new MaintenanceValidationException("Invalid date range.");
        return repository.Work(from, to, machineId, locationId);
    }
    public Task<MaintenanceWork> SaveWork(MaintenanceWorkInput input, int? id, string? actor)
    {
        if (!ValidInterval(input.StartAt, input.EndAt) || !ValidText(input.Problem, 500) || !ValidText(input.Cause, 500) || !ValidText(input.ActionTaken, 1000))
            throw new MaintenanceValidationException("Enter a valid machine, local work times, problem, cause and action taken.");
        return repository.SaveWork(input, id, Actor(actor));
    }
    public Task<MaintenanceRepair> SaveRepair(int downtimeId, MaintenanceRepairInput input, string? actor)
    {
        if (!ValidInterval(input.RepairStartAt, input.RepairEndAt) || !ValidText(input.Cause, 500) || !ValidText(input.ActionTaken, 1000))
            throw new MaintenanceValidationException("Enter valid local repair times, cause and action taken.");
        return repository.SaveRepair(downtimeId, input, Actor(actor));
    }
    public async Task DeleteWork(int id) { if (!await repository.DeleteWork(id)) throw new KeyNotFoundException("Maintenance work not found."); }
    public async Task DeleteRepair(int downtimeId) { if (!await repository.DeleteRepair(downtimeId)) throw new KeyNotFoundException("Maintenance record not found."); }
}
