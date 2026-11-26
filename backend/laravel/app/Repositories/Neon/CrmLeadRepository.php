<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class CrmLeadRepository extends TenantScopedReadRepository
{
    protected string $table = 'pfre_crm_leads';
    protected ?string $softDeleteColumn = 'deleted_at';

    /**
     * Expose only the pre-approved shareable text; never select private legacy payload fields.
     */
    protected function query(): Builder
    {
        return parent::query()->select([
            'id',
            'name',
            'phone',
            'email',
            'intent',
            'locality',
            'budget',
            'stage',
            'source',
            'follow_up_at',
            'follow_up_at_time',
            'notes',
            'assigned_team_member_id',
            'created_by',
            'updated_by',
            'created_at',
            'updated_at',
            DB::raw("legacy_payload->'shareable_listing'->>'text' AS shareable_listing_text"),
        ]);
    }

    /** @return Collection<int, object> */
    public function activity(string $leadId, int $limit = 100): Collection
    {
        if ($this->find($leadId) === null) {
            return collect();
        }

        $this->assertLimit($limit);

        return DB::table('pfre_crm_lead_activity')
            ->select(['id', 'lead_id', 'event_type', 'description', 'created_at'])
            ->where('organization_id', $this->tenant->organizationId())
            ->where('lead_id', $leadId)
            ->orderByDesc('created_at')
            ->limit($limit)
            ->get();
    }
}
