-- Rollback for 20261202_identity_document_tenant_audit.sql.
-- Review any dependent application code and audit retention requirements first.
BEGIN;

DROP TABLE IF EXISTS public.contact_identity_document_access_events;
DROP FUNCTION IF EXISTS public.prevent_contact_identity_document_access_event_mutation();

ALTER TABLE public.contact_identity_documents
    DROP CONSTRAINT IF EXISTS contact_identity_documents_org_contact_fk;

ALTER TABLE public.contact_identity_documents
    ADD CONSTRAINT contact_identity_documents_contact_id_fkey
    FOREIGN KEY (contact_id)
    REFERENCES public.contacts (id)
    ON DELETE CASCADE;

DROP INDEX IF EXISTS public.ux_contact_identity_documents_org_id;

COMMIT;
