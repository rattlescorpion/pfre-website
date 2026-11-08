-- PFRE finance ledger foundation.
-- Additive schema for the isolated Neon PREVIEW database only.
-- Creates invoice and payment records separately so receipts are reconciled
-- against actual payment entries instead of inferred from a status flag.
-- Does not import or delete browser localStorage finance data.
-- Apply only after confirming the SQL editor is connected to the Preview branch.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.pfre_team_members') IS NULL THEN
    RAISE EXCEPTION 'Required table public.pfre_team_members does not exist. Apply the central team directory migration first.';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.pfre_finance_invoices (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_number VARCHAR(40) NOT NULL UNIQUE,
  invoice_date DATE NOT NULL,
  property_title VARCHAR(240) NOT NULL,
  locality VARCHAR(120),
  billed_to VARCHAR(200) NOT NULL,
  transaction_type VARCHAR(40) NOT NULL
    CHECK (transaction_type IN (
      'residential_sale', 'commercial_sale',
      'residential_lease', 'commercial_lease',
      'new_project', 'other'
    )),
  deal_value NUMERIC(16,2) NOT NULL CHECK (deal_value >= 0),
  brokerage_rate NUMERIC(7,4) NOT NULL CHECK (brokerage_rate >= 0 AND brokerage_rate <= 100),
  gross_brokerage NUMERIC(16,2) NOT NULL CHECK (gross_brokerage >= 0),
  gst_rate NUMERIC(7,4) NOT NULL DEFAULT 18 CHECK (gst_rate >= 0 AND gst_rate <= 100),
  gst_amount NUMERIC(16,2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  invoice_total NUMERIC(16,2) NOT NULL CHECK (invoice_total >= 0),
  invoice_status VARCHAR(16) NOT NULL DEFAULT 'issued'
    CHECK (invoice_status IN ('draft', 'issued', 'void')),
  team_member_id BIGINT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  updated_by VARCHAR(254),
  CONSTRAINT pfre_finance_invoice_team_fk
    FOREIGN KEY (team_member_id)
    REFERENCES public.pfre_team_members(id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS pfre_finance_invoices_date_idx
  ON public.pfre_finance_invoices (invoice_date DESC);
CREATE INDEX IF NOT EXISTS pfre_finance_invoices_status_date_idx
  ON public.pfre_finance_invoices (invoice_status, invoice_date DESC);
CREATE INDEX IF NOT EXISTS pfre_finance_invoices_member_date_idx
  ON public.pfre_finance_invoices (team_member_id, invoice_date DESC);
CREATE INDEX IF NOT EXISTS pfre_finance_invoices_client_idx
  ON public.pfre_finance_invoices (billed_to);

CREATE TABLE IF NOT EXISTS public.pfre_finance_payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id BIGINT NOT NULL,
  payment_date DATE NOT NULL,
  amount NUMERIC(16,2) NOT NULL CHECK (amount > 0),
  payment_method VARCHAR(24) NOT NULL DEFAULT 'other'
    CHECK (payment_method IN (
      'cash', 'bank_transfer', 'upi', 'cheque',
      'card', 'razorpay', 'other'
    )),
  reference_number VARCHAR(120),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(254),
  CONSTRAINT pfre_finance_payment_invoice_fk
    FOREIGN KEY (invoice_id)
    REFERENCES public.pfre_finance_invoices(id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS pfre_finance_payments_invoice_date_idx
  ON public.pfre_finance_payments (invoice_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS pfre_finance_payments_date_idx
  ON public.pfre_finance_payments (payment_date DESC);

COMMIT;
