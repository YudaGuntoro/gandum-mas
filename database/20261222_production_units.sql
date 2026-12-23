CREATE TABLE IF NOT EXISTS oee_production_units (
  Id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  Code VARCHAR(10) NOT NULL,
  Name VARCHAR(100) NOT NULL,
  UNIQUE KEY ux_production_unit_code (Code)
);
INSERT INTO oee_production_units (Code, Name) VALUES ('unit', 'Unit'), ('kg', 'Kilogram (kg)')
ON DUPLICATE KEY UPDATE Code = VALUES(Code);
INSERT IGNORE INTO oee_production_units (Code, Name)
SELECT DISTINCT Unit, Unit FROM oee_products WHERE Unit <> '';
INSERT IGNORE INTO oee_production_units (Code, Name)
SELECT DISTINCT Unit, Unit FROM oee_plans WHERE Unit <> '';
