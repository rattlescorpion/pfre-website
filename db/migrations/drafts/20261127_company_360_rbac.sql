INSERT INTO permissions (permission_key,description,module_key) VALUES
('companies.view','View legal company records and related summaries',NULL),
('companies.create','Create legal company records',NULL),
('companies.update','Update legal company records and append registrations',NULL),
('companies.delete','Archive legal company records while retaining history',NULL)
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO role_permissions (role_id,permission_id)
SELECT r.id,p.id
FROM roles r
JOIN permissions p ON p.permission_key IN ('companies.view','companies.create','companies.update','companies.delete')
WHERE r.role_key='owner'
ON CONFLICT (role_id,permission_id) DO NOTHING;
