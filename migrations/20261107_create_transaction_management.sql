-- PFRE CRM: Transaction Management foundation
-- Additive PostgreSQL migration. Preview branch only.
-- Links existing contacts and properties; does not duplicate either master record.
-- Do not execute until the Neon Preview branch and prerequisite tables are verified.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist.';
  END IF;
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Required table public.properties does not exist. Ensure the property schema is initialized first.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.pfre_transactions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_number VARCHAR(64) NOT NULL UNIQUE,
  transaction_type VARCHAR(30) NOT NULL
    CHECK (transaction_type IN ('residential_sale', 'commercial_sale', 'residential_rental', 'commercial_lease', 'plot_sale', 'land_sale', 'builder_booking', 'other')),
  transaction_status VARCHAR(30) NOT NULL DEFAULT 'enquiry'
    CHECK (transaction_status IN ('enquiry', 'qualification', 'property_shortlisted', 'site_visit', 'negotiation', 'token_received', 'booking_confirmed', 'agreement_in_progress', 'registration_pending', 'registered', 'possession_pending', 'closed_won', 'closed_lost', 'on_hold', 'cancelled')),
  property_id VARCHAR(64),
  transaction_title VARCHAR(255),
  agreed_value NUMERIC(16,2) CHECK (agreed_value IS NULL OR agreed_value >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  booking_date DATE,
  expected_closing_date DATE,
  actual_closing_date DATE,
  possession_date DATE,
  rental_start_date DATE,
  rental_end_date DATE,
  monthly_rent NUMERIC(14,2) CHECK (monthly_rent IS NULL OR monthly_rent >= 0),
  security_deposit NUMERIC(14,2) CHECK (security_deposit IS NULL OR security_deposit >= 0),
  brokerage_terms TEXT,
  source_channel VARCHAR(80),
  assigned_team_member_id BIGINT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_transactions_property_fk
    FOREIGN KEY (property_id) REFERENCES public.properties(id) ON DELETE SET NULL,
  CONSTRAINT pfre_transactions_dates_check
    CHECK (rental_end_date IS NULL OR rental_start_date IS NULL OR rental_end_date >= rental_start_date)
);

CREATE INDEX IF NOT EXISTS pfre_transactions_status_idx
  ON public.pfre_transactions (transaction_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS pfre_transactions_property_idx
  ON public.pfre_transactions (property_id);

CREATE INDEX IF NOT EXISTS pfre_transactions_closing_idx
  ON public.pfre_transactions (expected_closing_date)
  WHERE expected_closing_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.pfre_transaction_parties (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id BIGINT NOT NULL,
  contact_id VARCHAR(64) NOT NULL,
  party_role VARCHAR(30) NOT NULL
    CHECK (party_role IN ('buyer', 'seller', 'owner', 'landlord', 'tenant', 'co_buyer', 'co_owner', 'builder', 'referrer', 'witness', 'authorized_representative', 'other')),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_transaction_parties_transaction_fk
    FOREIGN KEY (transaction_id) REFERENCES public.pfre_transactions(id) ON DELETE CASCADE,
  CONSTRAINT pfre_transaction_parties_contact_fk
    FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_transaction_parties_unique
    UNIQUE (transaction_id, contact_id, party_role)
);

CREATE INDEX IF NOT EXISTS pfre_transaction_parties_contact_idx
  ON public.pfre_transaction_parties (contact_id, party_role);

CREATE TABLE IF NOT EXISTS public.pfre_transaction_commissions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id BIGINT NOT NULL,
  commission_type VARCHAR(30) NOT NULL
    CHECK (commission_type IN ('company_brokerage', 'agent_share', 'referral', 'builder_payout', 'external_brokerage', 'other')),
  payee_contact_id VARCHAR(64),
  payee_team_member_id BIGINT,
  calculation_basis VARCHAR(30) NOT NULL DEFAULT 'fixed'
    CHECK (calculation_basis IN ('fixed', 'percentage', 'monthly_rent_multiple', 'custom')),
  rate NUMERIC(10,4),
  amount NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'partially_paid', 'paid', 'overdue', 'waived', 'cancelled')),
  due_date DATE,
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_transaction_commissions_transaction_fk
    FOREIGN KEY (transaction_id) REFERENCES public.pfre_transactions(id) ON DELETE CASCADE,
  CONSTRAINT pfre_transaction_commissions_payee_contact_fk
    FOREIGN KEY (payee_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS pfre_transaction_commissions_status_idx
  ON public.pfre_transaction_commissions (payment_status, due_date);

CREATE TABLE IF NOT EXISTS public.pfre_transaction_status_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  transaction_id BIGINT NOT NULL,
  previous_status VARCHAR(30),
  new_status VARCHAR(30) NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  changed_by VARCHAR(254),
  remarks TEXT,
  CONSTRAINT pfre_transaction_status_history_transaction_fk
    FOREIGN KEY (transaction_id) REFERENCES public.pfre_transactions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS pfre_transaction_status_history_idx
  ON public.pfre_transaction_status_history (transaction_id, changed_at DESC);

COMMIT;
