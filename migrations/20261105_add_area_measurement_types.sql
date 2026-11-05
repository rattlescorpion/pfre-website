-- PFRE: independent area measurement fields
-- Existing carpet_area remains the legacy RERA carpet-area value.
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS usable_area NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mofa_area NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS builder_area NUMERIC(12,2) NOT NULL DEFAULT 0;
