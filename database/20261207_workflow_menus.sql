USE db_gandum_mas_oee;
-- Apply once, after the normalization migration and a database backup.
ALTER TABLE oee_products ADD COLUMN Unit VARCHAR(10) NOT NULL DEFAULT 'unit';
ALTER TABLE oee_plans ADD COLUMN Unit VARCHAR(10) NOT NULL DEFAULT 'unit';
ALTER TABLE oee_shifts ADD COLUMN BreakMinutes DECIMAL(18,4) NOT NULL DEFAULT 0;
ALTER TABLE oee_production_results MODIFY TotalCount DECIMAL(18,4) NOT NULL DEFAULT 0,
    MODIFY GoodCount DECIMAL(18,4) NOT NULL DEFAULT 0;
CREATE TABLE oee_plan_schedules (
    PlanId INT NOT NULL PRIMARY KEY,
    GrossMinutes DECIMAL(18,4) NOT NULL,
    ExcludedMinutes DECIMAL(18,4) NOT NULL,
    OffProduction BOOLEAN NOT NULL,
    Reason VARCHAR(500) NOT NULL DEFAULT '',
    BatchNumber VARCHAR(100) NOT NULL DEFAULT '',
    CONSTRAINT fk_schedule_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CHECK (GrossMinutes > 0 AND ExcludedMinutes >= 0 AND ExcludedMinutes <= GrossMinutes)
);
CREATE TABLE oee_quality_rejects (
    Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    PlanId INT NOT NULL,
    Category VARCHAR(80) NOT NULL,
    Quantity DECIMAL(18,4) NOT NULL,
    CONSTRAINT fk_reject_plan FOREIGN KEY (PlanId) REFERENCES oee_plans(Id) ON DELETE CASCADE,
    CHECK (Quantity > 0)
);
CREATE TABLE oee_operational_standards (
    Id INT NOT NULL PRIMARY KEY,
    CleaningMinutes DECIMAL(18,4) NOT NULL DEFAULT 0,
    ChangeoverMinutes DECIMAL(18,4) NOT NULL DEFAULT 0,
    CHECK (Id = 1 AND CleaningMinutes >= 0 AND ChangeoverMinutes >= 0)
);
CREATE TABLE oee_activity_logs (
    Id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    OccurredAt DATETIME(6) NOT NULL,
    Actor VARCHAR(150) NOT NULL,
    Entity VARCHAR(100) NOT NULL,
    Action VARCHAR(30) NOT NULL,
    Reference VARCHAR(150) NOT NULL,
    INDEX ix_activity_date (OccurredAt)
);
