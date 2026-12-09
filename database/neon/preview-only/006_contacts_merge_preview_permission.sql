-- Preview-only permission catalog entry for the read-only Contact Merge Preview API.
-- Deliberately does not grant this permission to any role or user.
INSERT INTO public.permissions (permission_key, description, module_key)
SELECT
  'contacts.merge.preview',
  'View a tenant-scoped, read-only preview of a proposed Contact 360 merge.',
  NULL
WHERE NOT EXISTS (
  SELECT 1
  FROM public.permissions
  WHERE permission_key = 'contacts.merge.preview'
);

-- Grant the preview-only capability to PFRE's owner role; no other role is granted it.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.organizations o ON o.id=r.organization_id
CROSS JOIN public.permissions p
WHERE o.slug='pfre'
  AND r.role_key='owner'
  AND p.permission_key='contacts.merge.preview'
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions existing
    WHERE existing.role_id=r.id AND existing.permission_id=p.id
  );
