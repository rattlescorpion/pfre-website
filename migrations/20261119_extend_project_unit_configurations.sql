-- Exact project unit configuration details.
-- Additive and idempotent: existing configuration records are preserved.
BEGIN;

ALTER TABLE project_configurations
  ADD COLUMN IF NOT EXISTS building_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS wing VARCHAR(100),
  ADD COLUMN IF NOT EXISTS floor_number INTEGER,
  ADD COLUMN IF NOT EXISTS floor_label VARCHAR(80),
  ADD COLUMN IF NOT EXISTS unit_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS price NUMERIC(16, 2),
  ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS availability_status VARCHAR(20) NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) NOT NULL DEFAULT 'unverified';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_configurations_availability_check'
      AND conrelid = 'project_configurations'::regclass) THEN
    ALTER TABLE project_configurations
      ADD CONSTRAINT project_configurations_availability_check
      CHECK (availability_status IN ('available', 'booked', 'sold', 'on_hold'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_configurations_verification_check'
      AND conrelid = 'project_configurations'::regclass) THEN
    ALTER TABLE project_configurations
      ADD CONSTRAINT project_configurations_verification_check
      CHECK (verification_status IN ('verified', 'unverified'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_configurations_price_nonnegative_check'
      AND conrelid = 'project_configurations'::regclass) THEN
    ALTER TABLE project_configurations
      ADD CONSTRAINT project_configurations_price_nonnegative_check
      CHECK (price IS NULL OR price >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS project_configurations_availability_idx
  ON project_configurations (project_id, availability_status);

CREATE INDEX IF NOT EXISTS project_configurations_building_wing_idx
  ON project_configurations (project_id, building_name, wing);

COMMIT;
