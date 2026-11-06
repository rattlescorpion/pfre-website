-- PFRE CRM lead follow-up scheduling and activity history.
-- Preparation only: do NOT execute this migration until the Neon schema change is approved.
-- Adds nullable follow-up scheduling and a separate append-only activity table.
-- Existing lead records and their current fields are preserved.
BEGIN;

DO $block$
BEGIN
  IF to_regclass('public.pfre_leads') IS NOT NULL THEN
    ALTER TABLE public.pfre_leads
      ADD COLUMN IF NOT EXISTS follow_up_at TIMESTAMPTZ;
    ALTER TABLE public.pfre_leads
      ADD COLUMN IF NOT EXISTS follow_up_note TEXT NOT NULL DEFAULT '';
  END IF;
END;
$block$;

CREATE TABLE IF NOT EXISTS public.pfre_lead_activities (
  id BIGSERIAL PRIMARY KEY,
  lead_id VARCHAR(64) NOT NULL,
  activity_type VARCHAR(40) NOT NULL DEFAULT 'note',
  details TEXT NOT NULL DEFAULT '',
  created_by_email VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_lead_activities_type_check
    CHECK (activity_type IN ('note', 'call', 'whatsapp', 'email', 'meeting', 'stage_change', 'follow_up_set', 'follow_up_completed'))
);

DO $block$
BEGIN
  IF to_regclass('public.pfre_leads') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_constraint
       WHERE conname = 'pfre_lead_activities_lead_fk'
         AND conrelid = 'public.pfre_lead_activities'::regclass
     ) THEN
    ALTER TABLE public.pfre_lead_activities
      ADD CONSTRAINT pfre_lead_activities_lead_fk
      FOREIGN KEY (lead_id)
      REFERENCES public.pfre_leads(id)
      ON DELETE CASCADE;
  END IF;
END;
$block$;

CREATE INDEX IF NOT EXISTS pfre_leads_follow_up_at_idx
  ON public.pfre_leads (follow_up_at)
  WHERE follow_up_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS pfre_lead_activities_lead_created_idx
  ON public.pfre_lead_activities (lead_id, created_at DESC);

COMMIT;
