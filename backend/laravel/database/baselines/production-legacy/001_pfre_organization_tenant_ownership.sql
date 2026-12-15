-- PFRE legacy Production baseline: establish tenant ownership without replacing legacy tables.
-- Execute only on a verified disposable rehearsal branch created from the actual PFRE Production baseline.
-- Do NOT run the Preview migration set or this baseline directly on Production.
-- Preconditions: public.contacts and public.properties are the legacy PFRE tables;
-- public.organizations is absent or already matches the canonical Omni organization contract.
-- This script preserves all legacy rows and IDs. It does not create or infer Projects.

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
        CHECK (status IN ('trial', 'active', 'suspended', 'closed'))
);

INSERT INTO public.organizations (name, legal_name, slug, status)
VALUES (
    'Property Finder Real Estate',
    'Property Finder Real Estate',
    'property-finder-real-estate',
    'active'
)
ON CONFLICT (slug) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.organizations
        WHERE slug = 'property-finder-real-estate'
          AND name = 'Property Finder Real Estate'
          AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'PFRE organization slug exists with unexpected identity/status';
    END IF;
END
$$;

ALTER TABLE public.contacts
    ADD COLUMN IF NOT EXISTS organization_id uuid;

ALTER TABLE public.properties
    ADD COLUMN IF NOT EXISTS organization_id uuid;

-- Optional Project 360 link: intentionally NULL for legacy listings until verified.
ALTER TABLE public.properties
    ADD COLUMN IF NOT EXISTS project_id varchar(255);

UPDATE public.contacts
SET organization_id = (
    SELECT id FROM public.organizations
    WHERE slug = 'property-finder-real-estate'
)
WHERE organization_id IS NULL;

UPDATE public.properties
SET organization_id = (
    SELECT id FROM public.organizations
    WHERE slug = 'property-finder-real-estate'
)
WHERE organization_id IS NULL;

ALTER TABLE public.contacts
    ALTER COLUMN organization_id SET NOT NULL;

ALTER TABLE public.properties
    ALTER COLUMN organization_id SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_contacts_organization_id'
          AND conrelid = 'public.contacts'::regclass
    ) THEN
        ALTER TABLE public.contacts
            ADD CONSTRAINT fk_contacts_organization_id
            FOREIGN KEY (organization_id)
            REFERENCES public.organizations(id)
            ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_properties_organization_id'
          AND conrelid = 'public.properties'::regclass
    ) THEN
        ALTER TABLE public.properties
            ADD CONSTRAINT fk_properties_organization_id
            FOREIGN KEY (organization_id)
            REFERENCES public.organizations(id)
            ON DELETE RESTRICT;
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS contacts_organization_id_idx
    ON public.contacts (organization_id);

CREATE INDEX IF NOT EXISTS properties_organization_id_idx
    ON public.properties (organization_id);

COMMENT ON COLUMN public.properties.project_id IS
    'Optional canonical Omni Project 360 relationship; NULL until a verified project mapping exists';

COMMIT;
