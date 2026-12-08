-- Omni 360° controlled import staging.
-- Additive only: canonical contacts and existing CRM records are not modified.
-- Raw imported content must be application-encrypted before persistence.
CREATE TABLE IF NOT EXISTS public.omni_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  source_type varchar(40) NOT NULL CHECK (source_type IN ('android_contacts_vcf','personal_whatsapp_export','whatsapp_business_cloud')),
  status varchar(24) NOT NULL DEFAULT 'staged' CHECK (status IN ('staged','processing','ready_for_review','partially_approved','completed','rejected','failed')),
  initiated_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  source_file_name varchar(255) NULL,
  source_file_sha256 char(64) NULL,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  item_count integer NOT NULL DEFAULT 0 CHECK (item_count >= 0),
  approved_count integer NOT NULL DEFAULT 0 CHECK (approved_count >= 0),
  rejected_count integer NOT NULL DEFAULT 0 CHECK (rejected_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  UNIQUE (organization_id, id)
);
-- Contacts.id is the canonical primary key. Add the organisation/id candidate key
-- required by tenant-scoped composite foreign keys below; this is logically
-- redundant with the primary key but lets Postgres enforce organisation linkage.
CREATE UNIQUE INDEX IF NOT EXISTS ux_contacts_organization_id_id
  ON public.contacts (organization_id, id);

CREATE INDEX IF NOT EXISTS idx_omni_import_batches_org_status_created
  ON public.omni_import_batches (organization_id, status, created_at DESC);
CREATE TABLE IF NOT EXISTS public.omni_import_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  source_item_type varchar(32) NOT NULL CHECK (source_item_type IN ('contact','conversation','message','delivery_event')),
  source_item_key_hash char(64) NULL,
  item_fingerprint char(64) NOT NULL,
  -- Ciphertext only. Never persist raw VCF/chat/webhook payloads as plaintext JSON.
  encrypted_payload bytea NULL,
  encryption_key_version varchar(80) NULL,
  safe_preview jsonb NOT NULL DEFAULT '{}'::jsonb,
  validation_status varchar(24) NOT NULL DEFAULT 'valid' CHECK (validation_status IN ('valid','warning','invalid')),
  review_status varchar(24) NOT NULL DEFAULT 'staged' CHECK (review_status IN ('staged','needs_review','approved','rejected','committed','failed')),
  candidate_contact_ids varchar(64)[] NOT NULL DEFAULT ARRAY[]::varchar(64)[],
  match_signals jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_contact_id varchar(64) NULL,
  reviewed_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz NULL,
  review_note text NULL,
  committed_at timestamptz NULL,
  failure_code varchar(80) NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, batch_id)
    REFERENCES public.omni_import_batches (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, resolved_contact_id)
    REFERENCES public.contacts (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_omni_import_items_batch_review
  ON public.omni_import_items (organization_id, batch_id, review_status, created_at);
CREATE INDEX IF NOT EXISTS idx_omni_import_items_contact
  ON public.omni_import_items (organization_id, resolved_contact_id)
  WHERE resolved_contact_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_omni_import_items_idempotency
  ON public.omni_import_items (organization_id, batch_id, item_fingerprint);
CREATE TABLE IF NOT EXISTS public.omni_source_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id varchar(64) NOT NULL,
  source_type varchar(40) NOT NULL CHECK (source_type IN ('android_contacts_vcf','personal_whatsapp_export','whatsapp_business_cloud')),
  source_account_key varchar(120) NOT NULL,
  source_identity_hash char(64) NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_from_batch_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, source_type, source_account_key, source_identity_hash),
  FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.contacts (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, created_from_batch_id)
    REFERENCES public.omni_import_batches (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_omni_source_identities_contact
  ON public.omni_source_identities (organization_id, contact_id);
CREATE TABLE IF NOT EXISTS public.omni_import_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  batch_id uuid NULL,
  item_id uuid NULL,
  actor_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  event_type varchar(40) NOT NULL CHECK (event_type IN ('batch_created','item_staged','item_approved','item_rejected','item_edited','item_committed','merge_approved','merge_reversed','batch_completed','batch_failed')),
  event_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, batch_id)
    REFERENCES public.omni_import_batches (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, item_id)
    REFERENCES public.omni_import_items (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_omni_import_audit_org_time
  ON public.omni_import_audit_events (organization_id, created_at DESC);

-- Field-level lineage for values created by controlled imports.
-- Store hashes rather than a second plaintext copy of imported personal data.
CREATE TABLE IF NOT EXISTS public.omni_contact_field_provenance (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id varchar(64) NOT NULL,
  field_path varchar(160) NOT NULL,
  source_type varchar(40) NOT NULL CHECK (source_type IN ('android_contacts_vcf','personal_whatsapp_export','whatsapp_business_cloud')),
  source_batch_id uuid NOT NULL,
  source_item_id uuid NOT NULL,
  source_value_sha256 char(64) NOT NULL,
  verification_status varchar(24) NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified','verified','rejected')),
  recorded_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.contacts (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, source_batch_id)
    REFERENCES public.omni_import_batches (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, source_item_id)
    REFERENCES public.omni_import_items (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_omni_contact_field_provenance_contact
  ON public.omni_contact_field_provenance (organization_id, contact_id, field_path, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_omni_contact_field_provenance_source
  ON public.omni_contact_field_provenance (organization_id, source_batch_id, source_item_id);
