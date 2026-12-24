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
            ->select('properties.*')
            ->addSelect([
                DB::raw("(SELECT pr.name FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_name"),
                DB::raw("COALESCE((SELECT NULLIF(pr.district, '') FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1), NULLIF(properties.district, '')) AS display_district"),
                DB::raw("COALESCE((SELECT NULLIF(pr.taluka, '') FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1), NULLIF(properties.taluka, '')) AS display_taluka"),
                DB::raw("COALESCE((SELECT NULLIF(pr.village, '') FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1), NULLIF(properties.village, '')) AS display_village"),
                DB::raw("COALESCE((SELECT NULLIF(pr.locality, '') FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1), NULLIF(properties.locality, '')) AS display_locality"),
                DB::raw("(SELECT pr.area_name FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_area_name"),
                DB::raw("(SELECT pr.city FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_city"),
                DB::raw("(SELECT pr.state FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_state"),
                DB::raw("(SELECT pr.country FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_country"),
                DB::raw("(SELECT pr.postal_code FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_postal_code"),
                DB::raw("(SELECT pr.full_address FROM projects pr WHERE pr.id = properties.project_id AND pr.organization_id = properties.organization_id LIMIT 1) AS project_full_address"),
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
