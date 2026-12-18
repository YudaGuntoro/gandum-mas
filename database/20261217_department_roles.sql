-- Add department roles without changing existing roles or their permissions.
START TRANSACTION;
CREATE TEMPORARY TABLE new_department_roles (Name VARCHAR(80) PRIMARY KEY, BaseRole VARCHAR(30) NOT NULL);
INSERT INTO new_department_roles (Name, BaseRole)
SELECT seed.Name, seed.BaseRole FROM (
    SELECT 'Prod-Operator' AS Name, 'OPERATOR' AS BaseRole UNION ALL
    SELECT 'Prod-SPV', 'SUPERVISOR' UNION ALL
    SELECT 'Prod-MGR', 'SUPERVISOR' UNION ALL
    SELECT 'ENG-Tech', 'OPERATOR' UNION ALL
    SELECT 'ENG-SPV', 'SUPERVISOR' UNION ALL
    SELECT 'ENG-MGR', 'SUPERVISOR'
) seed WHERE NOT EXISTS (SELECT 1 FROM access_roles r WHERE r.Name = seed.Name);
INSERT INTO access_roles (Name, BaseRole, IsBuiltIn)
SELECT Name, BaseRole, FALSE FROM new_department_roles;
INSERT INTO access_role_pages (RoleId, PageKey, CanUpdate, CanDelete)
SELECT target.Id, pages.PageKey, pages.CanUpdate, pages.CanDelete
FROM new_department_roles added
JOIN access_roles target ON target.Name = added.Name
JOIN access_roles source ON source.BaseRole = added.BaseRole AND source.IsBuiltIn = TRUE
JOIN access_role_pages pages ON pages.RoleId = source.Id;
DROP TEMPORARY TABLE new_department_roles;
COMMIT;
