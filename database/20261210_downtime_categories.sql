-- Existing downtime types remain unclassified until assigned by a user.
USE db_gandum_mas_oee;
ALTER TABLE oee_downtime_types ADD COLUMN Category VARCHAR(16) NULL;
