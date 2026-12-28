<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Add tenant-leading indexes for the high-frequency workspace list queries.
     *
     * These mirror TenantScopedReadRepository::list() filters and ordering.
     * Partial indexes exclude archived/deleted rows where the query does too.
     */
    public function up(): void
    {
        DB::statement(
            'CREATE INDEX IF NOT EXISTS idx_projects_org_created_id '
            .'ON public.projects (organization_id, created_at DESC, id)'
        );

        DB::statement(
            'CREATE INDEX IF NOT EXISTS idx_properties_org_active_created_id '
            .'ON public.properties (organization_id, created_at DESC, id) '
            .'WHERE is_deleted = false'
        );

        DB::statement(
            'CREATE INDEX IF NOT EXISTS idx_properties_org_active_updated_id '
            .'ON public.properties (organization_id, updated_at DESC, id) '
            .'WHERE is_deleted = false'
        );

        DB::statement(
            'CREATE INDEX IF NOT EXISTS idx_contacts_org_active_created_id '
            .'ON public.contacts (organization_id, created_at DESC, id) '
            .'WHERE deleted_at IS NULL'
        );

        DB::statement(
            'CREATE INDEX IF NOT EXISTS idx_pfre_crm_leads_org_active_created_id '
            .'ON public.pfre_crm_leads (organization_id, created_at DESC, id) '
            .'WHERE deleted_at IS NULL'
        );
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS public.idx_pfre_crm_leads_org_active_created_id');
        DB::statement('DROP INDEX IF EXISTS public.idx_contacts_org_active_created_id');
        DB::statement('DROP INDEX IF EXISTS public.idx_properties_org_active_updated_id');
        DB::statement('DROP INDEX IF EXISTS public.idx_properties_org_active_created_id');
        DB::statement('DROP INDEX IF EXISTS public.idx_projects_org_created_id');
    }
};
