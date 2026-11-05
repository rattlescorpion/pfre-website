-- PFRE lead ownership link.
-- Keeps the existing assigned_to text intact while adding a verified team-member reference.
-- Safe to run before or after pfre_leads is created; no lead rows are deleted or reassigned.
BEGIN;

ALTER TABLE IF EXISTS public.pfre_leads
  ADD COLUMN IF NOT EXISTS assigned_team_member_id BIGINT;

DO $block$
BEGIN
  IF to_regclass('public.pfre_leads') IS NOT NULL
     AND to_regclass('public.pfre_team_members') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_constraint
       WHERE conname = 'pfre_leads_assigned_team_member_fk'
         AND conrelid = 'public.pfre_leads'::regclass
     ) THEN
    ALTER TABLE public.pfre_leads
      ADD CONSTRAINT pfre_leads_assigned_team_member_fk
      FOREIGN KEY (assigned_team_member_id)
      REFERENCES public.pfre_team_members(id)
      ON DELETE SET NULL;
  END IF;
END;
$block$;

DO $block$
BEGIN
  IF to_regclass('public.pfre_leads') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS pfre_leads_assigned_team_member_id_idx
      ON public.pfre_leads (assigned_team_member_id);
  END IF;
END;
$block$;

COMMIT;
