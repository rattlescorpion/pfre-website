-- Add granular permissions for tenant-owned Property 360 operations.
-- The existing real_estate_projects module is the enabled Real Estate module.
-- Grants are added to organization owner roles only; other roles require
-- explicit assignment through the role-management workflow.

BEGIN;

INSERT INTO public.permissions (permission_key, description, module_key)
VALUES
  ('real_estate_properties.view', 'View organization property records', 'real_estate_projects'),
  ('real_estate_properties.create', 'Create organization property drafts', 'real_estate_projects'),
  ('real_estate_properties.update', 'Update organization property records', 'real_estate_projects'),
  ('real_estate_properties.delete', 'Soft-delete and restore organization property records', 'real_estate_projects'),
  ('real_estate_properties.publish', 'Publish and unpublish organization property listings', 'real_estate_projects')
ON CONFLICT (permission_key) DO UPDATE
SET description = EXCLUDED.description,
    module_key = EXCLUDED.module_key;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.permission_key IN (
    'real_estate_properties.view',
    'real_estate_properties.create',
    'real_estate_properties.update',
    'real_estate_properties.delete',
    'real_estate_properties.publish'
  )
WHERE r.role_key = 'owner'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
