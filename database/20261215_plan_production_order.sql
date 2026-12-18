-- Run once on an existing database before deploying the updated API.
USE db_gandum_mas_oee;
ALTER TABLE oee_plan_schedules ADD COLUMN ProductionOrder VARCHAR(100) NOT NULL DEFAULT '';
