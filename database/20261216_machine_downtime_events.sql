CREATE TABLE IF NOT EXISTS oee_machine_downtime_events (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, PlanId INT NOT NULL,
    ExternalId VARCHAR(150) NOT NULL, StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL,
    DowntimeId INT NULL, ConfirmedBy VARCHAR(80) NULL, ConfirmedAt DATETIME NULL,
    UNIQUE KEY uq_machine_event_external (ExternalId), INDEX ix_machine_event_plan (PlanId, DowntimeId),
    FOREIGN KEY (PlanId) REFERENCES oee_plans(Id), FOREIGN KEY (DowntimeId) REFERENCES oee_downtimes(Id),
    FOREIGN KEY (ConfirmedBy) REFERENCES users(username), CHECK (EndAt > StartAt)
);
