<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        DB::unprepared(<<<'SQL'
ALTER TABLE public.leave_license_agreements
  ADD COLUMN IF NOT EXISTS premises_use varchar NOT NULL DEFAULT 'residential',
  ADD COLUMN IF NOT EXISTS refundable_deposit_amount numeric(15,2) NULL,
  ADD COLUMN IF NOT EXISTS non_refundable_deposit_amount numeric(15,2) NULL,
  ADD COLUMN IF NOT EXISTS escalation_type varchar NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS escalation_value numeric(15,2) NULL,
  ADD COLUMN IF NOT EXISTS escalation_interval_months integer NULL,
  ADD COLUMN IF NOT EXISTS maintenance_responsibility varchar NOT NULL DEFAULT 'as_agreed',
  ADD COLUMN IF NOT EXISTS maintenance_amount numeric(15,2) NULL,
  ADD COLUMN IF NOT EXISTS utilities_responsibility varchar NOT NULL DEFAULT 'as_agreed',
  ADD COLUMN IF NOT EXISTS repairs_responsibility varchar NOT NULL DEFAULT 'as_agreed',
  ADD COLUMN IF NOT EXISTS permitted_use text NULL,
  ADD COLUMN IF NOT EXISTS charge_allocation jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_premises_use_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_premises_use_ck
      CHECK (premises_use IN ('residential','non_residential','mixed','other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_escalation_type_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_escalation_type_ck
      CHECK (escalation_type IN ('none','percentage','fixed_amount'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_escalation_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_escalation_ck
      CHECK (
        (escalation_value IS NULL OR escalation_value >= 0) AND
        (escalation_interval_months IS NULL OR escalation_interval_months BETWEEN 1 AND 600) AND
        (escalation_type = 'none' OR (escalation_value IS NOT NULL AND escalation_interval_months IS NOT NULL))
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_responsibility_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_responsibility_ck
      CHECK (
        maintenance_responsibility IN ('licensee','licensor','shared','as_agreed') AND
        utilities_responsibility IN ('licensee','licensor','shared','as_agreed') AND
        repairs_responsibility IN ('licensee','licensor','shared','as_agreed')
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_particulars_money_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_particulars_money_ck
      CHECK (
        (refundable_deposit_amount IS NULL OR refundable_deposit_amount >= 0) AND
        (non_refundable_deposit_amount IS NULL OR non_refundable_deposit_amount >= 0) AND
        (maintenance_amount IS NULL OR maintenance_amount >= 0)
      );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leave_license_agreements_charge_allocation_object_ck') THEN
    ALTER TABLE public.leave_license_agreements ADD CONSTRAINT leave_license_agreements_charge_allocation_object_ck CHECK (jsonb_typeof(charge_allocation) = 'object');
  END IF;
END $;
SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
ALTER TABLE public.leave_license_agreements
  DROP CONSTRAINT IF EXISTS leave_license_agreements_premises_use_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_escalation_type_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_escalation_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_responsibility_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_particulars_money_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_charge_allocation_object_ck,
  DROP COLUMN IF EXISTS premises_use,
  DROP COLUMN IF EXISTS refundable_deposit_amount,
  DROP COLUMN IF EXISTS non_refundable_deposit_amount,
  DROP COLUMN IF EXISTS escalation_type,
  DROP COLUMN IF EXISTS escalation_value,
  DROP COLUMN IF EXISTS escalation_interval_months,
  DROP COLUMN IF EXISTS maintenance_responsibility,
  DROP COLUMN IF EXISTS maintenance_amount,
  DROP COLUMN IF EXISTS utilities_responsibility,
  DROP COLUMN IF EXISTS repairs_responsibility,
  DROP COLUMN IF EXISTS permitted_use,
  DROP COLUMN IF EXISTS charge_allocation;
SQL);
    }
};
