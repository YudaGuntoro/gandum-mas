USE db_gandum_mas_oee;
ALTER TABLE oee_shifts ADD COLUMN BreakStartTime VARCHAR(5) NULL;
ALTER TABLE oee_plan_schedules ADD COLUMN BreakStartAt DATETIME NULL, ADD COLUMN BreakEndAt DATETIME NULL;
CREATE TABLE IF NOT EXISTS oee_planned_downtimes (
    Id INT AUTO_INCREMENT PRIMARY KEY, Date DATETIME NOT NULL, MachineId INT NOT NULL, ShiftId INT NOT NULL,
    DowntimeTypeId INT NOT NULL, StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL,
    Reason VARCHAR(500) NOT NULL, CreatedBy VARCHAR(80) NOT NULL, CreatedAt DATETIME NOT NULL,
    INDEX ix_planned_downtime_shift (MachineId, Date, ShiftId), INDEX ix_planned_downtime_times (MachineId, StartAt, EndAt),
    FOREIGN KEY (MachineId) REFERENCES oee_machines(Id), FOREIGN KEY (ShiftId) REFERENCES oee_shifts(Id),
    FOREIGN KEY (DowntimeTypeId) REFERENCES oee_downtime_types(Id), CHECK (EndAt > StartAt)
);
