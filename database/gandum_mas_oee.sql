CREATE DATABASE IF NOT EXISTS db_gandum_mas_oee CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE db_gandum_mas_oee;
CREATE TABLE IF NOT EXISTS access_roles (Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(80) NOT NULL UNIQUE, BaseRole VARCHAR(30) NOT NULL, IsBuiltIn BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS access_role_pages (RoleId INT NOT NULL, PageKey VARCHAR(60) NOT NULL, CanUpdate BOOLEAN NOT NULL DEFAULT TRUE, CanDelete BOOLEAN NOT NULL DEFAULT TRUE, PRIMARY KEY (RoleId, PageKey), FOREIGN KEY (RoleId) REFERENCES access_roles(Id) ON DELETE CASCADE);
INSERT INTO access_roles (Name,BaseRole,IsBuiltIn) SELECT 'Supervisor','SUPERVISOR',TRUE WHERE NOT EXISTS (SELECT 1 FROM access_roles WHERE Name='Supervisor');
INSERT INTO access_roles (Name,BaseRole,IsBuiltIn) SELECT 'Operator','OPERATOR',TRUE WHERE NOT EXISTS (SELECT 1 FROM access_roles WHERE Name='Operator');
INSERT INTO access_roles (Name,BaseRole,IsBuiltIn) SELECT 'Viewer','VIEWER',TRUE WHERE NOT EXISTS (SELECT 1 FROM access_roles WHERE Name='Viewer');
INSERT IGNORE INTO access_role_pages (RoleId,PageKey) SELECT r.Id,p.PageKey FROM access_roles r CROSS JOIN (SELECT 'dashboard' PageKey UNION ALL SELECT 'planning' UNION ALL SELECT 'operator' UNION ALL SELECT 'results' UNION ALL SELECT 'approvals' UNION ALL SELECT 'maintenance_schedule' UNION ALL SELECT 'maintenance_mttr' UNION ALL SELECT 'report_oee' UNION ALL SELECT 'report_analytics' UNION ALL SELECT 'report_downtime' UNION ALL SELECT 'report_reliability' UNION ALL SELECT 'report_quality' UNION ALL SELECT 'configuration' UNION ALL SELECT 'activity_log') p WHERE r.IsBuiltIn=TRUE;
-- Add department roles without changing existing roles or their permissions.
START TRANSACTION;
CREATE TEMPORARY TABLE new_department_roles (Name VARCHAR(80) PRIMARY KEY, BaseRole VARCHAR(30) NOT NULL);
INSERT INTO new_department_roles (Name, BaseRole)
SELECT seed.Name, seed.BaseRole FROM (
    SELECT 'Prod-Operator' AS Name, 'OPERATOR' AS BaseRole UNION ALL
    SELECT 'Prod-SPV', 'SUPERVISOR' UNION ALL
    SELECT 'Prod-MGR', 'SUPERVISOR' UNION ALL
    SELECT 'ENG-Tech', 'OPERATOR' UNION ALL
    SELECT 'ENG-SPV', 'SUPERVISOR' UNION ALL
    SELECT 'ENG-MGR', 'SUPERVISOR'
) seed WHERE NOT EXISTS (SELECT 1 FROM access_roles r WHERE r.Name = seed.Name);
INSERT INTO access_roles (Name, BaseRole, IsBuiltIn)
SELECT Name, BaseRole, FALSE FROM new_department_roles;
INSERT INTO access_role_pages (RoleId, PageKey, CanUpdate, CanDelete)
SELECT target.Id, pages.PageKey, pages.CanUpdate, pages.CanDelete
FROM new_department_roles added
JOIN access_roles target ON target.Name = added.Name
JOIN access_roles source ON source.BaseRole = added.BaseRole AND source.IsBuiltIn = TRUE
JOIN access_role_pages pages ON pages.RoleId = source.Id;
DROP TEMPORARY TABLE new_department_roles;
COMMIT;

CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(80) NOT NULL UNIQUE, full_name VARCHAR(150) NOT NULL, email VARCHAR(150) NULL UNIQUE, phone VARCHAR(50) NULL, role VARCHAR(30) NOT NULL, access_role_id INT NULL, status VARCHAR(30) NOT NULL, password_hash VARCHAR(255) NOT NULL, password_salt VARCHAR(255) NOT NULL, last_login_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (access_role_id) REFERENCES access_roles(Id));
CREATE TABLE IF NOT EXISTS user_sessions (session_id VARCHAR(32) NOT NULL PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL, revoked_at DATETIME NULL, INDEX ix_sessions_user (user_id), INDEX ix_sessions_expiry (expires_at), FOREIGN KEY (user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS oee_locations (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS oee_machines (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, EntityId VARCHAR(150) NULL, StandardSpeedPpm DECIMAL(18,4) NULL, MinSpeedPpm DECIMAL(18,4) NULL, MaxSpeedPpm DECIMAL(18,4) NULL, LocationId INT NULL, FOREIGN KEY (LocationId) REFERENCES oee_locations(Id));
CREATE TABLE IF NOT EXISTS oee_machine_parts (
    Id INT AUTO_INCREMENT PRIMARY KEY,
    MachineId INT NOT NULL,
    Name VARCHAR(150) NOT NULL,
    InstalledDate DATE NOT NULL,
    LastReplacedDate DATE NULL,
    ServiceLife INT NOT NULL,
    LifeUnit VARCHAR(10) NOT NULL,
    INDEX ix_machine_parts_machine (MachineId),
    FOREIGN KEY (MachineId) REFERENCES oee_machines(Id)
);
CREATE TABLE IF NOT EXISTS oee_machine_part_history (
 Id INT AUTO_INCREMENT PRIMARY KEY,
 PartId INT NOT NULL,
 WorkDate DATE NOT NULL,
 WorkType VARCHAR(16) NOT NULL,
 Details VARCHAR(1000) NOT NULL,
 RecordedBy VARCHAR(80) NOT NULL,
 CreatedAt DATETIME(6) NOT NULL,
 INDEX ix_machine_part_history_part (PartId),
 FOREIGN KEY (PartId) REFERENCES oee_machine_parts(Id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oee_production_units (Id INT AUTO_INCREMENT PRIMARY KEY, Code VARCHAR(10) NOT NULL UNIQUE, Name VARCHAR(100) NOT NULL);
INSERT INTO oee_production_units (Code, Name) VALUES ('unit', 'Unit'), ('kg', 'Kilogram (kg)') ON DUPLICATE KEY UPDATE Code = VALUES(Code);
CREATE TABLE IF NOT EXISTS oee_products (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, IdealCycleSeconds DECIMAL(18,4) NOT NULL, Unit VARCHAR(10) NOT NULL DEFAULT 'unit', CapacityPerHour DECIMAL(18,4) NULL, SetupMinutes DECIMAL(18,4) NULL, CHECK (IdealCycleSeconds > 0));
CREATE TABLE IF NOT EXISTS oee_shifts (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(100) NOT NULL, StartTime VARCHAR(5) NOT NULL, EndTime VARCHAR(5) NOT NULL, BreakMinutes DECIMAL(18,4) NOT NULL DEFAULT 0, BreakStartTime VARCHAR(5) NULL, UseBreakSchedules BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS oee_downtime_types (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, CountsForOee BOOLEAN NOT NULL, Category VARCHAR(16) NULL, CauseGroup VARCHAR(32) NULL);
CREATE TABLE IF NOT EXISTS oee_break_schedules (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(100) NOT NULL, StartTime VARCHAR(5) NOT NULL, EndTime VARCHAR(5) NOT NULL);
CREATE TABLE IF NOT EXISTS oee_shift_breaks (ShiftId INT NOT NULL, BreakScheduleId INT NOT NULL, PRIMARY KEY (ShiftId, BreakScheduleId), FOREIGN KEY (ShiftId) REFERENCES oee_shifts(Id), FOREIGN KEY (BreakScheduleId) REFERENCES oee_break_schedules(Id));
CREATE TABLE IF NOT EXISTS oee_planned_downtimes (
    Id INT AUTO_INCREMENT PRIMARY KEY, Date DATETIME NOT NULL, MachineId INT NOT NULL, ShiftId INT NOT NULL,
    DowntimeTypeId INT NOT NULL, StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL,
    Reason VARCHAR(500) NOT NULL, CreatedBy VARCHAR(80) NOT NULL, CreatedAt DATETIME NOT NULL,
    INDEX ix_planned_downtime_shift (MachineId, Date, ShiftId), INDEX ix_planned_downtime_times (MachineId, StartAt, EndAt),
    FOREIGN KEY (MachineId) REFERENCES oee_machines(Id), FOREIGN KEY (ShiftId) REFERENCES oee_shifts(Id),
    FOREIGN KEY (DowntimeTypeId) REFERENCES oee_downtime_types(Id), CHECK (EndAt > StartAt)
);
-- A plan stores its selected historical cycle time; it must not follow later product master changes.
CREATE TABLE IF NOT EXISTS oee_plans (
    Id INT AUTO_INCREMENT PRIMARY KEY, Date DATETIME NOT NULL,
    MachineId INT NOT NULL, ProductId INT NOT NULL, ShiftId INT NOT NULL,
    PlannedMinutes DECIMAL(18,4) NOT NULL, IdealCycleSeconds DECIMAL(18,4) NOT NULL, Unit VARCHAR(10) NOT NULL DEFAULT 'unit',
    Status VARCHAR(20) NOT NULL, CreatedBy VARCHAR(80) NOT NULL, ProductionCompletedAt DATETIME NULL,
    ReviewedBy VARCHAR(80) NULL, ReviewedAt DATETIME NULL, ReviewNote VARCHAR(500) NULL,
    CreatedAt DATETIME NOT NULL, UpdatedAt DATETIME NOT NULL,
    UNIQUE KEY uq_plan (Date, MachineId, ShiftId),
    CONSTRAINT fk_plan_machine FOREIGN KEY (MachineId) REFERENCES oee_machines(Id),
    CONSTRAINT fk_plan_product FOREIGN KEY (ProductId) REFERENCES oee_products(Id),
    CONSTRAINT fk_plan_shift FOREIGN KEY (ShiftId) REFERENCES oee_shifts(Id),
    CONSTRAINT fk_plan_creator FOREIGN KEY (CreatedBy) REFERENCES users(username),
    CONSTRAINT fk_plan_reviewer FOREIGN KEY (ReviewedBy) REFERENCES users(username),
    CONSTRAINT ck_plan_minutes CHECK (PlannedMinutes >= 0),
    CONSTRAINT ck_plan_cycle CHECK (IdealCycleSeconds > 0)
);
CREATE TABLE IF NOT EXISTS oee_production_results (
    PlanId INT NOT NULL PRIMARY KEY,
    TotalCount DECIMAL(18,4) NOT NULL DEFAULT 0, GoodCount DECIMAL(18,4) NOT NULL DEFAULT 0,
    DefectReason VARCHAR(500) NOT NULL DEFAULT '',
    CONSTRAINT fk_result_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CONSTRAINT ck_result_counts CHECK (TotalCount >= 0 AND GoodCount >= 0 AND GoodCount <= TotalCount)
);
CREATE TABLE IF NOT EXISTS oee_plan_breaks (Id INT AUTO_INCREMENT PRIMARY KEY, PlanId INT NOT NULL, Name VARCHAR(100) NOT NULL, StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL, FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS oee_downtimes (
    Id INT AUTO_INCREMENT PRIMARY KEY, PlanId INT NOT NULL, DowntimeTypeId INT NOT NULL,
    StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL, Reason VARCHAR(500) NOT NULL,
    MachineState VARCHAR(16) NULL, Verified BOOLEAN NOT NULL DEFAULT 0, VerifiedBy VARCHAR(80) NULL,
    INDEX ix_downtime_times (StartAt,EndAt),
    CONSTRAINT fk_downtime_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id),
    CONSTRAINT fk_downtime_type FOREIGN KEY (DowntimeTypeId) REFERENCES oee_downtime_types(Id),
    CONSTRAINT fk_downtime_verifier FOREIGN KEY (VerifiedBy) REFERENCES users(username),
    CONSTRAINT ck_downtime_duration CHECK (EndAt > StartAt)
);
CREATE TABLE IF NOT EXISTS oee_machine_downtime_events (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, PlanId INT NOT NULL,
    ExternalId VARCHAR(150) NOT NULL, StartAt DATETIME NOT NULL, EndAt DATETIME NOT NULL,
    DowntimeId INT NULL, ConfirmedBy VARCHAR(80) NULL, ConfirmedAt DATETIME NULL,
    UNIQUE KEY uq_machine_event_external (ExternalId), INDEX ix_machine_event_plan (PlanId, DowntimeId),
    FOREIGN KEY (PlanId) REFERENCES oee_plans(Id), FOREIGN KEY (DowntimeId) REFERENCES oee_downtimes(Id),
    FOREIGN KEY (ConfirmedBy) REFERENCES users(username), CHECK (EndAt > StartAt)
);
CREATE TABLE IF NOT EXISTS oee_maintenance_repairs (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, DowntimeId INT NOT NULL,
    RepairStartAt DATETIME NOT NULL, RepairEndAt DATETIME NOT NULL,
    Cause VARCHAR(500) NOT NULL, ActionTaken VARCHAR(1000) NOT NULL,
    RecordedBy VARCHAR(80) NOT NULL, UpdatedAt DATETIME NOT NULL,
    UNIQUE KEY uq_maintenance_repair_downtime (DowntimeId),
    FOREIGN KEY (DowntimeId) REFERENCES oee_downtimes(Id),
    FOREIGN KEY (RecordedBy) REFERENCES users(username), CHECK (RepairEndAt > RepairStartAt)
);
-- Insert master records through the application. No credentials or production data are seeded.

CREATE TABLE IF NOT EXISTS oee_plan_schedules (
    PlanId INT NOT NULL PRIMARY KEY,
    GrossMinutes DECIMAL(18,4) NOT NULL,
    ExcludedMinutes DECIMAL(18,4) NOT NULL,
    BreakStartAt DATETIME NULL, BreakEndAt DATETIME NULL,
    OffProduction BOOLEAN NOT NULL,
    Reason VARCHAR(500) NOT NULL DEFAULT '',
    BatchNumber VARCHAR(100) NOT NULL DEFAULT '',
    LotNumber VARCHAR(100) NOT NULL DEFAULT '',
    ProductionOrder VARCHAR(100) NOT NULL DEFAULT '',
    CONSTRAINT fk_schedule_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CHECK (GrossMinutes > 0 AND ExcludedMinutes >= 0 AND ExcludedMinutes <= GrossMinutes)
);
CREATE TABLE IF NOT EXISTS oee_quality_rejects (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    PlanId INT NOT NULL,
    Category VARCHAR(80) NOT NULL,
    Quantity DECIMAL(18,4) NOT NULL,
    CONSTRAINT fk_reject_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CHECK (Quantity > 0)
);
CREATE TABLE IF NOT EXISTS oee_operational_standards (
    Id INT NOT NULL PRIMARY KEY,
    CleaningMinutes DECIMAL(18,4) NOT NULL DEFAULT 0,
    ChangeoverMinutes DECIMAL(18,4) NOT NULL DEFAULT 0,
    CHECK (Id = 1 AND CleaningMinutes >= 0 AND ChangeoverMinutes >= 0)
);
CREATE TABLE IF NOT EXISTS oee_activity_logs (
    Id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    OccurredAt DATETIME(6) NOT NULL,
    Actor VARCHAR(150) NOT NULL,
    Entity VARCHAR(100) NOT NULL,
    Action VARCHAR(30) NOT NULL,
    Reference VARCHAR(150) NOT NULL,
    INDEX ix_activity_date (OccurredAt)
);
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
