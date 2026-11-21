<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Website;

use App\Http\Controllers\Api\BaseApiController;
use App\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PropertyStructureController extends BaseApiController
{
    public function update(Request $request, string $propertyId, TenantContext $tenant): JsonResponse
    {
        $data = $request->validate([
            'project_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'building_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'floor_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'unit_configuration_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
        ]);

        $organizationId = $tenant->organizationId();
        $property = DB::table('properties')
            ->where('organization_id', $organizationId)
            ->where('id', $propertyId)
            ->where('is_deleted', false)
            ->first();

        if ($property === null) {
            return $this->sendError('Property not found.', [], 404);
        }
        if ($data === []) {
            return $this->sendError('At least one project structure field must be supplied.', [], 422);
        }

        $projectId = array_key_exists('project_id', $data) ? $data['project_id'] : $property->project_id;
        $projectChanged = array_key_exists('project_id', $data) && (string) $projectId !== (string) $property->project_id;
        $buildingId = array_key_exists('building_id', $data) ? $data['building_id'] : ($projectChanged ? null : $property->building_id);
        $buildingChanged = array_key_exists('building_id', $data) && (string) $buildingId !== (string) $property->building_id;
        $floorId = array_key_exists('floor_id', $data) ? $data['floor_id'] : (($projectChanged || $buildingChanged) ? null : $property->floor_id);
        $floorChanged = array_key_exists('floor_id', $data) && (string) $floorId !== (string) $property->floor_id;
        $configurationId = array_key_exists('unit_configuration_id', $data) ? $data['unit_configuration_id'] : (($projectChanged || $buildingChanged || $floorChanged) ? null : $property->unit_configuration_id);

        if ($projectId === null && ($buildingId !== null || $floorId !== null || $configurationId !== null)) {
            return $this->sendError('A project must be selected before linking a building, floor or unit configuration.', [], 422);
        }
        if ($floorId !== null && $buildingId === null) {
            return $this->sendError('A floor can only be linked after selecting its building.', [], 422);
        }
        if ($projectId !== null && ! DB::table('projects')->where('organization_id', $organizationId)->where('id', $projectId)->exists()) {
            return $this->sendError('The selected project is unavailable in this organization.', [], 422);
        }
        if ($buildingId !== null && ! DB::table('project_buildings')
            ->where('organization_id', $organizationId)->where('project_id', $projectId)->where('id', $buildingId)->exists()) {
            return $this->sendError('The selected building does not belong to the selected project.', [], 422);
        }
        if ($floorId !== null && ! DB::table('project_floors')
            ->where('organization_id', $organizationId)->where('building_id', $buildingId)->where('id', $floorId)->exists()) {
            return $this->sendError('The selected floor does not belong to the selected building.', [], 422);
        }
        if ($configurationId !== null) {
            $configuration = DB::table('project_unit_configurations')
                ->where('organization_id', $organizationId)->where('project_id', $projectId)->where('id', $configurationId)->first();
            if ($configuration === null) {
                return $this->sendError('The selected unit configuration does not belong to the selected project.', [], 422);
            }
            if ($configuration->building_id !== null && (string) $configuration->building_id !== (string) $buildingId) {
                return $this->sendError('The selected unit configuration belongs to a different building.', [], 422);
            }
            if ($configuration->floor_id !== null && (string) $configuration->floor_id !== (string) $floorId) {
                return $this->sendError('The selected unit configuration belongs to a different floor.', [], 422);
            }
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

        $updated = DB::table('properties')->where('organization_id', $organizationId)->where('id', $propertyId)->first();
        return $this->sendResponse($updated, 'Property project structure updated.');
    }
}
