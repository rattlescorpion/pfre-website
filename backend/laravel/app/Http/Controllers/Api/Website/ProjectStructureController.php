<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

final class ProjectStructureController extends BaseApiController
{
    public function __construct(private CacheService $cache)
    {
    }

    public function inventorySummary(string $projectId, TenantContext $tenant): JsonResponse
    {
        $organizationId = $tenant->organizationId();
        if (! $this->projectExists($projectId, $organizationId)) {
            return $this->sendError('Project not found.', [], 404);
        }

        $buildings = $this->buildingQuery($organizationId)->where('project_id', $projectId);
        $buildingCount = (clone $buildings)->whereNull('parent_building_id')->where('building_type', '<>', 'wing')->count();
        $wingCount = (clone $buildings)->where('building_type', 'wing')->whereNotNull('parent_building_id')->count();
        $buildingIds = (clone $buildings)->select('id');
        $floorCount = $this->floorQuery($organizationId)->whereIn('building_id', $buildingIds)->count();

        $configurations = $this->configurationQuery($organizationId)->where('project_id', $projectId);
        $configurationCount = (clone $configurations)->count();
        $plannedUnits = (clone $configurations)->sum('planned_unit_count');

        $properties = DB::table('properties')
            ->where('organization_id', $organizationId)
            ->where('project_id', $projectId);
        $actualPropertyRecords = (clone $properties)->count();
        $activePropertyRecords = (clone $properties)->where('is_deleted', false)->count();

        return $this->sendResponse([
            'buildings' => $buildingCount,
            'wings' => $wingCount,
            'floors' => $floorCount,
            'unit_configurations' => $configurationCount,
            'planned_units' => (int) ($plannedUnits ?? 0),
            'actual_property_records' => $actualPropertyRecords,
            'active_property_records' => $activePropertyRecords,
        ], 'Project inventory summary loaded.');
    }

