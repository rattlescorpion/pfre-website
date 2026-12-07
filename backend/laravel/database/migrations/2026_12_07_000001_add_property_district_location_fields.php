<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration {
    public function up(): void
    {
        DB::statement("ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS district varchar(80)");
        DB::statement("ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS taluka varchar(160)");
        DB::statement("ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS village varchar(160)");
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE public.properties DROP COLUMN IF EXISTS village");
        DB::statement("ALTER TABLE public.properties DROP COLUMN IF EXISTS taluka");
        DB::statement("ALTER TABLE public.properties DROP COLUMN IF EXISTS district");
    }
};
