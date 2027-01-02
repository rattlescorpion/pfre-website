-- PFRE property publication controls
-- Safe additive migration. Existing database listings are intentionally private:
-- the new column defaults every legacy row to 'draft'.
-- Apply only after the Preview schema/data backup and migration review.

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS publication_status varchar(16) NOT NULL DEFAULT 'draft';

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS unpublished_at timestamptz,
  ADD COLUMN IF NOT EXISTS publication_updated_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'properties_publication_status_check'
      AND conrelid = 'public.properties'::regclass
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_publication_status_check
      CHECK (publication_status IN ('draft', 'published', 'unpublished'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'properties_published_by_user_fk'
      AND conrelid = 'public.properties'::regclass
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_published_by_user_fk
      FOREIGN KEY (published_by_user_id)
      REFERENCES public.app_users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_properties_publication_feed
  ON public.properties (organization_id, created_at DESC)
  WHERE publication_status = 'published' AND is_deleted = FALSE;

CREATE TABLE IF NOT EXISTS public.property_publication_events (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  property_id varchar(64) NOT NULL,
  actor_user_id uuid REFERENCES public.app_users(id) ON DELETE SET NULL,
  previous_status varchar(16),
  new_status varchar(16) NOT NULL
    CHECK (new_status IN ('draft', 'published', 'unpublished')),
  event_type varchar(24) NOT NULL
    CHECK (event_type IN ('published', 'unpublished', 'returned_to_draft')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_property_publication_events_property
  ON public.property_publication_events (organization_id, property_id, created_at DESC);

-- This migration does not publish any existing listing.
