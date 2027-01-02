-- Remove identity-document permissions and grants.
BEGIN;
DELETE FROM public.role_permissions rp
USING public.permissions p
WHERE rp.permission_id=p.id
  AND p.permission_key IN (
    'contacts.identity_documents.view_masked',
    'contacts.identity_documents.reveal',
    'contacts.identity_documents.manage',
    'contacts.identity_documents.export'
  );
DELETE FROM public.permissions
WHERE permission_key IN (
  'contacts.identity_documents.view_masked',
  'contacts.identity_documents.reveal',
  'contacts.identity_documents.manage',
  'contacts.identity_documents.export'
);
COMMIT;
