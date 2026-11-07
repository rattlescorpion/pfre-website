-- PFRE CRM: Family Tree foundation
-- Additive PostgreSQL migration. Preview branch only.
-- Creates a canonical person identity master and verified relationship records.
-- Does not modify or delete existing contacts or team-member records.
-- DO NOT execute until the Neon Preview branch is confirmed and reachable.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist. Deploy the contacts API/schema before applying this migration.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.persons (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id VARCHAR(64) UNIQUE,
  first_name VARCHAR(128) NOT NULL,
  middle_name VARCHAR(128),
  last_name VARCHAR(128),
  display_name VARCHAR(255) NOT NULL,
  gender VARCHAR(40),
  date_of_birth DATE,
  date_of_death DATE,
  marital_status VARCHAR(40),
  occupation VARCHAR(160),
  mobile VARCHAR(32),
  email VARCHAR(254),
  identity_status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (identity_status IN ('active', 'deceased', 'unknown')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT persons_contact_fk
    FOREIGN KEY (contact_id)
    REFERENCES public.contacts(id)
    ON DELETE SET NULL,
  CONSTRAINT persons_death_date_check
    CHECK (date_of_death IS NULL OR date_of_birth IS NULL OR date_of_death >= date_of_birth),
  CONSTRAINT persons_display_name_check
    CHECK (length(trim(display_name)) > 0)
);

CREATE INDEX IF NOT EXISTS persons_display_name_idx
  ON public.persons (lower(display_name));

CREATE INDEX IF NOT EXISTS persons_mobile_idx
  ON public.persons (mobile)
  WHERE mobile IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.family_relationships (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id BIGINT NOT NULL,
  related_person_id BIGINT NOT NULL,
  relationship_type VARCHAR(40) NOT NULL
    CHECK (relationship_type IN (
      'father', 'mother', 'husband', 'wife',
      'son', 'daughter', 'brother', 'sister',
      'grandfather', 'grandmother', 'grandson', 'granddaughter',
      'uncle', 'aunt', 'nephew', 'niece',
      'legal_heir', 'nominee', 'guardian', 'other'
    )),
  verification_status VARCHAR(20) NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'disputed', 'rejected')),
  valid_from DATE,
  valid_to DATE,
  source_document_type VARCHAR(100),
  source_document_reference VARCHAR(160),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT family_relationships_person_fk
    FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT,
  CONSTRAINT family_relationships_related_person_fk
    FOREIGN KEY (related_person_id) REFERENCES public.persons(id) ON DELETE RESTRICT,
  CONSTRAINT family_relationships_not_self
    CHECK (person_id <> related_person_id),
  CONSTRAINT family_relationships_dates_check
    CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);

CREATE UNIQUE INDEX IF NOT EXISTS family_relationships_unique_idx
  ON public.family_relationships (person_id, related_person_id, relationship_type, COALESCE(valid_from, DATE '0001-01-01'));

CREATE INDEX IF NOT EXISTS family_relationships_person_idx
  ON public.family_relationships (person_id);

CREATE INDEX IF NOT EXISTS family_relationships_related_person_idx
  ON public.family_relationships (related_person_id);

CREATE INDEX IF NOT EXISTS family_relationships_verification_idx
  ON public.family_relationships (verification_status);

COMMIT;
