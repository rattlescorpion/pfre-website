-- Project inventory hierarchy: Project -> Building -> Wing -> Floor -> Unit series.
-- Additive and idempotent. Existing building, floor and configuration rows remain intact.
BEGIN;

ALTER TABLE public.project_buildings
  ADD COLUMN IF NOT EXISTS parent_building_id BIGINT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_buildings_parent_same_project_fk'
      AND conrelid = 'public.project_buildings'::regclass
  ) THEN
    ALTER TABLE public.project_buildings
      ADD CONSTRAINT project_buildings_parent_same_project_fk
      FOREIGN KEY (organization_id, project_id, parent_building_id)
      REFERENCES public.project_buildings (organization_id, project_id, id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_buildings_parent_not_self_ck'
      AND conrelid = 'public.project_buildings'::regclass
  ) THEN
    ALTER TABLE public.project_buildings
      ADD CONSTRAINT project_buildings_parent_not_self_ck
      CHECK (parent_building_id IS NULL OR parent_building_id <> id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_project_buildings_parent
  ON public.project_buildings (organization_id, project_id, parent_building_id)
  WHERE parent_building_id IS NOT NULL;

ALTER TABLE public.project_unit_configurations
  ADD COLUMN IF NOT EXISTS configuration_code VARCHAR(100),
  ADD COLUMN IF NOT EXISTS series_label VARCHAR(120),
  ADD COLUMN IF NOT EXISTS room_layout JSONB,
  ADD COLUMN IF NOT EXISTS planned_unit_count INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_unit_configs_planned_count_nonnegative_ck'
      AND conrelid = 'public.project_unit_configurations'::regclass
  ) THEN
    ALTER TABLE public.project_unit_configurations
      ADD CONSTRAINT project_unit_configs_planned_count_nonnegative_ck
      CHECK (planned_unit_count IS NULL OR planned_unit_count >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_project_unit_configs_series
  ON public.project_unit_configurations (organization_id, project_id, configuration_name, series_label);

COMMIT;
