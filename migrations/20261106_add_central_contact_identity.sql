-- PFRE CRM: central contact identity and multi-role classifications.
-- Additive migration. Does not delete or rewrite existing contact/team records.
-- Run only against the isolated Preview Neon branch first.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist. Deploy the current contacts API once or create the contacts table before applying this migration.';
  END IF;

  IF to_regclass('public.pfre_team_members') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_team_members does not exist. Apply the PFRE team-directory migration first.';
  END IF;
END
$$;

-- One person may have multiple business roles (for example, owner and buyer).
CREATE TABLE IF NOT EXISTS public.pfre_contact_classifications (
  contact_id VARCHAR(64) NOT NULL,
  classification VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (contact_id, classification),
  CONSTRAINT pfre_contact_classifications_contact_fk
    FOREIGN KEY (contact_id)
    REFERENCES public.contacts(id)
    ON DELETE CASCADE,
  CONSTRAINT pfre_contact_classifications_type_check
    CHECK (classification IN (
      'lead',
      'owner',
      'buyer',
      'tenant',
      'landlord',
      'seller',
      'broker',
      'real_estate_agent',
      'employee',
      'manager',
      'vendor',
      'society',
      'professional',
      'partner',
      'other'
    ))
);

CREATE INDEX IF NOT EXISTS pfre_contact_classifications_type_idx
  ON public.pfre_contact_classifications (classification, contact_id);

-- Link an employee profile to the existing central contact record.
-- Nullable by design: existing team members remain intact until explicitly linked.
ALTER TABLE public.pfre_team_members
  ADD COLUMN IF NOT EXISTS contact_id VARCHAR(64);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'pfre_team_members_contact_fk'
      AND conrelid = 'public.pfre_team_members'::regclass
  ) THEN
    ALTER TABLE public.pfre_team_members
      ADD CONSTRAINT pfre_team_members_contact_fk
      FOREIGN KEY (contact_id)
      REFERENCES public.contacts(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_contact_unique
  ON public.pfre_team_members (contact_id)
  WHERE contact_id IS NOT NULL;

COMMIT;
