<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Support\Collection;

final class ProjectUnitConfigurationRepository extends TenantScopedReadRepository
{
    protected string $table = 'project_unit_configurations';
    protected ?string $softDeleteColumn = 'archived_at';

    /** @return Collection<int, object> */
    public function forProject(string $projectId, int $limit = 100): Collection
    {
        // A valid project ID from another organization must not reveal any rows.
        if ($this->findProject($projectId) === false) {
            return collect();
        }

        $this->assertLimit($limit);
        $organizationId = $this->tenant->organizationId();

        return $this->query()
            ->where('project_id', $projectId)
            // Existing Neon FKs are ID-only. Verify building and floor tenant
            // ownership here so a malformed cross-tenant reference is hidden.
            ->where(function ($query) use ($organizationId) {
                $query->whereNull('building_id')
                    ->orWhereExists(function ($subquery) use ($organizationId) {
                        $subquery->selectRaw('1')
                            ->from('project_buildings as pb')
                            ->whereColumn('pb.id', 'project_unit_configurations.building_id')
                            ->whereColumn('pb.project_id', 'project_unit_configurations.project_id')
                            ->where('pb.organization_id', $organizationId)
                            ->whereNull('pb.archived_at');
                    });
            })
            ->where(function ($query) use ($organizationId) {
                $query->whereNull('floor_id')
                    ->orWhereExists(function ($subquery) use ($organizationId) {
                        $subquery->selectRaw('1')
                            ->from('project_floors as pf')
                            ->join('project_buildings as pb', function ($join) {
                                $join->on('pb.id', '=', 'pf.building_id')
                                    ->on('pb.organization_id', '=', 'pf.organization_id');
                            })
                            ->whereColumn('pf.id', 'project_unit_configurations.floor_id')
                            ->whereColumn('pf.building_id', 'project_unit_configurations.building_id')
                            ->where('pf.organization_id', $organizationId)
                            ->whereNull('pf.archived_at')
                            ->whereNull('pb.archived_at');
                    });
            })
            ->orderBy('configuration_name')
            ->limit($limit)
            ->get();
    }

    private function findProject(string $projectId): bool
    {
        return \Illuminate\Support\Facades\DB::table('projects')
            ->where('organization_id', $this->tenant->organizationId())
            ->where('id', $projectId)
            ->exists();
    }
}
