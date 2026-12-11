<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;

final class ContactRepository extends TenantScopedReadRepository
{
    protected string $table = 'contacts';

    /**
     * Expose operational contact fields only. PAN and raw_json are deliberately
     * excluded; identity documents must use a separately authorized subsystem.
     */
    protected function query(): Builder
    {
        return parent::query()->select([
            'id',
            'prefix',
            'first_name',
            'last_name',
            'display_name',
            'nickname',
            'company',
            'primary_phone',
            'wa_phone',
            'email',
            'birthday',
            'anniversary',
            'contact_type',
            'budget_range',
            'address',
            'city',
            'notes',
            'vip_starred',
            'life_status',
            'death_date',
            'created_at',
            'updated_at',
            'assigned_team_member_id',
            'deleted_at',
        ]);
    }

    // Deceased contacts remain visible for legal/ownership history; life_status
    // is a lifecycle attribute, not a deletion marker.
}
