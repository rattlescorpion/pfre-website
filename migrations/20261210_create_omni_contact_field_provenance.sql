-- Omni 360 Contact Field Provenance
-- Stores source attribution and a one-way value digest only; never stores imported plaintext.
-- Apply to Neon Preview first. Production requires a separate reviewed release migration.

CREATE TABLE IF NOT EXISTS public.omni_contact_field_provenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id varchar(64) NOT NULL,
  field_path varchar(255) NOT NULL,
  source_type varchar(80) NOT NULL,
  source_batch_id uuid NOT NULL,
  source_item_id uuid NOT NULL,
  source_value_sha256 char(64) NOT NULL,
  verification_status varchar(24) NOT NULL DEFAULT 'unverified',
  recorded_by_user_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT omni_contact_field_provenance_org_fk
    FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT,
  CONSTRAINT omni_contact_field_provenance_contact_fk
    FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.contacts(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT omni_contact_field_provenance_batch_fk
    FOREIGN KEY (organization_id, source_batch_id)
    REFERENCES public.omni_import_batches(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT omni_contact_field_provenance_item_fk
    FOREIGN KEY (organization_id, source_item_id)
    REFERENCES public.omni_import_items(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT omni_contact_field_provenance_actor_fk
    FOREIGN KEY (recorded_by_user_id)
    REFERENCES public.app_users(id) ON DELETE SET NULL,
  CONSTRAINT omni_contact_field_provenance_hash_check
    CHECK (source_value_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT omni_contact_field_provenance_status_check
    CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  CONSTRAINT omni_contact_field_provenance_source_type_check
    CHECK (source_type IN ('android_contacts_vcf', 'personal_whatsapp_export', 'whatsapp_business_cloud')),
  CONSTRAINT omni_contact_field_provenance_unique_source_field
    UNIQUE (organization_id, source_item_id, field_path)
);

CREATE INDEX IF NOT EXISTS omni_contact_field_provenance_contact_idx
  ON public.omni_contact_field_provenance (organization_id, contact_id, created_at DESC);

CREATE INDEX IF NOT EXISTS omni_contact_field_provenance_batch_idx
  ON public.omni_contact_field_provenance (organization_id, source_batch_id, source_item_id);