    public function storeBuilding(Request $request, string $projectId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'building_name' => ['required', 'string', 'max:255'],
            'building_code' => ['sometimes', 'nullable', 'string', 'max:100'],
            'building_type' => ['sometimes', 'string', 'in:tower,wing,block,phase,other'],
            'parent_building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'construction_status' => ['sometimes', 'string', 'in:unknown,planning,upcoming,under_construction,ready,completed,on_hold'],
            'total_floor_count' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'ground_floor_included' => ['sometimes', 'boolean'],
            'basement_levels' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'podium_levels' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'possession_date' => ['sometimes', 'nullable', 'date'],
            'possession_text' => ['sometimes', 'nullable', 'string', 'max:255'],
            'rera_registration_no' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
        ]);

        if (! $this->projectExists($projectId, $tenant->organizationId())) {
            return $this->sendError('Project not found.', [], 404);
        }

        $parentId = $data['parent_building_id'] ?? null;
        $buildingType = $data['building_type'] ?? 'tower';
        if (! $this->validBuildingParent($projectId, $parentId, $buildingType, $tenant->organizationId())) {
            return $this->sendError('A wing must reference a parent building in the same project and organization; parent must be a top-level building.', [], 422);
        }

        $now = now();
        $id = DB::table('project_buildings')->insertGetId($data + [
            'project_id' => $projectId,
            'organization_id' => $tenant->organizationId(),
            'building_type' => 'tower',
            'construction_status' => 'unknown',
            'ground_floor_included' => true,
            'verification_status' => 'unverified',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $this->invalidateStructureCaches($tenant->organizationId());

        return $this->sendResponse($this->buildingQuery($tenant->organizationId())->where('id', $id)->first(), 'Building created.', 201);
    }

    public function updateBuilding(Request $request, int $buildingId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'building_name' => ['sometimes', 'required', 'string', 'max:255'],
            'building_code' => ['sometimes', 'nullable', 'string', 'max:100'],
            'building_type' => ['sometimes', 'string', 'in:tower,wing,block,phase,other'],
            'parent_building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'construction_status' => ['sometimes', 'string', 'in:unknown,planning,upcoming,under_construction,ready,completed,on_hold'],
            'total_floor_count' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'ground_floor_included' => ['sometimes', 'boolean'],
            'basement_levels' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'podium_levels' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'possession_date' => ['sometimes', 'nullable', 'date'],
            'possession_text' => ['sometimes', 'nullable', 'string', 'max:255'],
            'rera_registration_no' => ['sometimes', 'nullable', 'string', 'max:255'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
        ]);
        $current = $this->buildingQuery($tenant->organizationId())->where('id', $buildingId)->first();
        if ($current === null) return $this->sendError('Building not found.', [], 404);
        $parentId = array_key_exists('parent_building_id', $data) ? $data['parent_building_id'] : $current->parent_building_id;
        $buildingType = $data['building_type'] ?? $current->building_type;
        if (! $this->validBuildingParent((string) $current->project_id, $parentId, $buildingType, $tenant->organizationId(), $buildingId)) {
            return $this->sendError('A wing must reference a different top-level building in the same project and organization.', [], 422);
        }
        return $this->updateScoped('project_buildings', $buildingId, $data, 'Building', $tenant->organizationId());
    }

    public function storeFloor(Request $request, int $buildingId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'floor_number' => ['sometimes', 'nullable', 'integer'],
            'floor_label' => ['required', 'string', 'max:100'],
            'floor_type' => ['sometimes', 'string', 'in:basement,ground,podium,habitable,terrace,mechanical,amenity,other'],
            'is_habitable' => ['sometimes', 'boolean'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        $building = $this->buildingQuery($tenant->organizationId())->where('id', $buildingId)->first();
        if ($building === null) return $this->sendError('Building not found.', [], 404);

        $id = DB::table('project_floors')->insertGetId($data + [
            'building_id' => $buildingId,
            'organization_id' => $tenant->organizationId(),
            'floor_type' => 'habitable',
            'is_habitable' => true,
            'created_at' => now(),
        ]);
        $this->invalidateStructureCaches($tenant->organizationId());
        return $this->sendResponse($this->floorQuery($tenant->organizationId())->where('id', $id)->first(), 'Floor created.', 201);
    }

    public function updateFloor(Request $request, int $floorId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'floor_number' => ['sometimes', 'nullable', 'integer'],
            'floor_label' => ['sometimes', 'required', 'string', 'max:100'],
            'floor_type' => ['sometimes', 'string', 'in:basement,ground,podium,habitable,terrace,mechanical,amenity,other'],
            'is_habitable' => ['sometimes', 'boolean'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        return $this->updateScoped('project_floors', $floorId, $data, 'Floor', $tenant->organizationId(), false);
    }

    public function storeUnitConfiguration(Request $request, string $projectId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'floor_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'configuration_name' => ['required', 'string', 'max:255'],
            'configuration_code' => ['sometimes', 'nullable', 'string', 'max:100'],
            'series_label' => ['sometimes', 'nullable', 'string', 'max:120'],
            'room_layout' => ['sometimes', 'nullable', 'array'],
            'planned_unit_count' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'bedroom_count' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'carpet_area_min' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'carpet_area_max' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'area_unit' => ['sometimes', 'string', 'max:32'],
            'price_min' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'price_max' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'price_currency' => ['sometimes', 'string', 'size:3'],
            'availability_status' => ['sometimes', 'string', 'in:unknown,available,limited,sold_out,not_launched,on_hold'],
            'source_text' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        if (! $this->projectExists($projectId, $tenant->organizationId())) return $this->sendError('Project not found.', [], 404);
        if (! $this->validUnitParents($projectId, $data['building_id'] ?? null, $data['floor_id'] ?? null, $tenant->organizationId())) {
            return $this->sendError('The selected building or floor does not belong to this project and organization.', [], 422);
        }
        if (($data['carpet_area_min'] ?? null) !== null && ($data['carpet_area_max'] ?? null) !== null && $data['carpet_area_min'] > $data['carpet_area_max']) {
            return $this->sendError('Minimum carpet area cannot exceed maximum carpet area.', [], 422);
        }
        if (($data['price_min'] ?? null) !== null && ($data['price_max'] ?? null) !== null && $data['price_min'] > $data['price_max']) {
            return $this->sendError('Minimum price cannot exceed maximum price.', [], 422);
        }

        $id = DB::table('project_unit_configurations')->insertGetId($data + [
            'project_id' => $projectId,
            'organization_id' => $tenant->organizationId(),
            'area_unit' => 'sq_ft',
            'price_currency' => 'INR',
            'availability_status' => 'unknown',
            'verification_status' => 'unverified',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->invalidateStructureCaches($tenant->organizationId());
        return $this->sendResponse($this->configurationQuery($tenant->organizationId())->where('id', $id)->first(), 'Unit configuration created.', 201);
    }

    public function updateUnitConfiguration(Request $request, int $configurationId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'floor_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'configuration_name' => ['sometimes', 'required', 'string', 'max:255'],
            'configuration_code' => ['sometimes', 'nullable', 'string', 'max:100'],
            'series_label' => ['sometimes', 'nullable', 'string', 'max:120'],
            'room_layout' => ['sometimes', 'nullable', 'array'],
            'planned_unit_count' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'bedroom_count' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'carpet_area_min' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'carpet_area_max' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'area_unit' => ['sometimes', 'string', 'max:32'],
            'price_min' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'price_max' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'price_currency' => ['sometimes', 'string', 'size:3'],
            'availability_status' => ['sometimes', 'string', 'in:unknown,available,limited,sold_out,not_launched,on_hold'],
            'source_text' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'verification_status' => ['sometimes', 'string', 'in:unverified,reported,document_verified,government_record_verified,disputed'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
        ]);
        $current = $this->configurationQuery($tenant->organizationId())->where('id', $configurationId)->first();
        if ($current === null) return $this->sendError('Unit configuration not found.', [], 404);
        $buildingId = array_key_exists('building_id', $data) ? $data['building_id'] : $current->building_id;
        $floorId = array_key_exists('floor_id', $data) ? $data['floor_id'] : $current->floor_id;
        if (! $this->validUnitParents((string) $current->project_id, $buildingId, $floorId, $tenant->organizationId())) {
            return $this->sendError('The selected building or floor does not belong to this project and organization.', [], 422);
        }
        $areaMin = array_key_exists('carpet_area_min', $data) ? $data['carpet_area_min'] : $current->carpet_area_min;
        $areaMax = array_key_exists('carpet_area_max', $data) ? $data['carpet_area_max'] : $current->carpet_area_max;
        $priceMin = array_key_exists('price_min', $data) ? $data['price_min'] : $current->price_min;
        $priceMax = array_key_exists('price_max', $data) ? $data['price_max'] : $current->price_max;
        if ($areaMin !== null && $areaMax !== null && $areaMin > $areaMax) return $this->sendError('Minimum carpet area cannot exceed maximum carpet area.', [], 422);
        if ($priceMin !== null && $priceMax !== null && $priceMin > $priceMax) return $this->sendError('Minimum price cannot exceed maximum price.', [], 422);
        return $this->updateScoped('project_unit_configurations', $configurationId, $data, 'Unit configuration', $tenant->organizationId());
    }

    private function updateScoped(string $table, int $id, array $data, string $label, string $organizationId, bool $hasUpdatedAt = true): JsonResponse
    {
        $query = $this->scoped($table, $organizationId)->where('id', $id);
        if (! $query->exists()) return $this->sendError($label.' not found.', [], 404);
        if ($data === []) return $this->sendError('At least one editable field must be supplied.', [], 422);
        if ($hasUpdatedAt) {
            $data['updated_at'] = now();
        }
        $this->scoped($table, $organizationId)->where('id', $id)->update($data);
        $this->invalidateStructureCaches($tenant->organizationId());
        return $this->sendResponse($this->scoped($table, $organizationId)->where('id', $id)->first(), $label.' updated.');
    }

    private function scoped(string $table, string $organizationId): Builder
    {
        return DB::table($table)->where('organization_id', $organizationId);
    }

    private function buildingQuery(string $organizationId): Builder { return $this->scoped('project_buildings', $organizationId)->whereNull('archived_at'); }
    private function floorQuery(string $organizationId): Builder { return $this->scoped('project_floors', $organizationId)->whereNull('archived_at'); }
    private function configurationQuery(string $organizationId): Builder { return $this->scoped('project_unit_configurations', $organizationId)->whereNull('archived_at'); }

    private function invalidateStructureCaches(string $organizationId): void
    {
        DB::afterCommit(function () use ($organizationId): void {
            $this->cache->invalidateTenantGroup($organizationId, 'projects');
            $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
            $this->cache->invalidateTenantGroup($organizationId, 'properties');
        });
    }

    private function projectExists(string $projectId, string $organizationId): bool
    {
        return DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists();
    }

    private function validBuildingParent(string $projectId, mixed $parentId, string $buildingType, string $organizationId, ?int $currentId = null): bool
    {
        if ($buildingType !== 'wing') return $parentId === null;
        if ($parentId === null || ($currentId !== null && (int) $parentId === $currentId)) return false;
        return $this->buildingQuery($organizationId)
            ->where('id', $parentId)
            ->where('project_id', $projectId)
            ->whereNull('parent_building_id')
            ->whereIn('building_type', ['tower', 'block', 'phase', 'other'])
            ->exists();
    }

    private function validUnitParents(string $projectId, mixed $buildingId, mixed $floorId, string $organizationId): bool
    {
        if ($floorId !== null && $buildingId === null) return false;
        if ($buildingId !== null) {
            $buildingExists = $this->buildingQuery($organizationId)->where('id', $buildingId)->where('project_id', $projectId)->exists();
            if (! $buildingExists) return false;
        }
        if ($floorId !== null) {
            return $this->floorQuery($organizationId)->where('id', $floorId)->where('building_id', $buildingId)->exists();
        }
        return true;
    }
}
