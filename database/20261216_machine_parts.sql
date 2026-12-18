CREATE TABLE IF NOT EXISTS oee_machine_parts (
    Id INT AUTO_INCREMENT PRIMARY KEY,
    MachineId INT NOT NULL,
    Name VARCHAR(150) NOT NULL,
    InstalledDate DATE NOT NULL,
    ServiceLife INT NOT NULL,
    LifeUnit VARCHAR(10) NOT NULL,
    INDEX ix_machine_parts_machine (MachineId),
    FOREIGN KEY (MachineId) REFERENCES oee_machines(Id)
);
