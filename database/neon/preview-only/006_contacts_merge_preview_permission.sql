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
