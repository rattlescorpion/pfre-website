-- PFRE CRM: Centralized lead management foundation
-- Additive migration for the Neon PREVIEW branch only.
-- Does not delete or modify browser-local leads, contacts, or existing property data.
-- Run only after confirming the Neon SQL editor is connected to the Preview branch.

BEGIN;

CREATE TABLE IF NOT EXISTS public.pfre_crm_leads (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(254),
  intent VARCHAR(40) NOT NULL DEFAULT 'buy'
    CHECK (intent IN ('buy', 'rent', 'commercial', 'lease', 'legal', 'other')),
  locality VARCHAR(128),
  budget VARCHAR(128),
  stage VARCHAR(32) NOT NULL DEFAULT 'new'
    CHECK (stage IN ('new', 'contacted', 'visit_scheduled', 'negotiation', 'closed', 'lost')),
  source VARCHAR(80) NOT NULL DEFAULT 'manual',
  follow_up_at DATE,
  notes TEXT,
  assigned_team_member_id BIGINT,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ,
  legacy_payload JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS pfre_crm_leads_active_created_idx
  ON public.pfre_crm_leads (created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS pfre_crm_leads_active_stage_idx
  ON public.pfre_crm_leads (stage, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS pfre_crm_leads_phone_idx
  ON public.pfre_crm_leads (phone);

CREATE INDEX IF NOT EXISTS pfre_crm_leads_follow_up_idx
  ON public.pfre_crm_leads (follow_up_at)
  WHERE deleted_at IS NULL AND follow_up_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS pfre_crm_leads_assignee_idx
  ON public.pfre_crm_leads (assigned_team_member_id)
  WHERE deleted_at IS NULL;

-- Keep a durable, append-only history of lead changes.
CREATE TABLE IF NOT EXISTS public.pfre_crm_lead_activity (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id VARCHAR(64) NOT NULL,
  event_type VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  actor_email VARCHAR(254),
  event_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_crm_lead_activity_lead_fk
    FOREIGN KEY (lead_id) REFERENCES public.pfre_crm_leads(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS pfre_crm_lead_activity_lead_idx
  ON public.pfre_crm_lead_activity (lead_id, created_at DESC);

COMMIT;
