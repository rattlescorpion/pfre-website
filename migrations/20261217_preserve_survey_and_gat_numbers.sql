-- Preserve the legacy API distinction between Survey Number and Gat Number.
-- Existing combined values remain available for backward-compatible reads.
ALTER TABLE public.project_land_parcels
  ADD COLUMN IF NOT EXISTS survey_number VARCHAR(150),
  ADD COLUMN IF NOT EXISTS gat_number VARCHAR(150);
