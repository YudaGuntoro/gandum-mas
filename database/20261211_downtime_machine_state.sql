-- Existing downtime records remain without an inferred machine state.
ALTER TABLE oee_downtimes ADD COLUMN MachineState VARCHAR(16) NULL;
