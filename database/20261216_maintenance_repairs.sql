CREATE TABLE IF NOT EXISTS oee_maintenance_repairs (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, DowntimeId INT NOT NULL,
    RepairStartAt DATETIME NOT NULL, RepairEndAt DATETIME NOT NULL,
    Cause VARCHAR(500) NOT NULL, ActionTaken VARCHAR(1000) NOT NULL,
    RecordedBy VARCHAR(80) NOT NULL, UpdatedAt DATETIME NOT NULL,
    UNIQUE KEY uq_maintenance_repair_downtime (DowntimeId),
    FOREIGN KEY (DowntimeId) REFERENCES oee_downtimes(Id),
    FOREIGN KEY (RecordedBy) REFERENCES users(username), CHECK (RepairEndAt > RepairStartAt)
);
