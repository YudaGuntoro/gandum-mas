CREATE TABLE IF NOT EXISTS oee_maintenance_work (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    MachineId INT NOT NULL,
    StartAt DATETIME NOT NULL,
    EndAt DATETIME NOT NULL,
    Problem VARCHAR(500) NOT NULL DEFAULT '',
    Cause VARCHAR(500) NOT NULL,
    ActionTaken VARCHAR(1000) NOT NULL,
    RecordedBy VARCHAR(80) NOT NULL,
    UpdatedAt DATETIME NOT NULL,
    INDEX ix_maintenance_work_machine_start (MachineId, StartAt),
    FOREIGN KEY (MachineId) REFERENCES oee_machines(Id),
    FOREIGN KEY (RecordedBy) REFERENCES users(username),
    CHECK (EndAt > StartAt)
);
