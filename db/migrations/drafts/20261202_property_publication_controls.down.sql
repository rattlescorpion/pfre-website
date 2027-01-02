-- Rollback for 20261202_property_publication_controls.sql
-- Run only after disabling publication writes and confirming no published
-- state needs to be retained. This removes the publication audit history.

DROP TABLE IF EXISTS public.property_publication_events;
DROP INDEX IF EXISTS public.idx_properties_publication_feed;
ALTER TABLE public.properties
  DROP CONSTRAINT IF EXISTS properties_published_by_user_fk,
  DROP CONSTRAINT IF EXISTS properties_publication_status_check,
  DROP COLUMN IF EXISTS publication_updated_at,
  DROP COLUMN IF EXISTS unpublished_at,
  DROP COLUMN IF EXISTS published_by_user_id,
  DROP COLUMN IF EXISTS published_at,
  DROP COLUMN IF EXISTS publication_status;
