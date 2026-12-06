<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        $constraintCount = DB::table('pg_constraint')
            ->whereIn('conname', [
                'leave_license_agreements_igr_portal_version_ck',
                'leave_license_agreements_document_handling_charges_ck',
            ])->count();
        if ($constraintCount === 2) {
            return;
        }

        DB::unprepared(<<<'SQL'
ALTER TABLE public.leave_license_agreements
  ADD COLUMN IF NOT EXISTS property_district varchar(80),
  ADD COLUMN IF NOT EXISTS igr_portal_version varchar(8),
  ADD COLUMN IF NOT EXISTS village_name varchar(160),
  ADD COLUMN IF NOT EXISTS taluka_name varchar(160),
  ADD COLUMN IF NOT EXISTS police_station_name varchar(160),
  ADD COLUMN IF NOT EXISTS registration_receipt_number varchar(120),
  ADD COLUMN IF NOT EXISTS registration_receipt_date date,
  ADD COLUMN IF NOT EXISTS registration_document_number varchar(120),
  ADD COLUMN IF NOT EXISTS registration_article_type varchar(160),
  ADD COLUMN IF NOT EXISTS document_handling_charges numeric(12,2),
  ADD COLUMN IF NOT EXISTS government_grn_prn varchar(120),
  ADD COLUMN IF NOT EXISTS police_report_reference varchar(120),
  ADD COLUMN IF NOT EXISTS police_report_generated_at timestamptz,
  ADD COLUMN IF NOT EXISTS cctns_available_on date;

ALTER TABLE public.leave_license_agreements
  ADD CONSTRAINT leave_license_agreements_igr_portal_version_ck
    CHECK (igr_portal_version IS NULL OR igr_portal_version IN ('1.9','2.0')),
  ADD CONSTRAINT leave_license_agreements_document_handling_charges_ck
    CHECK (document_handling_charges IS NULL OR document_handling_charges >= 0);
SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
ALTER TABLE public.leave_license_agreements
  DROP CONSTRAINT IF EXISTS leave_license_agreements_igr_portal_version_ck,
  DROP CONSTRAINT IF EXISTS leave_license_agreements_document_handling_charges_ck,
  DROP COLUMN IF EXISTS property_district,
  DROP COLUMN IF EXISTS igr_portal_version,
  DROP COLUMN IF EXISTS village_name,
  DROP COLUMN IF EXISTS taluka_name,
  DROP COLUMN IF EXISTS police_station_name,
  DROP COLUMN IF EXISTS registration_receipt_number,
  DROP COLUMN IF EXISTS registration_receipt_date,
  DROP COLUMN IF EXISTS registration_document_number,
  DROP COLUMN IF EXISTS registration_article_type,
  DROP COLUMN IF EXISTS document_handling_charges,
  DROP COLUMN IF EXISTS government_grn_prn,
  DROP COLUMN IF EXISTS police_report_reference,
  DROP COLUMN IF EXISTS police_report_generated_at,
  DROP COLUMN IF EXISTS cctns_available_on;
SQL);
    }
};
