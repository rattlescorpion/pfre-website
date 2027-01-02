-- Add narrowly scoped permissions for the Contact 360 identity-document service.
-- Owner-only grants are intentional; other roles must receive explicit grants later.
BEGIN;

INSERT INTO public.permissions (permission_key, description, module_key)
VALUES
 ('contacts.identity_documents.view_masked', 'View masked identity-document metadata for contacts in the active organization.', NULL),
 ('contacts.identity_documents.reveal', 'Reveal a decrypted identity-document number for an approved purpose.', NULL),
 ('contacts.identity_documents.manage', 'Create and update encrypted identity-document records.', NULL),
 ('contacts.identity_documents.export', 'Export identity-document data under an approved purpose.', NULL)
ON CONFLICT (permission_key) DO UPDATE
SET description = EXCLUDED.description,
    module_key = EXCLUDED.module_key;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.permission_key IN (
    'contacts.identity_documents.view_masked',
    'contacts.identity_documents.reveal',
    'contacts.identity_documents.manage',
    'contacts.identity_documents.export'
  )
WHERE r.role_key = 'owner'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
