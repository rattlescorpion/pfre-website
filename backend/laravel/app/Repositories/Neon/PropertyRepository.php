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
}
