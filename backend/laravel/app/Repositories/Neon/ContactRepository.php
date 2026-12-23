<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

final class ContactRepository extends TenantScopedReadRepository
{
    protected string $table = 'contacts';

    /**
     * Expose operational contact fields only. PAN and raw_json are deliberately
     * excluded; identity documents must use a separately authorized subsystem.
     */
    protected function query(): Builder
    {
        $fields = [
            'id', 'prefix', 'first_name', 'last_name', 'display_name', 'nickname',
            'company', 'primary_phone', 'wa_phone', 'email', 'birthday',
            'anniversary', 'contact_type', 'budget_range', 'address', 'city',
            'notes', 'vip_starred', 'life_status', 'death_date', 'created_at',
            'updated_at', 'assigned_team_member_id',
        ];

        if (Schema::hasColumn($this->table, 'middle_name')) {\n            $fields[] = 'middle_name';\n        }\n\n        $query = parent::query();
        // Legacy schemas may not yet have soft-delete metadata. When present,
        // exclude archived records but keep deceased contacts for legal history.
        if (Schema::hasColumn($this->table, 'deleted_at')) {
            $query->whereNull('deleted_at');
        }

        if (Schema::hasColumn($this->table, 'deleted_at')) {
            $fields[] = 'deleted_at';
        }

        return $query->select($fields);
    }

    // Deceased contacts remain visible for legal/ownership history; life_status
    // is a lifecycle attribute, not a deletion marker.

    /**
     * Return internal CRM timeline entries only. Restricted/customer-visible
     * events require a separate permissioned surface and are not exposed here.
     *
     * @return Collection<int, object>
     */
    public function timeline(string $contactId, int $limit = 50): Collection
    {
        $this->assertLimit($limit);

        if ($this->find($contactId) === null) {
            return collect();
        }

        return DB::table('contact_timeline_events')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('contact_id', $contactId)
            ->where('visibility', 'internal')
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->limit($limit)
            ->get([
                'id',
                'event_type',
                'title',
                'description',
                'occurred_at',
                'source_type',
                'source_id',
                'created_by',
                'created_at',
            ]);
    }


}
