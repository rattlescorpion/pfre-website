<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Services\Shared\CacheService;
use App\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PropertyStructureController extends BaseApiController
{
    public function __construct(private CacheService $cache)
    {
    }

    public function update(Request $request, string $propertyId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'project_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'floor_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'unit_configuration_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ]);
        if ($data === []) return $this->sendError('At least one project structure field must be supplied.', [], 422);

        $organizationId = $tenant->organizationId();
        $result = DB::transaction(function () use ($data, $organizationId, $propertyId): array {
            $property = DB::table('properties')
                ->where('organization_id', $organizationId)->where('id', $propertyId)
                ->where('is_deleted', false)->lockForUpdate()->first();
            if ($property === null) return ['status' => 'not_found'];

            $projectId = array_key_exists('project_id', $data) ? $data['project_id'] : $property->project_id;
            $projectChanged = array_key_exists('project_id', $data) && (string) $projectId !== (string) $property->project_id;
            $buildingId = array_key_exists('building_id', $data) ? $data['building_id'] : ($projectChanged ? null : $property->building_id);
            $buildingChanged = array_key_exists('building_id', $data) && (string) $buildingId !== (string) $property->building_id;
            $floorId = array_key_exists('floor_id', $data) ? $data['floor_id'] : (($projectChanged || $buildingChanged) ? null : $property->floor_id);
            $floorChanged = array_key_exists('floor_id', $data) && (string) $floorId !== (string) $property->floor_id;
            $configurationId = array_key_exists('unit_configuration_id', $data) ? $data['unit_configuration_id'] : (($projectChanged || $buildingChanged || $floorChanged) ? null : $property->unit_configuration_id);

            if ($projectId === null && ($buildingId !== null || $floorId !== null || $configurationId !== null)) return ['status' => 'invalid', 'message' => 'A project must be selected before linking a building, floor or unit configuration.'];
            if ($floorId !== null && $buildingId === null) return ['status' => 'invalid', 'message' => 'A floor can only be linked after selecting its building.'];
            if ($projectId !== null && !DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists()) return ['status' => 'invalid', 'message' => 'The selected project is unavailable in this organization.'];

            // Lock structure rows in a stable order. Archive endpoints lock these same rows,
            // so a property cannot be linked while a structure is being archived.
            $building = null;
            if ($buildingId !== null) {
                $building = DB::table('project_buildings')->where('organization_id', $organizationId)
                    ->where('project_id', $projectId)->where('id', $buildingId)
                    ->whereNull('archived_at')->lockForUpdate()->first();
                if ($building === null) return ['status' => 'invalid', 'message' => 'The selected building is not active in the selected project and organization.'];
            }
            $floor = null;
            if ($floorId !== null) {
                $floor = DB::table('project_floors')->where('organization_id', $organizationId)
                    ->where('building_id', $buildingId)->where('id', $floorId)
                    ->whereNull('archived_at')->lockForUpdate()->first();
                if ($floor === null) return ['status' => 'invalid', 'message' => 'The selected floor is not active in the selected building and organization.'];
            }
            $configuration = null;
            if ($configurationId !== null) {
                $configuration = DB::table('project_unit_configurations')->where('organization_id', $organizationId)
                    ->where('project_id', $projectId)->where('id', $configurationId)
                    ->whereNull('archived_at')->lockForUpdate()->first();
                if ($configuration === null) return ['status' => 'invalid', 'message' => 'The selected unit configuration is not active in the selected project and organization.'];
                if ($configuration->building_id !== null && (string) $configuration->building_id !== (string) $buildingId) return ['status' => 'invalid', 'message' => 'The selected unit configuration belongs to a different building.'];
                if ($configuration->floor_id !== null && (string) $configuration->floor_id !== (string) $floorId) return ['status' => 'invalid', 'message' => 'The selected unit configuration belongs to a different floor.'];
            }

            $changes = array_intersect_key($data, array_flip(['project_id', 'building_id', 'floor_id', 'unit_configuration_id']));
            if ($projectChanged) {
                $changes['building_id'] = $buildingId;
                $changes['floor_id'] = $floorId;
                $changes['unit_configuration_id'] = $configurationId;
            } elseif ($buildingChanged) {
                $changes['floor_id'] = $floorId;
                $changes['unit_configuration_id'] = $configurationId;
            } elseif ($floorChanged) {
                $changes['unit_configuration_id'] = $configurationId;
            }
            $changes['updated_at'] = now();
            DB::table('properties')->where('organization_id', $organizationId)->where('id', $propertyId)->update($changes);
            return ['status' => 'updated', 'record' => DB::table('properties')->where('organization_id', $organizationId)->where('id', $propertyId)->first()];
        });

        if ($result['status'] === 'updated') {
            DB::afterCommit(function () use ($organizationId): void {
                $this->cache->invalidateTenantGroup($organizationId, 'properties');
                $this->cache->invalidateTenantGroup($organizationId, 'project_structure');
                $this->cache->invalidateTenantGroup($organizationId, 'projects');
            });
        }

        if ($result['status'] === 'not_found') return $this->sendError('Property not found.', [], 404);
        if ($result['status'] === 'invalid') return $this->sendError($result['message'], [], 422);
        return $this->sendResponse($result['record'], 'Property project structure updated.');
    }
}
