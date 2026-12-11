-- Add standard downtime categories without changing existing types or history.
-- Safe to run again; an existing type with the same name and category is retained.
INSERT INTO oee_downtime_types (Name, Category, CountsForOee)
SELECT source.Name, 'UNPLANNED', 1
FROM (
  SELECT 'Equipment Failure / Breakdown' AS Name
  UNION ALL SELECT 'Process Failure'
  UNION ALL SELECT 'Starved / Blocked'
) AS source
WHERE NOT EXISTS (
  SELECT 1 FROM oee_downtime_types existing
  WHERE existing.Category = 'UNPLANNED' AND LOWER(existing.Name) = LOWER(source.Name)
);

-- Scheduled stops are excluded from planned production time by the planner.
INSERT INTO oee_downtime_types (Name, Category, CountsForOee)
SELECT source.Name, 'PLANNED', 0
FROM (
  SELECT 'Preventive Maintenance' AS Name
  UNION ALL SELECT 'Changeover / Setup'
  UNION ALL SELECT 'Cleaning / Sanitation'
) AS source
WHERE NOT EXISTS (
  SELECT 1 FROM oee_downtime_types existing
  WHERE existing.Category = 'PLANNED' AND LOWER(existing.Name) = LOWER(source.Name)
);
