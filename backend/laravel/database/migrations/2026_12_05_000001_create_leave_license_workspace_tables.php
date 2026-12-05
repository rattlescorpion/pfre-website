<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        // The Preview schema was applied through Neon. If Laravel migration
        // history is initialised later, do not recreate existing Preview tables.
        if (Schema::hasTable('public.leave_license_agreements')) {
            return;
        }

        DB::unprepared(<<<'SQL'
CREATE TABLE public.leave_license_agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id varchar NOT NULL,
  agreement_ref varchar NULL,
  agreement_type varchar NOT NULL DEFAULT 'standard',
  status varchar NOT NULL DEFAULT 'draft',
  execution_date date NULL,
  commencement_date date NULL,
  expiry_date date NULL,
  monthly_license_fee numeric(15,2) NULL,
  security_deposit numeric(15,2) NULL,
  lock_in_months integer NULL,
  notice_period_days integer NULL,
  stamp_duty_amount numeric(15,2) NULL,
  registration_fee numeric(15,2) NULL,
  government_registration_number varchar NULL,
  sub_registrar_office varchar NULL,
  government_payment_reference varchar NULL,
  government_portal_submitted_at timestamptz NULL,
  government_registered_at timestamptz NULL,
  police_intimation_status varchar NOT NULL DEFAULT 'not_started',
  police_intimation_reference varchar NULL,
  police_intimation_submitted_at timestamptz NULL,
  assigned_to_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  internal_notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CONSTRAINT leave_license_agreements_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT leave_license_agreements_property_org_fk FOREIGN KEY (organization_id, property_id) REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT leave_license_agreements_type_ck CHECK (agreement_type IN ('standard','heavy_deposit','commercial','other')),
  CONSTRAINT leave_license_agreements_status_ck CHECK (status IN ('draft','data_ready','draft_reviewed','awaiting_payment','payment_confirmed','awaiting_execution','executed','submitted','objection_correction','successfully_registered','closed','cancelled')),
  CONSTRAINT leave_license_agreements_dates_ck CHECK (expiry_date IS NULL OR commencement_date IS NULL OR expiry_date >= commencement_date),
  CONSTRAINT leave_license_agreements_money_ck CHECK (
    (monthly_license_fee IS NULL OR monthly_license_fee >= 0) AND
    (security_deposit IS NULL OR security_deposit >= 0) AND
    (stamp_duty_amount IS NULL OR stamp_duty_amount >= 0) AND
    (registration_fee IS NULL OR registration_fee >= 0)
  ),
  CONSTRAINT leave_license_agreements_lock_notice_ck CHECK ((lock_in_months IS NULL OR lock_in_months >= 0) AND (notice_period_days IS NULL OR notice_period_days >= 0)),
  CONSTRAINT leave_license_agreements_police_status_ck CHECK (police_intimation_status IN ('not_started','pending','submitted','acknowledged','not_required'))
);
CREATE UNIQUE INDEX leave_license_agreements_org_ref_uq ON public.leave_license_agreements (organization_id, agreement_ref) WHERE agreement_ref IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX leave_license_agreements_org_status_idx ON public.leave_license_agreements (organization_id, status, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX leave_license_agreements_org_property_idx ON public.leave_license_agreements (organization_id, property_id) WHERE deleted_at IS NULL;

CREATE TABLE public.leave_license_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  contact_id varchar NULL,
  party_role varchar NOT NULL,
  party_kind varchar NOT NULL DEFAULT 'individual',
  display_name varchar NOT NULL,
  email varchar NULL,
  phone varchar NULL,
  address text NULL,
  sequence_no integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_license_parties_org_id_unique UNIQUE (organization_id, id),
  CONSTRAINT leave_license_parties_agreement_fk FOREIGN KEY (organization_id, agreement_id) REFERENCES public.leave_license_agreements(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT leave_license_parties_contact_fk FOREIGN KEY (organization_id, contact_id) REFERENCES public.contacts(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT leave_license_parties_role_ck CHECK (party_role IN ('licensor','licensee','witness','broker','authorized_signatory')),
  CONSTRAINT leave_license_parties_kind_ck CHECK (party_kind IN ('individual','company','partnership','other')),
  CONSTRAINT leave_license_parties_sequence_ck CHECK (sequence_no > 0)
);
CREATE INDEX leave_license_parties_org_agreement_idx ON public.leave_license_parties (organization_id, agreement_id, party_role, sequence_no);

CREATE TABLE public.leave_license_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  event_type varchar NOT NULL,
  from_status varchar NULL,
  to_status varchar NULL,
  description text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_license_events_agreement_fk FOREIGN KEY (organization_id, agreement_id) REFERENCES public.leave_license_agreements(organization_id, id) ON DELETE CASCADE
);
CREATE INDEX leave_license_events_org_agreement_created_idx ON public.leave_license_events (organization_id, agreement_id, created_at DESC);

CREATE TABLE public.leave_license_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  document_type varchar NOT NULL,
  storage_key text NOT NULL,
  original_filename varchar NOT NULL,
  mime_type varchar NOT NULL,
  byte_size bigint NOT NULL,
  sha256_checksum char(64) NULL,
  uploaded_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CONSTRAINT leave_license_documents_agreement_fk FOREIGN KEY (organization_id, agreement_id) REFERENCES public.leave_license_agreements(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT leave_license_documents_size_ck CHECK (byte_size > 0),
  CONSTRAINT leave_license_documents_type_ck CHECK (document_type IN ('draft_agreement','executed_agreement','registration_receipt','index_ii','payment_receipt','police_intimation','identity_supporting','other'))
);
CREATE INDEX leave_license_documents_org_agreement_idx ON public.leave_license_documents (organization_id, agreement_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE public.leave_license_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  payment_category varchar NOT NULL,
  amount numeric(15,2) NOT NULL,
  payment_status varchar NOT NULL DEFAULT 'pending',
  payment_method varchar NULL,
  payment_reference varchar NULL,
  paid_at timestamptz NULL,
  notes text NULL,
  recorded_by_user_id uuid NULL REFERENCES public.app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leave_license_payments_agreement_fk FOREIGN KEY (organization_id, agreement_id) REFERENCES public.leave_license_agreements(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT leave_license_payments_category_ck CHECK (payment_category IN ('stamp_duty','registration_fee','police_verification','service_charge','other')),
  CONSTRAINT leave_license_payments_amount_ck CHECK (amount > 0),
  CONSTRAINT leave_license_payments_status_ck CHECK (payment_status IN ('pending','paid','failed','refunded')),
  CONSTRAINT leave_license_payments_method_ck CHECK (payment_method IS NULL OR payment_method IN ('online','upi','bank_transfer','cash','card','cheque','other'))
);
CREATE INDEX leave_license_payments_org_agreement_idx ON public.leave_license_payments (organization_id, agreement_id, created_at DESC);
CREATE INDEX leave_license_payments_org_status_idx ON public.leave_license_payments (organization_id, payment_status, created_at DESC);
SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
DROP TABLE IF EXISTS public.leave_license_payments;
DROP TABLE IF EXISTS public.leave_license_documents;
DROP TABLE IF EXISTS public.leave_license_events;
DROP TABLE IF EXISTS public.leave_license_parties;
DROP TABLE IF EXISTS public.leave_license_agreements;
SQL);
    }
};
