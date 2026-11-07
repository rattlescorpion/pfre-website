-- PFRE CRM: Government Registration, Payments and SARATHI Grievances
-- Additive PostgreSQL migration. Preview branch only.
-- Do not execute until the Neon Preview branch is confirmed and reachable.
-- External portal passwords are intentionally NOT stored in this schema.

BEGIN;

CREATE TABLE IF NOT EXISTS public.government_registration_cases (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_number VARCHAR(64) NOT NULL UNIQUE,
  registration_type VARCHAR(60) NOT NULL DEFAULT 'leave_and_license',
  transaction_reference VARCHAR(100),
  property_reference VARCHAR(100),
  primary_contact_id VARCHAR(64),
  applicant_name VARCHAR(255),
  tenant_contact_id VARCHAR(64),
  tenant_name VARCHAR(255),
  token_number VARCHAR(120),
  token_date DATE,
  appointment_date DATE,
  registration_date DATE,
  government_reference_number VARCHAR(120),
  payment_reference_number VARCHAR(120),
  authorized_service_provider VARCHAR(255),
  sub_registrar_office VARCHAR(255),
  registration_status VARCHAR(30) NOT NULL DEFAULT 'draft'
    CHECK (registration_status IN (
      'draft', 'token_generated', 'payment_pending', 'payment_completed',
      'appointment_booked', 'submitted', 'pending_registration',
      'registered', 'rejected', 'cancelled', 'on_hold'
    )),
  property_unit_number VARCHAR(80),
  floor_number VARCHAR(40),
  wing VARCHAR(40),
  building_number VARCHAR(80),
  building_name VARCHAR(180),
  locality VARCHAR(160),
  property_address TEXT,
  printout_storage_key TEXT,
  printout_file_name VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT registration_primary_contact_fk
    FOREIGN KEY (primary_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL,
  CONSTRAINT registration_tenant_contact_fk
    FOREIGN KEY (tenant_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS government_registration_status_idx
  ON public.government_registration_cases (registration_status, token_date);

CREATE INDEX IF NOT EXISTS government_registration_grn_idx
  ON public.government_registration_cases (government_reference_number)
  WHERE government_reference_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS government_registration_token_idx
  ON public.government_registration_cases (token_number)
  WHERE token_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.government_registration_payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registration_case_id BIGINT NOT NULL,
  payment_type VARCHAR(30) NOT NULL
    CHECK (payment_type IN ('stamp_duty', 'registration_fee', 'document_handling_charge', 'other')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  government_reference_number VARCHAR(120),
  payment_reference_number VARCHAR(120),
  payment_date TIMESTAMPTZ,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'initiated', 'paid', 'failed', 'refunded', 'waived')),
  receipt_storage_key TEXT,
  receipt_file_name VARCHAR(255),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT registration_payment_case_fk
    FOREIGN KEY (registration_case_id)
    REFERENCES public.government_registration_cases(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS registration_payments_case_idx
  ON public.government_registration_payments (registration_case_id, payment_type);

CREATE INDEX IF NOT EXISTS registration_payments_reference_idx
  ON public.government_registration_payments (payment_reference_number)
  WHERE payment_reference_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.registration_grievances (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registration_case_id BIGINT NOT NULL,
  complaint_number VARCHAR(160),
  helpline_number VARCHAR(32) NOT NULL DEFAULT '+918888007777',
  complaint_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  complaint_reason VARCHAR(160) NOT NULL DEFAULT 'registration_delay',
  complaint_description TEXT,
  department_or_officer VARCHAR(255),
  grievance_status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (grievance_status IN ('open', 'in_progress', 'awaiting_response', 'resolved', 'closed', 'reopened')),
  next_follow_up_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  resolution_remarks TEXT,
  acknowledgement_storage_key TEXT,
  acknowledgement_file_name VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT registration_grievance_case_fk
    FOREIGN KEY (registration_case_id)
    REFERENCES public.government_registration_cases(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS registration_grievances_case_idx
  ON public.registration_grievances (registration_case_id, complaint_date DESC);

CREATE INDEX IF NOT EXISTS registration_grievances_follow_up_idx
  ON public.registration_grievances (next_follow_up_at)
  WHERE grievance_status IN ('open', 'in_progress', 'awaiting_response', 'reopened');

CREATE INDEX IF NOT EXISTS registration_grievances_complaint_idx
  ON public.registration_grievances (complaint_number)
  WHERE complaint_number IS NOT NULL;

COMMIT;
