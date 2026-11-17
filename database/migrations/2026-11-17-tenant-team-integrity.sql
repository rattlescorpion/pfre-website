-- PFRE Universal SaaS: organisation-scoped team directory integrity.
-- Apply only to the Preview Neon project after testing on an isolated branch.
-- This migration deliberately changes global employee uniqueness to per-organisation uniqueness.

ALTER TABLE public.pfre_team_members
  DROP CONSTRAINT IF EXISTS pfre_team_members_employee_code_key;

DROP INDEX IF EXISTS public.pfre_team_members_email_unique;

CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_org_employee_code_unique
  ON public.pfre_team_members (organization_id, employee_code);

CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_org_email_unique
  ON public.pfre_team_members (organization_id, lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_org_id_id_unique
  ON public.pfre_team_members (organization_id, id);

ALTER TABLE public.contacts
  DROP CONSTRAINT IF EXISTS contacts_assigned_team_member_fk;

ALTER TABLE public.contacts
  ADD CONSTRAINT contacts_assigned_team_member_fk
  FOREIGN KEY (organization_id, assigned_team_member_id)
  REFERENCES public.pfre_team_members (organization_id, id)
  ON DELETE SET NULL (assigned_team_member_id);
