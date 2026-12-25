<?php

declare(strict_types=1);

namespace App\Repositories\Neon;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

final class PropertyRepository extends TenantScopedReadRepository
{
    protected string $table = 'properties';
    protected ?string $softDeleteColumn = 'is_deleted';
    protected mixed $activeValue = false;

    /**
     * Project 360 is the authoritative source for administrative location.
     * Keep property-level address as unit detail, and expose effective project
     * location separately so stale copied property fields cannot win.
     */
    protected function query(): Builder
    {
        return parent::query()
            ->leftJoin('projects as project', function ($join): void {
                $join->on('project.id', '=', 'properties.project_id')
                    ->on('project.organization_id', '=', 'properties.organization_id');
            })
            ->select('properties.*')
            ->addSelect([
                'project.name as project_name',
                DB::raw("COALESCE(NULLIF(project.district, ''), NULLIF(properties.district, '')) AS display_district"),
                DB::raw("COALESCE(NULLIF(project.taluka, ''), NULLIF(properties.taluka, '')) AS display_taluka"),
                DB::raw("COALESCE(NULLIF(project.village, ''), NULLIF(properties.village, '')) AS display_village"),
                DB::raw("COALESCE(NULLIF(project.locality, ''), NULLIF(properties.locality, '')) AS display_locality"),
                'project.area_name as project_area_name',
                'project.city as project_city',
                'project.state as project_state',
                'project.country as project_country',
                'project.postal_code as project_postal_code',
                'project.full_address as project_full_address',
            ]);
    }
 
    /**
     * Tenant-scoped property inventory search with stable pagination.
     *
     * @param array{search?: string, intent?: string, type?: string, publication_status?: string} $filters
     */
    public function searchForWorkspace(array $filters = [], int $perPage = 25)
    {
        $perPage = max(1, min(100, $perPage));
        $query = $this->query();

        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $like = '%'.mb_strtolower($search).'%';
            $query->where(function (Builder $where) use ($like): void {
                $where->whereRaw('LOWER(properties.title) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(properties.locality) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(properties.address) LIKE ?', [$like])
                    ->orWhereExists(function (Builder $project) use ($like): void {
                        $project->selectRaw('1')->from('projects')
                            ->whereColumn('projects.id', 'properties.project_id')
                            ->whereColumn('projects.organization_id', 'properties.organization_id')
                            ->whereRaw('LOWER(projects.name) LIKE ?', [$like]);
                    });
            });
        }

        foreach (['intent' => 'intent', 'type' => 'property_type', 'publication_status' => 'publication_status'] as $filter => $column) {
            $value = trim((string) ($filters[$filter] ?? ''));
            if ($value !== '') {
                $query->where('properties.'.$column, $value);
            }
        }

        return $query->orderByDesc('properties.updated_at')
            ->orderBy('properties.id')
            ->paginate($perPage)
            ->withQueryString();
    }

}
