<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Support\Collection;

final class ProjectRepository extends TenantScopedReadRepository
{
    protected string $table = 'projects';

    /** @return Collection<int, object> */
    public function buildings(string $projectId, int $limit = 100): Collection
    {
        if ($this->find($projectId) === null) {
            return collect();
        }

        $this->assertLimit($limit);

        return \Illuminate\Support\Facades\DB::table('project_buildings')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('project_id', $projectId)
            ->orderBy('building_name')
            ->limit($limit)
            ->get();
    }

    /** @return Collection<int, object> */
    public function unitConfigurations(string $projectId, int $limit = 100): Collection
    {
        if ($this->find($projectId) === null) {
            return collect();
        }

        $this->assertLimit($limit);

        return \Illuminate\Support\Facades\DB::table('project_unit_configurations')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('project_id', $projectId)
            ->orderBy('configuration_name')
            ->limit($limit)
            ->get();
    }
}
