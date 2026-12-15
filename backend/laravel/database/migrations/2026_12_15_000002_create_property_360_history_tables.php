<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('property_area_measurements')) {
            Schema::create('property_area_measurements', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->string('property_id', 128);
                $table->string('measurement_type', 40);
                $table->decimal('area_value', 20, 4);
                $table->string('area_unit', 20)->default('sq_ft');
                $table->string('measurement_basis', 120)->nullable();
                $table->date('measured_on')->nullable();
                $table->string('source_type', 40)->default('user_reported');
                $table->string('source_reference', 500)->nullable();
                $table->string('verification_status', 40)->default('unverified');
                $table->text('notes')->nullable();
                $table->timestampTz('created_at')->useCurrent();
                $table->uuid('created_by')->nullable();
                $table->timestampTz('superseded_at')->nullable();
                $table->index(['organization_id','property_id','measurement_type','superseded_at'], 'property_area_measurements_current_idx');
            });
        }

        if (!Schema::hasTable('property_timeline_events')) {
            Schema::create('property_timeline_events', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->string('property_id', 128);
                $table->string('event_type', 100);
                $table->string('title', 255);
                $table->text('description')->nullable();
                $table->timestampTz('occurred_at')->useCurrent();
                $table->string('source_type', 100)->nullable();
                $table->string('source_id', 255)->nullable();
                $table->string('visibility', 32)->default('internal');
                $table->uuid('created_by')->nullable();
                $table->timestampTz('created_at')->useCurrent();
                $table->index(['organization_id','property_id','occurred_at'], 'property_timeline_events_property_idx');
            });
        }
    }

    public function down(): void
    {
        // Forward-only: history records may predate this migration or be
        // required for legal/audit retention. Never drop them on rollback.
    }
};
