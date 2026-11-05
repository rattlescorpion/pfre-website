-- PFRE property area units enhancement
-- Existing area values are already stored in square feet; this migration preserves them.
ALTER TABLE properties
  ALTER COLUMN carpet_area TYPE NUMERIC(12,2) USING carpet_area::NUMERIC(12,2),
  ALTER COLUMN built_up_area TYPE NUMERIC(12,2) USING built_up_area::NUMERIC(12,2);

ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS plot_area NUMERIC(12,2) NOT NULL DEFAULT 0;
