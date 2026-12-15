<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('project_phases')) {
            Schema::create('project_phases', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->uuid('organization_id');
                $table->string('project_id', 120);
                $table->string('phase_name', 180);
                $table->unsignedInteger('phase_number')->nullable();
                $table->string('phase_status', 40)->default('unknown');
                $table->uuid('promoter_company_id')->nullable();
                $table->string('rera_authority', 120)->default('MahaRERA');
                $table->string('rera_registration_number', 120)->nullable();
                $table->date('rera_registration_date')->nullable();
                $table->date('proposed_completion_date')->nullable();
                $table->date('actual_completion_date')->nullable();
                $table->date('commencement_date')->nullable();
                $table->date('possession_date')->nullable();
                $table->string('source_reference', 255)->nullable();
                $table->string('verification_status', 40)->default('unverified');
                $table->text('notes')->nullable();
                $table->timestampsTz();
                $table->softDeletesTz();
                $table->index(['organization_id', 'project_id', 'phase_number'], 'project_phases_org_project_phase_idx');
            });
        }

        if (!Schema::hasTable('project_phase_approvals')) {
            Schema::create('project_phase_approvals', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->uuid('phase_id');
                $table->string('approval_type', 120);
                $table->string('issuing_authority', 180);
                $table->string('reference_number', 160)->nullable();
                $table->date('issued_on')->nullable();
                $table->date('valid_until')->nullable();
                $table->string('status', 32)->default('pending');
                $table->string('verification_status', 40)->default('unverified');
                $table->text('document_ref')->nullable();
                $table->string('source_reference', 255)->nullable();
                $table->text('notes')->nullable();
                $table->timestampsTz();
                $table->softDeletesTz();
                $table->index(['organization_id', 'phase_id', 'deleted_at'], 'project_phase_approvals_org_phase_idx');
            });
        }

        if (!Schema::hasTable('project_phase_professional_links')) {
            Schema::create('project_phase_professional_links', function (Blueprint $table): void {
                $table->bigIncrements('id');
                $table->uuid('organization_id');
                $table->uuid('phase_id');
                $table->string('contact_id', 120)->nullable();
                $table->uuid('company_id')->nullable();
                $table->string('professional_role', 120);
                $table->string('registration_number', 120)->nullable();
                $table->date('valid_from')->nullable();
                $table->date('valid_to')->nullable();
                $table->string('verification_status', 40)->default('unverified');
                $table->string('source_reference', 255)->nullable();
                $table->text('notes')->nullable();
                $table->timestampTz('created_at')->useCurrent();
                $table->softDeletesTz();
                $table->index(['organization_id', 'phase_id', 'deleted_at'], 'project_phase_professionals_org_phase_idx');
            });
        }
    }

    public function down(): void
    {
        // Forward-only: these tables may predate this migration in Preview or
        // contain live regulatory records. Never drop them during rollback.
    }
};
