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
