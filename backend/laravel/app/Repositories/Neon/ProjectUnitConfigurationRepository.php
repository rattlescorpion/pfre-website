<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class ProjectUnitConfigurationRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_unit_configurations';

    /** @return Collection<int, object> */
    public function forProject(string $projectId, int $limit = 100): Collection
    {
        // A valid project ID from another organization must not reveal any rows.
        if (DB::table('projects')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('id', $projectId)
            ->doesntExist()) {
            return collect();
        }

        $this->assertLimit($limit);

        return $this->query()
            ->where('project_id', $projectId)
            ->orderBy('configuration_name')
            ->limit($limit)
            ->get();
    }
}
