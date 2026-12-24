<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Some existing Preview installations contain these BIGINT primary keys
     * without PostgreSQL identity/sequence defaults. The application uses
     * insertGetId(), so make the existing tables sequence-backed without
     * changing or deleting any history rows.
     */
    public function up(): void
    {
        if (DB::getDriverName() !== 'pgsql') {
            return;
        }

        foreach (['property_area_measurements', 'property_contact_links', 'property_timeline_events'] as $table) {
            if (!Schema::hasTable($table) || !Schema::hasColumn($table, 'id')) {
                continue;
            }

            $column = DB::selectOne(
                "SELECT column_default FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = ? AND column_name = 'id'",
                [$table]
            );

            if (($column->column_default ?? null) !== null) {
                continue;
            }

            $sequence = $table.'_id_seq';
            $qualifiedTable = '"'.str_replace('"', '""', $table).'"';
            $qualifiedSequence = '"'.str_replace('"', '""', $sequence).'"';

            DB::statement('CREATE SEQUENCE IF NOT EXISTS '.$qualifiedSequence);
            $sequenceLiteral = str_replace("'", "''", $sequence);
            DB::statement(
                "SELECT setval('".$sequenceLiteral."'::regclass, COALESCE((SELECT MAX(id) FROM ".$qualifiedTable."), 0) + 1, false)"
            );
            DB::statement(
                "ALTER TABLE ".$qualifiedTable." ALTER COLUMN id SET DEFAULT nextval('".$sequenceLiteral."'::regclass)"
            );
            DB::statement(
                'ALTER SEQUENCE '.$qualifiedSequence.' OWNED BY '.$qualifiedTable.'.id'
            );
        }
    }

    public function down(): void
    {
        // Forward-only: never remove defaults or sequences from records that
        // may already have been created after this migration was applied.
    }
};
