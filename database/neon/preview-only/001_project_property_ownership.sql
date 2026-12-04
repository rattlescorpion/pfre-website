-- PFRE Preview-only additive migration draft
-- DO NOT RUN AGAINST PRODUCTION.
-- Target: Neon public schema, initially disposable branch only.
-- This script is intentionally not in Laravel's auto-run migrations directory.
-- Preflight audit (2026-11-19) on branch br-jolly-morning-bev7eorj:
-- project_buildings invalid parents: 0
-- project_floors invalid parents: 0
-- project_unit_configurations invalid project/building/floor parents: 0
-- projects/buildings/floors/unit configurations: 0 rows on this Preview clone
-- properties: 2 rows; contacts: 5 rows
-- Existing property/contact rows are not backfilled or changed.

BEGIN;

-- Candidate keys allow organization-aware foreign keys even though the
-- existing primary keys are globally unique IDs.
CREATE UNIQUE INDEX IF NOT EXISTS ux_projects_org_id
    ON public.projects (organization_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_project_buildings_org_id
    ON public.project_buildings (organization_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_project_buildings_org_project_id
    ON public.project_buildings (organization_id, project_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_project_floors_org_building_id
    ON public.project_floors (organization_id, building_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_project_unit_configs_org_project_id
    ON public.project_unit_configurations (organization_id, project_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_properties_org_id
    ON public.properties (organization_id, id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_contacts_org_id
    ON public.contacts (organization_id, id);

-- Optional project/unit references preserve standalone property records.
ALTER TABLE public.properties
    ADD COLUMN IF NOT EXISTS project_id character varying,
    ADD COLUMN IF NOT EXISTS building_id bigint,
    ADD COLUMN IF NOT EXISTS floor_id bigint,
    ADD COLUMN IF NOT EXISTS unit_configuration_id bigint,
    ADD COLUMN IF NOT EXISTS flat_number character varying;

-- Existing parent-child links are strengthened with tenant-aware constraints.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_buildings'::regclass AND conname = 'project_buildings_org_project_fk') THEN
        ALTER TABLE public.project_buildings
            ADD CONSTRAINT project_buildings_org_project_fk
            FOREIGN KEY (organization_id, project_id)
            REFERENCES public.projects (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_floors'::regclass AND conname = 'project_floors_org_building_fk') THEN
        ALTER TABLE public.project_floors
            ADD CONSTRAINT project_floors_org_building_fk
            FOREIGN KEY (organization_id, building_id)
            REFERENCES public.project_buildings (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_unit_configurations'::regclass AND conname = 'project_unit_configs_org_project_fk') THEN
        ALTER TABLE public.project_unit_configurations
            ADD CONSTRAINT project_unit_configs_org_project_fk
            FOREIGN KEY (organization_id, project_id)
            REFERENCES public.projects (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_unit_configurations'::regclass AND conname = 'project_unit_configs_org_building_fk') THEN
        ALTER TABLE public.project_unit_configurations
            ADD CONSTRAINT project_unit_configs_org_building_fk
            FOREIGN KEY (organization_id, project_id, building_id)
            REFERENCES public.project_buildings (organization_id, project_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_unit_configurations'::regclass AND conname = 'project_unit_configs_org_floor_fk') THEN
        ALTER TABLE public.project_unit_configurations
            ADD CONSTRAINT project_unit_configs_org_floor_fk
            FOREIGN KEY (organization_id, building_id, floor_id)
            REFERENCES public.project_floors (organization_id, building_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_org_project_fk') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_org_project_fk
            FOREIGN KEY (organization_id, project_id)
            REFERENCES public.projects (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_org_project_building_fk') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_org_project_building_fk
            FOREIGN KEY (organization_id, project_id, building_id)
            REFERENCES public.project_buildings (organization_id, project_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_org_building_floor_fk') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_org_building_floor_fk
            FOREIGN KEY (organization_id, building_id, floor_id)
            REFERENCES public.project_floors (organization_id, building_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_org_project_unit_config_fk') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_org_project_unit_config_fk
            FOREIGN KEY (organization_id, project_id, unit_configuration_id)
            REFERENCES public.project_unit_configurations (organization_id, project_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.project_unit_configurations'::regclass AND conname = 'project_unit_configs_floor_requires_building_ck') THEN
        ALTER TABLE public.project_unit_configurations
            ADD CONSTRAINT project_unit_configs_floor_requires_building_ck
            CHECK (floor_id IS NULL OR building_id IS NOT NULL) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_building_requires_project_ck') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_building_requires_project_ck
            CHECK (building_id IS NULL OR project_id IS NOT NULL) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_floor_requires_building_ck') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_floor_requires_building_ck
            CHECK (floor_id IS NULL OR building_id IS NOT NULL) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.properties'::regclass AND conname = 'properties_unit_config_requires_project_ck') THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT properties_unit_config_requires_project_ck
            CHECK (unit_configuration_id IS NULL OR project_id IS NOT NULL) NOT VALID;
    END IF;
END $$;

-- Historical many-to-many property/contact relationship. A property may have
-- multiple owners; a contact may be linked to many properties.
CREATE TABLE IF NOT EXISTS public.property_contact_links (
    id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    organization_id uuid NOT NULL,
    property_id character varying NOT NULL,
    contact_id character varying NOT NULL,
    relationship_type character varying(64) NOT NULL,
    ownership_percentage numeric(7,4),
    is_primary boolean NOT NULL DEFAULT false,
    valid_from date,
    valid_to date,
    verification_status character varying(40) NOT NULL DEFAULT 'unverified',
    source_reference character varying(255),
    notes text,
    created_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at timestamp with time zone
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.property_contact_links'::regclass AND conname = 'property_contact_links_org_property_fk') THEN
        ALTER TABLE public.property_contact_links
            ADD CONSTRAINT property_contact_links_org_property_fk
            FOREIGN KEY (organization_id, property_id)
            REFERENCES public.properties (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.property_contact_links'::regclass AND conname = 'property_contact_links_org_contact_fk') THEN
        ALTER TABLE public.property_contact_links
            ADD CONSTRAINT property_contact_links_org_contact_fk
            FOREIGN KEY (organization_id, contact_id)
            REFERENCES public.contacts (organization_id, id)
            ON DELETE RESTRICT NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.property_contact_links'::regclass AND conname = 'property_contact_links_ownership_pct_ck') THEN
        ALTER TABLE public.property_contact_links
            ADD CONSTRAINT property_contact_links_ownership_pct_ck
            CHECK (ownership_percentage IS NULL OR (ownership_percentage >= 0 AND ownership_percentage <= 100)) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.property_contact_links'::regclass AND conname = 'property_contact_links_valid_dates_ck') THEN
        ALTER TABLE public.property_contact_links
            ADD CONSTRAINT property_contact_links_valid_dates_ck
            CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from) NOT VALID;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_properties_org_project
    ON public.properties (organization_id, project_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_building
    ON public.properties (organization_id, building_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_floor
    ON public.properties (organization_id, floor_id);
CREATE INDEX IF NOT EXISTS ix_properties_org_unit_config
    ON public.properties (organization_id, unit_configuration_id);

CREATE INDEX IF NOT EXISTS ix_property_contact_links_org_property_active
    ON public.property_contact_links (organization_id, property_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_property_contact_links_org_contact
    ON public.property_contact_links (organization_id, contact_id);

-- Validate constraints only after all DDL is present. The preflight audit above
-- found no invalid existing parent-child rows on this empty project-data clone.
ALTER TABLE public.project_buildings VALIDATE CONSTRAINT project_buildings_org_project_fk;
ALTER TABLE public.project_floors VALIDATE CONSTRAINT project_floors_org_building_fk;
ALTER TABLE public.project_unit_configurations VALIDATE CONSTRAINT project_unit_configs_org_project_fk;
ALTER TABLE public.project_unit_configurations VALIDATE CONSTRAINT project_unit_configs_org_building_fk;
ALTER TABLE public.project_unit_configurations VALIDATE CONSTRAINT project_unit_configs_org_floor_fk;
ALTER TABLE public.project_unit_configurations VALIDATE CONSTRAINT project_unit_configs_floor_requires_building_ck;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_org_project_fk;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_org_project_building_fk;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_org_building_floor_fk;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_org_project_unit_config_fk;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_building_requires_project_ck;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_floor_requires_building_ck;
ALTER TABLE public.properties VALIDATE CONSTRAINT properties_unit_config_requires_project_ck;
ALTER TABLE public.property_contact_links VALIDATE CONSTRAINT property_contact_links_org_property_fk;
ALTER TABLE public.property_contact_links VALIDATE CONSTRAINT property_contact_links_org_contact_fk;
ALTER TABLE public.property_contact_links VALIDATE CONSTRAINT property_contact_links_ownership_pct_ck;
ALTER TABLE public.property_contact_links VALIDATE CONSTRAINT property_contact_links_valid_dates_ck;

COMMIT;

-- Application-level rule still required:
-- if a selected unit configuration has building_id/floor_id populated, it must
-- match the property's building_id/floor_id. Project-level configurations with
-- null building_id/floor_id remain valid.
-- No historical ownership rows or property/project links are auto-backfilled.
