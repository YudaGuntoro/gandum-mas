CREATE DATABASE IF NOT EXISTS db_gandum_mas_oee CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE db_gandum_mas_oee;
CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(80) NOT NULL UNIQUE, full_name VARCHAR(150) NOT NULL, email VARCHAR(150) NULL UNIQUE, phone VARCHAR(50) NULL, role VARCHAR(30) NOT NULL, status VARCHAR(30) NOT NULL, password_hash VARCHAR(255) NOT NULL, password_salt VARCHAR(255) NOT NULL, last_login_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS user_sessions (session_id VARCHAR(32) NOT NULL PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL, revoked_at DATETIME NULL, INDEX ix_sessions_user (user_id), INDEX ix_sessions_expiry (expires_at), FOREIGN KEY (user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS oee_machines (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, StandardSpeedPpm DECIMAL(18,4) NULL);
CREATE TABLE IF NOT EXISTS oee_products (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, IdealCycleSeconds DECIMAL(18,4) NOT NULL, Unit VARCHAR(10) NOT NULL DEFAULT 'unit', CapacityPerHour DECIMAL(18,4) NULL, SetupMinutes DECIMAL(18,4) NULL, CHECK (IdealCycleSeconds > 0));
CREATE TABLE IF NOT EXISTS oee_shifts (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(100) NOT NULL, StartTime VARCHAR(5) NOT NULL, EndTime VARCHAR(5) NOT NULL, BreakMinutes DECIMAL(18,4) NOT NULL DEFAULT 0, BreakStartTime VARCHAR(5) NULL, UseBreakSchedules BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS oee_downtime_types (Id INT AUTO_INCREMENT PRIMARY KEY, Name VARCHAR(150) NOT NULL, CountsForOee BOOLEAN NOT NULL, Category VARCHAR(16) NULL);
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
