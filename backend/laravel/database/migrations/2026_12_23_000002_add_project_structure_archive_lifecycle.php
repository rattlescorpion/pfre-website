<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = [
        'project_buildings',
        'project_floors',
        'project_unit_configurations',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $tableName) {
            if (!Schema::hasTable($tableName)) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table) use ($tableName): void {
                if (!Schema::hasColumn($tableName, 'archived_at')) {
                    $table->timestampTz('archived_at')->nullable();
                }
                if (!Schema::hasColumn($tableName, 'archived_by_user_id')) {
                    $table->uuid('archived_by_user_id')->nullable();
                }
                if (!Schema::hasColumn($tableName, 'archive_reason')) {
                    $table->text('archive_reason')->nullable();
                }
            });

            $foreignKey = $tableName.'_archived_by_user_fk';
            $foreignKeyExists = DB::connection()->getDriverName() === 'pgsql'
                && DB::table('information_schema.table_constraints')
                    ->whereRaw('constraint_schema = current_schema()')
                    ->where('table_name', $tableName)
                    ->where('constraint_name', $foreignKey)
                    ->exists();

            if (DB::connection()->getDriverName() === 'pgsql' && Schema::hasTable('app_users') && !$foreignKeyExists) {
                Schema::table($tableName, function (Blueprint $table) use ($foreignKey): void {
                    $table->foreign('archived_by_user_id', $foreignKey)
                        ->references('id')->on('app_users')->restrictOnDelete();
                });
            }

            $indexName = $tableName.'_org_archived_at_idx';
            $indexExists = DB::connection()->getDriverName() === 'pgsql'
                && DB::table('pg_indexes')
                    ->whereRaw('schemaname = current_schema()')
                    ->where('tablename', $tableName)
                    ->where('indexname', $indexName)
                    ->exists();

            if (!$indexExists) {
                Schema::table($tableName, function (Blueprint $table) use ($indexName): void {
                    $table->index(['organization_id', 'archived_at'], $indexName);
                });
            }
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $tableName) {
            if (!Schema::hasTable($tableName) || !Schema::hasColumn($tableName, 'archived_at')) {
                continue;
            }

            if (DB::table($tableName)->whereNotNull('archived_at')->exists()) {
                throw new RuntimeException(
                    'Cannot roll back '.$tableName.' archive lifecycle while archived records exist. Restore records first.'
                );
            }
        }

        foreach (self::TABLES as $tableName) {
            if (!Schema::hasTable($tableName)) {
                continue;
            }

            $foreignKey = $tableName.'_archived_by_user_fk';
            $foreignKeyExists = DB::connection()->getDriverName() === 'pgsql'
                && DB::table('information_schema.table_constraints')
                    ->whereRaw('constraint_schema = current_schema()')
                    ->where('table_name', $tableName)
                    ->where('constraint_name', $foreignKey)
                    ->exists();

            if ($foreignKeyExists) {
                Schema::table($tableName, function (Blueprint $table) use ($foreignKey): void {
                    $table->dropForeign($foreignKey);
                });
            }

            $indexName = $tableName.'_org_archived_at_idx';
            $indexExists = DB::connection()->getDriverName() === 'pgsql'
                && DB::table('pg_indexes')
                    ->whereRaw('schemaname = current_schema()')
                    ->where('tablename', $tableName)
                    ->where('indexname', $indexName)
                    ->exists();

            if ($indexExists || DB::connection()->getDriverName() !== 'pgsql') {
                Schema::table($tableName, function (Blueprint $table) use ($indexName): void {
                    $table->dropIndex($indexName);
                });
            }

            $columns = array_values(array_filter(
                ['archive_reason', 'archived_by_user_id', 'archived_at'],
                static fn (string $column): bool => Schema::hasColumn($tableName, $column)
            ));

            if ($columns !== []) {
                Schema::table($tableName, function (Blueprint $table) use ($columns): void {
                    $table->dropColumn($columns);
                });
            }
        }
    }
};
