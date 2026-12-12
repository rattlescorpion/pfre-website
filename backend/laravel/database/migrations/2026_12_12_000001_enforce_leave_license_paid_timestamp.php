<?php

declare(strict_types=1);

use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Support\\Facades\\DB;

return new class extends Migration {
    public function up(): void
    {
        if (!DB::table('information_schema.tables')->where('table_schema', 'public')->where('table_name', 'leave_license_payments')->exists()) {
            return;
        }

        DB::unprepared(<<<'SQL'
ALTER TABLE public.leave_license_payments
  DROP CONSTRAINT IF EXISTS leave_license_payments_paid_at_ck;

ALTER TABLE public.leave_license_payments
  ADD CONSTRAINT leave_license_payments_paid_at_ck
  CHECK (payment_status <> 'paid' OR paid_at IS NOT NULL);
SQL);
    }

    public function down(): void
    {
        DB::unprepared('ALTER TABLE public.leave_license_payments DROP CONSTRAINT IF EXISTS leave_license_payments_paid_at_ck;');
    }
};
