-- PFRE central team directory. Additive and safe to run more than once.
-- Creates the directory and links contacts if the contacts table exists.
-- Does not modify property inventory or existing contact values.

BEGIN;

CREATE TABLE IF NOT EXISTS public.pfre_team_members (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employee_code VARCHAR(40) NOT NULL UNIQUE,
    full_name VARCHAR(180) NOT NULL,
    email VARCHAR(254),
    phone VARCHAR(32),
    job_title VARCHAR(120),
    department VARCHAR(120),
    role_key VARCHAR(40) NOT NULL DEFAULT 'team_member',
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive')),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(254),
    updated_by VARCHAR(254)
);

CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_email_unique
    ON public.pfre_team_members (LOWER(BTRIM(email)))
    WHERE email IS NOT NULL AND BTRIM(email) <> '';

CREATE INDEX IF NOT EXISTS pfre_team_members_active_name_idx
    ON public.pfre_team_members (status, full_name);

DO $$
BEGIN
    IF to_regclass('public.contacts') IS NOT NULL THEN
        ALTER TABLE public.contacts
            ADD COLUMN IF NOT EXISTS assigned_team_member_id BIGINT;

        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = 'contacts_assigned_team_member_fk'
              AND conrelid = 'public.contacts'::regclass
        ) THEN
            ALTER TABLE public.contacts
                ADD CONSTRAINT contacts_assigned_team_member_fk
                FOREIGN KEY (assigned_team_member_id)
                REFERENCES public.pfre_team_members(id)
                ON DELETE SET NULL;
        END IF;

        CREATE INDEX IF NOT EXISTS idx_contacts_assigned_team_member_id
            ON public.contacts (assigned_team_member_id);
    END IF;
END
$$;

COMMIT;
