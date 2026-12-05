<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        if (DB::table('information_schema.tables')->where('table_schema', 'public')->where('table_name', 'leave_license_payments')->exists()) {
            return;
        }

        DB::unprepared(<<<'SQL'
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
        DB::unprepared('DROP TABLE IF EXISTS public.leave_license_payments;');
    }
};
