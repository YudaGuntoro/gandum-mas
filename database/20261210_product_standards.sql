-- Add optional product reference values; existing product and plan data remain unchanged.
-- Run once on databases created before these columns were introduced.
USE db_gandum_mas_oee;
ALTER TABLE oee_products
  ADD COLUMN CapacityPerHour DECIMAL(18,4) NULL,
  ADD COLUMN StandardSpeedPpm DECIMAL(18,4) NULL,
  ADD COLUMN SetupMinutes DECIMAL(18,4) NULL;
