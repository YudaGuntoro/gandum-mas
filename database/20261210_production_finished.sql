-- Run once on an existing database before deploying the updated API.
USE db_gandum_mas_oee;
ALTER TABLE oee_plans ADD COLUMN ProductionCompletedAt DATETIME NULL;
-- Reports already submitted to review were previously treated as complete.
UPDATE oee_plans p JOIN oee_production_results r ON r.PlanId = p.Id
LEFT JOIN oee_plan_schedules s ON s.PlanId = p.Id
SET p.ProductionCompletedAt = p.UpdatedAt
WHERE COALESCE(s.OffProduction, 0) = 0 AND p.Status IN ('PENDING', 'APPROVED', 'REJECTED');
