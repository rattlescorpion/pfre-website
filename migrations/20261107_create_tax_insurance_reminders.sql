-- PFRE CRM: Tax, Property Insurance and Reminder Management
-- Additive PostgreSQL migration. Preview branch only.
-- Tax rates are deliberately configurable per tax year and must be verified by a tax professional.
-- Do not execute until the Neon Preview branch and prerequisite tables are verified.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist.';
  END IF;
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Required table public.properties does not exist.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.pfre_tax_deduction_records (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_reference VARCHAR(100),
  property_id VARCHAR(64),
  deductor_contact_id VARCHAR(64),
  deductee_contact_id VARCHAR(64),
  transaction_category VARCHAR(40) NOT NULL
    CHECK (transaction_category IN (
      'immovable_property_purchase_resident',
      'immovable_property_purchase_nri',
      'rent_immovable_property_resident',
      'rent_immovable_property_nri',
      'other'
    )),
  tax_section VARCHAR(40),
  financial_year VARCHAR(9) NOT NULL,
  deductor_residency_status VARCHAR(20)
    CHECK (deductor_residency_status IN ('resident', 'non_resident', 'unknown')),
  deductee_residency_status VARCHAR(20)
    CHECK (deductee_residency_status IN ('resident', 'non_resident', 'unknown')),
  gross_transaction_amount NUMERIC(16,2) NOT NULL CHECK (gross_transaction_amount >= 0),
  taxable_base_amount NUMERIC(16,2) CHECK (taxable_base_amount IS NULL OR taxable_base_amount >= 0),
  applicable_rate NUMERIC(8,4) CHECK (applicable_rate IS NULL OR applicable_rate >= 0),
  tds_amount NUMERIC(16,2) CHECK (tds_amount IS NULL OR tds_amount >= 0),
  calculation_notes TEXT,
  challan_or_payment_reference VARCHAR(160),
  certificate_reference VARCHAR(160),
  deduction_date DATE,
  deposit_due_date DATE,
  deposited_date DATE,
  filing_status VARCHAR(24) NOT NULL DEFAULT 'not_started'
    CHECK (filing_status IN ('not_started', 'calculated', 'deducted', 'deposited', 'return_filed', 'certificate_issued', 'not_applicable')),
  supporting_document_key TEXT,
  supporting_document_name VARCHAR(255),
  reviewed_by VARCHAR(254),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_tax_property_fk FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL,
  CONSTRAINT pfre_tax_deductor_fk FOREIGN KEY (deductor_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL,
  CONSTRAINT pfre_tax_deductee_fk FOREIGN KEY (deductee_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS pfre_tax_records_property_idx
  ON public.pfre_tax_deduction_records (property_id, financial_year);

CREATE INDEX IF NOT EXISTS pfre_tax_records_due_idx
  ON public.pfre_tax_deduction_records (deposit_due_date)
  WHERE filing_status NOT IN ('certificate_issued', 'not_applicable');

CREATE TABLE IF NOT EXISTS public.pfre_property_insurance_policies (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  property_id VARCHAR(64) NOT NULL,
  policy_number VARCHAR(120) NOT NULL,
  insurer_name VARCHAR(180) NOT NULL,
  policy_type VARCHAR(40) NOT NULL
    CHECK (policy_type IN ('home', 'fire', 'burglary', 'landlord', 'tenant_contents', 'commercial_property', 'liability', 'other')),
  insured_name VARCHAR(255),
  sum_insured NUMERIC(16,2) CHECK (sum_insured IS NULL OR sum_insured >= 0),
  premium_amount NUMERIC(14,2) CHECK (premium_amount IS NULL OR premium_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  start_date DATE,
  expiry_date DATE,
  policy_status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (policy_status IN ('quote', 'active', 'expired', 'cancelled', 'claim_in_progress', 'claim_settled')),
  broker_or_agent VARCHAR(180),
  policy_document_key TEXT,
  policy_document_name VARCHAR(255),
  claims_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_insurance_property_fk FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_insurance_dates_check CHECK (expiry_date IS NULL OR start_date IS NULL OR expiry_date >= start_date)
);

CREATE INDEX IF NOT EXISTS pfre_property_insurance_expiry_idx
  ON public.pfre_property_insurance_policies (expiry_date)
  WHERE policy_status = 'active';

CREATE TABLE IF NOT EXISTS public.pfre_reminders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reminder_type VARCHAR(40) NOT NULL
    CHECK (reminder_type IN (
      'birthday', 'marriage_anniversary', 'death_anniversary',
      'leave_and_license_expiry', 'rent_agreement_expiry',
      'paying_guest_agreement_expiry', 'lease_agreement_expiry',
      'property_insurance_expiry', 'tax_due_date', 'registration_follow_up',
      'payment_due', 'custom'
    )),
  title VARCHAR(255) NOT NULL,
  description TEXT,
  contact_id VARCHAR(64),
  property_id VARCHAR(64),
  related_record_type VARCHAR(80),
  related_record_id VARCHAR(100),
  event_date DATE,
  remind_at TIMESTAMPTZ NOT NULL,
  recurrence_rule VARCHAR(160),
  reminder_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (reminder_status IN ('pending', 'scheduled', 'sent', 'completed', 'snoozed', 'cancelled', 'failed')),
  priority VARCHAR(12) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to VARCHAR(254),
  created_by VARCHAR(254),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_reminder_contact_fk FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL,
  CONSTRAINT pfre_reminder_property_fk FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS pfre_reminders_due_idx
  ON public.pfre_reminders (remind_at, priority)
  WHERE reminder_status IN ('pending', 'scheduled', 'snoozed');

CREATE INDEX IF NOT EXISTS pfre_reminders_contact_idx
  ON public.pfre_reminders (contact_id, event_date);

CREATE TABLE IF NOT EXISTS public.pfre_reminder_deliveries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reminder_id BIGINT NOT NULL,
  channel VARCHAR(16) NOT NULL
    CHECK (channel IN ('email', 'sms', 'whatsapp', 'in_app')),
  recipient VARCHAR(254) NOT NULL,
  scheduled_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  delivery_status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (delivery_status IN ('queued', 'sent', 'delivered', 'failed', 'cancelled', 'skipped')),
  provider VARCHAR(80),
  provider_message_id VARCHAR(180),
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_reminder_delivery_fk FOREIGN KEY (reminder_id) REFERENCES public.pfre_reminders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS pfre_reminder_deliveries_status_idx
  ON public.pfre_reminder_deliveries (delivery_status, scheduled_at);

COMMIT;
