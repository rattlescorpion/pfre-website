-- PFRE HRMS foundation: professional credentials, commission plans, attendance and targets.
-- Additive migration for the isolated Neon PREVIEW database only.
-- Drafted 2026-11-08. Do NOT run against Production.
-- Does not alter pfre_team_members, contacts, leads, properties or transactions.
-- Performance actuals should be derived from CRM/transaction records; this migration stores targets only.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.pfre_team_members') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_team_members does not exist. Apply the existing team-directory migration first.';
  END IF;
END
$$;

-- Professional registrations and credentials. A person may hold multiple credentials.
-- MahaRERA training/exam status is distinct from an issued MahaRERA registration number.
CREATE TABLE IF NOT EXISTS public.pfre_hrms_professional_credentials (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL,
  credential_type VARCHAR(50) NOT NULL
    CHECK (credential_type IN ('maharera_agent', 'maharera_training', 'other_professional')),
  registration_number VARCHAR(120),
  issuing_authority VARCHAR(180),
  credential_status VARCHAR(32) NOT NULL DEFAULT 'not_started'
    CHECK (credential_status IN (
      'not_started', 'training_in_progress', 'exam_scheduled', 'exam_passed',
      'application_pending', 'pending_verification', 'registered', 'expired',
      'suspended', 'rejected', 'cancelled'
    )),
  training_provider VARCHAR(180),
  training_completed_on DATE,
  exam_date DATE,
  issue_date DATE,
  expiry_date DATE,
  verified_at TIMESTAMPTZ,
  verified_by VARCHAR(254),
  document_storage_key TEXT,
  document_file_name VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_hrms_credentials_member_fk
    FOREIGN KEY (team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_hrms_credentials_dates_check
    CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date),
  CONSTRAINT pfre_hrms_credentials_training_date_check
    CHECK (training_completed_on IS NULL OR exam_date IS NULL OR training_completed_on <= exam_date)
);

CREATE INDEX IF NOT EXISTS pfre_hrms_credentials_member_idx
  ON public.pfre_hrms_professional_credentials (team_member_id, credential_type);

CREATE INDEX IF NOT EXISTS pfre_hrms_credentials_expiry_idx
  ON public.pfre_hrms_professional_credentials (expiry_date)
  WHERE expiry_date IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS pfre_hrms_credentials_registration_unique
  ON public.pfre_hrms_professional_credentials (credential_type, LOWER(BTRIM(registration_number)))
  WHERE registration_number IS NOT NULL AND BTRIM(registration_number) <> ''
    AND credential_status NOT IN ('cancelled', 'rejected');

-- Commission split history. A change creates a new effective-dated row;
-- it must not rewrite a closed transaction's already-recorded commission.
CREATE TABLE IF NOT EXISTS public.pfre_hrms_commission_plans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL,
  transaction_type VARCHAR(40) NOT NULL DEFAULT 'all'
    CHECK (transaction_type IN (
      'all', 'residential_sale', 'commercial_sale', 'residential_rental',
      'commercial_lease', 'new_project', 'other'
    )),
  commission_percent NUMERIC(5,2) NOT NULL
    CHECK (commission_percent >= 0 AND commission_percent <= 100),
  effective_from DATE NOT NULL,
  effective_to DATE,
  plan_status VARCHAR(16) NOT NULL DEFAULT 'draft'
    CHECK (plan_status IN ('draft', 'active', 'superseded', 'cancelled')),
  approved_by VARCHAR(254),
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_hrms_commission_member_fk
    FOREIGN KEY (team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_hrms_commission_dates_check
    CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS pfre_hrms_commission_member_effective_idx
  ON public.pfre_hrms_commission_plans (team_member_id, transaction_type, effective_from DESC);

CREATE INDEX IF NOT EXISTS pfre_hrms_commission_active_idx
  ON public.pfre_hrms_commission_plans (team_member_id, plan_status)
  WHERE plan_status = 'active';

-- Daily attendance record. Check-in/out timestamps are optional for leave and off days.
CREATE TABLE IF NOT EXISTS public.pfre_hrms_attendance (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL,
  attendance_date DATE NOT NULL,
  attendance_status VARCHAR(24) NOT NULL
    CHECK (attendance_status IN (
      'present', 'absent', 'half_day', 'leave', 'weekly_off',
      'holiday', 'work_from_home', 'field_duty'
    )),
  check_in_at TIMESTAMPTZ,
  check_out_at TIMESTAMPTZ,
  attendance_notes TEXT,
  approved_by VARCHAR(254),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_hrms_attendance_member_fk
    FOREIGN KEY (team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_hrms_attendance_one_per_day
    UNIQUE (team_member_id, attendance_date),
  CONSTRAINT pfre_hrms_attendance_time_check
    CHECK (check_out_at IS NULL OR check_in_at IS NULL OR check_out_at >= check_in_at)
);

CREATE INDEX IF NOT EXISTS pfre_hrms_attendance_date_idx
  ON public.pfre_hrms_attendance (attendance_date DESC, attendance_status);

CREATE INDEX IF NOT EXISTS pfre_hrms_attendance_member_date_idx
  ON public.pfre_hrms_attendance (team_member_id, attendance_date DESC);

-- Targets only. Actual visits, conversions and brokerage should be calculated
-- from their operational source tables, not manually duplicated here.
CREATE TABLE IF NOT EXISTS public.pfre_hrms_performance_targets (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_member_id BIGINT NOT NULL,
  target_type VARCHAR(40) NOT NULL
    CHECK (target_type IN (
      'qualified_leads', 'site_visits', 'deals_closed',
      'brokerage_revenue', 'followups_completed'
    )),
  period_type VARCHAR(16) NOT NULL
    CHECK (period_type IN ('monthly', 'quarterly', 'yearly')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  target_value NUMERIC(16,2) NOT NULL CHECK (target_value >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_hrms_targets_member_fk
    FOREIGN KEY (team_member_id) REFERENCES public.pfre_team_members(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_hrms_targets_period_check
    CHECK (period_end >= period_start),
  CONSTRAINT pfre_hrms_targets_unique
    UNIQUE (team_member_id, target_type, period_type, period_start)
);

CREATE INDEX IF NOT EXISTS pfre_hrms_targets_period_idx
  ON public.pfre_hrms_performance_targets (period_start, period_end, target_type);

COMMIT;
