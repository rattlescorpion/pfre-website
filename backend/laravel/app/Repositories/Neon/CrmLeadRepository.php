<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class CrmLeadRepository extends TenantScopedReadRepository
{
    protected string $table = 'pfre_crm_leads';
    protected ?string $softDeleteColumn = 'deleted_at';

    /** @return Collection<int, object> */
    public function activity(string $leadId, int $limit = 100): Collection
    {
        if ($this->find($leadId) === null) {
            return collect();
        }

        $this->assertLimit($limit);

        return DB::table('pfre_crm_lead_activity')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('lead_id', $leadId)
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();
    }
}
