-- Preview-only dedicated capabilities for controlled Omni import operations.
-- These are intentionally separate from broad Contacts create/update/view rights.
INSERT INTO public.permissions (permission_key, description, module_key)
SELECT v.permission_key, v.description, 'omni_import'
FROM (VALUES
  ('contacts.import.view', 'View encrypted Omni import batches and authorised review previews.'),
  ('contacts.import.stage', 'Stage an encrypted, tenant-scoped Omni import batch.'),
  ('contacts.import.review', 'Approve, reject or link an Omni import item.'),
  ('contacts.import.commit', 'Commit an approved Omni VCF contact item.')
) AS v(permission_key, description)
WHERE NOT EXISTS (
  SELECT 1 FROM public.permissions p WHERE p.permission_key=v.permission_key
);

-- Owner-only grants in the PFRE organisation; no agent/member/admin grants.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.organizations o ON o.id=r.organization_id
JOIN public.permissions p ON p.permission_key IN (
  'contacts.import.view','contacts.import.stage','contacts.import.review','contacts.import.commit'
)
WHERE o.slug='pfre' AND r.role_key='owner'
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions existing
    WHERE existing.role_id=r.id AND existing.permission_id=p.id
  );
