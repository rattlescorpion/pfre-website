-- PFRE property classification metadata.
-- Additive only: existing property records are preserved and receive safe defaults.
-- Review before running manually in the Neon SQL Editor.

BEGIN;

ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS property_type VARCHAR(150) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS property_category VARCHAR(150) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS authority_name VARCHAR(150) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS authority_details TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS furnishing VARCHAR(150) NOT NULL DEFAULT '';

COMMIT;
