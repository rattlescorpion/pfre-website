-- Add explicit property permissions and grant them to organization owners.
-- The real_estate_projects module gates the related Project/Property 360° feature.
-- This migration does not change property records or publication states.

BEGIN;

INSERT INTO public.permissions (permission_key, description, module_key)
VALUES
  ('real_estate_properties.view', 'Real Estate Properties view', 'real_estate_projects'),
  ('real_estate_properties.create', 'Real Estate Properties create', 'real_estate_projects'),
  ('real_estate_properties.update', 'Real Estate Properties update', 'real_estate_projects'),
  ('real_estate_properties.delete', 'Real Estate Properties soft-delete', 'real_estate_projects'),
  ('real_estate_properties.restore', 'Real Estate Properties restore', 'real_estate_projects'),
  ('real_estate_properties.publish', 'Real Estate Properties publish and unpublish', 'real_estate_projects'),
  ('real_estate_properties.manage', 'Real Estate Properties full management', 'real_estate_projects')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.permission_key IN (
    'real_estate_properties.view',
    'real_estate_properties.create',
    'real_estate_properties.update',
    'real_estate_properties.delete',
    'real_estate_properties.restore',
    'real_estate_properties.publish',
    'real_estate_properties.manage'
  )
WHERE r.role_key = 'owner'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
