-- Preview-only draft: tenant-safe identity-document references and access audit.
-- Do not apply until the existing rows have passed the preflight checks below.
-- This migration deliberately stores no identity number, plaintext or ciphertext, in audit events.

BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.contact_identity_documents d
        LEFT JOIN public.contacts c
          ON c.organization_id = d.organization_id
         AND c.id = d.contact_id
        WHERE c.id IS NULL
    ) THEN
        RAISE EXCEPTION 'Identity document tenant preflight failed: orphan or cross-organization contact reference exists';
    END IF;
END
$$;

-- Composite unique keys make organization scope part of every sensitive reference.
CREATE UNIQUE INDEX IF NOT EXISTS ux_contacts_org_id
    ON public.contacts (organization_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_contact_identity_documents_org_id
    ON public.contact_identity_documents (organization_id, id);

-- Replace the legacy single-column contact FK with a tenant-scoped FK.
ALTER TABLE public.contact_identity_documents
    DROP CONSTRAINT IF EXISTS contact_identity_documents_contact_id_fkey;

ALTER TABLE public.contact_identity_documents
    ADD CONSTRAINT contact_identity_documents_org_contact_fk
    FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.contacts (organization_id, id)
    ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS public.contact_identity_document_access_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    contact_id varchar NOT NULL,
    identity_document_id bigint NULL,
    actor_user_id uuid NOT NULL,
    actor_membership_id uuid NOT NULL,
    action varchar(32) NOT NULL,
    purpose varchar(160) NULL,
    reason varchar(500) NULL,
    request_id varchar(255) NULL,
    ip_address inet NULL,
    user_agent text NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT contact_identity_doc_access_action_ck
      CHECK (action IN ('view_masked','reveal','create','update','delete','export','denied')),

    CONSTRAINT contact_identity_doc_access_purpose_ck
      CHECK (action NOT IN ('reveal','export') OR NULLIF(BTRIM(purpose), '') IS NOT NULL),

    CONSTRAINT contact_identity_doc_access_contact_fk
      FOREIGN KEY (organization_id, contact_id)
      REFERENCES public.contacts (organization_id, id)
      ON DELETE RESTRICT,

    CONSTRAINT contact_identity_doc_access_document_fk
      FOREIGN KEY (organization_id, identity_document_id)
      REFERENCES public.contact_identity_documents (organization_id, id)
      ON DELETE RESTRICT,

    CONSTRAINT contact_identity_doc_access_user_fk
      FOREIGN KEY (actor_user_id)
      REFERENCES public.app_users (id)
      ON DELETE RESTRICT,

    CONSTRAINT contact_identity_doc_access_membership_fk
      FOREIGN KEY (organization_id, actor_membership_id)
      REFERENCES public.organization_memberships (organization_id, id)
      ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS ix_contact_identity_doc_access_org_contact_time
    ON public.contact_identity_document_access_events
       (organization_id, contact_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_contact_identity_doc_access_org_document_time
    ON public.contact_identity_document_access_events
       (organization_id, identity_document_id, created_at DESC)
    WHERE identity_document_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ix_contact_identity_doc_access_org_actor_time
    ON public.contact_identity_document_access_events
       (organization_id, actor_membership_id, created_at DESC);


CREATE OR REPLACE FUNCTION public.prevent_contact_identity_document_access_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Identity document access audit events are immutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_contact_identity_document_access_events_immutable
    ON public.contact_identity_document_access_events;

CREATE TRIGGER trg_contact_identity_document_access_events_immutable
    BEFORE UPDATE OR DELETE ON public.contact_identity_document_access_events
    FOR EACH ROW EXECUTE FUNCTION public.prevent_contact_identity_document_access_event_mutation();

DROP TRIGGER IF EXISTS trg_contact_identity_document_access_events_no_truncate
    ON public.contact_identity_document_access_events;

CREATE TRIGGER trg_contact_identity_document_access_events_no_truncate
    BEFORE TRUNCATE ON public.contact_identity_document_access_events
    FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_contact_identity_document_access_event_mutation();

COMMENT ON TABLE public.contact_identity_document_access_events IS
    'Append-only audit trail for sensitive identity-document operations. Never store document numbers, ciphertext, or raw request payloads in this table.';

COMMIT;
