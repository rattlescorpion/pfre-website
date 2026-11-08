-- PFRE shared site inspection visits.
-- Additive migration for the isolated Neon PREVIEW database only.
-- Requires the existing central team directory and CRM leads tables.
-- Does not migrate or import browser localStorage sample appointments.
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.pfre_team_members') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_team_members does not exist.';
  END IF;
  IF to_regclass('public.pfre_crm_leads') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_crm_leads does not exist. Apply the CRM leads migration first.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.pfre_crm_site_visits (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lead_id VARCHAR(64),
  team_member_id BIGINT NOT NULL,
  client_name VARCHAR(255) NOT NULL,
  client_phone VARCHAR(32) NOT NULL DEFAULT '',
  property_title VARCHAR(255) NOT NULL,
  locality VARCHAR(128) NOT NULL DEFAULT '',
  visit_date DATE NOT NULL,
  visit_time TIME NOT NULL,
  intent VARCHAR(40) NOT NULL DEFAULT 'buy'
    CHECK (intent IN ('buy','rent','commercial','lease','legal','other')),
  status VARCHAR(24) NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('pending','confirmed','completed','rescheduled','cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_crm_site_visits_lead_fk
    FOREIGN KEY (lead_id) REFERENCES public.pfre_crm_leads(id) ON DELETE SET NULL,
  CONSTRAINT pfre_crm_site_visits_member_fk
    FOREIGN KEY (team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS pfre_crm_site_visits_date_idx
  ON public.pfre_crm_site_visits (visit_date, visit_time);
CREATE INDEX IF NOT EXISTS pfre_crm_site_visits_member_date_idx
  ON public.pfre_crm_site_visits (team_member_id, visit_date);
CREATE INDEX IF NOT EXISTS pfre_crm_site_visits_lead_idx
  ON public.pfre_crm_site_visits (lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pfre_crm_site_visits_status_idx
  ON public.pfre_crm_site_visits (status, visit_date);

COMMIT;
