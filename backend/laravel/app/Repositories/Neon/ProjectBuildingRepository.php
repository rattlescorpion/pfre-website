<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class ProjectBuildingRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_buildings';
    protected ?string $softDeleteColumn = 'archived_at';

    /** @return Collection<int, object> */
    public function floors(int $buildingId, int $limit = 100): Collection
    {
        $building = $this->find($buildingId);
        if ($building === null) {
            return collect();
        }

        $this->assertLimit($limit);

        return DB::table('project_floors')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('building_id', $buildingId)
            ->whereNull('archived_at')
            ->orderBy('floor_number')
            ->limit($limit)
            ->get();
    }
}
