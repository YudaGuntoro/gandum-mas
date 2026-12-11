-- Run once on existing databases. Product speed values are retained because
-- existing products are not associated with a specific machine.
USE db_gandum_mas_oee;
ALTER TABLE oee_machines ADD COLUMN StandardSpeedPpm DECIMAL(18,4) NULL;
