-- Stage 2: additive Production legacy -> canonical Omni compatibility expansion.
-- Execute ONLY on a disposable child branch cloned from the verified legacy Production baseline.
-- Preserves original contacts/properties tables, primary keys, and all existing source fields.
-- Does not create Project/building/floor/unit records or assign any project relationships.
-- Existing legacy listing rows receive publication_status='draft'. The public website's curated
-- data/properties.json remains its current source; explicit publication is required for DB feed rows.
-- Do not apply this SQL directly to Production.

BEGIN;

CREATE TABLE IF NOT EXISTS public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name varchar(255) NOT NULL,
    legal_name varchar(255),
    slug varchar(255) NOT NULL UNIQUE,
    status varchar(32) NOT NULL DEFAULT 'trial',
    country_code char(2) NOT NULL DEFAULT 'IN',
    default_currency char(3) NOT NULL DEFAULT 'INR',
    timezone varchar(64) NOT NULL DEFAULT 'Asia/Kolkata',
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT organizations_status_check
      CHECK (status IN ('trial','active','suspended','closed'))
);

INSERT INTO public.organizations (name, legal_name, slug, status)
VALUES ('Property Finder Real Estate','Property Finder Real Estate','property-finder-real-estate','active')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS assigned_team_member_id bigint,
  ADD COLUMN IF NOT EXISTS life_status varchar(16) NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS death_date date,
  ADD COLUMN IF NOT EXISTS organization_id uuid,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

ALTER TABLE public.contacts
  ALTER COLUMN primary_phone SET DEFAULT '',
  ALTER COLUMN contact_type SET DEFAULT 'Buyer',
  ALTER COLUMN city SET DEFAULT 'Mumbai',
  ALTER COLUMN vip_starred SET DEFAULT false,
  ALTER COLUMN raw_json SET DEFAULT '{}'::jsonb;

UPDATE public.contacts
SET organization_id = (SELECT id FROM public.organizations WHERE slug='property-finder-real-estate')
WHERE organization_id IS NULL;

ALTER TABLE public.contacts
  ALTER COLUMN organization_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_contacts_organization_id' AND conrelid='public.contacts'::regclass) THEN
    ALTER TABLE public.contacts
      ADD CONSTRAINT fk_contacts_organization_id
      FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_contacts_organization_id ON public.contacts (organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_contacts_org_id ON public.contacts (organization_id, id);

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS organization_id uuid,
  ADD COLUMN IF NOT EXISTS project_id varchar,
  ADD COLUMN IF NOT EXISTS building_id bigint,
  ADD COLUMN IF NOT EXISTS floor_id bigint,
  ADD COLUMN IF NOT EXISTS unit_configuration_id bigint,
  ADD COLUMN IF NOT EXISTS flat_number varchar,
  ADD COLUMN IF NOT EXISTS rental_arrangement varchar(32) NOT NULL DEFAULT 'standard_rent',
  ADD COLUMN IF NOT EXISTS plot_area numeric(12,2),
  ADD COLUMN IF NOT EXISTS usable_area numeric(12,2),
  ADD COLUMN IF NOT EXISTS mofa_area numeric(12,2),
  ADD COLUMN IF NOT EXISTS builder_area numeric(12,2),
  ADD COLUMN IF NOT EXISTS super_built_up_area numeric(12,2),
  ADD COLUMN IF NOT EXISTS water_availability varchar(24) DEFAULT 'Not specified',
  ADD COLUMN IF NOT EXISTS water_frequency varchar(32) DEFAULT '',
  ADD COLUMN IF NOT EXISTS water_timing varchar(500) DEFAULT '',
  ADD COLUMN IF NOT EXISTS publication_status varchar(16) NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS published_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS unpublished_at timestamptz,
  ADD COLUMN IF NOT EXISTS publication_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS district varchar(80),
  ADD COLUMN IF NOT EXISTS taluka varchar(160),
  ADD COLUMN IF NOT EXISTS village varchar(160);

ALTER TABLE public.properties
  ALTER COLUMN carpet_area TYPE numeric(12,2) USING carpet_area::numeric,
  ALTER COLUMN built_up_area TYPE numeric(12,2) USING built_up_area::numeric,
  ALTER COLUMN bhk SET DEFAULT 2,
  ALTER COLUMN price_numeric SET DEFAULT 0,
  ALTER COLUMN carpet_area SET DEFAULT 0,
  ALTER COLUMN built_up_area SET DEFAULT 0,
  ALTER COLUMN plot_area SET DEFAULT 0,
  ALTER COLUMN usable_area SET DEFAULT 0,
  ALTER COLUMN mofa_area SET DEFAULT 0,
  ALTER COLUMN builder_area SET DEFAULT 0,
  ALTER COLUMN super_built_up_area SET DEFAULT 0,
  ALTER COLUMN area_type SET DEFAULT 'carpet',
  ALTER COLUMN security_deposit_display SET DEFAULT '',
  ALTER COLUMN brokerage_display SET DEFAULT '',
  ALTER COLUMN bathrooms SET DEFAULT 2,
  ALTER COLUMN featured SET DEFAULT false,
  ALTER COLUMN images SET DEFAULT '[]'::jsonb,
  ALTER COLUMN amenities SET DEFAULT '[]'::jsonb,
  ALTER COLUMN property_type SET DEFAULT '',
  ALTER COLUMN property_category SET DEFAULT '',
  ALTER COLUMN authority_name SET DEFAULT '',
  ALTER COLUMN authority_details SET DEFAULT '',
  ALTER COLUMN furnishing SET DEFAULT '',
  ALTER COLUMN rental_arrangement SET DEFAULT 'standard_rent';

UPDATE public.properties
SET organization_id = (SELECT id FROM public.organizations WHERE slug='property-finder-real-estate')
WHERE organization_id IS NULL;

ALTER TABLE public.properties
  ALTER COLUMN organization_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_properties_organization_id' AND conrelid='public.properties'::regclass) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT fk_properties_organization_id
      FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='properties_publication_status_check' AND conrelid='public.properties'::regclass) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_publication_status_check
      CHECK (publication_status IN ('draft','published','unpublished'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_properties_organization_id ON public.properties (organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_properties_org_id ON public.properties (organization_id, id);
CREATE INDEX IF NOT EXISTS ix_properties_org_project ON public.properties (organization_id, project_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_building ON public.properties (organization_id, building_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_floor ON public.properties (organization_id, floor_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_unit_config ON public.properties (organization_id, unit_configuration_id);
CREATE INDEX IF NOT EXISTS idx_properties_publication_feed
  ON public.properties (organization_id, created_at DESC)
  WHERE publication_status='published' AND is_deleted=false;

COMMENT ON COLUMN public.properties.project_id IS
  'Optional canonical Omni Project 360 relationship; NULL until a verified project mapping exists';
COMMENT ON COLUMN public.properties.publication_status IS
  'Explicit public catalogue state. Legacy DB rows start draft; publish only through authorized publication workflow.';
COMMENT ON COLUMN public.contacts.pan_number IS
  'Restricted identity field; exclude from ordinary Contact 360 list/detail/timeline responses.';

COMMIT;
